"""Phase 3 SQLite-backed operational workflows:
- Incident lifecycle (report, idempotent dedup, verify, assign, acknowledge, resolve, close, history)
- Facility & resource capacity management (operator-entered, distinct from OSM locations)
- Scoped audit log & isolated WebSocket event notifications

Never contacts real emergency services, never fabricates occupancy/beds/resources.
"""
import json
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

from raksh_path.api import staging
from raksh_path.config import DB_PATH
from raksh_path.core.security import get_current_user

router = APIRouter(prefix="/ops", dependencies=[Depends(get_current_user)])

REPORT_ROLES = {
    "citizen", "field_crew", "dispatcher", "district_officer", "commander", "gov_admin",
    "ambulance_crew", "ambulance_dispatcher", "safety_officer", "company_admin", "fleet_manager", "admin",
}
COMMAND_ROLES = {"dispatcher", "district_officer", "commander", "gov_admin", "admin"}
ACK_ROLES = {"field_crew", "ambulance_crew", "ambulance_dispatcher", "dispatcher", "district_officer", "commander", "gov_admin", "admin"}
RESOLVE_ROLES = {"field_crew", "ambulance_crew", "dispatcher", "district_officer", "commander", "gov_admin", "admin"}
FACILITY_EDIT_ROLES = {
    "hospital_admin", "hospital_operator", "ambulance_dispatcher",
    "depot_manager", "transport_officer", "district_officer", "commander", "gov_admin", "admin",
}
AUDIT_VIEW_ROLES = {"gov_admin", "commander", "district_officer", "company_admin", "hospital_admin", "admin"}

TRANSITIONS = {
    "verify": ({"reported"}, "verified", COMMAND_ROLES),
    "assign": ({"reported", "verified"}, "assigned", COMMAND_ROLES),
    "acknowledge": ({"assigned"}, "acknowledged", ACK_ROLES),
    "progress": ({"assigned", "acknowledged"}, None, ACK_ROLES),
    "resolve": ({"verified", "assigned", "acknowledged"}, "resolved", RESOLVE_ROLES),
    "close": ({"resolved"}, "closed", COMMAND_ROLES),
}


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _db_path() -> Path:
    custom = os.getenv("RAKSHAPATH_DB_PATH")
    if custom:
        p = Path(custom).expanduser().resolve()
    else:
        data_dir = os.getenv("RAKSHAPATH_DATA_DIR")
        p = (Path(data_dir).expanduser().resolve() / "raksh_path.db") if data_dir else DB_PATH
    p.parent.mkdir(parents=True, exist_ok=True)
    return p


def _conn() -> sqlite3.Connection:
    conn = sqlite3.connect(str(_db_path()), timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.execute("PRAGMA busy_timeout=15000;")
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS ops_incidents (
            id TEXT PRIMARY KEY,
            client_request_id TEXT,
            organization_id TEXT NOT NULL,
            region_id TEXT NOT NULL,
            facility_id TEXT,
            reporter_id TEXT NOT NULL,
            reporter_role TEXT NOT NULL,
            category TEXT NOT NULL,
            severity TEXT NOT NULL,
            title TEXT NOT NULL,
            description TEXT,
            lat REAL NOT NULL,
            lon REAL NOT NULL,
            status TEXT NOT NULL,
            assignee_id TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE(organization_id, client_request_id)
        );
        CREATE TABLE IF NOT EXISTS ops_incident_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            incident_id TEXT NOT NULL,
            actor_id TEXT NOT NULL,
            actor_role TEXT NOT NULL,
            action TEXT NOT NULL,
            from_status TEXT,
            to_status TEXT NOT NULL,
            note TEXT,
            timestamp_utc TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS ops_facilities (
            facility_key TEXT PRIMARY KEY,
            organization_id TEXT NOT NULL,
            region_id TEXT NOT NULL,
            facility_id TEXT,
            facility_type TEXT NOT NULL,
            name TEXT NOT NULL,
            beds_total INTEGER,
            beds_available INTEGER,
            shelter_capacity INTEGER,
            shelter_occupied INTEGER,
            ambulances_available INTEGER,
            resource_notes TEXT,
            operational_status TEXT NOT NULL,
            data_origin TEXT NOT NULL,
            updated_by TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            lat REAL,
            lon REAL
        );
        CREATE TABLE IF NOT EXISTS ops_facility_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            facility_key TEXT NOT NULL,
            actor_id TEXT NOT NULL,
            actor_role TEXT NOT NULL,
            changes_json TEXT NOT NULL,
            timestamp_utc TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS ops_audit_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            organization_id TEXT NOT NULL,
            region_id TEXT NOT NULL,
            facility_id TEXT,
            actor_id TEXT NOT NULL,
            actor_role TEXT NOT NULL,
            action TEXT NOT NULL,
            target_type TEXT NOT NULL,
            target_id TEXT NOT NULL,
            details_json TEXT,
            timestamp_utc TEXT NOT NULL
        );
        """
    )
    fac_cols = {row[1] for row in conn.execute("PRAGMA table_info(ops_facilities)").fetchall()}
    if "lat" not in fac_cols:
        conn.execute("ALTER TABLE ops_facilities ADD COLUMN lat REAL")
    if "lon" not in fac_cols:
        conn.execute("ALTER TABLE ops_facilities ADD COLUMN lon REAL")
    return conn


def _scope(user: Dict[str, Any]) -> tuple[str, str, Optional[str]]:
    org = user.get("organization_id") or ""
    reg = user.get("jurisdiction_id") or ""
    if not org or not reg:
        raise HTTPException(403, "Account missing organization or region scope")
    return org, reg, user.get("facility_id")


def _record_audit(conn: sqlite3.Connection, user: Dict[str, Any], action: str, target_type: str, target_id: str, details: Dict[str, Any]) -> None:
    org, reg, fac = _scope(user)
    conn.execute(
        "INSERT INTO ops_audit_log (organization_id, region_id, facility_id, actor_id, actor_role, action, target_type, target_id, details_json, timestamp_utc) VALUES (?,?,?,?,?,?,?,?,?,?)",
        (org, reg, fac, user["sub"], user["role"], action, target_type, target_id, json.dumps(details), _utc_now()),
    )


class IncidentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    category: Literal["flood", "waterlogging", "road_blockage", "landslide", "medical", "fire", "cyclone", "other"]
    severity: Literal["low", "moderate", "high", "critical"]
    title: str = Field(min_length=3, max_length=140)
    description: Optional[str] = Field(default=None, max_length=1000)
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    client_request_id: Optional[str] = Field(default=None, min_length=1, max_length=64)


class IncidentTransition(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["verify", "assign", "acknowledge", "progress", "resolve", "close"]
    assignee_id: Optional[str] = Field(default=None, max_length=80)
    note: Optional[str] = Field(default=None, max_length=500)
    expected_updated_at: Optional[str] = Field(default=None, max_length=64)


class FacilityUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    facility_type: Literal["hospital", "shelter", "ambulance_depot", "resource_hub"]
    name: str = Field(min_length=2, max_length=120)
    beds_total: Optional[int] = Field(default=None, ge=0, le=50000)
    beds_available: Optional[int] = Field(default=None, ge=0, le=50000)
    shelter_capacity: Optional[int] = Field(default=None, ge=0, le=100000)
    shelter_occupied: Optional[int] = Field(default=None, ge=0, le=100000)
    ambulances_available: Optional[int] = Field(default=None, ge=0, le=5000)
    resource_notes: Optional[str] = Field(default=None, max_length=500)
    operational_status: Literal["operational", "limited", "full", "closed", "unknown"] = "unknown"
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lon: Optional[float] = Field(default=None, ge=-180, le=180)


@router.get("/incidents")
def list_ops_incidents(
    status: Optional[str] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None, max_length=100),
    limit: int = Query(default=100, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    user: Dict[str, Any] = Depends(get_current_user),
):
    org, reg, _ = _scope(user)
    clauses = ["organization_id=?", "region_id=?"]
    params: List[Any] = [org, reg]
    if status:
        clauses.append("status=?")
        params.append(status)
    if severity:
        clauses.append("severity=?")
        params.append(severity)
    if category:
        clauses.append("category=?")
        params.append(category)
    if q and q.strip():
        clauses.append("(title LIKE ? OR COALESCE(description,'') LIKE ?)")
        like = f"%{q.strip()}%"
        params.extend([like, like])
    where = " AND ".join(clauses)
    with _conn() as conn:
        rows = conn.execute(
            f"SELECT * FROM ops_incidents WHERE {where} ORDER BY updated_at DESC LIMIT ? OFFSET ?",
            (*params, limit, offset),
        ).fetchall()
    return {"data_origin": "operator_entered", "organization_id": org, "region_id": reg, "incidents": [dict(r) for r in rows]}


@router.post("/incidents")
async def create_ops_incident(payload: IncidentCreate, user: Dict[str, Any] = Depends(get_current_user)):
    if user["role"] not in REPORT_ROLES:
        raise HTTPException(403, "Role not permitted to report incidents")
    org, reg, fac = _scope(user)
    now = _utc_now()
    with _conn() as conn:
        if payload.client_request_id:
            existing = conn.execute(
                "SELECT * FROM ops_incidents WHERE organization_id=? AND client_request_id=?",
                (org, payload.client_request_id),
            ).fetchone()
            if existing:
                return {"duplicate": True, "incident": dict(existing)}
        inc_id = f"INC-{uuid4().hex[:10].upper()}"
        conn.execute(
            """INSERT INTO ops_incidents (
                id, client_request_id, organization_id, region_id, facility_id,
                reporter_id, reporter_role, category, severity, title, description,
                lat, lon, status, assignee_id, created_at, updated_at
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                inc_id, payload.client_request_id, org, reg, fac,
                user["sub"], user["role"], payload.category, payload.severity,
                payload.title.strip(), payload.description, payload.lat, payload.lon,
                "reported", None, now, now,
            ),
        )
        conn.execute(
            "INSERT INTO ops_incident_history (incident_id, actor_id, actor_role, action, from_status, to_status, note, timestamp_utc) VALUES (?,?,?,?,?,?,?,?)",
            (inc_id, user["sub"], user["role"], "report", None, "reported", payload.title.strip(), now),
        )
        _record_audit(conn, user, "incident.created", "incident", inc_id, {"category": payload.category, "severity": payload.severity})
        conn.commit()
        row = conn.execute("SELECT * FROM ops_incidents WHERE id=?", (inc_id,)).fetchone()
    await staging.broadcast_scoped("ops.incident", org, reg, fac, {"incident_id": inc_id, "status": "reported"})
    return {"duplicate": False, "incident": dict(row)}


@router.post("/incidents/{incident_id}/transition")
async def transition_ops_incident(incident_id: str, payload: IncidentTransition, user: Dict[str, Any] = Depends(get_current_user)):
    org, reg, fac = _scope(user)
    allowed_from, target_status, allowed_roles = TRANSITIONS[payload.action]
    if user["role"] not in allowed_roles:
        raise HTTPException(403, f"Role '{user['role']}' not permitted for action '{payload.action}'")
    if payload.action == "assign" and not (payload.assignee_id or "").strip():
        raise HTTPException(422, "assignee_id required for assign action")
    now = _utc_now()
    with _conn() as conn:
        row = conn.execute("SELECT * FROM ops_incidents WHERE id=?", (incident_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Incident not found")
        if row["organization_id"] != org or row["region_id"] != reg:
            raise HTTPException(403, "Outside account scope")
        if row["status"] not in allowed_from:
            raise HTTPException(409, f"Cannot '{payload.action}' incident in status '{row['status']}'")
        if payload.expected_updated_at and row["updated_at"] != payload.expected_updated_at:
            raise HTTPException(409, "Incident was modified concurrently; please refresh")
        new_status = target_status if target_status is not None else row["status"]
        assignee = payload.assignee_id.strip() if payload.action == "assign" else row["assignee_id"]
        conn.execute(
            "UPDATE ops_incidents SET status=?, assignee_id=?, updated_at=? WHERE id=?",
            (new_status, assignee, now, incident_id),
        )
        conn.execute(
            "INSERT INTO ops_incident_history (incident_id, actor_id, actor_role, action, from_status, to_status, note, timestamp_utc) VALUES (?,?,?,?,?,?,?,?)",
            (incident_id, user["sub"], user["role"], payload.action, row["status"], new_status, payload.note, now),
        )
        _record_audit(conn, user, f"incident.{payload.action}", "incident", incident_id, {"from": row["status"], "to": new_status})
        if new_status in ("resolved", "closed"):
            has_tracking = conn.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='coord_tracking'").fetchone()
            if has_tracking:
                conn.execute("DELETE FROM coord_tracking WHERE incident_id=?", (incident_id,))
        conn.commit()
        updated = conn.execute("SELECT * FROM ops_incidents WHERE id=?", (incident_id,)).fetchone()
    await staging.broadcast_scoped("ops.incident", org, reg, fac, {"incident_id": incident_id, "status": new_status})
    return {"incident": dict(updated)}


@router.get("/incidents/{incident_id}/history")
def get_ops_incident_history(incident_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    org, reg, _ = _scope(user)
    with _conn() as conn:
        row = conn.execute("SELECT organization_id, region_id FROM ops_incidents WHERE id=?", (incident_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Incident not found")
        if row["organization_id"] != org or row["region_id"] != reg:
            raise HTTPException(403, "Outside account scope")
        hist = conn.execute("SELECT * FROM ops_incident_history WHERE incident_id=? ORDER BY id ASC", (incident_id,)).fetchall()
    return {"incident_id": incident_id, "history": [dict(h) for h in hist]}


@router.get("/facilities")
def list_ops_facilities(user: Dict[str, Any] = Depends(get_current_user)):
    org, reg, fac = _scope(user)
    with _conn() as conn:
        if user["role"] in ("hospital_admin", "hospital_operator", "ambulance_dispatcher", "depot_manager") and fac:
            rows = conn.execute(
                "SELECT * FROM ops_facilities WHERE organization_id=? AND region_id=? AND facility_id=? ORDER BY updated_at DESC",
                (org, reg, fac),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM ops_facilities WHERE organization_id=? AND region_id=? ORDER BY updated_at DESC",
                (org, reg),
            ).fetchall()
    return {
        "data_origin": "operator_entered",
        "note": "Operator-entered operational data; distinct from OpenStreetMap infrastructure locations.",
        "facilities": [dict(r) for r in rows],
    }


@router.put("/facilities/{facility_key}")
async def upsert_ops_facility(facility_key: str, payload: FacilityUpdate, user: Dict[str, Any] = Depends(get_current_user)):
    if user["role"] not in FACILITY_EDIT_ROLES:
        raise HTTPException(403, "Role not permitted to update facility capacity")
    if payload.beds_total is not None and payload.beds_available is not None and payload.beds_available > payload.beds_total:
        raise HTTPException(422, "beds_available cannot exceed beds_total")
    if payload.shelter_capacity is not None and payload.shelter_occupied is not None and payload.shelter_occupied > payload.shelter_capacity:
        raise HTTPException(422, "shelter_occupied cannot exceed shelter_capacity")
    org, reg, fac = _scope(user)
    scoped_key = f"{org}:{reg}:{fac or 'shared'}:{facility_key}"
    now = _utc_now()
    with _conn() as conn:
        existing = conn.execute("SELECT organization_id, region_id, facility_id FROM ops_facilities WHERE facility_key=?", (scoped_key,)).fetchone()
        if existing and (existing["organization_id"] != org or existing["region_id"] != reg or (fac and existing["facility_id"] != fac)):
            raise HTTPException(403, "Outside account facility scope")
        conn.execute(
            """INSERT INTO ops_facilities (
                facility_key, organization_id, region_id, facility_id, facility_type, name,
                beds_total, beds_available, shelter_capacity, shelter_occupied,
                ambulances_available, resource_notes, operational_status, data_origin,
                updated_by, updated_at, lat, lon
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(facility_key) DO UPDATE SET
                facility_type=excluded.facility_type, name=excluded.name,
                beds_total=excluded.beds_total, beds_available=excluded.beds_available,
                shelter_capacity=excluded.shelter_capacity, shelter_occupied=excluded.shelter_occupied,
                ambulances_available=excluded.ambulances_available, resource_notes=excluded.resource_notes,
                operational_status=excluded.operational_status, updated_by=excluded.updated_by, updated_at=excluded.updated_at,
                lat=excluded.lat, lon=excluded.lon""",
            (
                scoped_key, org, reg, fac, payload.facility_type, payload.name.strip(),
                payload.beds_total, payload.beds_available, payload.shelter_capacity, payload.shelter_occupied,
                payload.ambulances_available, payload.resource_notes, payload.operational_status,
                "operator_entered", user["sub"], now, payload.lat, payload.lon,
            ),
        )
        conn.execute(
            "INSERT INTO ops_facility_history (facility_key, actor_id, actor_role, changes_json, timestamp_utc) VALUES (?,?,?,?,?)",
            (scoped_key, user["sub"], user["role"], json.dumps(payload.model_dump()), now),
        )
        _record_audit(conn, user, "facility.updated", "facility", scoped_key, {"status": payload.operational_status})
        conn.commit()
        row = conn.execute("SELECT * FROM ops_facilities WHERE facility_key=?", (scoped_key,)).fetchone()
    await staging.broadcast_scoped("ops.facility", org, reg, fac, {"facility_key": scoped_key, "status": payload.operational_status})
    return {"facility": dict(row)}


@router.get("/facilities/{facility_key}/history")
def get_ops_facility_history(facility_key: str, user: Dict[str, Any] = Depends(get_current_user)):
    org, reg, fac = _scope(user)
    with _conn() as conn:
        row = conn.execute("SELECT organization_id, region_id, facility_id FROM ops_facilities WHERE facility_key=?", (facility_key,)).fetchone()
        if not row:
            raise HTTPException(404, "Facility record not found")
        if row["organization_id"] != org or row["region_id"] != reg or (fac and row["facility_id"] and row["facility_id"] != fac and user["role"] not in ("district_officer", "commander", "gov_admin", "admin")):
            raise HTTPException(403, "Outside account facility scope")
        hist = conn.execute("SELECT * FROM ops_facility_history WHERE facility_key=? ORDER BY id ASC", (facility_key,)).fetchall()
    return {"facility_key": facility_key, "history": [dict(h) for h in hist]}


@router.get("/audit")
def list_ops_audit(limit: int = Query(50, ge=1, le=200), user: Dict[str, Any] = Depends(get_current_user)):
    if user["role"] not in AUDIT_VIEW_ROLES:
        raise HTTPException(403, "Role not permitted to view audit log")
    org, reg, _ = _scope(user)
    with _conn() as conn:
        rows = conn.execute(
            "SELECT * FROM ops_audit_log WHERE organization_id=? AND region_id=? ORDER BY id DESC LIMIT ?",
            (org, reg, limit),
        ).fetchall()
    return {"organization_id": org, "region_id": reg, "entries": [dict(r) for r in rows]}
