"""
Collaborative Emergency Command Centre Service (Module 4).
Implements incident ownership & locking (preventing double-dispatch conflicts),
priority updates, resolution, assignment history, and live activity feed.
"""
from datetime import datetime, timedelta, timezone
from typing import Dict, Any, Optional, List
from fastapi import HTTPException, status

from raksh_path.db.database import (
    get_incident_by_id,
    update_incident_fields,
    write_audit_log,
    add_activity_event,
    get_activity_feed,
    get_assignment_history,
    record_assignment_history,
)
from raksh_path.core.updater import updater
from raksh_path.core.dispatch import dispatch_engine
from raksh_path.realtime.ws_manager import ws_manager


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _is_lock_active(incident: Dict[str, Any]) -> bool:
    claimed_by = incident.get("claimed_by")
    expires = incident.get("lock_expires_at")
    if not claimed_by or not expires:
        return False
    try:
        exp_dt = datetime.fromisoformat(expires.replace("Z", "+00:00"))
        return exp_dt > _now()
    except Exception:
        return False


def claim_incident(
    incident_id: str,
    actor_id: str,
    actor_role: str,
    ttl_minutes: int = 15,
    force_override: bool = False,
) -> Dict[str, Any]:
    inc = get_incident_by_id(incident_id)
    if not inc:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found")

    if _is_lock_active(inc) and inc.get("claimed_by") != actor_id:
        if not (force_override and actor_role in ("commander", "admin")):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"Incident '{incident_id}' is currently locked by '{inc.get('claimed_by')}' "
                    f"until {inc.get('lock_expires_at')}."
                ),
            )

    now = _now()
    expires_at = (now + timedelta(minutes=ttl_minutes)).isoformat()
    new_status = "claimed" if inc.get("status") == "pending" else inc.get("status")
    updated = update_incident_fields(
        incident_id,
        claimed_by=actor_id,
        claimed_at=now.isoformat(),
        lock_expires_at=expires_at,
        status=new_status,
    )

    write_audit_log(
        actor_id=actor_id,
        actor_role=actor_role,
        action="incident.claimed",
        target_type="incident",
        target_id=incident_id,
        details={"ttl_minutes": ttl_minutes, "force_override": force_override},
    )
    event = add_activity_event(
        event_type="incident_claimed",
        actor_id=actor_id,
        actor_role=actor_role,
        summary=f"{actor_id} claimed incident {incident_id} (lock expires in {ttl_minutes}m)",
        region_id=inc.get("region_id"),
        incident_id=incident_id,
        payload={"claimed_by": actor_id, "lock_expires_at": expires_at},
    )
    ws_manager.broadcast_sync(
        event_type="incident.claimed",
        payload={"incident": updated, "activity": event},
        region_id=inc.get("region_id"),
    )
    return {"success": True, "incident": updated}


def release_incident(
    incident_id: str,
    actor_id: str,
    actor_role: str,
) -> Dict[str, Any]:
    inc = get_incident_by_id(incident_id)
    if not inc:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found")

    if _is_lock_active(inc) and inc.get("claimed_by") != actor_id and actor_role not in ("commander", "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Only '{inc.get('claimed_by')}' or a Commander/Admin can release this lock.",
        )

    new_status = "pending" if inc.get("status") == "claimed" else inc.get("status")
    updated = update_incident_fields(
        incident_id,
        claimed_by=None,
        claimed_at=None,
        lock_expires_at=None,
        status=new_status,
    )

    write_audit_log(
        actor_id=actor_id,
        actor_role=actor_role,
        action="incident.released",
        target_type="incident",
        target_id=incident_id,
    )
    ws_manager.broadcast_sync(
        event_type="incident.released",
        payload={"incident": updated, "released_by": actor_id},
        region_id=inc.get("region_id"),
    )
    return {"success": True, "incident": updated}


def update_incident_priority(
    incident_id: str,
    severity: int,
    actor_id: str,
    actor_role: str,
    reason: Optional[str] = None,
) -> Dict[str, Any]:
    inc = get_incident_by_id(incident_id)
    if not inc:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found")

    old_sev = inc.get("severity")
    updated = update_incident_fields(incident_id, severity=severity)

    write_audit_log(
        actor_id=actor_id,
        actor_role=actor_role,
        action="incident.priority_updated",
        target_type="incident",
        target_id=incident_id,
        details={"old_severity": old_sev, "new_severity": severity, "reason": reason},
    )
    event = add_activity_event(
        event_type="incident_priority_updated",
        actor_id=actor_id,
        actor_role=actor_role,
        summary=f"Priority for {incident_id} changed from S{old_sev} to S{severity}",
        region_id=inc.get("region_id"),
        incident_id=incident_id,
        payload={"old_severity": old_sev, "new_severity": severity, "reason": reason},
    )
    ws_manager.broadcast_sync(
        event_type="incident.priority_updated",
        payload={"incident": updated, "activity": event},
        region_id=inc.get("region_id"),
    )
    return {"success": True, "incident": updated}


def resolve_incident(
    incident_id: str,
    actor_id: str,
    actor_role: str,
    resolution_notes: str = "Incident resolved",
) -> Dict[str, Any]:
    inc = get_incident_by_id(incident_id)
    if not inc:
        raise HTTPException(status_code=404, detail=f"Incident '{incident_id}' not found")

    now = _now().isoformat()
    updated = update_incident_fields(
        incident_id,
        status="resolved",
        resolved_at=now,
        claimed_by=None,
        lock_expires_at=None,
    )

    # Free any assigned active mission and unit
    for m_id, m in list(updater.active_missions.items()):
        if m.get("incident_id") == incident_id and m.get("status") != "resolved":
            m["status"] = "resolved"
            unit_id = m.get("unit", {}).get("unit_id")
            for u in dispatch_engine.fleet:
                if u["unit_id"] == unit_id:
                    u["status"] = "available"
                    u["current_incident_id"] = None
            record_assignment_history(
                incident_id=incident_id,
                unit_id=unit_id or "UNKNOWN",
                hospital_id=m.get("hospital", {}).get("id", "UNKNOWN"),
                assigned_by=actor_id,
                action="resolved",
                reason=resolution_notes,
            )

    write_audit_log(
        actor_id=actor_id,
        actor_role=actor_role,
        action="incident.resolved",
        target_type="incident",
        target_id=incident_id,
        details={"notes": resolution_notes},
    )
    event = add_activity_event(
        event_type="incident_resolved",
        actor_id=actor_id,
        actor_role=actor_role,
        summary=f"Incident {incident_id} marked RESOLVED by {actor_id}",
        region_id=inc.get("region_id"),
        incident_id=incident_id,
        payload={"resolution_notes": resolution_notes},
    )
    ws_manager.broadcast_sync(
        event_type="incident.resolved",
        payload={"incident": updated, "activity": event},
        region_id=inc.get("region_id"),
    )
    return {"success": True, "incident": updated}


def get_command_center_state(region_id: Optional[str] = None) -> Dict[str, Any]:
    return {
        "online_dispatchers": ws_manager.get_online_dispatchers(),
        "activity_feed": get_activity_feed(region_id=region_id, limit=60),
        "assignment_history": get_assignment_history(limit=60),
    }
