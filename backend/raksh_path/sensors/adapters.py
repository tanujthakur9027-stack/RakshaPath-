"""
External Environmental & Disaster Data Adapters (Module 1).
Integrates genuine Open-Meteo APIs and honest, credential-aware adapters for
IMD, CWC, NDMA/Sachet, Sentinel-1, ISRO/Bhuvan, and Google Flood Hub.
Never pretends a source is connected when credentials or endpoints are absent/unreachable.
"""
import os
import logging
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional

import httpx

from raksh_path.sensors.base import DataSourceAdapter, AdapterFetchResult
from raksh_path.db.database import save_sensor_observation

logger = logging.getLogger("raksh_path.sensors.adapters")


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class OpenMeteoWeatherAdapter(DataSourceAdapter):
    source_id = "open_meteo_weather"
    source_name = "Open-Meteo Weather & Precipitation Forecast"
    category = "weather"
    poll_interval_sec = 600
    requires_credentials = False

    async def fetch(self, region_id: str, lat: float, lon: float) -> AdapterFetchResult:
        url = (
            f"https://api.open-meteo.com/v1/forecast"
            f"?latitude={lat}&longitude={lon}"
            f"&current=precipitation,rain,weather_code,wind_speed_10m"
            f"&hourly=precipitation,rain&forecast_days=1&timezone=UTC"
        )
        synced_at = _now_iso()
        try:
            async with httpx.AsyncClient(timeout=4.5) as client:
                resp = await client.get(url)
                resp.raise_for_status()
                data = resp.json()

            current = data.get("current", {})
            hourly = data.get("hourly", {})
            src_ts = current.get("time") or synced_at
            rain_now = float(current.get("rain", current.get("precipitation", 0.0)) or 0.0)
            hourly_precip = hourly.get("precipitation", [])[:6]

            obs = {
                "sensor_id": f"EXT-OMW-{region_id.upper()}",
                "source_id": self.source_id,
                "region_id": region_id,
                "rainfall_mm_h": rain_now,
                "source_timestamp": str(src_ts),
                "synced_at": synced_at,
                "quality_flag": "ok",
                "is_synthetic": False,
                "raw": {
                    "wind_speed_10m_kph": current.get("wind_speed_10m"),
                    "weather_code": current.get("weather_code"),
                    "next_6h_precip_mm": hourly_precip,
                },
            }
            save_sensor_observation(obs)
            res = AdapterFetchResult(
                source_id=self.source_id,
                source_name=self.source_name,
                category=self.category,
                status="connected",
                source_timestamp=str(src_ts),
                last_sync_at=synced_at,
                observations=[obs],
                is_live_verified=True,
            )
        except Exception as exc:
            logger.warning("Open-Meteo Weather fetch unavailable for %s: %s", region_id, exc)
            res = AdapterFetchResult(
                source_id=self.source_id,
                source_name=self.source_name,
                category=self.category,
                status="unavailable",
                last_sync_at=synced_at,
                error=str(exc),
                is_live_verified=False,
            )
        self.last_result = res
        return res


class OpenMeteoFloodAdapter(DataSourceAdapter):
    source_id = "open_meteo_flood"
    source_name = "Open-Meteo GloFAS River Discharge Forecast"
    category = "river_gauge"
    poll_interval_sec = 1800
    requires_credentials = False

    async def fetch(self, region_id: str, lat: float, lon: float) -> AdapterFetchResult:
        url = (
            f"https://flood-api.open-meteo.com/v1/flood"
            f"?latitude={lat}&longitude={lon}"
            f"&daily=river_discharge,river_discharge_mean&forecast_days=3"
        )
        synced_at = _now_iso()
        try:
            async with httpx.AsyncClient(timeout=4.5) as client:
                resp = await client.get(url)
                resp.raise_for_status()
                data = resp.json()

            daily = data.get("daily", {})
            times = daily.get("time", [])
            discharges = daily.get("river_discharge", [])
            src_ts = times[0] if times else synced_at
            discharge_val = float(discharges[0]) if discharges and discharges[0] is not None else None

            obs = {
                "sensor_id": f"EXT-OMF-{region_id.upper()}",
                "source_id": self.source_id,
                "region_id": region_id,
                "discharge_cumecs": discharge_val,
                "source_timestamp": str(src_ts),
                "synced_at": synced_at,
                "quality_flag": "ok" if discharge_val is not None else "delayed",
                "is_synthetic": False,
                "raw": {"daily": daily},
            }
            save_sensor_observation(obs)
            res = AdapterFetchResult(
                source_id=self.source_id,
                source_name=self.source_name,
                category=self.category,
                status="connected" if discharge_val is not None else "degraded",
                source_timestamp=str(src_ts),
                last_sync_at=synced_at,
                observations=[obs],
                is_live_verified=discharge_val is not None,
            )
        except Exception as exc:
            logger.warning("Open-Meteo Flood fetch unavailable for %s: %s", region_id, exc)
            res = AdapterFetchResult(
                source_id=self.source_id,
                source_name=self.source_name,
                category=self.category,
                status="unavailable",
                last_sync_at=synced_at,
                error=str(exc),
                is_live_verified=False,
            )
        self.last_result = res
        return res


class ConfiguredOfficialAdapter(DataSourceAdapter):
    """
    Generic credential-gated adapter for official national/satellite feeds
    (IMD, CWC, NDMA/Sachet, Sentinel-1, ISRO/Bhuvan, Google Flood Hub).
    Honestly reports `not_configured` when official endpoint/token env vars are absent.
    """

    def __init__(
        self,
        source_id: str,
        source_name: str,
        category: str,
        endpoint_env: str,
        token_env: Optional[str] = None,
        poll_interval_sec: int = 900,
    ):
        self.source_id = source_id
        self.source_name = source_name
        self.category = category
        self.endpoint_env = endpoint_env
        self.token_env = token_env
        self.poll_interval_sec = poll_interval_sec
        self.requires_credentials = True
        super().__init__()

    async def fetch(self, region_id: str, lat: float, lon: float) -> AdapterFetchResult:
        synced_at = _now_iso()
        endpoint = os.environ.get(self.endpoint_env, "").strip()
        token = os.environ.get(self.token_env, "").strip() if self.token_env else ""

        if not endpoint or (self.token_env and not token):
            missing = [v for v, val in [(self.endpoint_env, endpoint), (self.token_env, token)] if v and not val]
            res = AdapterFetchResult(
                source_id=self.source_id,
                source_name=self.source_name,
                category=self.category,
                status="not_configured",
                last_sync_at=synced_at,
                requires_credentials=True,
                is_live_verified=False,
                error=f"Official feed not configured. Missing env var(s): {', '.join(missing)}",
            )
            self.last_result = res
            return res

        headers = {"Authorization": f"Bearer {token}"} if token else {}
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.get(
                    endpoint,
                    params={"region_id": region_id, "lat": lat, "lon": lon},
                    headers=headers,
                )
                resp.raise_for_status()
                payload = resp.json()

            src_ts = str(payload.get("timestamp") or synced_at)
            obs = {
                "sensor_id": f"EXT-{self.source_id.upper()}-{region_id.upper()}",
                "source_id": self.source_id,
                "region_id": region_id,
                "water_level_m": payload.get("water_level_m"),
                "discharge_cumecs": payload.get("discharge_cumecs"),
                "rainfall_mm_h": payload.get("rainfall_mm_h"),
                "source_timestamp": src_ts,
                "synced_at": synced_at,
                "quality_flag": "ok",
                "is_synthetic": False,
                "raw": payload,
            }
            save_sensor_observation(obs)
            res = AdapterFetchResult(
                source_id=self.source_id,
                source_name=self.source_name,
                category=self.category,
                status="connected",
                source_timestamp=src_ts,
                last_sync_at=synced_at,
                observations=[obs],
                requires_credentials=True,
                is_live_verified=True,
            )
        except Exception as exc:
            res = AdapterFetchResult(
                source_id=self.source_id,
                source_name=self.source_name,
                category=self.category,
                status="unavailable",
                last_sync_at=synced_at,
                requires_credentials=True,
                is_live_verified=False,
                error=f"Official endpoint unreachable: {exc}",
            )
        self.last_result = res
        return res


class AdapterRegistry:
    def __init__(self):
        self.adapters: Dict[str, DataSourceAdapter] = {}
        self._register_defaults()

    def _register_defaults(self) -> None:
        self.register(OpenMeteoWeatherAdapter())
        self.register(OpenMeteoFloodAdapter())
        self.register(ConfiguredOfficialAdapter(
            source_id="imd_radar",
            source_name="IMD Rainfall Observations & Doppler Radar",
            category="weather",
            endpoint_env="IMD_API_URL",
            token_env="IMD_API_KEY",
            poll_interval_sec=600,
        ))
        self.register(ConfiguredOfficialAdapter(
            source_id="cwc_gauge",
            source_name="CWC River Gauge & Discharge Telemetry",
            category="river_gauge",
            endpoint_env="CWC_API_URL",
            token_env="CWC_API_KEY",
            poll_interval_sec=900,
        ))
        self.register(ConfiguredOfficialAdapter(
            source_id="ndma_sachet",
            source_name="NDMA / Sachet Common Alerting Protocol (CAP)",
            category="warning",
            endpoint_env="NDMA_SACHET_FEED_URL",
            token_env=None,
            poll_interval_sec=300,
        ))
        self.register(ConfiguredOfficialAdapter(
            source_id="sentinel1_flood",
            source_name="Copernicus Sentinel-1 SAR Flood Extent",
            category="satellite",
            endpoint_env="SENTINEL1_API_URL",
            token_env="SENTINEL_HUB_TOKEN",
            poll_interval_sec=3600,
        ))
        self.register(ConfiguredOfficialAdapter(
            source_id="isro_bhuvan",
            source_name="ISRO / NRSC Bhuvan Geospatial Flood Layer",
            category="satellite",
            endpoint_env="BHUVAN_API_URL",
            token_env="BHUVAN_API_TOKEN",
            poll_interval_sec=3600,
        ))
        self.register(ConfiguredOfficialAdapter(
            source_id="google_flood_hub",
            source_name="Google Flood Hub River Forecast API",
            category="flood_hub",
            endpoint_env="GOOGLE_FLOOD_HUB_URL",
            token_env="GOOGLE_FLOOD_HUB_KEY",
            poll_interval_sec=1800,
        ))
        self.register(ConfiguredOfficialAdapter(
            source_id="incois_coastal",
            source_name="INCOIS Tsunami, High-Wave & Storm Surge Advisories",
            category="coastal",
            endpoint_env="INCOIS_API_URL",
            token_env="INCOIS_API_KEY",
            poll_interval_sec=900,
        ))
        self.register(ConfiguredOfficialAdapter(
            source_id="bro_mountain",
            source_name="BRO / State PWD Mountain Pass & Road Closure Advisories",
            category="mountain_roads",
            endpoint_env="BRO_ADVISORY_URL",
            token_env="BRO_API_KEY",
            poll_interval_sec=1800,
        ))
        self.register(ConfiguredOfficialAdapter(
            source_id="gsi_landslide",
            source_name="GSI Landslide Susceptibility & Early Warning Feed",
            category="landslide",
            endpoint_env="GSI_LANDSLIDE_URL",
            token_env="GSI_API_KEY",
            poll_interval_sec=3600,
        ))
        self.register(ConfiguredOfficialAdapter(
            source_id="gtfs_realtime",
            source_name="State Transport GTFS-Realtime Transit Feed",
            category="transit",
            endpoint_env="GTFS_RT_FEED_URL",
            token_env="GTFS_RT_API_KEY",
            poll_interval_sec=300,
        ))

    def register(self, adapter: DataSourceAdapter) -> None:
        self.adapters[adapter.source_id] = adapter

    async def sync_region(self, region_id: str, lat: float, lon: float) -> List[Dict[str, Any]]:
        results = []
        for adapter in self.adapters.values():
            res = await adapter.fetch(region_id, lat, lon)
            results.append(res.to_dict())
        return results

    def list_health(self) -> List[Dict[str, Any]]:
        return [a.get_health() for a in self.adapters.values()]


adapter_registry = AdapterRegistry()
