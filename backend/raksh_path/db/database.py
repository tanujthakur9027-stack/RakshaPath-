"""
SQLite Database Connection and Persistence Layer for RakshaPath 3.0.
Structured with standard SQL tables for seamless migration to PostgreSQL / PostGIS.
"""
import sqlite3
import json
import uuid
import logging
from datetime import datetime, timezone
from typing import List, Dict, Any, Optional
from raksh_path.config import DB_PATH

logger = logging.getLogger("raksh_path.database")

_SCHEMA_INITIALIZED = False


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _raw_connection() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), timeout=15.0)
    conn.row_factory = sqlite3.Row
    return conn


def get_db_connection() -> sqlite3.Connection:
    global _SCHEMA_INITIALIZED
    if not _SCHEMA_INITIALIZED:
        init_db()
    return _raw_connection()


def _ensure_column(cursor: sqlite3.Cursor, table: str, column: str, definition: str) -> None:
    cursor.execute(f"PRAGMA table_info({table})")
    existing = {row["name"] for row in cursor.fetchall()}
    if column not in existing:
        cursor.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")


def init_db() -> None:
    global _SCHEMA_INITIALIZED
    conn = _raw_connection()
    cursor = conn.cursor()

    # 1. Incidents table (extended for collaborative command & multi-disaster)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS incidents (
            id TEXT PRIMARY KEY,
            region_id TEXT NOT NULL,
            lat REAL NOT NULL,
            lon REAL NOT NULL,
            incident_type TEXT NOT NULL,
            severity INTEGER NOT NULL,
            required_specialty TEXT NOT NULL,
            description TEXT,
            status TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    _ensure_column(cursor, "incidents", "disaster_type", "TEXT DEFAULT 'flood'")
    _ensure_column(cursor, "incidents", "claimed_by", "TEXT")
    _ensure_column(cursor, "incidents", "claimed_at", "TEXT")
    _ensure_column(cursor, "incidents", "lock_expires_at", "TEXT")
    _ensure_column(cursor, "incidents", "data_origin", "TEXT DEFAULT 'simulation'")
    _ensure_column(cursor, "incidents", "contact_phone", "TEXT")
    _ensure_column(cursor, "incidents", "resolved_at", "TEXT")

    # 2. Dispatches table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS dispatches (
            id TEXT PRIMARY KEY,
            incident_id TEXT NOT NULL,
            unit_id TEXT NOT NULL,
            hospital_id TEXT NOT NULL,
            eta_minutes REAL NOT NULL,
            reliability_pct REAL NOT NULL,
            explanation TEXT,
            primary_route_json TEXT,
            backup_route_json TEXT,
            status TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (incident_id) REFERENCES incidents (id)
        )
    """)

    # 3. Legacy Crew Blockage Reports table (preserved for compatibility)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS crew_reports (
            id TEXT PRIMARY KEY,
            u_node TEXT NOT NULL,
            v_node TEXT NOT NULL,
            reason TEXT NOT NULL,
            reporter TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    # 4. Audit Logs (Module 13)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS audit_logs (
            id TEXT PRIMARY KEY,
            actor_id TEXT NOT NULL,
            actor_role TEXT NOT NULL,
            action TEXT NOT NULL,
            target_type TEXT,
            target_id TEXT,
            details_json TEXT,
            ip_address TEXT,
            created_at TEXT NOT NULL
        )
    """)

    # 5. Live Activity Feed (Module 4)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS activity_feed (
            id TEXT PRIMARY KEY,
            event_type TEXT NOT NULL,
            actor_id TEXT NOT NULL,
            actor_role TEXT NOT NULL,
            region_id TEXT,
            incident_id TEXT,
            summary TEXT NOT NULL,
            payload_json TEXT,
            data_origin TEXT DEFAULT 'live',
            created_at TEXT NOT NULL
        )
    """)

    # 6. Assignment History (Module 4 & 6)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS assignment_history (
            id TEXT PRIMARY KEY,
            incident_id TEXT NOT NULL,
            unit_id TEXT NOT NULL,
            hospital_id TEXT NOT NULL,
            assigned_by TEXT NOT NULL,
            action TEXT NOT NULL,
            eta_minutes REAL,
            reliability_pct REAL,
            reason TEXT,
            created_at TEXT NOT NULL
        )
    """)

    # 7. Dynamic Dispatch Re-optimization Proposals (Module 6)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS reoptimization_proposals (
            id TEXT PRIMARY KEY,
            region_id TEXT NOT NULL,
            incident_id TEXT NOT NULL,
            original_unit_id TEXT NOT NULL,
            original_hospital_id TEXT NOT NULL,
            proposed_unit_id TEXT NOT NULL,
            proposed_hospital_id TEXT NOT NULL,
            reason TEXT NOT NULL,
            original_eta_min REAL NOT NULL,
            proposed_eta_min REAL NOT NULL,
            eta_improvement_min REAL NOT NULL,
            reliability_gain_pct REAL NOT NULL,
            confirmation_status TEXT NOT NULL,
            decided_by TEXT,
            created_at TEXT NOT NULL,
            decided_at TEXT
        )
    """)

    # 8. Crew GPS Telemetry (Module 3)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS crew_telemetry (
            id TEXT PRIMARY KEY,
            unit_id TEXT NOT NULL,
            region_id TEXT NOT NULL,
            lat REAL NOT NULL,
            lon REAL NOT NULL,
            speed_kph REAL DEFAULT 0.0,
            heading REAL DEFAULT 0.0,
            accuracy_m REAL,
            battery_pct REAL,
            connectivity TEXT DEFAULT '4G',
            crew_status TEXT DEFAULT 'available',
            assigned_incident_id TEXT,
            gps_source TEXT DEFAULT 'device_gps',
            recorded_at TEXT NOT NULL
        )
    """)

    # 9. Advanced Field Crew Reports with Verification & Media (Module 5)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS field_reports (
            id TEXT PRIMARY KEY,
            client_report_id TEXT UNIQUE,
            region_id TEXT NOT NULL,
            reporter_id TEXT NOT NULL,
            reporter_callsign TEXT NOT NULL,
            reporter_role TEXT NOT NULL,
            report_type TEXT NOT NULL,
            hazard_type TEXT NOT NULL,
            u_node TEXT,
            v_node TEXT,
            lat REAL,
            lon REAL,
            water_depth_cm REAL,
            vehicle_accessibility TEXT,
            severity INTEGER DEFAULT 3,
            description TEXT,
            photo_path TEXT,
            voice_note_path TEXT,
            verification_status TEXT NOT NULL DEFAULT 'pending',
            verified_by TEXT,
            verified_at TEXT,
            verification_notes TEXT,
            data_origin TEXT DEFAULT 'live',
            created_at TEXT NOT NULL
        )
    """)

    # 10. ML Feedback Samples from Verified Reports (Module 5)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS ml_feedback_samples (
            id TEXT PRIMARY KEY,
            report_id TEXT NOT NULL,
            region_id TEXT NOT NULL,
            edge_id TEXT,
            predicted_depth_m REAL,
            observed_depth_m REAL,
            vehicle_accessibility TEXT,
            label_verified INTEGER DEFAULT 1,
            created_at TEXT NOT NULL
        )
    """)

    # 11. IoT & Field Sensor Nodes (Module 1)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS sensor_nodes (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            sensor_type TEXT NOT NULL,
            region_id TEXT NOT NULL,
            basin_id TEXT,
            state TEXT,
            district TEXT,
            lat REAL NOT NULL,
            lon REAL NOT NULL,
            gateway_id TEXT,
            status TEXT NOT NULL DEFAULT 'offline',
            last_heartbeat_at TEXT,
            warning_threshold_m REAL,
            danger_threshold_m REAL,
            metadata_json TEXT
        )
    """)

    # 12. Historical Sensor & Weather Observations (Module 1)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS sensor_observations (
            id TEXT PRIMARY KEY,
            sensor_id TEXT NOT NULL,
            source_id TEXT NOT NULL,
            region_id TEXT NOT NULL,
            water_level_m REAL,
            water_depth_cm REAL,
            discharge_cumecs REAL,
            rainfall_mm_h REAL,
            abnormal_change INTEGER DEFAULT 0,
            change_rate_m_h REAL,
            source_timestamp TEXT NOT NULL,
            synced_at TEXT NOT NULL,
            quality_flag TEXT DEFAULT 'ok',
            is_synthetic INTEGER DEFAULT 0,
            raw_json TEXT
        )
    """)

    # 13. Emergency Shelters (Module 9 & 10)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS shelters (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            region_id TEXT NOT NULL,
            district TEXT,
            lat REAL NOT NULL,
            lon REAL NOT NULL,
            capacity_total INTEGER NOT NULL,
            capacity_used INTEGER NOT NULL DEFAULT 0,
            facilities_json TEXT,
            status TEXT NOT NULL DEFAULT 'open',
            contact TEXT,
            updated_at TEXT NOT NULL
        )
    """)

    # 14. Civilian SOS & Live Location Sharing (Module 9)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS sos_requests (
            id TEXT PRIMARY KEY,
            region_id TEXT NOT NULL,
            lat REAL NOT NULL,
            lon REAL NOT NULL,
            hazard_type TEXT NOT NULL,
            description TEXT,
            contact_phone TEXT,
            emergency_contacts_json TEXT,
            user_confirmed INTEGER NOT NULL DEFAULT 1,
            gps_permission TEXT DEFAULT 'granted',
            delivery_status TEXT NOT NULL DEFAULT 'delivered',
            share_token TEXT,
            data_origin TEXT DEFAULT 'live',
            created_at TEXT NOT NULL
        )
    """)

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS location_shares (
            token TEXT PRIMARY KEY,
            sos_id TEXT,
            lat REAL NOT NULL,
            lon REAL NOT NULL,
            accuracy_m REAL,
            authorized_contacts_json TEXT,
            active INTEGER NOT NULL DEFAULT 1,
            updated_at TEXT NOT NULL,
            expires_at TEXT NOT NULL
        )
    """)

    conn.commit()
    conn.close()
    _SCHEMA_INITIALIZED = True
    logger.info("Initialized SQLite database schema (RakshaPath 3.0) successfully.")


# ----------------- INCIDENTS -----------------

def save_incident(incident: Dict[str, Any]) -> None:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        INSERT OR REPLACE INTO incidents (
            id, region_id, lat, lon, incident_type, severity,
            required_specialty, description, status, disaster_type,
            claimed_by, claimed_at, lock_expires_at, data_origin,
            contact_phone, resolved_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        incident["id"],
        incident.get("region_id", "prayagraj"),
        incident["lat"],
        incident["lon"],
        incident["incident_type"],
        incident["severity"],
        incident.get("required_specialty", "general"),
        incident.get("description", ""),
        incident.get("status", "pending"),
        incident.get("disaster_type", "flood"),
        incident.get("claimed_by"),
        incident.get("claimed_at"),
        incident.get("lock_expires_at"),
        incident.get("data_origin", "simulation"),
        incident.get("contact_phone"),
        incident.get("resolved_at"),
    ))
    conn.commit()
    conn.close()


def get_all_incidents() -> List[Dict[str, Any]]:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM incidents ORDER BY created_at DESC")
    rows = cursor.fetchall()
    conn.close()
    return [dict(r) for r in rows]


def get_incident_by_id(incident_id: str) -> Optional[Dict[str, Any]]:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM incidents WHERE id = ?", (incident_id,))
    row = cursor.fetchone()
    conn.close()
    return dict(row) if row else None


def update_incident_fields(incident_id: str, **fields: Any) -> Optional[Dict[str, Any]]:
    if not fields:
        return get_incident_by_id(incident_id)
    allowed = {
        "severity", "status", "claimed_by", "claimed_at", "lock_expires_at",
        "description", "disaster_type", "resolved_at"
    }
    updates = {k: v for k, v in fields.items() if k in allowed}
    if not updates:
        return get_incident_by_id(incident_id)
    set_clause = ", ".join(f"{k} = ?" for k in updates.keys())
    values = list(updates.values()) + [incident_id]
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute(f"UPDATE incidents SET {set_clause} WHERE id = ?", values)
    conn.commit()
    conn.close()
    return get_incident_by_id(incident_id)


# ----------------- AUDIT & ACTIVITY -----------------

def write_audit_log(
    actor_id: str,
    actor_role: str,
    action: str,
    target_type: Optional[str] = None,
    target_id: Optional[str] = None,
    details: Optional[Dict[str, Any]] = None,
    ip_address: Optional[str] = None,
) -> Dict[str, Any]:
    entry = {
        "id": f"AUD-{uuid.uuid4().hex[:10].upper()}",
        "actor_id": actor_id,
        "actor_role": actor_role,
        "action": action,
        "target_type": target_type,
        "target_id": target_id,
        "details_json": json.dumps(details or {}),
        "ip_address": ip_address,
        "created_at": _utc_now(),
    }
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, details_json, ip_address, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        entry["id"], entry["actor_id"], entry["actor_role"], entry["action"],
        entry["target_type"], entry["target_id"], entry["details_json"],
        entry["ip_address"], entry["created_at"],
    ))
    conn.commit()
    conn.close()
    entry["details"] = details or {}
    return entry


def get_audit_logs(limit: int = 100) -> List[Dict[str, Any]]:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?", (limit,))
    rows = [dict(r) for r in cursor.fetchall()]
    conn.close()
    for r in rows:
        try:
            r["details"] = json.loads(r.get("details_json") or "{}")
        except Exception:
            r["details"] = {}
    return rows


def add_activity_event(
    event_type: str,
    actor_id: str,
    actor_role: str,
    summary: str,
    region_id: Optional[str] = None,
    incident_id: Optional[str] = None,
    payload: Optional[Dict[str, Any]] = None,
    data_origin: str = "live",
) -> Dict[str, Any]:
    entry = {
        "id": f"ACT-{uuid.uuid4().hex[:10].upper()}",
        "event_type": event_type,
        "actor_id": actor_id,
        "actor_role": actor_role,
        "region_id": region_id,
        "incident_id": incident_id,
        "summary": summary,
        "payload_json": json.dumps(payload or {}),
        "data_origin": data_origin,
        "created_at": _utc_now(),
    }
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        INSERT INTO activity_feed (id, event_type, actor_id, actor_role, region_id, incident_id, summary, payload_json, data_origin, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        entry["id"], entry["event_type"], entry["actor_id"], entry["actor_role"],
        entry["region_id"], entry["incident_id"], entry["summary"],
        entry["payload_json"], entry["data_origin"], entry["created_at"],
    ))
    conn.commit()
    conn.close()
    entry["payload"] = payload or {}
    return entry


def get_activity_feed(region_id: Optional[str] = None, limit: int = 100) -> List[Dict[str, Any]]:
    conn = get_db_connection()
    cursor = conn.cursor()
    if region_id:
        cursor.execute(
            "SELECT * FROM activity_feed WHERE region_id = ? OR region_id IS NULL ORDER BY created_at DESC LIMIT ?",
            (region_id, limit),
        )
    else:
        cursor.execute("SELECT * FROM activity_feed ORDER BY created_at DESC LIMIT ?", (limit,))
    rows = [dict(r) for r in cursor.fetchall()]
    conn.close()
    for r in rows:
        try:
            r["payload"] = json.loads(r.get("payload_json") or "{}")
        except Exception:
            r["payload"] = {}
    return rows


# ----------------- ASSIGNMENT HISTORY & PROPOSALS -----------------

def record_assignment_history(
    incident_id: str,
    unit_id: str,
    hospital_id: str,
    assigned_by: str,
    action: str,
    eta_minutes: Optional[float] = None,
    reliability_pct: Optional[float] = None,
    reason: Optional[str] = None,
) -> Dict[str, Any]:
    entry = {
        "id": f"ASN-{uuid.uuid4().hex[:10].upper()}",
        "incident_id": incident_id,
        "unit_id": unit_id,
        "hospital_id": hospital_id,
        "assigned_by": assigned_by,
        "action": action,
        "eta_minutes": eta_minutes,
        "reliability_pct": reliability_pct,
        "reason": reason,
        "created_at": _utc_now(),
    }
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        INSERT INTO assignment_history (id, incident_id, unit_id, hospital_id, assigned_by, action, eta_minutes, reliability_pct, reason, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        entry["id"], entry["incident_id"], entry["unit_id"], entry["hospital_id"],
        entry["assigned_by"], entry["action"], entry["eta_minutes"],
        entry["reliability_pct"], entry["reason"], entry["created_at"],
    ))
    conn.commit()
    conn.close()
    return entry


def get_assignment_history(incident_id: Optional[str] = None, limit: int = 100) -> List[Dict[str, Any]]:
    conn = get_db_connection()
    cursor = conn.cursor()
    if incident_id:
        cursor.execute(
            "SELECT * FROM assignment_history WHERE incident_id = ? ORDER BY created_at DESC LIMIT ?",
            (incident_id, limit),
        )
    else:
        cursor.execute("SELECT * FROM assignment_history ORDER BY created_at DESC LIMIT ?", (limit,))
    rows = [dict(r) for r in cursor.fetchall()]
    conn.close()
    return rows


def save_reoptimization_proposal(proposal: Dict[str, Any]) -> Dict[str, Any]:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        INSERT OR REPLACE INTO reoptimization_proposals (
            id, region_id, incident_id, original_unit_id, original_hospital_id,
            proposed_unit_id, proposed_hospital_id, reason, original_eta_min,
            proposed_eta_min, eta_improvement_min, reliability_gain_pct,
            confirmation_status, decided_by, created_at, decided_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        proposal["id"], proposal["region_id"], proposal["incident_id"],
        proposal["original_unit_id"], proposal["original_hospital_id"],
        proposal["proposed_unit_id"], proposal["proposed_hospital_id"],
        proposal["reason"], proposal["original_eta_min"], proposal["proposed_eta_min"],
        proposal["eta_improvement_min"], proposal["reliability_gain_pct"],
        proposal.get("confirmation_status", "pending"), proposal.get("decided_by"),
        proposal.get("created_at", _utc_now()), proposal.get("decided_at"),
    ))
    conn.commit()
    conn.close()
    return proposal


def get_reoptimization_proposals(status_filter: Optional[str] = None, limit: int = 50) -> List[Dict[str, Any]]:
    conn = get_db_connection()
    cursor = conn.cursor()
    if status_filter:
        cursor.execute(
            "SELECT * FROM reoptimization_proposals WHERE confirmation_status = ? ORDER BY created_at DESC LIMIT ?",
            (status_filter, limit),
        )
    else:
        cursor.execute("SELECT * FROM reoptimization_proposals ORDER BY created_at DESC LIMIT ?", (limit,))
    rows = [dict(r) for r in cursor.fetchall()]
    conn.close()
    return rows


def get_reoptimization_proposal_by_id(proposal_id: str) -> Optional[Dict[str, Any]]:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM reoptimization_proposals WHERE id = ?", (proposal_id,))
    row = cursor.fetchone()
    conn.close()
    return dict(row) if row else None


# ----------------- CREW TELEMETRY -----------------

def save_crew_telemetry(sample: Dict[str, Any]) -> None:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        INSERT INTO crew_telemetry (
            id, unit_id, region_id, lat, lon, speed_kph, heading, accuracy_m,
            battery_pct, connectivity, crew_status, assigned_incident_id, gps_source, recorded_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        sample.get("id") or f"TEL-{uuid.uuid4().hex[:10].upper()}",
        sample["unit_id"],
        sample["region_id"],
        sample["lat"],
        sample["lon"],
        sample.get("speed_kph", 0.0),
        sample.get("heading", 0.0),
        sample.get("accuracy_m"),
        sample.get("battery_pct"),
        sample.get("connectivity", "4G"),
        sample.get("crew_status", "available"),
        sample.get("assigned_incident_id"),
        sample.get("gps_source", "device_gps"),
        sample.get("recorded_at", _utc_now()),
    ))
    conn.commit()
    conn.close()


def get_crew_telemetry_history(unit_id: str, limit: int = 50) -> List[Dict[str, Any]]:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute(
        "SELECT * FROM crew_telemetry WHERE unit_id = ? ORDER BY recorded_at DESC LIMIT ?",
        (unit_id, limit),
    )
    rows = [dict(r) for r in cursor.fetchall()]
    conn.close()
    return rows


# ----------------- FIELD REPORTS & ML FEEDBACK -----------------

def save_field_report(report: Dict[str, Any]) -> Dict[str, Any]:
    conn = get_db_connection()
    cursor = conn.cursor()
    client_id = report.get("client_report_id")
    if client_id:
        cursor.execute("SELECT * FROM field_reports WHERE client_report_id = ?", (client_id,))
        existing = cursor.fetchone()
        if existing:
            conn.close()
            return dict(existing)

    cursor.execute("""
        INSERT INTO field_reports (
            id, client_report_id, region_id, reporter_id, reporter_callsign, reporter_role,
            report_type, hazard_type, u_node, v_node, lat, lon, water_depth_cm,
            vehicle_accessibility, severity, description, photo_path, voice_note_path,
            verification_status, verified_by, verified_at, verification_notes, data_origin, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        report["id"], client_id, report["region_id"], report["reporter_id"],
        report["reporter_callsign"], report["reporter_role"], report["report_type"],
        report["hazard_type"], report.get("u_node"), report.get("v_node"),
        report.get("lat"), report.get("lon"), report.get("water_depth_cm"),
        report.get("vehicle_accessibility"), report.get("severity", 3),
        report.get("description"), report.get("photo_path"), report.get("voice_note_path"),
        report.get("verification_status", "pending"), report.get("verified_by"),
        report.get("verified_at"), report.get("verification_notes"),
        report.get("data_origin", "live"), report.get("created_at", _utc_now()),
    ))
    conn.commit()
    conn.close()
    return report


def get_field_reports(
    region_id: Optional[str] = None,
    status_filter: Optional[str] = None,
    limit: int = 100,
) -> List[Dict[str, Any]]:
    conn = get_db_connection()
    cursor = conn.cursor()
    clauses = []
    params: List[Any] = []
    if region_id:
        clauses.append("region_id = ?")
        params.append(region_id)
    if status_filter:
        clauses.append("verification_status = ?")
        params.append(status_filter)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    params.append(limit)
    cursor.execute(f"SELECT * FROM field_reports {where} ORDER BY created_at DESC LIMIT ?", params)
    rows = [dict(r) for r in cursor.fetchall()]
    conn.close()
    return rows


def get_field_report_by_id(report_id: str) -> Optional[Dict[str, Any]]:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM field_reports WHERE id = ?", (report_id,))
    row = cursor.fetchone()
    conn.close()
    return dict(row) if row else None


def update_field_report_verification(
    report_id: str,
    verification_status: str,
    verified_by: str,
    notes: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    now = _utc_now()
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        UPDATE field_reports
        SET verification_status = ?, verified_by = ?, verified_at = ?, verification_notes = ?
        WHERE id = ?
    """, (verification_status, verified_by, now, notes, report_id))
    conn.commit()
    conn.close()
    return get_field_report_by_id(report_id)


def save_ml_feedback_sample(sample: Dict[str, Any]) -> None:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        INSERT INTO ml_feedback_samples (
            id, report_id, region_id, edge_id, predicted_depth_m,
            observed_depth_m, vehicle_accessibility, label_verified, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        sample.get("id") or f"MLF-{uuid.uuid4().hex[:10].upper()}",
        sample["report_id"],
        sample["region_id"],
        sample.get("edge_id"),
        sample.get("predicted_depth_m"),
        sample.get("observed_depth_m"),
        sample.get("vehicle_accessibility"),
        1 if sample.get("label_verified", True) else 0,
        sample.get("created_at", _utc_now()),
    ))
    conn.commit()
    conn.close()


def get_ml_feedback_samples(limit: int = 200) -> List[Dict[str, Any]]:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM ml_feedback_samples ORDER BY created_at DESC LIMIT ?", (limit,))
    rows = [dict(r) for r in cursor.fetchall()]
    conn.close()
    return rows


# ----------------- SENSORS & OBSERVATIONS -----------------

def upsert_sensor_node(node: Dict[str, Any]) -> None:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        INSERT OR REPLACE INTO sensor_nodes (
            id, name, sensor_type, region_id, basin_id, state, district,
            lat, lon, gateway_id, status, last_heartbeat_at,
            warning_threshold_m, danger_threshold_m, metadata_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        node["id"], node["name"], node["sensor_type"], node["region_id"],
        node.get("basin_id"), node.get("state"), node.get("district"),
        node["lat"], node["lon"], node.get("gateway_id"),
        node.get("status", "offline"), node.get("last_heartbeat_at"),
        node.get("warning_threshold_m"), node.get("danger_threshold_m"),
        json.dumps(node.get("metadata") or {}),
    ))
    conn.commit()
    conn.close()


def get_sensor_nodes(region_id: Optional[str] = None) -> List[Dict[str, Any]]:
    conn = get_db_connection()
    cursor = conn.cursor()
    if region_id:
        cursor.execute("SELECT * FROM sensor_nodes WHERE region_id = ? ORDER BY name", (region_id,))
    else:
        cursor.execute("SELECT * FROM sensor_nodes ORDER BY region_id, name")
    rows = [dict(r) for r in cursor.fetchall()]
    conn.close()
    for r in rows:
        try:
            r["metadata"] = json.loads(r.get("metadata_json") or "{}")
        except Exception:
            r["metadata"] = {}
    return rows


def save_sensor_observation(obs: Dict[str, Any]) -> Dict[str, Any]:
    obs_id = obs.get("id") or f"OBS-{uuid.uuid4().hex[:10].upper()}"
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        INSERT INTO sensor_observations (
            id, sensor_id, source_id, region_id, water_level_m, water_depth_cm,
            discharge_cumecs, rainfall_mm_h, abnormal_change, change_rate_m_h,
            source_timestamp, synced_at, quality_flag, is_synthetic, raw_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        obs_id, obs["sensor_id"], obs["source_id"], obs["region_id"],
        obs.get("water_level_m"), obs.get("water_depth_cm"),
        obs.get("discharge_cumecs"), obs.get("rainfall_mm_h"),
        1 if obs.get("abnormal_change") else 0, obs.get("change_rate_m_h"),
        obs["source_timestamp"], obs.get("synced_at", _utc_now()),
        obs.get("quality_flag", "ok"), 1 if obs.get("is_synthetic") else 0,
        json.dumps(obs.get("raw") or {}),
    ))
    conn.commit()
    conn.close()
    obs["id"] = obs_id
    return obs


def get_sensor_observations(
    sensor_id: Optional[str] = None,
    region_id: Optional[str] = None,
    include_synthetic: bool = True,
    limit: int = 100,
) -> List[Dict[str, Any]]:
    conn = get_db_connection()
    cursor = conn.cursor()
    clauses = []
    params: List[Any] = []
    if sensor_id:
        clauses.append("sensor_id = ?")
        params.append(sensor_id)
    if region_id:
        clauses.append("region_id = ?")
        params.append(region_id)
    if not include_synthetic:
        clauses.append("is_synthetic = 0")
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    params.append(limit)
    cursor.execute(f"SELECT * FROM sensor_observations {where} ORDER BY synced_at DESC LIMIT ?", params)
    rows = [dict(r) for r in cursor.fetchall()]
    conn.close()
    return rows


# ----------------- SHELTERS & SOS -----------------

def upsert_shelter(shelter: Dict[str, Any]) -> Dict[str, Any]:
    now = _utc_now()
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        INSERT OR REPLACE INTO shelters (
            id, name, region_id, district, lat, lon,
            capacity_total, capacity_used, facilities_json, status, contact, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        shelter["id"], shelter["name"], shelter["region_id"], shelter.get("district"),
        shelter["lat"], shelter["lon"], shelter["capacity_total"],
        shelter.get("capacity_used", 0), json.dumps(shelter.get("facilities") or []),
        shelter.get("status", "open"), shelter.get("contact"), now,
    ))
    conn.commit()
    conn.close()
    shelter["updated_at"] = now
    return shelter


def get_shelters(region_id: Optional[str] = None) -> List[Dict[str, Any]]:
    conn = get_db_connection()
    cursor = conn.cursor()
    if region_id:
        cursor.execute("SELECT * FROM shelters WHERE region_id = ? ORDER BY name", (region_id,))
    else:
        cursor.execute("SELECT * FROM shelters ORDER BY region_id, name")
    rows = [dict(r) for r in cursor.fetchall()]
    conn.close()
    for r in rows:
        try:
            r["facilities"] = json.loads(r.get("facilities_json") or "[]")
        except Exception:
            r["facilities"] = []
        r["capacity_available"] = max(0, r["capacity_total"] - r["capacity_used"])
    return rows


def save_sos_request(sos: Dict[str, Any]) -> Dict[str, Any]:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        INSERT INTO sos_requests (
            id, region_id, lat, lon, hazard_type, description, contact_phone,
            emergency_contacts_json, user_confirmed, gps_permission, delivery_status,
            share_token, data_origin, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        sos["id"], sos["region_id"], sos["lat"], sos["lon"], sos["hazard_type"],
        sos.get("description"), sos.get("contact_phone"),
        json.dumps(sos.get("emergency_contacts") or []),
        1 if sos.get("user_confirmed", True) else 0,
        sos.get("gps_permission", "granted"),
        sos.get("delivery_status", "delivered"),
        sos.get("share_token"),
        sos.get("data_origin", "live"),
        sos.get("created_at", _utc_now()),
    ))
    conn.commit()
    conn.close()
    return sos


def upsert_location_share(share: Dict[str, Any]) -> Dict[str, Any]:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("""
        INSERT OR REPLACE INTO location_shares (
            token, sos_id, lat, lon, accuracy_m, authorized_contacts_json,
            active, updated_at, expires_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        share["token"], share.get("sos_id"), share["lat"], share["lon"],
        share.get("accuracy_m"), json.dumps(share.get("authorized_contacts") or []),
        1 if share.get("active", True) else 0,
        share["updated_at"], share["expires_at"],
    ))
    conn.commit()
    conn.close()
    return share


def get_location_share(token: str) -> Optional[Dict[str, Any]]:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM location_shares WHERE token = ?", (token,))
    row = cursor.fetchone()
    conn.close()
    if not row:
        return None
    d = dict(row)
    try:
        d["authorized_contacts"] = json.loads(d.get("authorized_contacts_json") or "[]")
    except Exception:
        d["authorized_contacts"] = []
    return d
