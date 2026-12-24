"""
Contextual Travel Modes for RakshaPath.
Strictly decoupled from RBAC account roles: selecting a travel mode
never grants administrative, government, or emergency operator permissions.
"""
from typing import Dict, Any, List, Optional

TRAVEL_MODES: List[Dict[str, Any]] = [
    {
        "id": "auto",
        "name": "Automatic Mode",
        "description": "Evaluates origin, destination, and route geometry to activate relevant mountain, coastal, flood, or urban hazard modules.",
        "default": True,
        "restricted_roles": None,
    },
    {
        "id": "mountain",
        "name": "Mountain Travel Mode",
        "description": "Monitors landslides, rockfalls, hairpin bends, narrow road widths, snow, and mountain pass advisories.",
        "default": False,
        "restricted_roles": None,
    },
    {
        "id": "coastal",
        "name": "Coastal and Flood Mode",
        "description": "Monitors coastal flooding, cyclone/tide/storm-surge warnings, river discharge, and evacuation shelters.",
        "default": False,
        "restricted_roles": None,
    },
    {
        "id": "urban",
        "name": "Urban Travel Mode",
        "description": "Monitors urban waterlogging, submerged underpasses, traffic closures, and pothole/road-damage reports.",
        "default": False,
        "restricted_roles": None,
    },
    {
        "id": "public_transport",
        "name": "Public Transportation Mode",
        "description": "Applies bus-width/height/weight constraints and surfaces passenger route disruption advisories.",
        "default": False,
        "restricted_roles": None,
    },
    {
        "id": "commercial_fleet",
        "name": "Commercial Fleet Mode",
        "description": "Evaluates delivery vehicle accessibility, dynamic safety zones, and hazard-related delay impact.",
        "default": False,
        "restricted_roles": None,
    },
    {
        "id": "emergency_response",
        "name": "Emergency Response Mode",
        "description": "Authorized emergency & ambulance operators only. Highlights emergency corridors and trauma facilities.",
        "default": False,
        "restricted_roles": ["field_crew", "dispatcher", "commander", "admin", "ambulance_crew", "ambulance_dispatcher"],
    },
]

MOUNTAIN_REGIONS = {"dehradun", "uttarakhand", "shimla", "manali", "leh", "ladakh", "srinagar", "gangtok", "sikkim", "shillong", "itanagar"}
COASTAL_FLOOD_REGIONS = {"mumbai", "chennai", "kochi", "kerala", "puri", "odisha", "visakhapatnam", "kolkata", "guwahati", "patna", "prayagraj", "varanasi", "lucknow", "agra"}


def detect_travel_context(
    selected_mode: str = "auto",
    region_id: Optional[str] = None,
    origin_lat: Optional[float] = None,
    origin_lon: Optional[float] = None,
    dest_lat: Optional[float] = None,
    dest_lon: Optional[float] = None,
    user_role: str = "citizen",
) -> Dict[str, Any]:
    """
    Resolves the active travel mode and geographic hazard modules without
    escalating the user's RBAC permissions.
    """
    mode_id = (selected_mode or "auto").strip().lower()
    valid_ids = {m["id"] for m in TRAVEL_MODES}
    if mode_id not in valid_ids:
        mode_id = "auto"

    # Enforce authorization for emergency_response mode
    mode_meta = next(m for m in TRAVEL_MODES if m["id"] == mode_id)
    restricted = mode_meta.get("restricted_roles")
    downgraded = False
    if restricted and user_role not in restricted:
        mode_id = "auto"
        downgraded = True

    reg = (region_id or "").strip().lower()
    activated_modules: List[str] = []

    if mode_id == "auto":
        is_mountain = reg in MOUNTAIN_REGIONS or (
            origin_lat is not None and origin_lat >= 29.5
        ) or (dest_lat is not None and dest_lat >= 29.5)
        is_coastal_or_flood = reg in COASTAL_FLOOD_REGIONS or (
            origin_lat is not None and origin_lat <= 20.5
        )
        if is_mountain:
            activated_modules.extend(["mountain_landslide", "terrain_gradient", "mountain_weather"])
        if is_coastal_or_flood:
            activated_modules.extend(["flood_waterlogging", "river_discharge", "coastal_advisory"])
        if not activated_modules:
            activated_modules.extend(["urban_waterlogging", "road_closures", "weather_advisory"])
    elif mode_id == "mountain":
        activated_modules = ["mountain_landslide", "terrain_gradient", "mountain_weather", "hairpin_width_check"]
    elif mode_id == "coastal":
        activated_modules = ["coastal_surge", "cyclone_tide", "flood_waterlogging", "evacuation_shelters"]
    elif mode_id == "urban":
        activated_modules = ["urban_waterlogging", "underpass_clearance", "road_closures"]
    elif mode_id == "public_transport":
        activated_modules = ["bus_dimensions", "corridor_closures", "passenger_disruptions"]
    elif mode_id == "commercial_fleet":
        activated_modules = ["fleet_accessibility", "delivery_safety_zones", "delay_risk"]
    elif mode_id == "emergency_response":
        activated_modules = ["emergency_corridors", "hospital_trauma_routing", "road_closures"]

    return {
        "selected_mode": mode_id,
        "downgraded_from_restricted": downgraded,
        "activated_modules": activated_modules,
        "grants_dashboard_access": False,  # Always False: travel mode != RBAC role
    }
