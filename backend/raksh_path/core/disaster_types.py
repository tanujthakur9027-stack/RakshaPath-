"""
Modular Multi-Disaster Management Engine for RakshaPath 3.0 (Module 7).
Supports 6 distinct hazard modules, each with dedicated data sources, prediction/detection
models, risk categories, geospatial styling, and emergency recommendations.
Strictly NEVER uses the flood model to predict earthquakes or landslides.
"""
from abc import ABC, abstractmethod
from typing import Dict, Any, List, Optional, Tuple


class HazardModule(ABC):
    hazard_id: str
    name: str
    hindi_name: str
    icon: str
    authority: str
    prediction_method: str
    data_sources: List[str]
    risk_categories: List[str]
    geospatial_layer: Dict[str, Any]
    description: str
    primary_hazard: str
    civilian_guidance: List[str]
    emergency_recommendations: List[str]
    emergency_contacts: List[Dict[str, str]]

    @abstractmethod
    def evaluate_edge(
        self,
        edge_attrs: Dict[str, Any],
        vehicle_class: str = "ambulance",
        scenario_intensity: float = 1.0,
    ) -> Tuple[float, str, str, str]:
        """Return (pass_prob, status, color, explanation)."""

    def to_catalog_entry(self) -> Dict[str, Any]:
        return {
            "id": self.hazard_id,
            "name": self.name,
            "hindi_name": self.hindi_name,
            "icon": self.icon,
            "authority": self.authority,
            "prediction_method": self.prediction_method,
            "data_sources": self.data_sources,
            "risk_categories": self.risk_categories,
            "geospatial_layer": self.geospatial_layer,
            "description": self.description,
            "primary_hazard": self.primary_hazard,
            "civilian_guidance": self.civilian_guidance,
            "emergency_recommendations": self.emergency_recommendations,
            "emergency_contacts": self.emergency_contacts,
        }


def _map_prob_to_status(pass_prob: float) -> Tuple[float, str, str]:
    p = round(min(0.99, max(0.02, pass_prob)), 3)
    if p >= 0.80:
        return p, "safe", "#10B981"
    if p >= 0.45:
        return p, "caution", "#F59E0B"
    return p, "impassable", "#EF4444"


class FloodHazardModule(HazardModule):
    hazard_id = "flood"
    name = "Flood & River Surge"
    hindi_name = "बाढ़ एवं नदी उफान"
    icon = "Waves"
    authority = "Central Water Commission (CWC) & IMD"
    prediction_method = "Hydrology Runoff Physics + LightGBM Inundation Classifier/Regressor"
    data_sources = ["CWC River Gauges", "Open-Meteo Flood & Weather", "Sentinel-1 SAR", "IoT Ultrasonic Gauges"]
    risk_categories = ["Normal (<15cm)", "Caution (15-30cm)", "High Risk (30-60cm)", "Submerged (>60cm)"]
    geospatial_layer = {"layer_id": "flood-inundation-corridors", "palette": ["#10B981", "#F59E0B", "#EF4444"]}
    description = "Rising river stages, embankment breaches, and lowland inundation along drainage corridors."
    primary_hazard = "Submerged road surfaces causing vehicle engine hydrolock and impassable currents."
    civilian_guidance = [
        "Never attempt to drive or walk through moving water. Even 15 cm of moving water can knock you down.",
        "Move immediately to higher ground or upper floors if water enters your premises.",
        "Keep emergency battery lights ready and switch off main electrical breakers.",
        "Boil drinking water or use water purification tablets.",
    ]
    emergency_recommendations = [
        "Deploy high-clearance 4x4 rescue trucks or IRB boat carriers for >30cm corridors.",
        "Pre-stage ALS ambulances on elevated flyovers and ridge corridors.",
    ]
    emergency_contacts = [
        {"service": "National Emergency Support", "number": "112", "desc": "All-India Emergency Helpline"},
        {"service": "Ambulance & Medical", "number": "108", "desc": "Emergency Medical Transport"},
        {"service": "State Disaster Relief", "number": "1070", "desc": "State Disaster Management Authority"},
        {"service": "NDRF Disaster Helpline", "number": "1078", "desc": "National Disaster Response Force"},
    ]

    def evaluate_edge(self, edge_attrs: Dict[str, Any], vehicle_class: str = "ambulance", scenario_intensity: float = 1.0) -> Tuple[float, str, str, str]:
        is_bridge = bool(edge_attrs.get("is_bridge", False))
        hand_m = float(edge_attrs.get("hand_m", 4.0))
        road_name = edge_attrs.get("name", "Corridor")
        if is_bridge:
            depth_m = max(0.0, 0.02 * scenario_intensity)
            reason = f"Clear passage on elevated deck of {road_name} safely above river stage."
        else:
            depth_m = max(0.0, (1.1 - 0.22 * hand_m) * scenario_intensity)
            if depth_m > 0.40:
                reason = f"Lowland section submerged under {round(depth_m * 100)} cm floodwater."
            elif depth_m > 0.15:
                reason = f"Moderate surface runoff ({round(depth_m * 100)} cm); caution advised."
            else:
                reason = f"Elevated corridor ({road_name}) clear of river surge."

        wading_limits = {"ambulance": 0.30, "fire_tender": 0.50, "rescue_truck": 0.60, "boat_truck": 0.75}
        w_limit = wading_limits.get(vehicle_class, 0.30)
        if depth_m <= w_limit * 0.7:
            pass_prob = 0.95
        elif depth_m <= w_limit:
            pass_prob = 0.65
        else:
            pass_prob = max(0.02, 0.15 - (depth_m - w_limit))
        p, st, col = _map_prob_to_status(pass_prob)
        return p, st, col, reason


class EarthquakeHazardModule(HazardModule):
    hazard_id = "earthquake"
    name = "Earthquake & Seismic Tremor"
    hindi_name = "भूकंप एवं संरचनात्मक क्षति"
    icon = "Activity"
    authority = "National Centre for Seismology (NCS)"
    prediction_method = "PGA Structural Fragility & Liquefaction Susceptibility Heuristic (Non-Hydrological)"
    data_sources = ["NCS Seismic Bulletins", "Bridge Structural Age Metadata", "Soil Liquefaction Zones", "Field Crew Reports"]
    risk_categories = ["Intact Arterial", "Inspect Bridge Span", "Liquefaction Watch", "Structural Collapse Risk"]
    geospatial_layer = {"layer_id": "seismic-fragility-corridors", "palette": ["#10B981", "#F59E0B", "#EF4444"]}
    description = "Ground motion causing bridge span cracks, collapsed masonry debris, and soil liquefaction."
    primary_hazard = "Cracked flyovers, collapsed building facades on narrow roads, and severed utility mains."
    civilian_guidance = [
        "Drop, Cover, and Hold On under sturdy furniture away from glass windows.",
        "If driving, pull over safely away from flyovers, overpasses, utility poles, and tall buildings.",
        "Do not use elevators; expect aftershocks.",
    ]
    emergency_recommendations = [
        "Dispatch NDRF collapsed-structure USAR & Fire Tenders before heavy trucks cross uninspected bridges.",
        "Prioritize wide arterial corridors with low building-collapse setback risk.",
    ]
    emergency_contacts = [
        {"service": "National Emergency Support", "number": "112", "desc": "Police, Fire & Rescue Integration"},
        {"service": "NDRF Search & Rescue", "number": "1078", "desc": "Collapsed Structure Search Teams"},
        {"service": "Ambulance Response", "number": "108", "desc": "Trauma & Emergency Medical"},
        {"service": "Fire & Rescue Control", "number": "101", "desc": "Gas Leaks & Structural Collapse"},
    ]

    def evaluate_edge(self, edge_attrs: Dict[str, Any], vehicle_class: str = "ambulance", scenario_intensity: float = 1.0) -> Tuple[float, str, str, str]:
        is_bridge = bool(edge_attrs.get("is_bridge", False))
        hand_m = float(edge_attrs.get("hand_m", 4.0))
        edge_id = str(edge_attrs.get("edge_id", "")).lower()
        road_name = edge_attrs.get("name", "Corridor")
        road_width = float(edge_attrs.get("width", 6.0) or 6.0)

        if is_bridge and any(k in edge_id for k in ("curzon", "old", "rail")):
            pass_prob = 0.25 / max(0.5, scenario_intensity)
            reason = f"Seismic structural crack advisory on older bridge span ({road_name}); engineering inspection pending."
        elif is_bridge:
            pass_prob = 0.88 if scenario_intensity <= 1.2 else 0.62
            reason = f"Bridge span ({road_name}) subject to post-tremor load check."
        elif hand_m < 2.0 or "ghat" in edge_id:
            pass_prob = 0.50 / max(0.8, scenario_intensity * 0.8)
            reason = f"Alluvial riverbank corridor ({road_name}) susceptible to seismic liquefaction."
        elif road_width < 4.0:
            pass_prob = 0.55
            reason = f"Narrow lane ({road_name}) at risk of masonry rubble obstruction."
        else:
            pass_prob = 0.92
            reason = f"Wide arterial road ({road_name}) low seismic debris risk."

        p, st, col = _map_prob_to_status(pass_prob)
        return p, st, col, reason


class LandslideHazardModule(HazardModule):
    hazard_id = "landslide"
    name = "Landslide & Slope Failure"
    hindi_name = "भूस्खलन एवं मलबा प्रवाह"
    icon = "Mountain"
    authority = "Geological Survey of India (GSI)"
    prediction_method = "Slope-Gradient Stability & Antecedent Rainfall Trigger Index"
    data_sources = ["GSI Landslide Susceptibility", "Slope & Elevation DEM", "Antecedent Rainfall", "BRO Clearance Reports"]
    risk_categories = ["Stable Valley Bypass", "Moderate Slope Watch", "Active Mudflow", "Rockfall Blockage"]
    geospatial_layer = {"layer_id": "landslide-slope-corridors", "palette": ["#10B981", "#F59E0B", "#EF4444"]}
    description = "Steep slope instability, mudflows, debris torrents, and rockfalls blocking hill corridors."
    primary_hazard = "Roads buried under rock and mud debris, severed valley links."
    civilian_guidance = [
        "Stay alert for sudden muddy stream surges or cracking sounds on mountain slopes.",
        "Move away from steep hillsides and valley gullies during intense rain.",
        "Never cross a road where stones or mud are actively sliding.",
    ]
    emergency_recommendations = [
        "Stage earthmovers and Fire Tenders at valley choke points for rapid debris clearance.",
        "Route medical evacuations along stabilized retaining-wall bypasses.",
    ]
    emergency_contacts = [
        {"service": "National Emergency Helpline", "number": "112", "desc": "Mountain Rescue Coordination"},
        {"service": "BRO Highway Clearance", "number": "1077", "desc": "Highway Clearing Operations"},
        {"service": "Ambulance Response", "number": "108", "desc": "Trauma & Evacuation"},
        {"service": "NDRF Mountain Teams", "number": "1078", "desc": "Heavy Debris Evacuation"},
    ]

    def evaluate_edge(self, edge_attrs: Dict[str, Any], vehicle_class: str = "ambulance", scenario_intensity: float = 1.0) -> Tuple[float, str, str, str]:
        slope = float(edge_attrs.get("slope", 1.5))
        elevation_m = float(edge_attrs.get("elevation_m", 82.0))
        hand_m = float(edge_attrs.get("hand_m", 4.0))
        edge_id = str(edge_attrs.get("edge_id", "")).lower()
        road_name = edge_attrs.get("name", "Corridor")

        if slope > 4.0 or (hand_m > 6.0 and elevation_m > 88.0):
            pass_prob = 0.28 / max(0.5, scenario_intensity)
            reason = f"Steep embankment/hill cut ({road_name}, slope {slope:.1f}°) prone to active rockfall."
        elif "ghat" in edge_id or "kachhar" in edge_id:
            pass_prob = 0.48
            reason = f"Mudflow sediment accumulation risk along {road_name}."
        else:
            pass_prob = 0.94
            reason = f"Stable low-gradient bypass ({road_name}) clear of slope failure."
        p, st, col = _map_prob_to_status(pass_prob)
        return p, st, col, reason


class CycloneHazardModule(HazardModule):
    hazard_id = "cyclone"
    name = "Cyclone & Severe Wind Storm"
    hindi_name = "चक्रवात एवं भीषण आंधी"
    icon = "Wind"
    authority = "India Meteorological Department (IMD)"
    prediction_method = "Wind-Shear Exposure & Canopy/Utility Corridor Vulnerability Model"
    data_sources = ["IMD Cyclone Track & Wind Field", "Open-Meteo Wind Gusts", "Grid & Bridge Exposure", "Crew Tree-Fall Reports"]
    risk_categories = ["Sheltered Arterial", "Crosswind Bridge Advisory", "Downed Lines / Trees", "Impassable Debris"]
    geospatial_layer = {"layer_id": "cyclone-wind-corridors", "palette": ["#10B981", "#F59E0B", "#EF4444"]}
    description = "Gale-force winds, uprooted trees, severed electrical lines, and coastal surge."
    primary_hazard = "Roads blocked by fallen trees, live dangling power lines, and high bridge crosswinds."
    civilian_guidance = [
        "Remain indoors away from glass windows until official all-clear bulletins.",
        "Never approach or touch dangling electric wires or uprooted poles.",
        "Avoid tree-lined avenues during peak wind gusts.",
    ]
    emergency_recommendations = [
        "Restrict high-profile vehicles on exposed bridges during >90 km/h gusts.",
        "Co-dispatch Fire Tenders with chainsaws ahead of ambulances on tree-lined roads.",
    ]
    emergency_contacts = [
        {"service": "National Emergency", "number": "112", "desc": "Unified 24x7 Emergency Line"},
        {"service": "Electricity Board Emergency", "number": "1912", "desc": "Power Line Hazard Control"},
        {"service": "Ambulance Service", "number": "108", "desc": "Emergency Trauma Dispatch"},
        {"service": "Cyclone Control Cell", "number": "1077", "desc": "District Cyclone Relief"},
    ]

    def evaluate_edge(self, edge_attrs: Dict[str, Any], vehicle_class: str = "ambulance", scenario_intensity: float = 1.0) -> Tuple[float, str, str, str]:
        is_bridge = bool(edge_attrs.get("is_bridge", False))
        edge_id = str(edge_attrs.get("edge_id", "")).lower()
        road_name = edge_attrs.get("name", "Corridor")

        if is_bridge:
            pass_prob = 0.52 / max(0.7, scenario_intensity * 0.85)
            reason = f"Severe crosswind shear on exposed bridge deck ({road_name})."
        elif any(k in edge_id for k in ("circle", "civil", "university", "park")):
            pass_prob = max(0.15, 0.42 / max(0.5, scenario_intensity))
            reason = f"Tree-canopied avenue ({road_name}) at high risk of uprooted trees and downed 11kV wires."
        else:
            pass_prob = 0.88
            reason = f"Open arterial corridor ({road_name}) clear of dense canopy obstruction."
        p, st, col = _map_prob_to_status(pass_prob)
        return p, st, col, reason


class SevereRainfallHazardModule(HazardModule):
    hazard_id = "severe_rainfall"
    name = "Severe Rainfall & Cloudburst"
    hindi_name = "अतिवृष्टि एवं मूसलाधार वर्षा"
    icon = "CloudRain"
    authority = "India Meteorological Department (IMD)"
    prediction_method = "Intensity-Duration-Frequency Runoff & Visibility Attenuation Model"
    data_sources = ["IMD Doppler Radar", "Open-Meteo Hourly Precipitation", "Roadside Rain/Depth Sensors"]
    risk_categories = ["Light Runoff", "Reduced Visibility", "Flash Sheet Flow", "Flash-Flooded Culvert"]
    geospatial_layer = {"layer_id": "rainfall-runoff-corridors", "palette": ["#10B981", "#F59E0B", "#EF4444"]}
    description = "Extreme hourly precipitation (>50 mm/h) causing flash sheet flow, low visibility, and culvert overflow."
    primary_hazard = "Rapid flash runoff across low-grade intersections and culvert washouts."
    civilian_guidance = [
        "Avoid unnecessary travel during red-alert intense rainfall bursts.",
        "Stay away from open storm drains, culverts, and hill stream crossings.",
    ]
    emergency_recommendations = [
        "Slow vehicle speeds by 25-40% for hydroplaning and visibility safety.",
        "Avoid depressed culverts and drainage crossings during cloudburst alerts.",
    ]
    emergency_contacts = [
        {"service": "National Emergency", "number": "112", "desc": "All-India Emergency Support"},
        {"service": "Ambulance", "number": "108", "desc": "Medical Emergency"},
        {"service": "State Relief", "number": "1070", "desc": "Weather Disaster Control"},
    ]

    def evaluate_edge(self, edge_attrs: Dict[str, Any], vehicle_class: str = "ambulance", scenario_intensity: float = 1.0) -> Tuple[float, str, str, str]:
        twi = float(edge_attrs.get("wetness_index", 5.0))
        slope = float(edge_attrs.get("slope", 1.5))
        road_name = edge_attrs.get("name", "Corridor")
        is_bridge = bool(edge_attrs.get("is_bridge", False))

        if is_bridge:
            pass_prob = 0.88
            reason = f"Bridge deck ({road_name}) drains rapidly; caution for reduced rain visibility."
        elif twi > 6.5 and slope < 1.2:
            pass_prob = max(0.18, 0.55 / max(0.6, scenario_intensity))
            reason = f"High-wetness flat basin ({road_name}) accumulating rapid flash sheet flow."
        else:
            pass_prob = 0.86
            reason = f"Adequate drainage slope along {road_name} during heavy rainfall."
        p, st, col = _map_prob_to_status(pass_prob)
        return p, st, col, reason


class UrbanWaterloggingHazardModule(HazardModule):
    hazard_id = "urban_waterlogging"
    name = "Urban Waterlogging & Underpass Ponding"
    hindi_name = "शहरी जलभराव एवं अंडरपास अवरोध"
    icon = "Droplets"
    authority = "Municipal Smart City & Flood Control Cell"
    prediction_method = "Underpass Depression Ponding & Stormwater Bottleneck Model"
    data_sources = ["Roadside Depth Sensors", "CCTV Flood Vision", "Citizen Reports", "Underpass Clearance Metadata"]
    risk_categories = ["Dry Surface", "Shallow Ponding (<20cm)", "Deep Underpass (>35cm)", "Stalled Traffic Trap"]
    geospatial_layer = {"layer_id": "urban-waterlogging-corridors", "palette": ["#10B981", "#F59E0B", "#EF4444"]}
    description = "Localized urban stormwater accumulation in railway underpasses, flyover dips, and clogged drains."
    primary_hazard = "Sudden deep water pockets in underpasses stalling low-clearance ambulances."
    civilian_guidance = [
        "Do not enter flooded railway underpasses or basement ramps.",
        "Use elevated flyovers instead of service lanes during heavy downpours.",
    ]
    emergency_recommendations = [
        "Route ambulances onto elevated flyover decks rather than underpass approaches.",
        "Monitor roadside water-depth IoT nodes for rapid drain surcharge.",
    ]
    emergency_contacts = [
        {"service": "National Emergency", "number": "112", "desc": "Unified Emergency Dispatch"},
        {"service": "Ambulance", "number": "108", "desc": "Emergency Medical Transport"},
        {"service": "Municipal Control", "number": "1533", "desc": "Urban Drainage & Waterlogging Cell"},
    ]

    def evaluate_edge(self, edge_attrs: Dict[str, Any], vehicle_class: str = "ambulance", scenario_intensity: float = 1.0) -> Tuple[float, str, str, str]:
        max_ht = edge_attrs.get("maxheight")
        hand_m = float(edge_attrs.get("hand_m", 4.0))
        edge_id = str(edge_attrs.get("edge_id", "")).lower()
        road_name = edge_attrs.get("name", "Corridor")
        is_underpass = (max_ht is not None) or ("underpass" in edge_id) or ("underpass" in road_name.lower())

        if is_underpass or hand_m < 1.8:
            wading = {"ambulance": 0.30, "fire_tender": 0.50, "rescue_truck": 0.60, "boat_truck": 0.75}.get(vehicle_class, 0.30)
            est_depth = 0.45 * scenario_intensity
            if est_depth > wading:
                pass_prob = 0.14
                reason = f"Urban underpass/depression ({road_name}) ponding (~{int(est_depth*100)} cm), exceeding {vehicle_class} clearance."
            else:
                pass_prob = 0.62
                reason = f"Moderate urban ponding (~{int(est_depth*100)} cm) on {road_name}; passable with caution."
        else:
            pass_prob = 0.93
            reason = f"Elevated urban arterial ({road_name}) free of drainage ponding."
        p, st, col = _map_prob_to_status(pass_prob)
        return p, st, col, reason


class HazardRegistry:
    def __init__(self):
        self.modules: Dict[str, HazardModule] = {}
        for mod in (
            FloodHazardModule(),
            EarthquakeHazardModule(),
            LandslideHazardModule(),
            CycloneHazardModule(),
            SevereRainfallHazardModule(),
            UrbanWaterloggingHazardModule(),
        ):
            self.register(mod)

    def register(self, module: HazardModule) -> None:
        self.modules[module.hazard_id] = module

    def get(self, hazard_id: str) -> HazardModule:
        return self.modules.get(hazard_id, self.modules["flood"])

    def list_catalog(self) -> List[Dict[str, Any]]:
        return [m.to_catalog_entry() for m in self.modules.values()]


hazard_registry = HazardRegistry()

# Backward-compatible export for existing imports
DISASTER_CATALOG: Dict[str, Dict[str, Any]] = {
    hid: mod.to_catalog_entry() for hid, mod in hazard_registry.modules.items()
}


def evaluate_multi_hazard_edge(
    edge_attrs: Dict[str, Any],
    disaster_type: str = "flood",
    vehicle_class: str = "ambulance",
    scenario_intensity: float = 1.0,
) -> Tuple[float, str, str, str]:
    """
    Evaluates passability probability, status, color, and plain-language reason
    using the dedicated modular hazard module for `disaster_type`.
    """
    if edge_attrs.get("is_blocked_by_report", False):
        return (0.05, "impassable", "#EF4444", "Directly blocked by verified on-ground hazard report")

    module = hazard_registry.get(disaster_type)
    return module.evaluate_edge(
        edge_attrs=edge_attrs,
        vehicle_class=vehicle_class,
        scenario_intensity=scenario_intensity,
    )


def evaluate_hazard_terrain_plausibility(hazard_type: str, region_data: Dict[str, Any]) -> Dict[str, Any]:
    """Checks whether a selected hazard fits the region's terrain/geography."""
    terrain = region_data.get("terrain", {})
    avg_slope = float(terrain.get("avg_slope_pct", 1.5))
    is_coastal = bool(region_data.get("is_coastal", False)) or region_data.get("id") in ("mumbai", "chennai", "kolkata")

    if hazard_type == "landslide" and avg_slope < 5.0:
        return {
            "plausible": False,
            "note": f"Unlikely in this area: {region_data.get('name', 'this region')} is a flat plain (avg slope {avg_slope}%).",
        }
    if hazard_type == "cyclone" and not is_coastal:
        return {
            "plausible": False,
            "note": f"Unlikely in this area: {region_data.get('name', 'this region')} is an inland city; severe rainfall or wind advisory may apply instead.",
        }
    return {"plausible": True, "note": None}


def suggest_hazard_from_signals(
    lat: float,
    lon: float,
    region_data: Dict[str, Any],
    weather_obs: Optional[Dict[str, Any]] = None,
    river_obs: Optional[Dict[str, Any]] = None,
    nearby_verified_reports: Optional[List[Dict[str, Any]]] = None,
    device_shaking_confirmed: bool = False,
) -> Dict[str, Any]:
    """
    Combines live weather, river discharge, verified nearby reports (~5 km, 6h),
    and optional confirmed device shaking into an honest hazard suggestion.
    Never auto-declares an earthquake from device motion alone.
    """
    scores: Dict[str, float] = {
        "flood": 0.0,
        "urban_waterlogging": 0.0,
        "severe_rainfall": 0.0,
        "cyclone": 0.0,
        "landslide": 0.0,
        "earthquake": 0.0,
    }
    reasons: List[str] = []
    sources_used: List[str] = []

    if weather_obs:
        sources_used.append("Open-Meteo Weather")
        rain_mm = float(weather_obs.get("rainfall_mm_h") or 0.0)
        wind_kph = float((weather_obs.get("raw") or {}).get("wind_speed_10m_kph") or 0.0)
        if rain_mm >= 20.0:
            scores["severe_rainfall"] += 0.45
            scores["urban_waterlogging"] += 0.40
            scores["flood"] += 0.30
            reasons.append(f"Heavy rainfall ({rain_mm:.1f} mm/h)")
        elif rain_mm >= 5.0:
            scores["urban_waterlogging"] += 0.30
            scores["severe_rainfall"] += 0.25
            reasons.append(f"Moderate rainfall ({rain_mm:.1f} mm/h)")
        if wind_kph >= 55.0:
            scores["cyclone"] += 0.45
            reasons.append(f"Strong winds ({wind_kph:.0f} km/h)")

    if river_obs:
        sources_used.append("Open-Meteo GloFAS River Discharge")
        discharge = float(river_obs.get("discharge_cumecs") or 0.0)
        if discharge >= 800.0:
            scores["flood"] += 0.50
            reasons.append(f"Elevated river discharge ({discharge:.0f} m³/s)")
        elif discharge >= 250.0:
            scores["flood"] += 0.25

    reports = nearby_verified_reports or []
    if reports:
        sources_used.append(f"Verified Field Reports ({len(reports)} within 5 km / 6h)")
        for rep in reports:
            ht = str(rep.get("hazard_type") or "").lower()
            if "flood" in ht or float(rep.get("water_depth_cm") or 0) >= 25:
                scores["flood"] += 0.35
                scores["urban_waterlogging"] += 0.25
            elif "landslide" in ht:
                scores["landslide"] += 0.45
            elif "quake" in ht or "bridge" in ht or "collapse" in ht:
                scores["earthquake"] += 0.30
            elif "cyclone" in ht or "tree" in ht:
                scores["cyclone"] += 0.30
        reasons.append(f"{len(reports)} verified nearby report(s)")

    if device_shaking_confirmed:
        sources_used.append("User-confirmed shaking signal (weak)")
        # Treat as a weak signal only — never auto-declare earthquake alone
        scores["earthquake"] += 0.25
        reasons.append("User-confirmed sudden shaking (weak signal)")

    top_hazard, top_score = max(scores.items(), key=lambda kv: kv[1])
    confidence = round(min(0.95, max(0.20, top_score)), 2)

    if top_score < 0.40:
        return {
            "suggested_hazard": "multi-hazard",
            "confidence": confidence,
            "is_multi_hazard": True,
            "reason": (
                "No single dominant live hazard signal detected; routing conservatively on combined risk."
                if not reasons
                else f"Low single-hazard confidence ({', '.join(reasons)}); using combined multi-hazard risk."
            ),
            "sources_used": sources_used or ["Regional Baseline"],
            "terrain_check": {"plausible": True, "note": None},
        }

    terrain_check = evaluate_hazard_terrain_plausibility(top_hazard, region_data)
    return {
        "suggested_hazard": top_hazard,
        "confidence": confidence,
        "is_multi_hazard": False,
        "reason": "; ".join(reasons) if reasons else f"Based on live telemetry for {region_data.get('name', 'area')}.",
        "sources_used": sources_used,
        "terrain_check": terrain_check,
    }
