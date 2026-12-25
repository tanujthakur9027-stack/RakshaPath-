"""OSRM driving directions only. No hazard or passability inference."""
import asyncio
import math
import os
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from raksh_path.core.security import get_current_user

router = APIRouter(prefix="/routing", dependencies=[Depends(get_current_user)])


class Point(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", allow_inf_nan=False)
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class Journey(BaseModel):
    model_config = ConfigDict(extra="forbid")
    start: Point
    end: Point


def metres(a, b):
    dy = math.radians(a.lat - b.lat)
    dx = math.radians(a.lon - b.lon)
    factor = math.cos(math.radians(a.lat)) * math.cos(math.radians(b.lat))
    h = math.sin(dy / 2)**2 + factor * math.sin(dx / 2)**2
    return 12742000 * math.asin(math.sqrt(min(1, h)))


def validated(route, journey):
    geometry = route["geometry"]
    coords = geometry["coordinates"]
    if geometry["type"] != "LineString" or not isinstance(coords, list) or not 2 <= len(coords) <= 100000:
        raise ValueError
    points = [Point(lon=x, lat=y) for x, y in coords]
    if metres(points[0], journey.start) > 500 or metres(points[-1], journey.end) > 500:
        raise ValueError
    length = sum(metres(a, b) for a, b in zip(points, points[1:]))
    distance, duration = route["distance"], route["duration"]
    for value in (distance, duration):
        if type(value) not in (float, int) or not math.isfinite(value) or value <= 0:
            raise ValueError
    if not 0 < length or not .75 * length <= distance <= 1.25 * length or distance / duration > 100:
        raise ValueError
    return {"distance_m": distance, "duration_s": duration,
            "geometry": {"type": "LineString", "coordinates": coords}}


@router.post("/road")
async def road(journey: Journey):
    a, b = journey.start, journey.end
    if a == b:
        raise HTTPException(422, "Distinct endpoints required")
    try:
        base = os.getenv("RAKSHAPATH_OSRM_URL", "").rstrip("/")
        url = urlsplit(base)
        if url.scheme != "https" or not url.hostname or url.username or url.query or url.fragment:
            raise ValueError
        key = os.getenv("RAKSHAPATH_OSRM_BEARER")
        headers = {"Authorization": f"Bearer {key}"} if key else {}
        path = f"{base}/route/v1/driving/{a.lon},{a.lat};{b.lon},{b.lat}"
        async with httpx.AsyncClient(timeout=5, trust_env=False) as client:
            response = await asyncio.wait_for(client.get(path, headers=headers, params={
                "alternatives": "true", "overview": "full", "geometries": "geojson",
            }), 8)
        response.raise_for_status()
        data = response.json()
        if data["code"] != "Ok" or not data["routes"]:
            raise ValueError
        routes = [validated(r, journey) for r in data["routes"][:3]]
    except (httpx.HTTPError, httpx.InvalidURL, TimeoutError, ValueError, KeyError, TypeError, OverflowError):
        raise HTTPException(503, "Road provider unavailable or invalid response") from None
    return {"provider": "osrm", "hazard_verified": False, "profile": "driving",
            "data_origin": "road_provider", "routes": routes}


@router.get("/health")
async def health():
    # Operator-configured canary must be inside the provider's coverage.
    try:
        probe = Journey.model_validate_json(os.getenv("RAKSHAPATH_OSRM_PROBE", ""))
    except ValueError:
        raise HTTPException(503, "Road probe not configured") from None
    await road(probe)
    return {"provider": "osrm", "available": True, "hazard_verified": False}
