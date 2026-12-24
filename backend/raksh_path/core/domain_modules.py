"""
Domain Modules for RakshaPath:
1. Mountain Traveller & Trekking Safety Module
2. Coastal & Flood-Prone Area Evacuation Module
3. Government Transport & Public Bus Operations Module
"""
import uuid
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional

# ---------------------------------------------------------------------------
# 1. MOUNTAIN TRAVELLER & TREKKING SAFETY
# ---------------------------------------------------------------------------

MOUNTAIN_CORRIDORS: List[Dict[str, Any]] = [
    {
        "corridor_id": "UK-RISH-JOSH",
        "name": "Rishikesh – Devprayag – Joshimath (NH-7)",
        "state": "Uttarakhand",
        "elevation_range_m": [340, 1890],
        "max_gradient_pct": 11.5,
        "min_road_width_m": 4.2,
        "hairpin_bends": 28,
        "seasonal_risk": "Monsoon landslides & winter frost",
        "status_note": "Verify BRO / District Magistrate advisory before departure.",
    },
    {
        "corridor_id": "HP-MAN-ROH",
        "name": "Manali – Atal Tunnel – Keylong (NH-3)",
        "state": "Himachal Pradesh",
        "elevation_range_m": [2050, 3100],
        "max_gradient_pct": 10.0,
        "min_road_width_m": 5.0,
        "hairpin_bends": 18,
        "seasonal_risk": "Snowfall & avalanche advisories",
        "status_note": "Tunnel/pass access subject to snow clearance & BRO notice.",
    },
    {
        "corridor_id": "LA-LEH-KHA",
        "name": "Leh – Khardung La",
        "state": "Ladakh",
        "elevation_range_m": [3500, 5359],
        "max_gradient_pct": 12.0,
        "min_road_width_m": 3.5,
        "hairpin_bends": 34,
        "seasonal_risk": "High-altitude snow blockage & oxygen/hypothermia risk",
        "status_note": "Permit & BRO pass status required.",
    },
    {
        "corridor_id": "SK-GTK-NAT",
        "name": "Gangtok – Nathula Axis",
        "state": "Sikkim",
        "elevation_range_m": [1650, 4310],
        "max_gradient_pct": 11.0,
        "min_road_width_m": 3.8,
        "hairpin_bends": 40,
        "seasonal_risk": "Fog, landslides & snow",
        "status_note": "Restricted border pass; check state police permit.",
    },
]

ESTABLISHED_TREKKING_TRAILS: List[Dict[str, Any]] = [
    {
        "trail_id": "TRK-UK-VOF",
        "name": "Govindghat – Ghangaria – Valley of Flowers",
        "state": "Uttarakhand",
        "distance_km": 17.0,
        "elevation_min_m": 1828,
        "elevation_max_m": 3658,
        "difficulty": "Moderate",
        "official_status": "unknown_check_forest_dept",
        "status_note": "Trail status must be verified with Uttarakhand Forest Dept; do not use unmapped shortcuts.",
        "checkpoints": ["Govindghat", "Pulna", "Ghangaria"],
        "last_verified_at": None,
    },
    {
        "trail_id": "TRK-HP-TRI",
        "name": "McLeodGanj – Triund Ridge",
        "state": "Himachal Pradesh",
        "distance_km": 9.0,
        "elevation_min_m": 1770,
        "elevation_max_m": 2828,
        "difficulty": "Easy-Moderate",
        "official_status": "unknown_check_district_admin",
        "status_note": "Verify Kangra district weather & night-stay advisory.",
        "checkpoints": ["Gallu Devi Temple", "Magic View", "Triund Top"],
        "last_verified_at": None,
    },
]

_TREK_CHECKINS: Dict[str, Dict[str, Any]] = {}


def record_trek_checkin(payload: Dict[str, Any]) -> Dict[str, Any]:
    checkin_id = f"TRKCHK-{uuid.uuid4().hex[:8].upper()}"
    rec = {
        "checkin_id": checkin_id,
        "trail_id": payload.get("trail_id"),
        "traveller_name": payload.get("traveller_name") or "Traveller",
        "lat": payload.get("lat"),
        "lon": payload.get("lon"),
        "expected_return_at": payload.get("expected_return_at"),
        "checked_in_at": datetime.now(timezone.utc).isoformat(),
        "status": "checked_in",
    }
    _TREK_CHECKINS[checkin_id] = rec
    return rec


# ---------------------------------------------------------------------------
# 2. COASTAL & FLOOD-PRONE AREA EVACUATION
# ---------------------------------------------------------------------------

COASTAL_ZONES: List[Dict[str, Any]] = [
    {"region_id": "mumbai", "name": "Mumbai & Konkan Coast", "state": "Maharashtra", "hazards": ["urban_waterlogging", "high_tide", "cyclone"]},
    {"region_id": "chennai", "name": "Chennai & Coromandel Coast", "state": "Tamil Nadu", "hazards": ["cyclone", "coastal_flooding", "urban_waterlogging"]},
    {"region_id": "kochi", "name": "Coastal Kerala (Kochi / Alappuzha)", "state": "Kerala", "hazards": ["coastal_erosion", "high_wave", "river_flood"]},
    {"region_id": "puri", "name": "Odisha Coast (Puri / Paradip)", "state": "Odisha", "hazards": ["cyclone", "storm_surge", "flood"]},
    {"region_id": "kolkata", "name": "West Bengal Delta & Sundarbans", "state": "West Bengal", "hazards": ["cyclone", "storm_surge", "river_flood"]},
    {"region_id": "guwahati", "name": "Brahmaputra Flood Basin", "state": "Assam", "hazards": ["river_flood", "flash_flood"]},
    {"region_id": "patna", "name": "Ganga-Kosi Flood Basin", "state": "Bihar", "hazards": ["river_flood", "embankment_breach"]},
]


def get_coastal_evacuation_guidance(region_id: str, shelters: List[Dict[str, Any]]) -> Dict[str, Any]:
    return {
        "region_id": region_id,
        "official_guidance_priority": "Follow NDMA Sachet, INCOIS, and District Disaster Management Authority (DDMA) evacuation orders.",
        "beach_advisory_status": "Check INCOIS / local district authority before beach entry; live feed unconfigured." ,
        "verified_shelters": [
            {
                "id": s.get("id"),
                "name": s.get("name"),
                "lat": s.get("lat"),
                "lon": s.get("lon"),
                "capacity_verified": bool(s.get("is_live_verified", False)),
                "capacity_available": s.get("capacity_available") if s.get("is_live_verified") else None,
                "availability_note": "Verified" if s.get("is_live_verified") else "Unverified — confirm with district control room (1077)",
                "last_updated": s.get("updated_at"),
            }
            for s in shelters
        ],
    }


# ---------------------------------------------------------------------------
# 3. GOVERNMENT TRANSPORT & PUBLIC BUS MODULE
# ---------------------------------------------------------------------------

_GOV_BUS_DEPOTS: List[Dict[str, Any]] = [
    {"depot_id": "UPSRTC-PRYJ-01", "name": "Prayagraj Civil Lines Depot", "region_id": "prayagraj", "total_buses": 42, "active_buses": 34},
    {"depot_id": "UPSRTC-LKO-01", "name": "Lucknow Alambagh ISBT Depot", "region_id": "lucknow", "total_buses": 68, "active_buses": 55},
    {"depot_id": "UTC-DDN-01", "name": "Dehradun ISBT Mountain Depot", "region_id": "dehradun", "total_buses": 36, "active_buses": 28},
    {"depot_id": "BEST-MUM-01", "name": "Mumbai Wadala Bus Depot", "region_id": "mumbai", "total_buses": 85, "active_buses": 74},
]

_GOV_DISRUPTIONS: Dict[str, Dict[str, Any]] = {
    "DISR-BUS-001": {
        "disruption_id": "DISR-BUS-001",
        "region_id": "prayagraj",
        "route_code": "PRYJ-GANGA-04",
        "route_name": "Civil Lines – Daraganj – Jhunsi",
        "hazard_summary": "Reported waterlogging at Daraganj underpass",
        "affected_stops": ["Daraganj Crossing", "Shastri Bridge West"],
        "recommended_diversion": "Reroute via Phaphamau Bridge (+14 min)",
        "additional_delay_min": 14,
        "status": "pending_official_confirmation",
        "approved_by": None,
        "passenger_notice_en": "Advisory pending official confirmation for Route PRYJ-GANGA-04.",
        "passenger_notice_hi": "रूट PRYJ-GANGA-04 के लिए आधिकारिक पुष्टि लंबित है।",
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
}


def get_transport_dashboard(region_id: Optional[str] = None) -> Dict[str, Any]:
    depots = [d for d in _GOV_BUS_DEPOTS if not region_id or d["region_id"] == region_id]
    disruptions = [d for d in _GOV_DISRUPTIONS.values() if not region_id or d["region_id"] == region_id]
    total_buses = sum(d["total_buses"] for d in depots)
    active_buses = sum(d["active_buses"] for d in depots)
    return {
        "region_id": region_id or "all",
        "summary": {
            "operating_depots": len(depots),
            "total_buses": total_buses,
            "active_buses": active_buses,
            "affected_routes": len(disruptions),
            "confirmed_diversions": sum(1 for d in disruptions if d["status"] == "confirmed_diversion"),
            "cancelled_services": sum(1 for d in disruptions if d["status"] == "cancelled"),
        },
        "depots": depots,
        "disruptions": disruptions,
        "gtfs_realtime_status": "not_configured",
    }


def confirm_transport_disruption(disruption_id: str, action: str, actor_id: str, diversion_note: Optional[str] = None) -> Optional[Dict[str, Any]]:
    rec = _GOV_DISRUPTIONS.get(disruption_id)
    if not rec:
        return None
    if action not in ("confirm_diversion", "cancel_service", "restore_service"):
        raise ValueError("Invalid transport action")
    rec["approved_by"] = actor_id
    rec["updated_at"] = datetime.now(timezone.utc).isoformat()
    if action == "confirm_diversion":
        rec["status"] = "confirmed_diversion"
        if diversion_note:
            rec["recommended_diversion"] = diversion_note
        rec["passenger_notice_en"] = f"Route {rec['route_code']} diverted: {rec['recommended_diversion']}."
        rec["passenger_notice_hi"] = f"रूट {rec['route_code']} का मार्ग बदला गया है: {rec['recommended_diversion']}।"
    elif action == "cancel_service":
        rec["status"] = "cancelled"
        rec["passenger_notice_en"] = f"Route {rec['route_code']} temporarily suspended due to verified hazard."
        rec["passenger_notice_hi"] = f"सत्यापित खतरे के कारण रूट {rec['route_code']} अस्थायी रूप से स्थगित है।"
    elif action == "restore_service":
        rec["status"] = "restored"
        rec["passenger_notice_en"] = f"Route {rec['route_code']} restored after field clearance."
        rec["passenger_notice_hi"] = f"फील्ड क्लीयरेंस के बाद रूट {rec['route_code']} बहाल कर दिया गया है।"
    return rec
