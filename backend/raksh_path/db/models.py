"""
Database Models & Pydantic Schemas for RakshaPath 3.0
"""
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field


# ----------------- AUTH & SECURITY -----------------

class AuthLoginRequest(BaseModel):
    user_id: str = Field(..., min_length=2, max_length=64)
    role: str = Field(..., description="citizen, field_crew, dispatcher, commander, admin")
    display_name: Optional[str] = None
    unit_id: Optional[str] = None
    passcode: Optional[str] = None


class OperatingModeRequest(BaseModel):
    mode: str = Field(..., description="simulation, live, or hybrid")
    reason: Optional[str] = ""


# ----------------- INCIDENTS & COLLABORATION -----------------

class IncidentCreate(BaseModel):
    lat: float = Field(..., ge=-90.0, le=90.0, description="Latitude of the emergency incident")
    lon: float = Field(..., ge=-180.0, le=180.0, description="Longitude of the emergency incident")
    incident_type: str = Field(
        default="medical_emergency",
        description="Type: medical_emergency, trapped_citizens, water_rescue, structural_collapse, trauma_severe"
    )
    disaster_type: str = Field(default="flood", description="flood, earthquake, landslide, cyclone, severe_rainfall, urban_waterlogging")
    severity: int = Field(default=3, ge=1, le=5, description="Severity from 1 (minor) to 5 (critical)")
    required_specialty: Optional[str] = Field(default="general", description="Hospital specialty: general, trauma, icu, pediatric")
    description: Optional[str] = Field(default="Monsoon flood emergency incident", description="Details or notes")
    region_id: Optional[str] = Field(default="prayagraj", description="Region / District ID")
    is_synthetic: Optional[bool] = Field(default=None, description="Explicitly mark synthetic scenario incident")


class IncidentClaimRequest(BaseModel):
    ttl_minutes: int = Field(default=15, ge=1, le=120)
    force_override: bool = Field(default=False)


class IncidentPriorityRequest(BaseModel):
    severity: int = Field(..., ge=1, le=5)
    reason: Optional[str] = None


class IncidentResolveRequest(BaseModel):
    resolution_notes: Optional[str] = "Incident resolved by command center"


# ----------------- SCENARIO & REPORTS -----------------

class ScenarioAdvanceRequest(BaseModel):
    hours_delta: float = Field(default=1.0, ge=0.1, le=6.0, description="Hours to advance timeline")


class ScenarioSelectRequest(BaseModel):
    scenario_id: str = Field(..., description="Scenario ID")
    start_hour: Optional[float] = Field(default=0.0, ge=0.0, le=6.0)


class BlockedRoadReportRequest(BaseModel):
    u_node: str = Field(..., description="Starting intersection node ID")
    v_node: str = Field(..., description="Ending intersection node ID")
    reason: str = Field(default="Submerged road / Debris blockage", description="Crew observation")
    reporter_callsign: str = Field(default="CREW-01", description="Emergency vehicle or crew callsign")


class OverrideDispatchRequest(BaseModel):
    incident_id: str
    unit_id: str
    hospital_id: str


class ReoptimizationDecisionRequest(BaseModel):
    decision: str = Field(..., description="approved or rejected")
    notes: Optional[str] = None


# ----------------- CREW GPS & TELEMETRY -----------------

class CrewGPSUpdateRequest(BaseModel):
    unit_id: str
    region_id: str = "prayagraj"
    lat: float = Field(..., ge=-90.0, le=90.0)
    lon: float = Field(..., ge=-180.0, le=180.0)
    speed_kph: Optional[float] = Field(default=0.0, ge=0.0, le=200.0)
    heading: Optional[float] = Field(default=0.0, ge=0.0, le=360.0)
    accuracy_m: Optional[float] = Field(default=None, ge=0.0)
    battery_pct: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    connectivity: Optional[str] = "4G"
    crew_status: Optional[str] = "available"
    assigned_incident_id: Optional[str] = None
    traffic_factor: Optional[float] = Field(default=1.0, ge=0.5, le=3.0)


class RouteChangeConfirmationRequest(BaseModel):
    unit_id: str
    mission_id: str
    confirmed: bool
    notes: Optional[str] = None


# ----------------- FIELD CREW REPORTS -----------------

class FieldReportVerifyRequest(BaseModel):
    status: str = Field(..., description="verified, rejected, or duplicate")
    notes: Optional[str] = None


# ----------------- SENSORS & IOT -----------------

class SensorIngestRequest(BaseModel):
    water_level_m: Optional[float] = None
    water_depth_cm: Optional[float] = Field(default=None, ge=0.0, le=2000.0)
    discharge_cumecs: Optional[float] = Field(default=None, ge=0.0)
    rainfall_mm_h: Optional[float] = Field(default=None, ge=0.0)
    source_timestamp: Optional[str] = None
    quality_flag: str = "ok"
    gateway_id: Optional[str] = None
    metadata: Optional[Dict[str, Any]] = None


# ----------------- SHELTERS & CIVILIAN SOS -----------------

class ShelterUpdateRequest(BaseModel):
    capacity_used: int = Field(..., ge=0)
    status: Optional[str] = None


class CivilianSOSRequest(BaseModel):
    region_id: str = "prayagraj"
    lat: float = Field(..., ge=-90.0, le=90.0)
    lon: float = Field(..., ge=-180.0, le=180.0)
    hazard_type: str = "flooded_road"
    description: Optional[str] = None
    contact_phone: Optional[str] = None
    disaster_type: str = "flood"
    user_confirmed: bool = True
    gps_permission: str = "granted"
    emergency_contacts: Optional[List[Dict[str, str]]] = None
    enable_live_share: bool = False


class LocationShareUpdateRequest(BaseModel):
    lat: float = Field(..., ge=-90.0, le=90.0)
    lon: float = Field(..., ge=-180.0, le=180.0)
    accuracy_m: Optional[float] = None
    active: bool = True
