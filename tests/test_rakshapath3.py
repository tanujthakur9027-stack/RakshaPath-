"""
Comprehensive Integration & Unit Tests for RakshaPath 3.0 Modules 1-13
"""
import io
import uuid
import pytest
from fastapi.testclient import TestClient

from raksh_path.api.app import app
from raksh_path.core.operating_mode import mode_manager
from raksh_path.core.disaster_types import evaluate_multi_hazard_edge, hazard_registry
from raksh_path.core.dispatch import dispatch_engine
from raksh_path.core.updater import updater

client = TestClient(app)


def _get_token(user_id: str, role: str) -> str:
    resp = client.post("/auth/token", json={"user_id": user_id, "role": role})
    assert resp.status_code == 200
    return resp.json()["access_token"]


def test_rbac_auth_and_audit_logs():
    citizen_tok = _get_token("cit-1", "citizen")
    disp_tok = _get_token("disp-1", "dispatcher")
    cmd_tok = _get_token("cmd-1", "commander")

    # Citizen cannot read audit logs
    r_denied = client.get("/audit/logs", headers={"Authorization": f"Bearer {citizen_tok}"})
    assert r_denied.status_code == 403

    # Dispatcher and Commander can read audit logs
    r_disp = client.get("/audit/logs", headers={"Authorization": f"Bearer {disp_tok}"})
    assert r_disp.status_code == 200
    assert len(r_disp.json()["logs"]) >= 1

    r_cmd = client.get("/auth/me", headers={"Authorization": f"Bearer {cmd_tok}"})
    assert r_cmd.status_code == 200
    assert r_cmd.json()["user"]["role"] == "commander"


def test_websocket_connection_heartbeat_and_permissions():
    disp_tok = _get_token("disp-ws", "dispatcher")
    with client.websocket_connect(f"/ws?token={disp_tok}&region_id=prayagraj") as ws:
        welcome = ws.receive_json()
        assert welcome["event_type"] == "system.connected"
        assert welcome["payload"]["role"] == "dispatcher"
        assert welcome["payload"]["authenticated"] is True
        assert "event_id" in welcome
        assert "timestamp" in welcome

        presence = ws.receive_json()
        assert presence["event_type"] == "dispatcher.presence"

        # Heartbeat ping/pong
        ws.send_json({"type": "ping"})
        pong = ws.receive_json()
        assert pong["event_type"] == "system.pong"


def test_dynamic_dispatch_reoptimization_endpoint():
    resp = client.post("/dispatch/reoptimize?region_id=prayagraj&reason=Test+road+closure")
    assert resp.status_code == 200
    data = resp.json()
    assert data["success"] is True
    assert "thresholds" in data


def test_sensors_iot_ingestion_abnormal_detection_and_honest_adapters():
    # List sensors and adapters
    resp = client.get("/sensors?region_id=prayagraj")
    assert resp.status_code == 200
    data = resp.json()
    assert len(data["sensors"]) >= 2

    # Unconfigured official adapters must honestly report not_configured
    ext_by_id = {a["source_id"]: a for a in data["external_sources"]}
    assert ext_by_id["imd_radar"]["status"] in ("not_configured", "not_polled")
    assert ext_by_id["cwc_gauge"]["requires_credentials"] is True

    # Ingest two observations on river gauge to trigger abnormal rate-of-rise detection
    r1 = client.post("/sensors/IOT-PRYJ-RIV-01/ingest", json={
        "water_level_m": 84.10,
        "source_timestamp": "2026-11-28T10:00:00+00:00",
    })
    assert r1.status_code == 200
    assert r1.json()["success"] is True

    r2 = client.post("/sensors/IOT-PRYJ-RIV-01/ingest", json={
        "water_level_m": 85.90,
        "source_timestamp": "2026-11-28T10:30:00+00:00",
    })
    assert r2.status_code == 200
    assert r2.json()["abnormal_change"] is True

    # Historical observations persisted
    hist = client.get("/sensors/observations?sensor_id=IOT-PRYJ-RIV-01&limit=10")
    assert hist.status_code == 200
    assert len(hist.json()["observations"]) >= 2


def test_live_crew_gps_tracking_and_eta():
    # Before live GPS update, fleet marks live_gps_available = False (no fabricated GPS!)
    fleet_before = client.get("/fleet?region_id=prayagraj").json()["fleet"]
    amb = next(u for u in fleet_before if u["unit_id"] == "AMB-01")
    assert amb["gps_source"] == "station_base"
    assert amb["live_gps_available"] is False

    # Create an incident so AMB-01 or assigned unit can track ETA
    inc_resp = client.post("/incidents", json={
        "lat": 25.4430,
        "lon": 81.8550,
        "incident_type": "medical_emergency",
        "severity": 4,
        "required_specialty": "trauma",
        "region_id": "prayagraj",
    }).json()
    inc_id = inc_resp["incident"]["id"]

    # Send real GPS telemetry update
    crew_tok = _get_token("crew-amb01", "field_crew")
    gps_resp = client.post(
        "/telemetry/gps",
        headers={"Authorization": f"Bearer {crew_tok}"},
        json={
            "unit_id": "AMB-01",
            "region_id": "prayagraj",
            "lat": 25.4480,
            "lon": 81.8420,
            "speed_kph": 38.5,
            "battery_pct": 87.0,
            "connectivity": "4G",
            "crew_status": "en_route",
            "assigned_incident_id": inc_id,
        },
    )
    assert gps_resp.status_code == 200
    tel = gps_resp.json()["telemetry"]
    assert tel["gps_source"] == "device_gps"
    assert tel["current_eta_minutes"] is not None
    assert tel["current_eta_minutes"] > 0


def test_collaborative_command_center_locking_and_activity_feed():
    d1_tok = _get_token("dispatcher-alpha", "dispatcher")
    d2_tok = _get_token("dispatcher-beta", "dispatcher")
    cmd_tok = _get_token("commander-1", "commander")

    inc = client.post("/incidents", json={
        "lat": 25.4500,
        "lon": 81.8450,
        "incident_type": "medical_emergency",
        "severity": 3,
        "region_id": "prayagraj",
    }).json()["incident"]
    inc_id = inc["id"]

    # Dispatcher 1 claims incident
    c1 = client.post(
        f"/incidents/{inc_id}/claim",
        headers={"Authorization": f"Bearer {d1_tok}"},
        json={"ttl_minutes": 15},
    )
    assert c1.status_code == 200
    assert c1.json()["incident"]["claimed_by"] == "dispatcher-alpha"

    # Dispatcher 2 gets 409 Conflict when trying to claim locked incident
    c2 = client.post(
        f"/incidents/{inc_id}/claim",
        headers={"Authorization": f"Bearer {d2_tok}"},
        json={"ttl_minutes": 15},
    )
    assert c2.status_code == 409

    # Commander can update priority & resolve
    p_resp = client.patch(
        f"/incidents/{inc_id}/priority",
        headers={"Authorization": f"Bearer {cmd_tok}"},
        json={"severity": 5, "reason": "Escalated by field triage"},
    )
    assert p_resp.status_code == 200
    assert p_resp.json()["incident"]["severity"] == 5

    res_resp = client.post(
        f"/incidents/{inc_id}/resolve",
        headers={"Authorization": f"Bearer {cmd_tok}"},
        json={"resolution_notes": "Patient handed over at SRN Hospital"},
    )
    assert res_resp.status_code == 200
    assert res_resp.json()["incident"]["status"] == "resolved"

    state = client.get("/command-center/state?region_id=prayagraj").json()
    assert len(state["activity_feed"]) > 0


def test_field_crew_media_reporting_and_verification_gate():
    crew_tok = _get_token("crew-field-1", "field_crew")
    disp_tok = _get_token("disp-verify-1", "dispatcher")

    # Valid minimal PNG signature
    fake_png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
    client_rep_id = f"OFFLINE-{uuid.uuid4().hex[:8]}"

    resp = client.post(
        "/reports/field",
        headers={"Authorization": f"Bearer {crew_tok}"},
        data={
            "region_id": "prayagraj",
            "reporter_callsign": "RT-01",
            "report_type": "flooded_road",
            "hazard_type": "deep_water",
            "lat": "25.4415",
            "lon": "81.8735",
            "water_depth_cm": "62",
            "vehicle_accessibility": "impassable",
            "severity": "4",
            "description": "Submerged culvert near Daraganj",
            "client_report_id": client_rep_id,
        },
        files={"photo": ("flood.png", io.BytesIO(fake_png), "image/png")},
    )
    assert resp.status_code == 200
    rep = resp.json()["report"]
    assert rep["verification_status"] == "pending"
    assert rep["photo_path"].startswith("uploads/")

    # Offline idempotency: re-sending same client_report_id returns same report ID
    resp_dup = client.post(
        "/reports/field",
        headers={"Authorization": f"Bearer {crew_tok}"},
        data={
            "region_id": "prayagraj",
            "reporter_callsign": "RT-01",
            "report_type": "flooded_road",
            "hazard_type": "deep_water",
            "client_report_id": client_rep_id,
        },
    )
    assert resp_dup.status_code == 200
    assert resp_dup.json()["report"]["id"] == rep["id"]

    # Crew cannot verify own report
    v_forbidden = client.post(
        f"/reports/field/{rep['id']}/verify",
        headers={"Authorization": f"Bearer {crew_tok}"},
        json={"status": "verified"},
    )
    assert v_forbidden.status_code == 403

    # Dispatcher verifies report -> updates graph & logs ML feedback sample
    v_ok = client.post(
        f"/reports/field/{rep['id']}/verify",
        headers={"Authorization": f"Bearer {disp_tok}"},
        json={"status": "verified", "notes": "Confirmed via photo"},
    )
    assert v_ok.status_code == 200
    assert v_ok.json()["report"]["verification_status"] == "verified"
    assert v_ok.json()["ml_sample_recorded"] is True

    ml = client.get("/reports/ml-feedback").json()
    assert ml["samples_count"] >= 1


def test_multi_disaster_modules_6_categories():
    catalog = client.get("/disasters").json()["disasters"]
    ids = {d["id"] for d in catalog}
    assert {"flood", "earthquake", "landslide", "cyclone", "severe_rainfall", "urban_waterlogging"}.issubset(ids)

    # Ensure earthquake & landslide modules evaluate independently of flood LightGBM model
    edge = {"edge_id": "old_curzon_bridge", "name": "Curzon Bridge", "is_bridge": True, "hand_m": 8.0, "slope": 5.5, "elevation_m": 92.0}
    eq_prob, eq_status, _, eq_reason = evaluate_multi_hazard_edge(edge, disaster_type="earthquake", scenario_intensity=1.5)
    assert eq_status == "impassable"
    assert "bridge" in eq_reason.lower() or "seismic" in eq_reason.lower()

    ls_prob, ls_status, _, ls_reason = evaluate_multi_hazard_edge(edge, disaster_type="landslide", scenario_intensity=1.4)
    assert ls_status == "impassable"
    assert "rockfall" in ls_reason.lower() or "slope" in ls_reason.lower()


def test_operating_modes_and_predictive_route_alerts():
    # Switch to live mode cleanly, verify predictive route alerts check data sufficiency
    cmd_tok = _get_token("cmd-mode", "commander")
    try:
        r_live = client.post("/mode", headers={"Authorization": f"Bearer {cmd_tok}"}, json={"mode": "live", "reason": "Test live check"})
        assert r_live.status_code == 200
        assert r_live.json()["mode"] == "live"

        # Predictive route alerts in hybrid/simulation mode produce structured alerts with uncertainty
        client.post("/mode", headers={"Authorization": f"Bearer {cmd_tok}"}, json={"mode": "hybrid", "reason": "Restore hybrid"})
        alerts_resp = client.get("/predictions/route-alerts?region_id=prayagraj&hour=2.0").json()
        assert alerts_resp["success"] is True
        assert alerts_resp["data_sufficiency"] == "sufficient"
        if alerts_resp["alerts"]:
            first = alerts_resp["alerts"][0]
            assert "affected_corridor" in first
            assert "model_uncertainty" in first
            assert "recommended_alternative_route" in first
    finally:
        mode_manager.set_mode("hybrid", actor="test_cleanup")


def test_civilian_sos_shelters_hospitals_and_national_dashboard():
    # SOS requires confirmation
    bad_sos = client.post("/civilian/sos", json={
        "region_id": "prayagraj",
        "lat": 25.438,
        "lon": 81.852,
        "hazard_type": "flooded_road",
        "user_confirmed": False,
    })
    assert bad_sos.status_code == 400

    ok_sos = client.post("/civilian/sos", json={
        "region_id": "prayagraj",
        "lat": 25.438,
        "lon": 81.852,
        "hazard_type": "flooded_road",
        "user_confirmed": True,
        "enable_live_share": True,
        "emergency_contacts": [{"name": "Family", "phone": "+919999999999"}],
    })
    assert ok_sos.status_code == 200
    sos_data = ok_sos.json()
    assert sos_data["share_token"] is not None
    assert "dial_112" in sos_data["offline_fallback"]

    # Hospitals clearly declare demonstration_seed vs authorized_hmis
    hosps = client.get("/hospitals?region_id=prayagraj").json()
    assert len(hosps["hospitals"]) > 0
    assert "bed_availability_source" in hosps["hospitals"][0]

    # Shelters list & capacity update
    shelters = client.get("/shelters?region_id=prayagraj").json()["shelters"]
    assert len(shelters) >= 1
    sh_id = shelters[0]["id"]
    upd = client.patch(f"/shelters/{sh_id}", json={"capacity_used": 250}).json()
    assert upd["shelter"]["capacity_used"] == 250

    # National dashboard covers all 8 required basins
    nat = client.get("/national/dashboard").json()
    basin_ids = {b["basin_id"] for b in nat["basins"]}
    assert basin_ids == {"ganga", "brahmaputra", "indus", "godavari", "krishna", "mahanadi", "narmada", "cauvery"}

    # Operational status page endpoint
    ops = client.get("/ops/status").json()
    assert ops["api_status"] == "healthy"
    assert "websocket" in ops
    assert "model" in ops
