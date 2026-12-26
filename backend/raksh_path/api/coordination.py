"""Phase 4 Emergency Coordination:
- Authenticated Emergency SOS (explicit consent, idempotency, ack/cancel, linked incident)
- Human-supervised dispatch recommendations (transparent reasons, straight-line distance only)
- Atomic resource management (reservation/release/maintenance, no fabricated capacity)
- Consent-based responder GPS tracking (stale indicator, withdrawal/deletion)
- Incident-specific scoped communication & WebSocket broadcasts

Never contacts real emergency services, never fabricates road ETAs or safe routes.
"""
import sqlite3
from datetime import datetime, timezone
from typing import Any, Dict, List, Literal, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

from raksh_path.api import live_data, ops_workflows, staging
from raksh_path.core.security import get_current_user

router = APIRouter(prefix="/coord", dependencies=[Depends(get_current_user)])

COMMAND_ROLES = ops_workflows.COMMAND_ROLES
RESOURCE_ROLES = {
    "hospital_admin", "hospital_operator", "ambulance_dispatcher",
    "depot_manager", "transport_officer", "district_officer",
    "commander", "gov_admin", "fleet_manager", "company_admin", "admin",
}
TRACKING_ROLES = {"field_crew", "ambulance_crew", "ambulance_dispatcher", "dispatcher", "commander", "gov_admin", "admin"}
STALE_TRACKING_SEC = 120


def _conn() -> sqlite3.Connection:
    conn = ops_workflows._conn()
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS coord_sos (
            id TEXT PRIMARY KEY,
            client_request_id TEXT,
            incident_id TEXT,
            organization_id TEXT NOT NULL,
            region_id TEXT NOT NULL,
            reporter_id TEXT NOT NULL,
            reporter_role TEXT NOT NULL,
            category TEXT NOT NULL,
            description TEXT,
            lat REAL NOT NULL,
            lon REAL NOT NULL,
            location_consent INTEGER NOT NULL,
            status TEXT NOT NULL,
            acknowledged_by TEXT,
            acknowledged_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE(organization_id, client_request_id)
        );
        CREATE TABLE IF NOT EXISTS coord_resources (
            id TEXT PRIMARY KEY,
            organization_id TEXT NOT NULL,
            region_id TEXT NOT NULL,
            facility_id TEXT,
            name TEXT NOT NULL,
            resource_type TEXT NOT NULL,
            status TEXT NOT NULL,
            assigned_incident_id TEXT,
            lat REAL,
            lon REAL,
            capabilities TEXT,
            data_origin TEXT NOT NULL,
            updated_by TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS coord_tracking (
            user_id TEXT PRIMARY KEY,
            organization_id TEXT NOT NULL,
            region_id TEXT NOT NULL,
            facility_id TEXT,
            role TEXT NOT NULL,
            incident_id TEXT,
            lat REAL NOT NULL,
            lon REAL NOT NULL,
            accuracy_m REAL,
            consent INTEGER NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS coord_messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            incident_id TEXT NOT NULL,
            organization_id TEXT NOT NULL,
            region_id TEXT NOT NULL,
            sender_id TEXT NOT NULL,
            sender_role TEXT NOT NULL,
            message_type TEXT NOT NULL,
            body TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        """
    )
    return conn


class SOSCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    category: Literal["medical", "flood_rescue", "fire", "road_accident", "trapped", "other"]
    description: Optional[str] = Field(default=None, max_length=600)
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    location_consent: bool
    client_request_id: Optional[str] = Field(default=None, min_length=1, max_length=64)


class ResourceCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=2, max_length=100)
    resource_type: Literal["ambulance", "rescue_team", "fire_unit", "hospital_bed_pool", "shelter_unit", "transport_unit", "medical_supply"]
    status: Literal["available", "reserved", "assigned", "maintenance", "unknown"] = "unknown"
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lon: Optional[float] = Field(default=None, ge=-180, le=180)
    capabilities: Optional[str] = Field(default=None, max_length=200)


class ResourceStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["available", "reserved", "assigned", "maintenance", "unknown"]


class DispatchConfirm(BaseModel):
    model_config = ConfigDict(extra="forbid")
    incident_id: str = Field(min_length=3, max_length=64)
    resource_id: str = Field(min_length=3, max_length=64)


class TrackingUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    accuracy_m: Optional[float] = Field(default=None, ge=0, le=50000)
    incident_id: Optional[str] = Field(default=None, max_length=64)
    consent: bool


class MessageCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message_type: Literal["update", "instruction", "acknowledgement", "chat"] = "update"
    body: str = Field(min_length=1, max_length=1000)


_CAPABILITY_MATCH = {
    "medical": {"ambulance", "hospital_bed_pool", "medical_supply"},
    "flood_rescue": {"rescue_team", "transport_unit", "ambulance"},
    "flood": {"rescue_team", "transport_unit", "shelter_unit"},
    "waterlogging": {"rescue_team", "transport_unit"},
    "fire": {"fire_unit", "ambulance"},
    "road_blockage": {"rescue_team", "transport_unit"},
    "landslide": {"rescue_team", "ambulance"},
    "cyclone": {"shelter_unit", "rescue_team", "transport_unit"},
}


@router.post("/sos")
async def create_sos(payload: SOSCreate, user: Dict[str, Any] = Depends(get_current_user)):
    if not payload.location_consent:
        raise HTTPException(422, "Explicit location consent is required to submit SOS")
    org, reg, fac = ops_workflows._scope(user)
    now = ops_workflows._utc_now()
    with _conn() as conn:
        if payload.client_request_id:
            dup = conn.execute(
                "SELECT * FROM coord_sos WHERE organization_id=? AND client_request_id=?",
                (org, payload.client_request_id),
            ).fetchone()
            if dup:
                return {"duplicate": True, "external_services_notified": False, "sos": dict(dup)}
        sos_id = f"SOS-{uuid4().hex[:10].upper()}"
        inc_id = f"INC-{uuid4().hex[:10].upper()}"
        inc_cat = "medical" if payload.category == "medical" else ("fire" if payload.category == "fire" else ("flood" if payload.category == "flood_rescue" else "other"))
        conn.execute(
            """INSERT INTO ops_incidents (
                id, client_request_id, organization_id, region_id, facility_id,
                reporter_id, reporter_role, category, severity, title, description,
                lat, lon, status, assignee_id, created_at, updated_at
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                inc_id, f"sos:{sos_id}", org, reg, fac, user["sub"], user["role"],
                inc_cat, "critical", f"SOS: {payload.category}", payload.description,
                payload.lat, payload.lon, "reported", None, now, now,
            ),
        )
        conn.execute(
            """INSERT INTO coord_sos (
                id, client_request_id, incident_id, organization_id, region_id,
                reporter_id, reporter_role, category, description, lat, lon,
                location_consent, status, acknowledged_by, acknowledged_at, created_at, updated_at
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                sos_id, payload.client_request_id, inc_id, org, reg, user["sub"], user["role"],
                payload.category, payload.description, payload.lat, payload.lon,
                1, "active", None, None, now, now,
            ),
        )
        ops_workflows._record_audit(conn, user, "sos.created", "sos", sos_id, {"incident_id": inc_id, "category": payload.category})
        conn.commit()
        row = conn.execute("SELECT * FROM coord_sos WHERE id=?", (sos_id,)).fetchone()
    await staging.broadcast_scoped("coord.sos", org, reg, fac, {"sos_id": sos_id, "incident_id": inc_id, "status": "active"})
    return {
        "duplicate": False,
        "external_services_notified": False,
        "notice": "Simulated/staging SOS recorded only. Real emergency services were NOT contacted.",
        "sos": dict(row),
    }


@router.get("/sos")
def list_sos(user: Dict[str, Any] = Depends(get_current_user)):
    org, reg, _ = ops_workflows._scope(user)
    with _conn() as conn:
        if user["role"] in COMMAND_ROLES:
            rows = conn.execute("SELECT * FROM coord_sos WHERE organization_id=? AND region_id=? ORDER BY updated_at DESC LIMIT 100", (org, reg)).fetchall()
        else:
            rows = conn.execute("SELECT * FROM coord_sos WHERE organization_id=? AND region_id=? AND reporter_id=? ORDER BY updated_at DESC LIMIT 50", (org, reg, user["sub"])).fetchall()
    return {"external_services_notified": False, "sos": [dict(r) for r in rows]}


@router.post("/sos/{sos_id}/acknowledge")
async def ack_sos(sos_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    if user["role"] not in COMMAND_ROLES:
        raise HTTPException(403, "Only command/dispatcher roles can acknowledge SOS")
    org, reg, fac = ops_workflows._scope(user)
    now = ops_workflows._utc_now()
    with _conn() as conn:
        row = conn.execute("SELECT * FROM coord_sos WHERE id=?", (sos_id,)).fetchone()
        if not row:
            raise HTTPException(404, "SOS not found")
        if row["organization_id"] != org or row["region_id"] != reg:
            raise HTTPException(403, "Outside account scope")
        if row["status"] == "cancelled":
            raise HTTPException(409, "Cannot acknowledge a cancelled SOS")
        conn.execute("UPDATE coord_sos SET status='acknowledged', acknowledged_by=?, acknowledged_at=?, updated_at=? WHERE id=?", (user["sub"], now, now, sos_id))
        ops_workflows._record_audit(conn, user, "sos.acknowledged", "sos", sos_id, {})
        conn.commit()
        updated = conn.execute("SELECT * FROM coord_sos WHERE id=?", (sos_id,)).fetchone()
    await staging.broadcast_scoped("coord.sos", org, reg, fac, {"sos_id": sos_id, "status": "acknowledged"})
    return {"sos": dict(updated)}


@router.post("/sos/{sos_id}/cancel")
async def cancel_sos(sos_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    org, reg, fac = ops_workflows._scope(user)
    now = ops_workflows._utc_now()
    with _conn() as conn:
        row = conn.execute("SELECT * FROM coord_sos WHERE id=?", (sos_id,)).fetchone()
        if not row:
            raise HTTPException(404, "SOS not found")
        if row["organization_id"] != org or row["region_id"] != reg:
            raise HTTPException(403, "Outside account scope")
        if row["reporter_id"] != user["sub"] and user["role"] not in COMMAND_ROLES:
            raise HTTPException(403, "Not permitted to cancel this SOS")
        conn.execute("UPDATE coord_sos SET status='cancelled', updated_at=? WHERE id=?", (now, sos_id))
        ops_workflows._record_audit(conn, user, "sos.cancelled", "sos", sos_id, {})
        conn.commit()
        updated = conn.execute("SELECT * FROM coord_sos WHERE id=?", (sos_id,)).fetchone()
    await staging.broadcast_scoped("coord.sos", org, reg, fac, {"sos_id": sos_id, "status": "cancelled"})
    return {"sos": dict(updated)}


@router.get("/resources")
def list_resources(user: Dict[str, Any] = Depends(get_current_user)):
    org, reg, _ = ops_workflows._scope(user)
    with _conn() as conn:
        rows = conn.execute("SELECT * FROM coord_resources WHERE organization_id=? AND region_id=? ORDER BY updated_at DESC", (org, reg)).fetchall()
    return {"data_origin": "operator_entered", "resources": [dict(r) for r in rows]}


@router.post("/resources")
async def create_resource(payload: ResourceCreate, user: Dict[str, Any] = Depends(get_current_user)):
    if user["role"] not in RESOURCE_ROLES:
        raise HTTPException(403, "Role not permitted to manage resources")
    org, reg, fac = ops_workflows._scope(user)
    rid = f"RES-{uuid4().hex[:8].upper()}"
    now = ops_workflows._utc_now()
    with _conn() as conn:
        conn.execute(
            """INSERT INTO coord_resources (
                id, organization_id, region_id, facility_id, name, resource_type,
                status, assigned_incident_id, lat, lon, capabilities, data_origin,
                updated_by, updated_at
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (rid, org, reg, fac, payload.name.strip(), payload.resource_type, payload.status, None, payload.lat, payload.lon, payload.capabilities, "operator_entered", user["sub"], now),
        )
        ops_workflows._record_audit(conn, user, "resource.created", "resource", rid, {"type": payload.resource_type, "status": payload.status})
        conn.commit()
        row = conn.execute("SELECT * FROM coord_resources WHERE id=?", (rid,)).fetchone()
    await staging.broadcast_scoped("coord.resource", org, reg, fac, {"resource_id": rid, "status": payload.status})
    return {"resource": dict(row)}


@router.post("/resources/{resource_id}/status")
async def update_resource_status(resource_id: str, payload: ResourceStatusUpdate, user: Dict[str, Any] = Depends(get_current_user)):
    if user["role"] not in RESOURCE_ROLES:
        raise HTTPException(403, "Role not permitted to update resources")
    org, reg, fac = ops_workflows._scope(user)
    now = ops_workflows._utc_now()
    with _conn() as conn:
        row = conn.execute("SELECT * FROM coord_resources WHERE id=?", (resource_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Resource not found")
        if row["organization_id"] != org or row["region_id"] != reg:
            raise HTTPException(403, "Outside account scope")
        assigned = row["assigned_incident_id"] if payload.status == "assigned" else None
        conn.execute("UPDATE coord_resources SET status=?, assigned_incident_id=?, updated_by=?, updated_at=? WHERE id=?", (payload.status, assigned, user["sub"], now, resource_id))
        ops_workflows._record_audit(conn, user, "resource.status_updated", "resource", resource_id, {"status": payload.status})
        conn.commit()
        updated = conn.execute("SELECT * FROM coord_resources WHERE id=?", (resource_id,)).fetchone()
    await staging.broadcast_scoped("coord.resource", org, reg, fac, {"resource_id": resource_id, "status": payload.status})
    return {"resource": dict(updated)}


@router.get("/dispatch/recommend/{incident_id}")
def recommend_dispatch(incident_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    if user["role"] not in COMMAND_ROLES:
        raise HTTPException(403, "Only command/dispatcher roles can request dispatch recommendations")
    org, reg, _ = ops_workflows._scope(user)
    with _conn() as conn:
        inc = conn.execute("SELECT * FROM ops_incidents WHERE id=?", (incident_id,)).fetchone()
        if not inc:
            raise HTTPException(404, "Incident not found")
        if inc["organization_id"] != org or inc["region_id"] != reg:
            raise HTTPException(403, "Outside account scope")
        resources = conn.execute("SELECT * FROM coord_resources WHERE organization_id=? AND region_id=? AND status='available'", (org, reg)).fetchall()
    preferred = _CAPABILITY_MATCH.get(inc["category"], set())
    recs: List[Dict[str, Any]] = []
    for r in resources:
        reasons = ["status=available"]
        score = 10
        if r["resource_type"] in preferred:
            score += 40
            reasons.append(f"capability match for {inc['category']}")
        dist_km = None
        if r["lat"] is not None and r["lon"] is not None:
            dist_km = round(live_data._haversine_m(inc["lat"], inc["lon"], r["lat"], r["lon"]) / 1000.0, 2)
            score += max(0, int(30 - dist_km))
            reasons.append(f"straight-line distance {dist_km} km (no road ETA)")
        else:
            reasons.append("location unknown")
        recs.append({"resource_id": r["id"], "name": r["name"], "resource_type": r["resource_type"], "score": score, "distance_km": dist_km, "distance_type": "straight_line_km" if dist_km is not None else "unknown", "reasons": reasons})
    recs.sort(key=lambda x: -x["score"])
    return {"incident_id": incident_id, "requires_human_confirmation": True, "road_eta_available": False, "recommendations": recs}


@router.post("/dispatch/confirm")
async def confirm_dispatch(payload: DispatchConfirm, user: Dict[str, Any] = Depends(get_current_user)):
    if user["role"] not in COMMAND_ROLES:
        raise HTTPException(403, "Only command/dispatcher roles can confirm dispatch")
    org, reg, fac = ops_workflows._scope(user)
    now = ops_workflows._utc_now()
    with _conn() as conn:
        inc = conn.execute("SELECT * FROM ops_incidents WHERE id=?", (payload.incident_id,)).fetchone()
        if not inc:
            raise HTTPException(404, "Incident not found")
        if inc["organization_id"] != org or inc["region_id"] != reg:
            raise HTTPException(403, "Outside account scope")
        if inc["status"] not in ("reported", "verified"):
            raise HTTPException(409, f"Incident in status '{inc['status']}' cannot be assigned")
        cur = conn.execute(
            "UPDATE coord_resources SET status='assigned', assigned_incident_id=?, updated_by=?, updated_at=? WHERE id=? AND organization_id=? AND region_id=? AND status='available'",
            (payload.incident_id, user["sub"], now, payload.resource_id, org, reg),
        )
        if cur.rowcount != 1:
            raise HTTPException(409, "Resource is unavailable or already assigned")
        conn.execute("UPDATE ops_incidents SET status='assigned', assignee_id=?, updated_at=? WHERE id=?", (payload.resource_id, now, payload.incident_id))
        conn.execute(
            "INSERT INTO ops_incident_history (incident_id, actor_id, actor_role, action, from_status, to_status, note, timestamp_utc) VALUES (?,?,?,?,?,?,?,?)",
            (payload.incident_id, user["sub"], user["role"], "assign", inc["status"], "assigned", f"Assigned resource {payload.resource_id}", now),
        )
        ops_workflows._record_audit(conn, user, "dispatch.confirmed", "incident", payload.incident_id, {"resource_id": payload.resource_id})
        conn.commit()
    await staging.broadcast_scoped("ops.incident", org, reg, fac, {"incident_id": payload.incident_id, "status": "assigned", "resource_id": payload.resource_id})
    return {"assigned": True, "incident_id": payload.incident_id, "resource_id": payload.resource_id, "external_dispatch_sent": False}


@router.post("/tracking")
async def update_tracking(payload: TrackingUpdate, user: Dict[str, Any] = Depends(get_current_user)):
    if user["role"] not in TRACKING_ROLES:
        raise HTTPException(403, "Role not permitted for responder tracking")
    if not payload.consent:
        raise HTTPException(422, "Explicit tracking consent required")
    org, reg, fac = ops_workflows._scope(user)
    now = ops_workflows._utc_now()
    with _conn() as conn:
        conn.execute(
            """INSERT INTO coord_tracking (user_id, organization_id, region_id, facility_id, role, incident_id, lat, lon, accuracy_m, consent, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?)
               ON CONFLICT(user_id) DO UPDATE SET lat=excluded.lat, lon=excluded.lon, accuracy_m=excluded.accuracy_m, incident_id=excluded.incident_id, consent=1, updated_at=excluded.updated_at""",
            (user["sub"], org, reg, fac, user["role"], payload.incident_id, payload.lat, payload.lon, payload.accuracy_m, 1, now),
        )
        conn.commit()
    await staging.broadcast_scoped("coord.tracking", org, reg, fac, {"user_id": user["sub"], "lat": payload.lat, "lon": payload.lon, "updated_at": now})
    return {"tracking": True, "updated_at": now}


@router.get("/tracking")
def list_tracking(user: Dict[str, Any] = Depends(get_current_user)):
    org, reg, _ = ops_workflows._scope(user)
    now_dt = datetime.now(timezone.utc)
    with _conn() as conn:
        if user["role"] in COMMAND_ROLES:
            rows = conn.execute("SELECT * FROM coord_tracking WHERE organization_id=? AND region_id=?", (org, reg)).fetchall()
        else:
            rows = conn.execute("SELECT * FROM coord_tracking WHERE organization_id=? AND region_id=? AND user_id=?", (org, reg, user["sub"])).fetchall()
    out = []
    for r in rows:
        d = dict(r)
        dt = datetime.fromisoformat(d["updated_at"].replace("Z", "+00:00"))
        d["stale"] = (now_dt - dt).total_seconds() > STALE_TRACKING_SEC
        out.append(d)
    return {"responders": out}


@router.delete("/tracking")
async def delete_tracking(user: Dict[str, Any] = Depends(get_current_user)):
    org, reg, fac = ops_workflows._scope(user)
    with _conn() as conn:
        conn.execute("DELETE FROM coord_tracking WHERE user_id=? AND organization_id=?", (user["sub"], org))
        conn.commit()
    await staging.broadcast_scoped("coord.tracking", org, reg, fac, {"user_id": user["sub"], "deleted": True})
    return {"tracking": False, "deleted": True}


def _can_access_incident(user: Dict[str, Any], inc: sqlite3.Row) -> bool:
    if user["role"] in COMMAND_ROLES:
        return True
    if inc["reporter_id"] == user["sub"]:
        return True
    if inc["assignee_id"] == user["sub"]:
        return True
    return False


@router.post("/incidents/{incident_id}/messages")
async def post_message(incident_id: str, payload: MessageCreate, user: Dict[str, Any] = Depends(get_current_user)):
    org, reg, fac = ops_workflows._scope(user)
    now = ops_workflows._utc_now()
    with _conn() as conn:
        inc = conn.execute("SELECT organization_id, region_id, reporter_id, assignee_id FROM ops_incidents WHERE id=?", (incident_id,)).fetchone()
        if not inc:
            raise HTTPException(404, "Incident not found")
        if inc["organization_id"] != org or inc["region_id"] != reg or not _can_access_incident(user, inc):
            raise HTTPException(403, "Outside incident access scope")
        cur = conn.execute(
            "INSERT INTO coord_messages (incident_id, organization_id, region_id, sender_id, sender_role, message_type, body, created_at) VALUES (?,?,?,?,?,?,?,?)",
            (incident_id, org, reg, user["sub"], user["role"], payload.message_type, payload.body.strip(), now),
        )
        conn.commit()
        msg_id = cur.lastrowid
    await staging.broadcast_scoped("coord.message", org, reg, fac, {"incident_id": incident_id, "message_id": msg_id})
    return {"message": {"id": msg_id, "incident_id": incident_id, "sender_id": user["sub"], "sender_role": user["role"], "message_type": payload.message_type, "body": payload.body.strip(), "created_at": now}}


@router.get("/incidents/{incident_id}/messages")
def list_messages(incident_id: str, limit: int = Query(50, ge=1, le=200), user: Dict[str, Any] = Depends(get_current_user)):
    org, reg, _ = ops_workflows._scope(user)
    with _conn() as conn:
        inc = conn.execute("SELECT organization_id, region_id, reporter_id, assignee_id FROM ops_incidents WHERE id=?", (incident_id,)).fetchone()
        if not inc:
            raise HTTPException(404, "Incident not found")
        if inc["organization_id"] != org or inc["region_id"] != reg or not _can_access_incident(user, inc):
            raise HTTPException(403, "Outside incident access scope")
        rows = conn.execute("SELECT * FROM coord_messages WHERE incident_id=? ORDER BY id ASC LIMIT ?", (incident_id, limit)).fetchall()
    return {"incident_id": incident_id, "messages": [dict(r) for r in rows]}
