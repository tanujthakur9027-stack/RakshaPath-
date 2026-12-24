"""
Phase 7: Report Reliability & 10-Stage Lifecycle, Hospital Capacity Management,
and 8-State Ambulance Dispatch Coordination.
"""
import math
import uuid
from datetime import datetime, timezone, timedelta
from typing import Dict, Any, List, Optional

REPORT_LIFECYCLE_STATES = (
    "submitted",
    "under_verification",
    "community_confirmed",
    "field_verified",
    "authority_verified",
    "assigned_to_department",
    "action_in_progress",
    "resolved",
    "reopened",
    "rejected",
)

AMBULANCE_STATUSES = ("Available", "Assigned", "En route", "At scene", "Transporting", "Unavailable")
DISPATCH_COORDINATION_STATES = (
    "Request Created",
    "Sent",
    "Acknowledged",
    "Responder Assigned",
    "En Route",
    "Arrived",
    "Completed",
    "Failed",
)

_REPORT_LIFECYCLE: Dict[str, Dict[str, Any]] = {}
_HOSPITAL_CAPACITIES: Dict[str, Dict[str, Any]] = {}
_AMBULANCE_UNITS: Dict[str, Dict[str, Any]] = {}
_DISPATCH_REQUESTS: Dict[str, Dict[str, Any]] = {}


def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def evaluate_report_reliability(
    report: Dict[str, Any],
    existing_reports: Optional[List[Dict[str, Any]]] = None,
    weather_rain_mm: Optional[float] = None,
) -> Dict[str, Any]:
    """
    AI-assisted reliability scoring. Never auto-rejects genuine emergencies
    solely due to low confidence or missing photo.
    """
    lat = report.get("lat")
    lon = report.get("lon")
    gps_valid = lat is not None and lon is not None and -90 <= float(lat) <= 90 and -180 <= float(lon) <= 180
    duplicates = 0
    corroborations = 0
    for ex in (existing_reports or []):
        if ex.get("lat") is None or ex.get("lon") is None or not gps_valid:
            continue
        dist = _haversine_m(float(lat), float(lon), float(ex["lat"]), float(ex["lon"]))
        if dist <= 150.0:
            if ex.get("reporter_id") == report.get("reporter_id"):
                duplicates += 1
            else:
                corroborations += 1

    weather_match = True
    if report.get("hazard_type") in ("waterlogging", "flooded_road") and weather_rain_mm is not None:
        weather_match = weather_rain_mm > 0.5

    score = 0.50
    if gps_valid:
        score += 0.15
    if corroborations > 0:
        score += min(0.25, corroborations * 0.12)
    if weather_match:
        score += 0.10
    if duplicates > 0:
        score -= 0.20

    score = round(max(0.05, min(0.99, score)), 2)
    return {
        "reliability_score": score,
        "gps_valid": gps_valid,
        "duplicate_count": duplicates,
        "corroborating_reports": corroborations,
        "weather_consistent": weather_match,
        "auto_rejected": False,  # Never auto-reject emergencies without human/field review
        "recommended_next_state": "community_confirmed" if corroborations >= 2 else "under_verification",
    }


def transition_report_lifecycle(report_id: str, new_state: str, actor_id: str, note: Optional[str] = None) -> Dict[str, Any]:
    if new_state not in REPORT_LIFECYCLE_STATES:
        raise ValueError(f"Invalid lifecycle state '{new_state}'")
    rec = _REPORT_LIFECYCLE.setdefault(report_id, {"report_id": report_id, "history": []})
    rec["status"] = new_state
    rec["updated_at"] = datetime.now(timezone.utc).isoformat()
    rec["history"].append({
        "state": new_state,
        "actor_id": actor_id,
        "note": note,
        "at": rec["updated_at"],
    })
    return rec


def update_hospital_capacity(facility_id: str, payload: Dict[str, Any], actor_id: str) -> Dict[str, Any]:
    now = datetime.now(timezone.utc)
    rec = {
        "facility_id": facility_id,
        "hospital_name": payload.get("hospital_name") or facility_id,
        "beds_general_avail": payload.get("beds_general_avail"),
        "beds_icu_avail": payload.get("beds_icu_avail"),
        "beds_trauma_avail": payload.get("beds_trauma_avail"),
        "ed_status": payload.get("ed_status") or "operational",
        "ambulance_available": payload.get("ambulance_available"),
        "bed_availability_verified": True,
        "last_verified_at": now.isoformat(),
        "expires_at": (now + timedelta(hours=6)).isoformat(),
        "updated_by": actor_id,
    }
    _HOSPITAL_CAPACITIES[facility_id] = rec
    return rec


def get_hospital_capacity(facility_id: str) -> Dict[str, Any]:
    rec = _HOSPITAL_CAPACITIES.get(facility_id)
    if not rec:
        return {
            "facility_id": facility_id,
            "bed_availability_verified": False,
            "availability_status": "Availability not verified — call hospital to confirm.",
        }
    exp = datetime.fromisoformat(rec["expires_at"])
    if datetime.now(timezone.utc) > exp:
        return {
            **rec,
            "bed_availability_verified": False,
            "availability_status": "Availability expired — call hospital to confirm.",
        }
    return {**rec, "availability_status": "Verified capacity"}


def update_dispatch_coordination_state(request_id: str, state: str, actor_id: str) -> Dict[str, Any]:
    if state not in DISPATCH_COORDINATION_STATES:
        raise ValueError(f"Invalid dispatch state '{state}'")
    rec = _DISPATCH_REQUESTS.setdefault(request_id, {"request_id": request_id, "history": []})
    rec["state"] = state
    rec["updated_at"] = datetime.now(timezone.utc).isoformat()
    rec["acknowledged"] = state in ("Acknowledged", "Responder Assigned", "En Route", "Arrived", "Completed")
    rec["history"].append({"state": state, "actor_id": actor_id, "at": rec["updated_at"]})
    return rec
