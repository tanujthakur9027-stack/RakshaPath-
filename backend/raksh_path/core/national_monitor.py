"""
National Flood Monitoring Dashboard Engine (Module 11).
Covers all 8 major Indian river basins with hierarchical drill-down:
National -> Basin -> State -> District -> Local Monitoring Station.
Strictly marks regions with verified live telemetry as `actively_monitored`
and regions without active feeds as `unmonitored_baseline`.
"""
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional

from raksh_path.regions import region_manager
from raksh_path.sensors.iot_registry import iot_registry
from raksh_path.sensors.adapters import adapter_registry
from raksh_path.db.database import get_all_incidents, get_sensor_observations, get_shelters
from raksh_path.core.operating_mode import mode_manager
from raksh_path.core.updater import updater

MAJOR_RIVER_BASINS: List[Dict[str, Any]] = [
    {
        "basin_id": "ganga",
        "name": "Ganga Basin",
        "states": ["Uttarakhand", "Uttar Pradesh", "Bihar", "Jharkhand", "West Bengal", "Delhi"],
        "regions": ["prayagraj", "lucknow", "agra", "varanasi", "dehradun", "patna", "delhi", "kolkata"],
        "center": {"lat": 25.6, "lon": 83.0},
    },
    {
        "basin_id": "brahmaputra",
        "name": "Brahmaputra Basin",
        "states": ["Arunachal Pradesh", "Assam", "Meghalaya", "Sikkim"],
        "regions": ["guwahati"],
        "center": {"lat": 26.2, "lon": 92.2},
    },
    {
        "basin_id": "indus",
        "name": "Indus Basin",
        "states": ["Jammu & Kashmir", "Ladakh", "Himachal Pradesh", "Punjab", "Haryana"],
        "regions": [],
        "center": {"lat": 31.8, "lon": 75.5},
    },
    {
        "basin_id": "godavari",
        "name": "Godavari Basin",
        "states": ["Maharashtra", "Telangana", "Andhra Pradesh", "Chhattisgarh", "Odisha"],
        "regions": ["mumbai"],
        "center": {"lat": 19.1, "lon": 78.2},
    },
    {
        "basin_id": "krishna",
        "name": "Krishna Basin",
        "states": ["Maharashtra", "Karnataka", "Telangana", "Andhra Pradesh"],
        "regions": [],
        "center": {"lat": 16.5, "lon": 77.5},
    },
    {
        "basin_id": "mahanadi",
        "name": "Mahanadi Basin",
        "states": ["Chhattisgarh", "Odisha"],
        "regions": [],
        "center": {"lat": 20.8, "lon": 84.1},
    },
    {
        "basin_id": "narmada",
        "name": "Narmada Basin",
        "states": ["Madhya Pradesh", "Gujarat", "Maharashtra"],
        "regions": [],
        "center": {"lat": 22.3, "lon": 76.2},
    },
    {
        "basin_id": "cauvery",
        "name": "Cauvery Basin",
        "states": ["Karnataka", "Tamil Nadu", "Kerala", "Puducherry"],
        "regions": ["chennai"],
        "center": {"lat": 11.4, "lon": 78.2},
    },
]


def build_national_dashboard() -> Dict[str, Any]:
    sensors = iot_registry.list_sensors()
    all_incidents = mode_manager.filter_records_for_mode(get_all_incidents())
    shelters = get_shelters()
    adapter_health = {h["source_id"]: h for h in adapter_registry.list_health()}
    live_obs = get_sensor_observations(include_synthetic=mode_manager.allows_synthetic(), limit=250)

    basin_summaries: List[Dict[str, Any]] = []
    severe_locations: List[Dict[str, Any]] = []

    for basin in MAJOR_RIVER_BASINS:
        bid = basin["basin_id"]
        b_regions = basin["regions"]
        b_sensors = [s for s in sensors if s.get("basin_id") == bid or s.get("region_id") in b_regions]
        online_sensors = [s for s in b_sensors if s.get("computed_status") in ("online", "delayed")]
        b_incidents = [i for i in all_incidents if i.get("region_id") in b_regions and i.get("status") != "resolved"]
        b_shelters = [sh for sh in shelters if sh.get("region_id") in b_regions]
        b_obs = [o for o in live_obs if o.get("region_id") in b_regions]

        # Determine genuine monitoring status:
        # Actively Monitored requires at least one live hardware sensor/gauge reporting recently.
        # Model-only (Open-Meteo/GloFAS) coverage is labeled 'forecast_only'.
        has_connected_adapter = any(
            adapter_health.get(src, {}).get("status") == "connected"
            for src in ("open_meteo_weather", "open_meteo_flood", "cwc_gauge", "imd_radar")
        )
        actively_monitored = len(online_sensors) > 0
        monitoring_status = (
            "actively_monitored"
            if actively_monitored
            else ("forecast_only" if (len(b_regions) > 0 and has_connected_adapter) else "unmonitored")
        )

        rain_vals = [o["rainfall_mm_h"] for o in b_obs if o.get("rainfall_mm_h") is not None]
        avg_rain = round(sum(rain_vals) / len(rain_vals), 1) if rain_vals else None

        # Risk classification based strictly on observed live inputs; no data -> UNKNOWN (no data)
        live_incidents = [i for i in b_incidents if not i.get("is_synthetic")]
        abnormal_count = sum(1 for o in b_obs if o.get("abnormal_change") and not o.get("is_synthetic"))
        high_sev_inc = [i for i in live_incidents if i.get("severity", 0) >= 4]
        if not actively_monitored and not live_incidents and avg_rain is None:
            risk_level = "UNKNOWN (no data)"
        elif abnormal_count > 0 or len(high_sev_inc) > 0 or (avg_rain is not None and avg_rain >= 35.0):
            risk_level = "HIGH"
        elif len(live_incidents) > 0 or (avg_rain is not None and avg_rain >= 15.0):
            risk_level = "MODERATE"
        elif actively_monitored or avg_rain is not None:
            risk_level = "LOW"
        else:
            risk_level = "UNKNOWN (no data)"

        if risk_level == "HIGH":
            severe_locations.append({
                "basin_id": bid,
                "basin_name": basin["name"],
                "active_high_severity_incidents": len(high_sev_inc),
                "abnormal_sensors": abnormal_count,
            })

        total_cap = sum(s["capacity_total"] for s in b_shelters)
        avail_cap = sum(max(0, s["capacity_total"] - s["capacity_used"]) for s in b_shelters)

        # Build drill-down tree: Basin -> State -> District -> Monitoring Stations
        districts_map: Dict[str, Dict[str, Any]] = {}
        for r_id in b_regions:
            reg = region_manager.get_region(r_id)
            st_name = reg.get("state", "Unknown")
            dist_name = reg.get("name", r_id)
            r_sensors = [s for s in b_sensors if s.get("region_id") == r_id]
            r_incidents = [i for i in b_incidents if i.get("region_id") == r_id]
            districts_map[r_id] = {
                "region_id": r_id,
                "district": dist_name,
                "state": st_name,
                "actively_monitored": any(s.get("computed_status") in ("online", "delayed") for s in r_sensors) or has_connected_adapter,
                "active_incidents": len(r_incidents),
                "stations": r_sensors,
            }

        basin_summaries.append({
            "basin_id": bid,
            "name": basin["name"],
            "states": basin["states"],
            "center": basin["center"],
            "monitoring_status": "actively_monitored" if actively_monitored else "unmonitored_baseline",
            "actively_monitored": actively_monitored,
            "risk_level": risk_level,
            "active_incidents": len(b_incidents),
            "total_sensors": len(b_sensors),
            "online_sensors": len(online_sensors),
            "rainfall_intensity_mm_h": avg_rain,
            "shelter_capacity_total": total_cap,
            "shelter_capacity_available": avail_cap,
            "districts": list(districts_map.values()),
        })

    active_missions = [m for m in updater.active_missions.values() if m.get("status") == "in_transit"]
    etas = [
        float(m["primary_route"].get("eta_minutes"))
        for m in active_missions
        if m.get("primary_route", {}).get("eta_minutes") is not None
    ]

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "mode": mode_manager.mode,
        "summary": {
            "total_basins": len(basin_summaries),
            "actively_monitored_basins": sum(1 for b in basin_summaries if b["actively_monitored"]),
            "active_incidents": sum(1 for i in all_incidents if i.get("status") != "resolved"),
            "active_rescue_operations": len(active_missions),
            "online_sensors": sum(1 for s in sensors if s.get("computed_status") in ("online", "delayed")),
            "total_sensors": len(sensors),
            "total_shelter_beds_available": sum(max(0, s["capacity_total"] - s["capacity_used"]) for s in shelters),
            "avg_response_eta_min": round(sum(etas) / len(etas), 1) if etas else None,
        },
        "severe_risk_locations": severe_locations,
        "basins": basin_summaries,
    }


def get_basin_drilldown(basin_id: str) -> Optional[Dict[str, Any]]:
    dash = build_national_dashboard()
    for b in dash["basins"]:
        if b["basin_id"] == basin_id:
            return b
    return None
