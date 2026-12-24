"""
Advanced Field Crew Feedback & Reporting Service (Module 5).
Supports offline-first idempotent submissions, photo & voice note attachments,
strict verification workflow (pending -> verified/rejected/duplicate),
and ground-truth feedback into hazard map & ML training dataset ONLY after verification.
"""
import uuid
import logging
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional, Tuple

from raksh_path.core.routing import router
from raksh_path.core.flood_model import flood_model
from raksh_path.core.road_graph import haversine_distance_m
from raksh_path.db.database import (
    save_field_report,
    get_field_reports,
    get_field_report_by_id,
    update_field_report_verification,
    save_ml_feedback_sample,
    get_ml_feedback_samples,
    save_incident,
    add_activity_event,
    write_audit_log,
)
from raksh_path.realtime.ws_manager import ws_manager

logger = logging.getLogger("raksh_path.reporting")

VALID_VERIFICATION_STATUSES = (
    "pending",
    "under_verification",
    "community_confirmed",
    "verified",
    "action_in_progress",
    "resolved",
    "rejected",
    "duplicate",
)
VALID_ACCESSIBILITY = ("passable", "high_clearance_only", "impassable")


def evaluate_report_checks(
    region_id: str,
    reporter_id: str,
    hazard_type: str,
    lat: Optional[float],
    lon: Optional[float],
    created_ts: str,
) -> Dict[str, Any]:
    """
    Runs practical, non-destructive verification checks:
    - Location consistency against region center
    - Duplicate report detection & independent community confirmation count
    - Timestamp sanity check
    Never auto-rejects genuine reports based solely on heuristics or AI.
    """
    from raksh_path.regions import region_manager

    checks: Dict[str, Any] = {
        "location_consistent": True,
        "timestamp_valid": True,
        "is_potential_duplicate": False,
        "nearby_confirmations": 0,
        "recommended_stage": "submitted",
    }

    if lat is not None and lon is not None:
        try:
            reg = region_manager.get_region(region_id)
            center = reg.get("center")
            if isinstance(center, dict) and center.get("lat") is not None and center.get("lon") is not None:
                dist_km = haversine_distance_m(float(lat), float(lon), float(center["lat"]), float(center["lon"])) / 1000.0
                checks["location_consistent"] = dist_km <= 100.0
        except Exception:
            pass

    try:
        ts_dt = datetime.fromisoformat(str(created_ts).replace("Z", "+00:00"))
        if ts_dt.tzinfo is None:
            ts_dt = ts_dt.replace(tzinfo=timezone.utc)
        delta_sec = (datetime.now(timezone.utc) - ts_dt).total_seconds()
        checks["timestamp_valid"] = -600 <= delta_sec <= 86400
    except Exception:
        checks["timestamp_valid"] = True

    if lat is not None and lon is not None:
        recent = get_field_reports(region_id=region_id, limit=50)
        confirmers = set()
        for r in recent:
            if r.get("hazard_type") != hazard_type or r.get("lat") is None or r.get("lon") is None:
                continue
            d_m = haversine_distance_m(float(lat), float(lon), float(r["lat"]), float(r["lon"]))
            if d_m <= 250.0:
                if r.get("reporter_id") == reporter_id:
                    checks["is_potential_duplicate"] = True
                elif r.get("reporter_id"):
                    confirmers.add(r.get("reporter_id"))
        checks["nearby_confirmations"] = len(confirmers)
        if checks["nearby_confirmations"] >= 2:
            checks["recommended_stage"] = "community_confirmed"

    return checks


def _find_nearest_edge(lat: float, lon: float) -> Optional[Tuple[str, str, int, Dict[str, Any]]]:
    G = router.G
    best_edge = None
    best_dist = float("inf")
    for u, v, k, attrs in G.edges(keys=True, data=True):
        geom = attrs.get("geometry")
        if geom:
            for pt in geom:
                d = haversine_distance_m(lat, lon, pt[1], pt[0])
                if d < best_dist:
                    best_dist = d
                    best_edge = (u, v, k, attrs)
    return best_edge


def submit_field_report(
    region_id: str,
    reporter_id: str,
    reporter_callsign: str,
    reporter_role: str,
    report_type: str,
    hazard_type: str,
    u_node: Optional[str] = None,
    v_node: Optional[str] = None,
    lat: Optional[float] = None,
    lon: Optional[float] = None,
    water_depth_cm: Optional[float] = None,
    vehicle_accessibility: str = "impassable",
    severity: int = 3,
    description: str = "",
    photo_path: Optional[str] = None,
    voice_note_path: Optional[str] = None,
    client_report_id: Optional[str] = None,
    reported_at: Optional[str] = None,
    create_linked_incident: bool = True,
    data_origin: str = "live",
) -> Dict[str, Any]:
    """
    Persists a field crew report in `pending` state and optionally registers
    a linked incident in the Officer Command queue.
    NEVER modifies road passability or ML training datasets until verified.
    """
    if vehicle_accessibility not in VALID_ACCESSIBILITY:
        vehicle_accessibility = "impassable"

    created_ts = reported_at or datetime.now(timezone.utc).isoformat()
    checks = evaluate_report_checks(
        region_id=region_id,
        reporter_id=reporter_id,
        hazard_type=hazard_type,
        lat=lat,
        lon=lon,
        created_ts=created_ts,
    )
    report = {
        "id": f"FREP-{uuid.uuid4().hex[:8].upper()}",
        "client_report_id": client_report_id,
        "region_id": region_id,
        "reporter_id": reporter_id,
        "reporter_callsign": reporter_callsign,
        "reporter_role": reporter_role,
        "report_type": report_type,
        "hazard_type": hazard_type,
        "u_node": u_node,
        "v_node": v_node,
        "lat": lat,
        "lon": lon,
        "water_depth_cm": water_depth_cm,
        "vehicle_accessibility": vehicle_accessibility,
        "severity": max(1, min(5, int(severity))),
        "description": description,
        "photo_path": photo_path,
        "voice_note_path": voice_note_path,
        "verification_status": "pending",
        "data_origin": data_origin,
        "created_at": created_ts,
    }

    saved = save_field_report(report)
    saved["verification_checks"] = checks

    linked_incident = None
    if create_linked_incident and lat is not None and lon is not None:
        inc_id = f"INC-REP-{saved['id'].split('-')[-1]}"
        linked_incident = {
            "id": inc_id,
            "region_id": region_id,
            "lat": float(lat),
            "lon": float(lon),
            "incident_type": "water_rescue" if hazard_type in ("flooded_road", "deep_water") else "structural_collapse",
            "disaster_type": "flood" if hazard_type in ("flooded_road", "deep_water") else (
                "landslide" if hazard_type == "landslide" else "flood"
            ),
            "severity": max(1, min(5, int(severity))),
            "required_specialty": "trauma",
            "description": f"[{reporter_callsign} Report {saved['id']}] {hazard_type.replace('_', ' ').title()}: {description or 'Field hazard reported'}",
            "status": "pending",
            "data_origin": data_origin,
        }
        save_incident(linked_incident)
        saved["linked_incident_id"] = inc_id

    add_activity_event(
        event_type="report.submitted",
        actor_id=reporter_id,
        actor_role=reporter_role,
        summary=f"Field report {saved['id']} ({hazard_type}) submitted by {reporter_callsign} [Pending Verification]",
        region_id=region_id,
        incident_id=linked_incident["id"] if linked_incident else None,
        payload={"report_id": saved["id"], "hazard_type": hazard_type, "water_depth_cm": water_depth_cm},
        data_origin=data_origin,
    )

    ws_manager.broadcast_sync(
        event_type="report.submitted",
        payload=saved,
        region_id=region_id,
        data_origin=data_origin,
    )
    if linked_incident:
        ws_manager.broadcast_sync(
            event_type="incident.created",
            payload={"incident": linked_incident, "source_report_id": saved["id"]},
            region_id=region_id,
            data_origin=data_origin,
        )
    return saved


def verify_field_report(
    report_id: str,
    new_status: str,
    verifier_id: str,
    verifier_role: str,
    notes: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Transitions a field report to verified / rejected / duplicate.
    Only when verified does it update the hazard graph, record ML ground-truth feedback,
    and alert affected active vehicles.
    """
    if new_status not in ("verified", "rejected", "duplicate"):
        raise ValueError("Status must be 'verified', 'rejected', or 'duplicate'")

    existing = get_field_report_by_id(report_id)
    if not existing:
        raise ValueError(f"Field report '{report_id}' not found")

    updated = update_field_report_verification(
        report_id=report_id,
        verification_status=new_status,
        verified_by=verifier_id,
        notes=notes,
    )

    write_audit_log(
        actor_id=verifier_id,
        actor_role=verifier_role,
        action=f"field_report.{new_status}",
        target_type="field_report",
        target_id=report_id,
        details={"notes": notes, "hazard_type": existing.get("hazard_type")},
    )

    graph_updated = False
    ml_sample_recorded = False

    if new_status == "verified":
        region_id = existing.get("region_id", "prayagraj")
        if router.region_id != region_id:
            router.switch_region(region_id)

        G = router.G
        u_node = existing.get("u_node")
        v_node = existing.get("v_node")
        target_edge_attrs = None
        target_edge_id = None

        if u_node and v_node and G.has_edge(u_node, v_node):
            target_edge_attrs = G[u_node][v_node][0]
            if existing.get("vehicle_accessibility") == "impassable":
                G[u_node][v_node][0]["is_blocked_by_report"] = True
            if G.has_edge(v_node, u_node):
                if existing.get("vehicle_accessibility") == "impassable":
                    G[v_node][u_node][0]["is_blocked_by_report"] = True
            graph_updated = True
        elif existing.get("lat") is not None and existing.get("lon") is not None:
            nearest = _find_nearest_edge(float(existing["lat"]), float(existing["lon"]))
            if nearest:
                nu, nv, nk, nattrs = nearest
                target_edge_attrs = nattrs
                if existing.get("vehicle_accessibility") == "impassable":
                    G[nu][nv][nk]["is_blocked_by_report"] = True
                    if G.has_edge(nv, nu):
                        G[nv][nu][0]["is_blocked_by_report"] = True
                if existing.get("water_depth_cm") is not None:
                    G[nu][nv][nk]["observed_water_depth_m"] = float(existing["water_depth_cm"]) / 100.0
                graph_updated = True

        # Record verified observation for ML model evaluation & training dataset
        if target_edge_attrs is not None or existing.get("water_depth_cm") is not None:
            target_edge_id = (target_edge_attrs or {}).get("edge_id")
            predicted_depth_m = None
            if target_edge_attrs is not None:
                predicted_depth_m, _ = flood_model.predict_edge_flood(
                    edge_attrs=target_edge_attrs,
                    rainfall_1h_mm=30.0,
                    rainfall_3h_accum_mm=70.0,
                    river_surge_m=1.2,
                )
            observed_m = (
                round(float(existing["water_depth_cm"]) / 100.0, 3)
                if existing.get("water_depth_cm") is not None
                else None
            )
            save_ml_feedback_sample({
                "report_id": report_id,
                "region_id": region_id,
                "edge_id": target_edge_id,
                "predicted_depth_m": predicted_depth_m,
                "observed_depth_m": observed_m,
                "vehicle_accessibility": existing.get("vehicle_accessibility"),
                "label_verified": True,
            })
            ml_sample_recorded = True

        add_activity_event(
            event_type="road.closed" if existing.get("vehicle_accessibility") == "impassable" else "report.verified",
            actor_id=verifier_id,
            actor_role=verifier_role,
            summary=f"Verified report {report_id}: {existing.get('hazard_type')} ({existing.get('vehicle_accessibility')})",
            region_id=region_id,
            payload={"report_id": report_id, "graph_updated": graph_updated},
        )

        ws_manager.broadcast_sync(
            event_type="report.verified",
            payload={"report": updated, "graph_updated": graph_updated},
            region_id=region_id,
        )
        if existing.get("vehicle_accessibility") == "impassable":
            ws_manager.broadcast_sync(
                event_type="road.closed",
                payload={"report_id": report_id, "u_node": u_node, "v_node": v_node, "lat": existing.get("lat"), "lon": existing.get("lon")},
                region_id=region_id,
            )

    return {
        "success": True,
        "report": updated,
        "graph_updated": graph_updated,
        "ml_sample_recorded": ml_sample_recorded,
    }


def list_reports(
    region_id: Optional[str] = None,
    status_filter: Optional[str] = None,
    limit: int = 100,
) -> List[Dict[str, Any]]:
    return get_field_reports(region_id=region_id, status_filter=status_filter, limit=limit)


def list_ml_feedback(limit: int = 100) -> Dict[str, Any]:
    samples = get_ml_feedback_samples(limit=limit)
    paired = [s for s in samples if s.get("predicted_depth_m") is not None and s.get("observed_depth_m") is not None]
    mae = None
    if paired:
        mae = round(sum(abs(s["predicted_depth_m"] - s["observed_depth_m"]) for s in paired) / len(paired), 3)
    return {
        "samples_count": len(samples),
        "evaluated_pairs": len(paired),
        "observed_vs_predicted_mae_m": mae,
        "samples": samples,
    }
