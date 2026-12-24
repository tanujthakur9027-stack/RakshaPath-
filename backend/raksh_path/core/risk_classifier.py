"""
5-Colour Geographical Risk Classification Engine for RakshaPath.
RED    - High Risk / Confirmed Road Closure
ORANGE - Warning / Reported Hazard
YELLOW - Caution / Elevated Risk
GREEN  - No active hazard reported in recent available data (never guaranteed safe)
GREY   - Unknown / Insufficient Data
"""
from typing import Dict, Any, List, Optional
from raksh_path.core.hazard_schema import normalize_hazard_record

RISK_LEGEND: List[Dict[str, str]] = [
    {
        "category": "RED",
        "color": "#DC2626",
        "pattern": "solid-cross",
        "icon": "octagon-x",
        "label": "High Risk / Confirmed Closure",
        "description": "Officially closed road, verified bridge collapse, confirmed landslide, or severe flooding.",
    },
    {
        "category": "ORANGE",
        "color": "#EA580C",
        "pattern": "dashed-hazard",
        "icon": "alert-triangle",
        "label": "Warning / Reported Hazard",
        "description": "Reported waterlogging, road damage, fallen tree, or developing flooding.",
    },
    {
        "category": "YELLOW",
        "color": "#CA8A04",
        "pattern": "dotted-caution",
        "icon": "cloud-rain",
        "label": "Caution / Elevated Risk",
        "description": "Heavy rainfall forecast, landslide/flood susceptibility, or construction advisory.",
    },
    {
        "category": "GREEN",
        "color": "#16A34A",
        "pattern": "solid-check",
        "icon": "check-circle",
        "label": "No Active Hazard Reported",
        "description": "No active hazard reported in recent available data (not a guarantee of safety).",
    },
    {
        "category": "GREY",
        "color": "#6B7280",
        "pattern": "striped-unknown",
        "icon": "help-circle",
        "label": "Unknown / Insufficient Data",
        "description": "No recent observations, offline sensor, expired closure, or missing coverage.",
    },
]


def classify_segment_risk(
    segment: Dict[str, Any],
    has_recent_coverage: bool = True,
    weather_caution: bool = False,
) -> Dict[str, Any]:
    """
    Classifies a road segment into RED, ORANGE, YELLOW, GREEN, or GREY.
    Never returns GREEN without recent data coverage.
    """
    if not has_recent_coverage or segment.get("coverage_unknown"):
        return {
            "risk_category": "GREY",
            "label": "Unknown / Insufficient Data",
            "reason": "Missing recent observations or provider coverage.",
        }

    is_blocked = bool(segment.get("is_blocked") or segment.get("official_closure"))
    depth_m = float(segment.get("water_depth_m") or 0.0)
    pass_prob = float(segment.get("passability_prob") if segment.get("passability_prob") is not None else 1.0)
    reported = bool(segment.get("community_reported") or segment.get("reported_hazard"))

    if is_blocked or depth_m >= 0.45 or pass_prob <= 0.15:
        return {
            "risk_category": "RED",
            "label": "High Risk / Confirmed Closure" if is_blocked else "High Risk / Severe Hazard",
            "reason": segment.get("status_reason") or "Severe hazard or confirmed closure on segment.",
        }
    if reported or depth_m >= 0.20 or pass_prob <= 0.65:
        return {
            "risk_category": "ORANGE",
            "label": "Warning / Reported Hazard",
            "reason": segment.get("status_reason") or "Reported hazard or developing waterlogging.",
        }
    if weather_caution or depth_m >= 0.05 or pass_prob < 0.90:
        return {
            "risk_category": "YELLOW",
            "label": "Caution / Elevated Risk",
            "reason": segment.get("status_reason") or "Elevated susceptibility or weather caution.",
        }
    return {
        "risk_category": "GREEN",
        "label": "No active hazard reported in available data.",
        "reason": "Recent available data shows no active restriction.",
    }


def build_risk_overlay(
    incidents: List[Dict[str, Any]],
    has_recent_weather: bool = False,
    allow_synthetic: bool = False,
) -> Dict[str, Any]:
    """
    Builds normalized hazard markers and summary counts for the 5-colour risk map.
    """
    markers: List[Dict[str, Any]] = []
    counts = {"RED": 0, "ORANGE": 0, "YELLOW": 0, "GREEN": 0, "GREY": 0}

    for inc in incidents:
        norm = normalize_hazard_record(inc)
        if not allow_synthetic and norm["is_synthetic"]:
            continue
        rc = norm["risk_category"]
        if rc not in counts:
            rc = "GREY"
        counts[rc] += 1
        markers.append(norm)

    return {
        "legend": RISK_LEGEND,
        "counts": counts,
        "has_recent_coverage": has_recent_weather or len(markers) > 0,
        "markers": markers,
    }
