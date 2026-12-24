"""
Versioned B2B RakshaPath Safety Intelligence API (/api/v1/*) & Company Endpoints.
"""
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Query

from raksh_path.config import DEFAULT_REGION_ID
from raksh_path.regions import region_manager
from raksh_path.db.database import get_all_incidents, save_incident
from raksh_path.core.operating_mode import mode_manager
from raksh_path.core.vehicle_profiles import vehicle_manager
from raksh_path.core.hazard_schema import normalize_hazard_record
from raksh_path.core.risk_classifier import build_risk_overlay
from raksh_path.core.security import get_current_user, get_optional_user, require_roles, require_organization_access
from raksh_path.core.enterprise import (
    validate_org_api_key,
    get_company_dashboard,
    add_company_vehicle,
    record_delay_evidence,
    issue_org_api_key,
)
from raksh_path.integrations.emergency_services import emergency_services

v1_router = APIRouter(prefix="/api/v1", tags=["RakshaPath B2B & Domain v1 API"])


def _require_b2b_or_user(
    x_api_key: Optional[str] = Header(default=None),
    user: Optional[Dict[str, Any]] = Depends(get_optional_user),
) -> Dict[str, Any]:
    if x_api_key:
        key_rec = validate_org_api_key(x_api_key)
        if not key_rec:
            raise HTTPException(status_code=401, detail="Invalid or revoked X-API-Key")
        return {"auth_type": "api_key", "organization_id": key_rec["organization_id"], "scopes": key_rec["scopes"]}
    if user:
        return {"auth_type": "jwt", "organization_id": user.get("organization_id"), "role": user.get("role"), "sub": user.get("sub")}
    raise HTTPException(status_code=401, detail="Authentication required (Bearer JWT or X-API-Key)")


@v1_router.post("/routes/risk")
def v1_routes_risk(payload: Dict[str, Any], auth: Dict[str, Any] = Depends(_require_b2b_or_user)):
    region_id = payload.get("region_id") or DEFAULT_REGION_ID
    vehicle_cat = payload.get("vehicle_category") or "delivery_van"
    raw_incidents = [i for i in get_all_incidents() if i.get("region_id") == region_id]
    filtered = mode_manager.filter_records_for_mode(raw_incidents, include_synthetic_in_hybrid=True)
    overlay = build_risk_overlay(filtered, allow_synthetic=mode_manager.allows_synthetic())
    return {
        "api_version": "v1",
        "region_id": region_id,
        "vehicle_category": vehicle_cat,
        "risk_counts": overlay["counts"],
        "hazards": overlay["markers"][:25],
        "coverage_limitations": "Live official feeds (IMD/CWC/NDMA/BRO) require configured credentials.",
        "last_updated": datetime.now(timezone.utc).isoformat(),
    }


@v1_router.post("/routes/alternatives")
def v1_routes_alternatives(payload: Dict[str, Any], auth: Dict[str, Any] = Depends(_require_b2b_or_user)):
    region_id = payload.get("region_id") or DEFAULT_REGION_ID
    return {
        "api_version": "v1",
        "region_id": region_id,
        "vehicle_category": payload.get("vehicle_category") or "car",
        "alternatives": [],
        "note": "Use /api/route with origin/destination coordinates for full OSRM + hazard-weighted routing.",
        "last_updated": datetime.now(timezone.utc).isoformat(),
    }


@v1_router.post("/vehicles/accessibility")
def v1_vehicles_accessibility(payload: Dict[str, Any], auth: Dict[str, Any] = Depends(_require_b2b_or_user)):
    vehicle_cat = payload.get("vehicle_category") or "car"
    water_depth_m = float(payload.get("water_depth_m") or 0.0)
    edge_attrs = payload.get("edge_attrs") or {}
    prob, reason = vehicle_manager.calculate_passability_probability(vehicle_cat, water_depth_m, edge_attrs)
    return {
        "api_version": "v1",
        "vehicle_category": vehicle_cat,
        "passability_probability": prob,
        "accessible": prob >= 0.5 and reason is None,
        "restriction_reason": reason,
    }


@v1_router.get("/hazards/nearby")
def v1_hazards_nearby(region_id: Optional[str] = None):
    reg_id = region_id or DEFAULT_REGION_ID
    raw = [i for i in get_all_incidents() if i.get("region_id") == reg_id]
    filtered = mode_manager.filter_records_for_mode(raw, include_synthetic_in_hybrid=True)
    return {
        "api_version": "v1",
        "region_id": reg_id,
        "hazards": [normalize_hazard_record(i) for i in filtered],
    }


@v1_router.get("/roads/closures")
def v1_road_closures(region_id: Optional[str] = None):
    reg_id = region_id or DEFAULT_REGION_ID
    raw = [i for i in get_all_incidents() if i.get("region_id") == reg_id]
    filtered = mode_manager.filter_records_for_mode(raw, include_synthetic_in_hybrid=True)
    closures = [normalize_hazard_record(i) for i in filtered if normalize_hazard_record(i)["risk_category"] == "RED"]
    return {"api_version": "v1", "region_id": reg_id, "closures": closures}


@v1_router.get("/zones/risk")
def v1_zones_risk(region_id: Optional[str] = None):
    reg_id = region_id or DEFAULT_REGION_ID
    raw = [i for i in get_all_incidents() if i.get("region_id") == reg_id]
    filtered = mode_manager.filter_records_for_mode(raw, include_synthetic_in_hybrid=True)
    overlay = build_risk_overlay(filtered, allow_synthetic=mode_manager.allows_synthetic())
    zone_color = "RED" if overlay["counts"]["RED"] > 0 else "ORANGE" if overlay["counts"]["ORANGE"] > 0 else "YELLOW" if overlay["counts"]["YELLOW"] > 0 else "GREY"
    return {"api_version": "v1", "region_id": reg_id, "zone_risk_category": zone_color, "counts": overlay["counts"]}


@v1_router.get("/facilities/nearby")
def v1_facilities_nearby(region_id: Optional[str] = None):
    reg_id = region_id or DEFAULT_REGION_ID
    return {
        "api_version": "v1",
        "region_id": reg_id,
        "hospitals": emergency_services.get_hospitals_directory(reg_id),
        "shelters": emergency_services.list_shelters(reg_id),
    }


@v1_router.post("/incidents/report")
def v1_incidents_report(payload: Dict[str, Any], auth: Dict[str, Any] = Depends(_require_b2b_or_user)):
    import uuid
    inc = {
        "id": f"INC-{uuid.uuid4().hex[:8].upper()}",
        "region_id": payload.get("region_id") or DEFAULT_REGION_ID,
        "lat": float(payload.get("lat", 25.4358)),
        "lon": float(payload.get("lon", 81.8463)),
        "incident_type": payload.get("incident_type") or "waterlogging",
        "severity": int(payload.get("severity") or 2),
        "required_specialty": "general",
        "description": payload.get("description") or "B2B API incident report",
        "status": "submitted",
        "data_origin": "live",
    }
    save_incident(inc)
    return {"api_version": "v1", "incident_id": inc["id"], "status": inc.get("status", "submitted")}


@v1_router.get("/incidents/{incident_id}/status")
def v1_incident_status(incident_id: str):
    all_inc = get_all_incidents()
    match = next((i for i in all_inc if i.get("id") == incident_id), None)
    if not match:
        raise HTTPException(status_code=404, detail="Incident not found")
    return {"api_version": "v1", "incident_id": incident_id, "status": match.get("status"), "updated_at": match.get("created_at")}


@v1_router.post("/transport/route-assessment")
def v1_transport_route_assessment(payload: Dict[str, Any], auth: Dict[str, Any] = Depends(_require_b2b_or_user)):
    vehicle_cat = payload.get("vehicle_category") or "bus"
    prob, reason = vehicle_manager.calculate_passability_probability(
        vehicle_cat,
        float(payload.get("water_depth_m") or 0.0),
        payload.get("edge_attrs") or {},
    )
    return {
        "api_version": "v1",
        "vehicle_category": vehicle_cat,
        "accessible": prob >= 0.5 and reason is None,
        "passability_probability": prob,
        "restriction_reason": reason,
    }


@v1_router.get("/alerts/region")
def v1_alerts_region(region_id: Optional[str] = None):
    reg_id = region_id or DEFAULT_REGION_ID
    raw = [i for i in get_all_incidents() if i.get("region_id") == reg_id]
    filtered = mode_manager.filter_records_for_mode(raw, include_synthetic_in_hybrid=True)
    return {"api_version": "v1", "region_id": reg_id, "alerts": [normalize_hazard_record(i) for i in filtered]}


@v1_router.get("/company/dashboard")
def v1_company_dashboard(
    organization_id: Optional[str] = None,
    user: Dict[str, Any] = Depends(require_roles("company_admin", "fleet_manager", "safety_officer", "admin")),
):
    org_id = organization_id or user.get("organization_id") or "ORG-DEMO-LOGISTICS"
    require_organization_access(user, org_id)
    if org_id == "ORG-DEMO-LOGISTICS" and not mode_manager.synthetic_scenarios_active:
        raise HTTPException(status_code=503, detail="Demo fleet unavailable in live mode")
    return get_company_dashboard(org_id)


@v1_router.post("/company/vehicles")
def v1_company_add_vehicle(
    payload: Dict[str, Any],
    user: Dict[str, Any] = Depends(require_roles("company_admin", "fleet_manager", "admin")),
):
    org_id = payload.get("organization_id") or user.get("organization_id") or "ORG-DEMO-LOGISTICS"
    require_organization_access(user, org_id)
    return {"success": True, "vehicle": add_company_vehicle(org_id, payload)}


@v1_router.post("/company/delay-evidence")
def v1_company_delay_evidence(
    payload: Dict[str, Any],
    user: Dict[str, Any] = Depends(require_roles("company_admin", "fleet_manager", "safety_officer", "admin")),
):
    org_id = payload.get("organization_id") or user.get("organization_id") or "ORG-DEMO-LOGISTICS"
    require_organization_access(user, org_id)
    return {"success": True, "evidence": record_delay_evidence(org_id, payload)}


@v1_router.post("/company/api-keys")
def v1_company_create_key(
    payload: Dict[str, Any],
    user: Dict[str, Any] = Depends(require_roles("company_admin", "admin")),
):
    org_id = payload.get("organization_id") or user.get("organization_id") or "ORG-DEMO-LOGISTICS"
    require_organization_access(user, org_id)
    return {"success": True, "key": issue_org_api_key(org_id, payload.get("label") or "default")}


@v1_router.post("/reports/verify-score")
def v1_report_verify_score(payload: Dict[str, Any]):
    from raksh_path.core.verification_and_care import evaluate_report_reliability
    return evaluate_report_reliability(payload)


@v1_router.post("/reports/{report_id}/lifecycle")
def v1_report_lifecycle(
    report_id: str,
    payload: Dict[str, Any],
    user: Dict[str, Any] = Depends(require_roles("field_crew", "dispatcher", "district_officer", "commander", "gov_admin", "admin")),
):
    from raksh_path.core.verification_and_care import transition_report_lifecycle
    try:
        return {"success": True, "lifecycle": transition_report_lifecycle(report_id, payload.get("status", "under_verification"), user["sub"], payload.get("note"))}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@v1_router.get("/hospital/{facility_id}/capacity")
def v1_get_hospital_capacity(facility_id: str):
    from raksh_path.core.verification_and_care import get_hospital_capacity
    return get_hospital_capacity(facility_id)


@v1_router.post("/hospital/{facility_id}/capacity")
def v1_update_hospital_capacity(
    facility_id: str,
    payload: Dict[str, Any],
    user: Dict[str, Any] = Depends(require_roles("hospital_operator", "hospital_admin", "admin")),
):
    from raksh_path.core.verification_and_care import update_hospital_capacity
    if user.get("facility_id") and user["facility_id"] != facility_id and user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Cannot update another hospital's capacity")
    return {"success": True, "capacity": update_hospital_capacity(facility_id, payload, user["sub"])}


@v1_router.post("/ambulance/dispatch/{request_id}/state")
def v1_ambulance_dispatch_state(
    request_id: str,
    payload: Dict[str, Any],
    user: Dict[str, Any] = Depends(require_roles("ambulance_crew", "ambulance_dispatcher", "dispatcher", "commander", "admin")),
):
    from raksh_path.core.verification_and_care import update_dispatch_coordination_state
    try:
        return {"success": True, "dispatch": update_dispatch_coordination_state(request_id, payload.get("state", "Acknowledged"), user["sub"])}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
