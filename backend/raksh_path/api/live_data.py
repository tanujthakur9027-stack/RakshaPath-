"""Phase 2 live weather (Open-Meteo), official NDMA SACHET CAP hazards, and risk-aware route comparison.

Never fabricates weather, official alerts, or safe-route guarantees.
"""
import asyncio
import re
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query

from raksh_path.api import road as road_api
from raksh_path.core.security import get_current_user

router = APIRouter(prefix="/live", dependencies=[Depends(get_current_user)])

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
NDMA_SACHET_FEED_URL = "https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml"
NDMA_CAP_DETAIL_URL = "https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile"
CAP_NS = {"cap": "urn:oasis:names:tc:emergency:cap:1.2"}

WEATHER_TTL_SEC = 300
HAZARD_TTL_SEC = 600
MAX_CAP_DETAILS = 6

_WEATHER_CACHE: Dict[Tuple[float, float], Tuple[float, Dict[str, Any]]] = {}
_HAZARD_CACHE: Dict[str, Tuple[float, Dict[str, Any]]] = {}
_ID_RE = re.compile(r"FetchXMLFile\?identifier=([0-9A-Za-z_-]+)")


def _iso_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _parse_iso(ts: Optional[str]) -> Optional[datetime]:
    if not ts:
        return None
    try:
        dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _parse_cap_polygon(text: Optional[str]) -> Optional[Dict[str, Any]]:
    """Parse CAP 'lat,lon lat,lon ...' polygon text into a GeoJSON Polygon."""
    if not text:
        return None
    ring: List[List[float]] = []
    for pair in text.strip().split():
        parts = pair.split(",")
        if len(parts) != 2:
            continue
        try:
            lat, lon = float(parts[0]), float(parts[1])
            if -90 <= lat <= 90 and -180 <= lon <= 180:
                ring.append([lon, lat])
        except ValueError:
            continue
    if len(ring) < 3:
        return None
    if ring[0] != ring[-1]:
        ring.append(ring[0])
    return {"type": "Polygon", "coordinates": [ring]}


def _point_in_ring(lon: float, lat: float, ring: List[List[float]]) -> bool:
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if ((yi > lat) != (yj > lat)) and (lon < (xj - xi) * (lat - yi) / ((yj - yi) or 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def _route_hits_alert(coords: List[List[float]], alert: Dict[str, Any]) -> bool:
    poly = alert.get("polygon")
    if not poly or poly.get("type") != "Polygon":
        return False
    ring = poly["coordinates"][0]
    lons = [p[0] for p in ring]
    lats = [p[1] for p in ring]
    min_lon, max_lon, min_lat, max_lat = min(lons), max(lons), min(lats), max(lats)
    # Sample up to 200 vertices evenly to bound runtime on long polylines
    step = max(1, len(coords) // 200)
    for lon, lat in coords[::step]:
        if min_lon <= lon <= max_lon and min_lat <= lat <= max_lat and _point_in_ring(lon, lat, ring):
            return True
    return False


def parse_cap_alert_xml(xml_text: str, source_url: str) -> Optional[Dict[str, Any]]:
    """Parse a single NDMA SACHET CAP 1.2 XML alert into a normalized dict."""
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        return None
    identifier = (root.findtext("cap:identifier", default="", namespaces=CAP_NS) or "").strip()
    if not identifier:
        return None
    infos = root.findall("cap:info", CAP_NS)
    if not infos:
        return None
    chosen = next(
        (i for i in infos if (i.findtext("cap:language", default="", namespaces=CAP_NS) or "").lower().startswith("en")),
        infos[0],
    )
    expires_str = (chosen.findtext("cap:expires", default="", namespaces=CAP_NS) or "").strip() or None
    expires_dt = _parse_iso(expires_str)
    if expires_dt and expires_dt < datetime.now(timezone.utc):
        return None  # Expired official alert
    area = chosen.find("cap:area", CAP_NS)
    area_desc = (area.findtext("cap:areaDesc", default="", namespaces=CAP_NS) if area is not None else "") or ""
    polygon_text = (area.findtext("cap:polygon", default="", namespaces=CAP_NS) if area is not None else "") or ""
    return {
        "identifier": identifier,
        "source": "ndma_sachet",
        "verified_official": True,
        "sender": (root.findtext("cap:sender", default="", namespaces=CAP_NS) or "").strip(),
        "sent_at": (root.findtext("cap:sent", default="", namespaces=CAP_NS) or "").strip() or None,
        "category": (chosen.findtext("cap:category", default="", namespaces=CAP_NS) or "").strip(),
        "event": (chosen.findtext("cap:event", default="", namespaces=CAP_NS) or "").strip(),
        "severity": (chosen.findtext("cap:severity", default="Unknown", namespaces=CAP_NS) or "Unknown").strip(),
        "urgency": (chosen.findtext("cap:urgency", default="Unknown", namespaces=CAP_NS) or "Unknown").strip(),
        "certainty": (chosen.findtext("cap:certainty", default="Unknown", namespaces=CAP_NS) or "Unknown").strip(),
        "headline": (chosen.findtext("cap:headline", default="", namespaces=CAP_NS) or "").strip(),
        "instruction": (chosen.findtext("cap:instruction", default="", namespaces=CAP_NS) or "").strip(),
        "area_desc": area_desc.strip(),
        "expires_at": expires_str,
        "polygon": _parse_cap_polygon(polygon_text),
        "source_url": source_url,
    }


async def _fetch_weather(lat: float, lon: float) -> Dict[str, Any]:
    key = (round(lat, 2), round(lon, 2))
    cached = _WEATHER_CACHE.get(key)
    now = time.time()
    if cached and now - cached[0] < WEATHER_TTL_SEC:
        data = dict(cached[1])
        data["freshness_sec"] = int(now - cached[0])
        data["cached"] = True
        return data
    params = {
        "latitude": lat,
        "longitude": lon,
        "current": "temperature_2m,precipitation,wind_speed_10m,wind_direction_10m,visibility,weather_code",
        "timezone": "UTC",
    }
    async with httpx.AsyncClient(timeout=8.0, trust_env=False) as client:
        resp = await asyncio.wait_for(client.get(OPEN_METEO_URL, params=params), 10.0)
    resp.raise_for_status()
    payload = resp.json()
    cur = payload.get("current") or {}
    if "time" not in cur:
        raise ValueError("Missing current observation timestamp")
    result = {
        "available": True,
        "source": "open_meteo",
        "is_live_verified": True,
        "latitude": payload.get("latitude", lat),
        "longitude": payload.get("longitude", lon),
        "observed_at": cur.get("time"),
        "fetched_at": _iso_now(),
        "freshness_sec": 0,
        "cached": False,
        "temperature_c": cur.get("temperature_2m"),
        "precipitation_mm": cur.get("precipitation"),
        "wind_speed_kmh": cur.get("wind_speed_10m"),
        "wind_direction_deg": cur.get("wind_direction_10m"),
        "visibility_m": cur.get("visibility"),
        "weather_code": cur.get("weather_code"),
    }
    _WEATHER_CACHE[key] = (now, result)
    return result


async def _fetch_ndma_hazards() -> Dict[str, Any]:
    cached = _HAZARD_CACHE.get("india")
    now = time.time()
    if cached and now - cached[0] < HAZARD_TTL_SEC:
        data = dict(cached[1])
        data["freshness_sec"] = int(now - cached[0])
        data["cached"] = True
        return data
    headers = {"User-Agent": "RakshaPath-Phase2/1.0"}
    async with httpx.AsyncClient(timeout=6.0, trust_env=False, headers=headers) as client:
        feed = await asyncio.wait_for(client.get(NDMA_SACHET_FEED_URL), 8.0)
        feed.raise_for_status()
        raw_ids = _ID_RE.findall(feed.text)
        unique_ids: List[str] = []
        seen = set()
        for ident in raw_ids:
            if ident not in seen:
                seen.add(ident)
                unique_ids.append(ident)
            if len(unique_ids) >= MAX_CAP_DETAILS:
                break
        alerts: List[Dict[str, Any]] = []
        seen_cap_ids = set()
        for ident in unique_ids:
            detail_url = f"{NDMA_CAP_DETAIL_URL}?identifier={ident}"
            try:
                det = await asyncio.wait_for(client.get(detail_url), 5.0)
                if det.status_code != 200:
                    continue
                parsed = parse_cap_alert_xml(det.text, detail_url)
                if parsed and parsed["identifier"] not in seen_cap_ids:
                    seen_cap_ids.add(parsed["identifier"])
                    alerts.append(parsed)
            except (httpx.HTTPError, TimeoutError):
                continue
    result = {
        "available": True,
        "source": "ndma_sachet",
        "verified_official": True,
        "hazard_coverage": "official_cap_india_sampled",
        "fetched_at": _iso_now(),
        "freshness_sec": 0,
        "cached": False,
        "total_active": len(alerts),
        "alerts": alerts,
    }
    _HAZARD_CACHE["india"] = (now, result)
    return result


@router.get("/weather")
async def get_live_weather_endpoint(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
):
    try:
        return await _fetch_weather(lat, lon)
    except (httpx.HTTPError, TimeoutError, ValueError, KeyError, TypeError):
        raise HTTPException(503, "Live weather provider unavailable") from None


@router.get("/hazards")
async def get_live_hazards_endpoint():
    try:
        return await _fetch_ndma_hazards()
    except (httpx.HTTPError, TimeoutError, ValueError, KeyError, TypeError):
        raise HTTPException(503, "Official NDMA SACHET hazard feed unavailable") from None


@router.post("/route-risk")
async def route_risk(journey: road_api.Journey):
    """Compare road routes against verified NDMA CAP polygons & midpoint weather.

    Never labels an unverified route as safe.
    """
    road_res = await road_api.road(journey)
    hazard_data: Optional[Dict[str, Any]] = None
    alerts: List[Dict[str, Any]] = []
    hazard_coverage = "unavailable"
    try:
        hazard_data = await _fetch_ndma_hazards()
        alerts = hazard_data.get("alerts") or []
        hazard_coverage = hazard_data.get("hazard_coverage", "official_cap_india_sampled")
    except (httpx.HTTPError, TimeoutError, ValueError, KeyError, TypeError):
        hazard_coverage = "unavailable"

    mid_lat = (journey.start.lat + journey.end.lat) / 2.0
    mid_lon = (journey.start.lon + journey.end.lon) / 2.0
    weather: Optional[Dict[str, Any]] = None
    try:
        weather = await _fetch_weather(mid_lat, mid_lon)
    except (httpx.HTTPError, TimeoutError, ValueError, KeyError, TypeError):
        weather = None

    enriched = []
    for idx, r in enumerate(road_res["routes"]):
        coords = r["geometry"]["coordinates"]
        hits = [
            {
                "identifier": a["identifier"],
                "event": a["event"],
                "severity": a["severity"],
                "area_desc": a["area_desc"],
                "source": a["source"],
            }
            for a in alerts
            if _route_hits_alert(coords, a)
        ]
        risk_level = "elevated" if hits else "unknown"
        explanation = (
            f"Intersects {len(hits)} verified NDMA SACHET alert polygon(s)."
            if hits
            else (
                "No intersection with sampled NDMA SACHET polygons. Unverified local hazards may still exist."
                if hazard_coverage != "unavailable"
                else "Hazard coverage unavailable; road geometry only."
            )
        )
        enriched.append({**r, "index": idx, "hazard_hits": hits, "risk_level": risk_level, "risk_explanation": explanation})

    fastest_idx = min(range(len(enriched)), key=lambda i: enriched[i]["duration_s"])
    lowest_known_risk_idx = min(
        range(len(enriched)),
        key=lambda i: (len(enriched[i]["hazard_hits"]), enriched[i]["duration_s"]),
    )
    return {
        "provider": road_res["provider"],
        "data_origin": road_res["data_origin"],
        "hazard_verified": False,
        "hazard_coverage": hazard_coverage,
        "fastest_index": fastest_idx,
        "lowest_known_risk_index": lowest_known_risk_idx,
        "weather": weather,
        "routes": enriched,
    }
