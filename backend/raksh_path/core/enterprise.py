"""
Company Enterprise Module & B2B API Key Management for RakshaPath.
Enforces strict organization-level isolation so one company never accesses another's data.
Never invents savings, accidents prevented, or business metrics.
"""
import hashlib
import secrets
import uuid
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional

_ORGANIZATIONS: Dict[str, Dict[str, Any]] = {
    "ORG-DEMO-LOGISTICS": {
        "organization_id": "ORG-DEMO-LOGISTICS",
        "name": "Demo Logistics Partner",
        "plan": "pilot",
        "vehicle_limit": 50,
        "monthly_api_quota": 50000,
        "api_calls_this_month": 0,
    }
}

_COMPANY_VEHICLES: Dict[str, List[Dict[str, Any]]] = {
    "ORG-DEMO-LOGISTICS": [
        {
            "vehicle_id": "VEH-001",
            "organization_id": "ORG-DEMO-LOGISTICS",
            "registration": "UP-81-BT-1024",
            "category": "delivery_van",
            "assigned_driver_id": "DRV-001",
            "status": "active",
            "last_gps_at": None,
        }
    ]
}

_COMPANY_DRIVERS: Dict[str, List[Dict[str, Any]]] = {
    "ORG-DEMO-LOGISTICS": [
        {
            "driver_id": "DRV-001",
            "organization_id": "ORG-DEMO-LOGISTICS",
            "name": "Authorized Driver 01",
            "duty_status": "on_duty",
            "assigned_vehicle_id": "VEH-001",
        }
    ]
}

_DELAY_EVIDENCE: Dict[str, List[Dict[str, Any]]] = {
    "ORG-DEMO-LOGISTICS": []
}

_API_KEYS: Dict[str, Dict[str, Any]] = {}


def issue_org_api_key(org_id: str, label: str = "default", scopes: Optional[List[str]] = None) -> Dict[str, Any]:
    raw_key = f"rkp_live_{secrets.token_urlsafe(24)}"
    key_hash = hashlib.sha256(raw_key.encode("utf-8")).hexdigest()
    key_id = f"KEY-{uuid.uuid4().hex[:8].upper()}"
    rec = {
        "key_id": key_id,
        "organization_id": org_id,
        "label": label,
        "scopes": scopes or ["routes:read", "hazards:read", "incidents:write"],
        "key_hash": key_hash,
        "prefix": raw_key[:14] + "...",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "revoked": False,
        "usage_count": 0,
    }
    _API_KEYS[key_hash] = rec
    return {**rec, "api_key_once": raw_key}


def validate_org_api_key(raw_key: str) -> Optional[Dict[str, Any]]:
    if not raw_key:
        return None
    key_hash = hashlib.sha256(raw_key.encode("utf-8")).hexdigest()
    rec = _API_KEYS.get(key_hash)
    if not rec or rec.get("revoked"):
        return None
    rec["usage_count"] += 1
    org = _ORGANIZATIONS.get(rec["organization_id"])
    if org:
        org["api_calls_this_month"] += 1
    return rec


def get_company_dashboard(org_id: str) -> Dict[str, Any]:
    vehicles = _COMPANY_VEHICLES.get(org_id, [])
    drivers = _COMPANY_DRIVERS.get(org_id, [])
    evidence = _DELAY_EVIDENCE.get(org_id, [])
    org = _ORGANIZATIONS.get(org_id, {"organization_id": org_id, "name": org_id, "plan": "pilot"})
    return {
        "organization": org,
        "summary": {
            "registered_vehicles": len(vehicles),
            "registered_drivers": len(drivers),
            "active_vehicles": sum(1 for v in vehicles if v.get("status") == "active"),
            "delay_evidence_records": len(evidence),
            "api_calls_this_month": org.get("api_calls_this_month", 0),
        },
        "vehicles": vehicles,
        "drivers": drivers,
        "delay_evidence": evidence,
    }


def add_company_vehicle(org_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    veh = {
        "vehicle_id": f"VEH-{uuid.uuid4().hex[:6].upper()}",
        "organization_id": org_id,
        "registration": payload.get("registration") or "UNREGISTERED",
        "category": payload.get("category") or "delivery_van",
        "assigned_driver_id": payload.get("assigned_driver_id"),
        "status": payload.get("status") or "active",
        "last_gps_at": None,
    }
    _COMPANY_VEHICLES.setdefault(org_id, []).append(veh)
    return veh


def record_delay_evidence(org_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    ev = {
        "evidence_id": f"DLY-{uuid.uuid4().hex[:8].upper()}",
        "organization_id": org_id,
        "journey_id": payload.get("journey_id") or f"JRN-{uuid.uuid4().hex[:6].upper()}",
        "original_eta": payload.get("original_eta"),
        "estimated_delay_min": payload.get("estimated_delay_min", 0),
        "hazard_category": payload.get("hazard_category") or "waterlogging",
        "hazard_location": payload.get("hazard_location"),
        "source": payload.get("source") or "RakshaPath Hazard Feed",
        "verification_status": payload.get("verification_status") or "reported",
        "recorded_at": datetime.now(timezone.utc).isoformat(),
    }
    _DELAY_EVIDENCE.setdefault(org_id, []).append(ev)
    return ev
