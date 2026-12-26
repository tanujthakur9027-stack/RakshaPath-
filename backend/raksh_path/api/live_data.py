"""Phase 2 live weather (Open-Meteo), official NDMA SACHET CAP hazards,
OpenStreetMap Overpass emergency facilities & transport infrastructure,
and risk-aware route comparison.

Never fabricates weather, official alerts, shelter capacity, live vehicle tracking,
or safe-route guarantees.
"""
import asyncio
import math
import os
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
OVERPASS_URL = "https://overpass-api.de/api/interpreter"
CAP_NS = {"cap": "urn:oasis:names:tc:emergency:cap:1.2"}

WEATHER_TTL_SEC = 300
HAZARD_TTL_SEC = 600
OVERPASS_TTL_SEC = 1800
MAX_CAP_DETAILS = 6

_WEATHER_CACHE: Dict[Tuple[float, float], Tuple[float, Dict[str, Any]]] = {}
_HAZARD_CACHE: Dict[str, Tuple[float, Dict[str, Any]]] = {}
_FACILITY_CACHE: Dict[Tuple[float, float, int, str], Tuple[float, Dict[str, Any]]] = {}
_TRANSPORT_CACHE: Dict[Tuple[float, float, int], Tuple[float, Dict[str, Any]]] = {}
_ID_RE = re.compile(r"FetchXMLFile\?identifier=([0-9A-Za-z_-]+)")

FACILITY_CATEGORIES = {"all", "hospital", "clinic", "police", "fire_station", "shelter"}


def _iso_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    dy = math.radians(lat1 - lat2)
    dx = math.radians(lon1 - lon2)
    factor = math.cos(math.radians(lat1)) * math.cos(math.radians(lat2))
    h = math.sin(dy / 2) ** 2 + factor * math.sin(dx / 2) ** 2
    return 12742000 * math.asin(math.sqrt(min(1.0, h)))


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


def _orientation(a: Tuple[float, float], b: Tuple[float, float], c: Tuple[float, float]) -> float:
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])


def _on_segment(a: Tuple[float, float], b: Tuple[float, float], p: Tuple[float, float]) -> bool:
    return min(a[0], b[0]) - 1e-12 <= p[0] <= max(a[0], b[0]) + 1e-12 and min(a[1], b[1]) - 1e-12 <= p[1] <= max(a[1], b[1]) + 1e-12


def _segments_intersect(
    a1: Tuple[float, float], a2: Tuple[float, float], b1: Tuple[float, float], b2: Tuple[float, float]
) -> bool:
    o1 = _orientation(a1, a2, b1)
    o2 = _orientation(a1, a2, b2)
    o3 = _orientation(b1, b2, a1)
    o4 = _orientation(b1, b2, a2)
    if (o1 > 0) != (o2 > 0) and (o3 > 0) != (o4 > 0):
        return True
    if abs(o1) <= 1e-12 and _on_segment(a1, a2, b1):
        return True
    if abs(o2) <= 1e-12 and _on_segment(a1, a2, b2):
        return True
    if abs(o3) <= 1e-12 and _on_segment(b1, b2, a1):
        return True
    if abs(o4) <= 1e-12 and _on_segment(b1, b2, a2):
        return True
    return False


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
    """Detect vertices inside polygon OR any route segment crossing a polygon edge."""
    poly = alert.get("polygon")
    if not poly or poly.get("type") != "Polygon":
        return False
    rings = poly.get("coordinates") or []
    if not rings or len(rings[0]) < 4:
        return False
    ring = rings[0]
    lons = [p[0] for p in ring]
    lats = [p[1] for p in ring]
    min_lon, max_lon, min_lat, max_lat = min(lons), max(lons), min(lats), max(lats)

    # Check start/end and vertices inside polygon
    step = max(1, len(coords) // 250)
    sampled = coords[::step]
    if coords and sampled[-1] != coords[-1]:
        sampled.append(coords[-1])
    for lon, lat in sampled:
        if min_lon <= lon <= max_lon and min_lat <= lat <= max_lat and _point_in_ring(lon, lat, ring):
            return True

    # Check segment-edge intersections (catches routes crossing straight through a polygon)
    for i in range(len(sampled) - 1):
        a1 = (sampled[i][0], sampled[i][1])
        a2 = (sampled[i + 1][0], sampled[i + 1][1])
        if max(a1[0], a2[0]) < min_lon or min(a1[0], a2[0]) > max_lon:
            continue
        if max(a1[1], a2[1]) < min_lat or min(a1[1], a2[1]) > max_lat:
            continue
        for j in range(len(ring) - 1):
            b1 = (ring[j][0], ring[j][1])
            b2 = (ring[j + 1][0], ring[j + 1][1])
            if _segments_intersect(a1, a2, b1, b2):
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
    msg_type = (root.findtext("cap:msgType", default="", namespaces=CAP_NS) or "").strip().lower()
    status = (root.findtext("cap:status", default="", namespaces=CAP_NS) or "").strip().lower()
    if msg_type == "cancel" or status in ("cancel", "test", "draft"):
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
        return None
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


def _parse_overpass_elements(elements: List[Dict[str, Any]], lat: float, lon: float, kind: str) -> List[Dict[str, Any]]:
    seen = set()
    items: List[Dict[str, Any]] = []
    for el in elements:
        key = (el.get("type"), el.get("id"))
        if key in seen or key[1] is None:
            continue
        seen.add(key)
        el_lat = el.get("lat") if "lat" in el else (el.get("center") or {}).get("lat")
        el_lon = el.get("lon") if "lon" in el else (el.get("center") or {}).get("lon")
        if not (isinstance(el_lat, (int, float)) and isinstance(el_lon, (int, float))):
            continue
        tags = el.get("tags") or {}
        name = tags.get("name") or tags.get("name:en") or "Unnamed"
        dist = round(_haversine_m(lat, lon, float(el_lat), float(el_lon)), 1)
        if kind == "facility":
            amenity = tags.get("amenity")
            emergency = tags.get("emergency")
            if amenity == "hospital":
                category = "hospital"
            elif amenity == "clinic":
                category = "clinic"
            elif amenity == "police":
                category = "police"
            elif amenity == "fire_station":
                category = "fire_station"
            elif amenity in ("shelter", "social_facility") or emergency == "assembly_point":
                category = "shelter"
            else:
                continue
            items.append({
                "id": f"osm:{el['type']}:{el['id']}",
                "name": name,
                "category": category,
                "lat": float(el_lat),
                "lon": float(el_lon),
                "distance_m": dist,
                "address": ", ".join(filter(None, [tags.get("addr:street"), tags.get("addr:city")])) or None,
                "phone": tags.get("phone") or tags.get("contact:phone"),
                "source": "openstreetmap_overpass",
                "operational_status": "unverified_mapped_infrastructure",
                "availability": "unknown",
            })
        else:
            if tags.get("highway") == "bus_stop":
                category = "bus_stop"
            elif tags.get("amenity") == "bus_station":
                category = "bus_station"
            elif tags.get("railway") == "station":
                category = "railway_station"
            else:
                continue
            items.append({
                "id": f"osm:{el['type']}:{el['id']}",
                "name": name,
                "category": category,
                "lat": float(el_lat),
                "lon": float(el_lon),
                "distance_m": dist,
                "operator": tags.get("operator"),
                "source": "openstreetmap_overpass",
                "data_class": "static_infrastructure",
                "live_tracking": False,
                "availability": "unknown",
            })
    items.sort(key=lambda x: x["distance_m"])
    return items[:40]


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


async def _fetch_overpass_facilities(lat: float, lon: float, radius_m: int, category: str) -> Dict[str, Any]:
    key = (round(lat, 3), round(lon, 3), radius_m, category)
    cached = _FACILITY_CACHE.get(key)
    now = time.time()
    if cached and now - cached[0] < OVERPASS_TTL_SEC:
        data = dict(cached[1])
        data["freshness_sec"] = int(now - cached[0])
        data["cached"] = True
        return data
    if category == "all":
        clause = (
            f'nwr(around:{radius_m},{lat},{lon})["amenity"~"^(hospital|clinic|police|fire_station|shelter)$"];'
            f'nwr(around:{radius_m},{lat},{lon})["emergency"="assembly_point"];'
        )
    elif category == "shelter":
        clause = (
            f'nwr(around:{radius_m},{lat},{lon})["amenity"="shelter"];'
            f'nwr(around:{radius_m},{lat},{lon})["emergency"="assembly_point"];'
        )
    else:
        clause = f'nwr(around:{radius_m},{lat},{lon})["amenity"="{category}"];'
    query = f"[out:json][timeout:10];({clause});out center 60;"
    async with httpx.AsyncClient(timeout=10.0, trust_env=False, headers={"User-Agent": "RakshaPath-Phase2/1.0"}) as client:
        resp = await asyncio.wait_for(client.post(OVERPASS_URL, data={"data": query}), 12.0)
    resp.raise_for_status()
    items = _parse_overpass_elements(resp.json().get("elements") or [], lat, lon, "facility")
    result = {
        "available": True,
        "source": "openstreetmap_overpass",
        "attribution": "© OpenStreetMap contributors (ODbL)",
        "data_class": "unverified_mapped_infrastructure",
        "operational_availability_verified": False,
        "fetched_at": _iso_now(),
        "freshness_sec": 0,
        "cached": False,
        "radius_m": radius_m,
        "total": len(items),
        "facilities": items,
    }
    _FACILITY_CACHE[key] = (now, result)
    return result


async def _fetch_overpass_transport(lat: float, lon: float, radius_m: int) -> Dict[str, Any]:
    key = (round(lat, 3), round(lon, 3), radius_m)
    cached = _TRANSPORT_CACHE.get(key)
    now = time.time()
    if cached and now - cached[0] < OVERPASS_TTL_SEC:
        data = dict(cached[1])
        data["freshness_sec"] = int(now - cached[0])
        data["cached"] = True
        return data
    query = (
        f'[out:json][timeout:10];('
        f'node(around:{radius_m},{lat},{lon})["highway"="bus_stop"];'
        f'nwr(around:{radius_m},{lat},{lon})["amenity"="bus_station"];'
        f'nwr(around:{radius_m},{lat},{lon})["railway"="station"];'
        f');out center 60;'
    )
    async with httpx.AsyncClient(timeout=10.0, trust_env=False, headers={"User-Agent": "RakshaPath-Phase2/1.0"}) as client:
        resp = await asyncio.wait_for(client.post(OVERPASS_URL, data={"data": query}), 12.0)
    resp.raise_for_status()
    items = _parse_overpass_elements(resp.json().get("elements") or [], lat, lon, "transport")
    result = {
        "available": True,
        "source": "openstreetmap_overpass",
        "attribution": "© OpenStreetMap contributors (ODbL)",
        "data_class": "static_infrastructure",
        "live_tracking": False,
        "gtfs_realtime_status": "not_configured",
        "fetched_at": _iso_now(),
        "freshness_sec": 0,
        "cached": False,
        "radius_m": radius_m,
        "total": len(items),
        "stops": items,
    }
    _TRANSPORT_CACHE[key] = (now, result)
    return result


@router.get("/health")
async def live_providers_health():
    now = time.time()
    return {
        "checked_at": _iso_now(),
        "providers": {
            "open_meteo": {"configured": True, "cached_locations": len(_WEATHER_CACHE), "ttl_sec": WEATHER_TTL_SEC},
            "ndma_sachet": {
                "configured": True,
                "cached": "india" in _HAZARD_CACHE,
                "cache_age_sec": int(now - _HAZARD_CACHE["india"][0]) if "india" in _HAZARD_CACHE else None,
                "ttl_sec": HAZARD_TTL_SEC,
            },
            "openstreetmap_overpass": {
                "configured": True,
                "cached_facility_queries": len(_FACILITY_CACHE),
                "cached_transport_queries": len(_TRANSPORT_CACHE),
                "ttl_sec": OVERPASS_TTL_SEC,
            },
            "osrm_routing": {
                "configured": bool(os.getenv("RAKSHAPATH_OSRM_URL", "").startswith("https://")),
                "probe_configured": bool(os.getenv("RAKSHAPATH_OSRM_PROBE")),
            },
        },
    }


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


@router.get("/facilities")
async def get_live_facilities_endpoint(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    radius_m: int = Query(5000, ge=500, le=20000),
    category: str = Query("all"),
):
    if category not in FACILITY_CATEGORIES:
        raise HTTPException(422, f"Unsupported category '{category}'")
    try:
        return await _fetch_overpass_facilities(lat, lon, radius_m, category)
    except (httpx.HTTPError, TimeoutError, ValueError, KeyError, TypeError):
        raise HTTPException(503, "Live emergency facilities provider unavailable") from None


@router.get("/transport")
async def get_live_transport_endpoint(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    radius_m: int = Query(3000, ge=500, le=15000),
):
    try:
        return await _fetch_overpass_transport(lat, lon, radius_m)
    except (httpx.HTTPError, TimeoutError, ValueError, KeyError, TypeError):
        raise HTTPException(503, "Live transport infrastructure provider unavailable") from None


@router.post("/route-risk")
async def route_risk(journey: road_api.Journey):
    """Compare road routes against verified NDMA CAP polygons & midpoint weather.

    Never labels an unverified route as safe and never ranks unknown coverage as lower risk.
    """
    road_res = await road_api.road(journey)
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
        if hazard_coverage == "unavailable":
            risk_level = "unknown"
            explanation = "Hazard coverage unavailable; risk unknown. Road geometry only."
        elif hits:
            risk_level = "elevated"
            explanation = f"Intersects {len(hits)} verified NDMA SACHET alert polygon(s)."
        else:
            risk_level = "unknown"
            explanation = "No intersection with sampled NDMA SACHET polygons. Unverified local hazards may still exist."
        enriched.append({**r, "index": idx, "hazard_hits": hits, "risk_level": risk_level, "risk_explanation": explanation})

    fastest_idx = min(range(len(enriched)), key=lambda i: enriched[i]["duration_s"])
    lowest_known_risk_idx = (
        None
        if hazard_coverage == "unavailable"
        else min(range(len(enriched)), key=lambda i: (len(enriched[i]["hazard_hits"]), enriched[i]["duration_s"]))
    )
    return {
        "provider": road_res["provider"],
        "data_origin": road_res["data_origin"],
        "hazard_verified": False,
        "hazard_coverage": hazard_coverage,
        "weather_sampling_note": "Midpoint observation only; conditions may vary along route.",
        "fastest_index": fastest_idx,
        "lowest_known_risk_index": lowest_known_risk_idx,
        "weather": weather,
        "routes": enriched,
    }
