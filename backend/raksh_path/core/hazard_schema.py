"""
Standardized Hazard Provenance, Freshness, and Expiry Rules for RakshaPath.
Ensures every hazard carries full source metadata and expired official closures
never silently revert to 'safe' (GREEN); they become 'unknown' (GREY).
"""
from datetime import datetime, timezone, timedelta
from typing import Dict, Any, List, Optional

# Configurable freshness limits (seconds) per source_id / hazard_category
FRESHNESS_LIMITS_SECONDS: Dict[str, int] = {
    "open_meteo_weather": 1800,       # 30 min
    "open_meteo_flood": 3600,         # 60 min
    "imd_weather": 1800,              # 30 min
    "cwc_river": 3600,                # 60 min
    "ndma_sachet": 3600,              # 60 min
    "incois_coastal": 1800,           # 30 min
    "bro_mountain": 7200,             # 2 hours
    "gsi_landslide": 14400,           # 4 hours
    "gtfs_realtime": 300,             # 5 min
    "official_road_closure": 21600,   # 6 hours (requires explicit clearance on expiry)
    "citizen_report": 7200,           # 2 hours
    "field_verification": 14400,      # 4 hours
    "simulation": 3600,               # 1 hour
}

DEFAULT_FRESHNESS_LIMIT_SEC = 3600


def _parse_iso(ts: Optional[str]) -> Optional[datetime]:
    if not ts:
        return None
    try:
        s = str(ts).strip()
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        dt = datetime.fromisoformat(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        return None


def get_freshness_limit_sec(source_id: Optional[str], hazard_category: Optional[str] = None) -> int:
    if source_id and source_id in FRESHNESS_LIMITS_SECONDS:
        return FRESHNESS_LIMITS_SECONDS[source_id]
    if hazard_category and hazard_category in FRESHNESS_LIMITS_SECONDS:
        return FRESHNESS_LIMITS_SECONDS[hazard_category]
    return DEFAULT_FRESHNESS_LIMIT_SEC


def normalize_hazard_record(raw: Dict[str, Any], now: Optional[datetime] = None) -> Dict[str, Any]:
    """
    Normalizes any hazard/incident/warning into the canonical RakshaPath hazard schema
    and computes `freshness_status` and `risk_category`.
    """
    now_dt = now or datetime.now(timezone.utc)
    source_id = raw.get("source_id") or ("simulation" if raw.get("is_synthetic") else "citizen_report")
    hazard_category = raw.get("hazard_category") or raw.get("disaster_type") or raw.get("incident_type") or "general_hazard"
    is_synthetic = bool(raw.get("is_synthetic", False) or raw.get("data_origin") == "simulation")
    is_forecast = bool(raw.get("is_forecast", False))

    collected_at = raw.get("collected_at") or raw.get("created_at") or now_dt.isoformat()
    observed_at = raw.get("observed_at") or raw.get("source_timestamp") or collected_at
    effective_at = raw.get("effective_at") or observed_at

    limit_sec = get_freshness_limit_sec(source_id, hazard_category)
    obs_dt = _parse_iso(observed_at) or _parse_iso(collected_at)

    expires_at = raw.get("expires_at")
    exp_dt = _parse_iso(expires_at)
    if exp_dt is None and obs_dt is not None:
        exp_dt = obs_dt + timedelta(seconds=limit_sec)
        expires_at = exp_dt.isoformat()

    freshness_status = "unknown"
    if obs_dt is not None:
        age_sec = (now_dt - obs_dt).total_seconds()
        if exp_dt is not None and now_dt > exp_dt:
            freshness_status = "expired"
        elif age_sec > limit_sec * 0.75:
            freshness_status = "stale"
        else:
            freshness_status = "fresh"

    verification_status = raw.get("verification_status") or raw.get("status") or "unverified"
    is_official_closure = bool(
        raw.get("is_official_closure")
        or str(hazard_category).lower() in ("road_closed", "official_closure", "bridge_collapse")
        and str(raw.get("source_type", "")).lower() in ("government", "official", "authority")
    )

    risk_category = str(raw.get("risk_category") or "").upper()
    if not risk_category:
        sev = int(raw.get("severity") or 1)
        if is_official_closure or sev >= 4:
            risk_category = "RED"
        elif sev == 3 or str(verification_status).lower() in ("community_confirmed", "reported", "developing"):
            risk_category = "ORANGE"
        elif sev in (1, 2) or is_forecast:
            risk_category = "YELLOW"
        else:
            risk_category = "GREY"

    # Rule: Never treat an expired official road closure as reopened/GREEN; mark GREY (unknown/requires clearance)
    if freshness_status == "expired":
        if is_official_closure or risk_category == "RED":
            risk_category = "GREY"
            verification_status = "expired_requires_clearance"
        elif risk_category == "GREEN":
            risk_category = "GREY"

    return {
        "hazard_id": raw.get("hazard_id") or raw.get("id") or raw.get("alert_id") or f"HAZ-{abs(hash(str(raw))) % 100000}",
        "source_id": source_id,
        "source_name": raw.get("source_name") or source_id.replace("_", " ").title(),
        "source_type": raw.get("source_type") or ("simulation" if is_synthetic else "community"),
        "observed_at": observed_at,
        "collected_at": collected_at,
        "effective_at": effective_at,
        "expires_at": expires_at,
        "latitude": raw.get("latitude") if raw.get("latitude") is not None else raw.get("lat"),
        "longitude": raw.get("longitude") if raw.get("longitude") is not None else raw.get("lon"),
        "affected_geometry": raw.get("affected_geometry"),
        "hazard_category": hazard_category,
        "risk_category": risk_category,
        "verification_status": verification_status,
        "data_quality": raw.get("data_quality") or ("synthetic" if is_synthetic else "standard"),
        "is_synthetic": is_synthetic,
        "is_forecast": is_forecast,
        "freshness_status": freshness_status,
        "affected_vehicle_types": raw.get("affected_vehicle_types") or ["all"],
        "confidence_information": raw.get("confidence_information") or {
            "source_verified": not is_synthetic and str(raw.get("source_type", "")).lower() in ("government", "official", "external_api"),
            "freshness_limit_sec": limit_sec,
        },
        "title": raw.get("title") or raw.get("description") or str(hazard_category).replace("_", " ").title(),
        "affected_road": raw.get("affected_road") or raw.get("road_name") or "Local corridor",
        "recommended_action": raw.get("recommended_action") or (
            "Avoid road; seek verified alternative route." if risk_category == "RED"
            else "Proceed with caution; verify local conditions." if risk_category in ("ORANGE", "YELLOW")
            else "Road status unverified; exercise caution."
        ),
    }
