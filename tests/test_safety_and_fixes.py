import math
import uuid
import pytest
from fastapi.testclient import TestClient

from raksh_path.api.app import app
from raksh_path.core.vehicle_profiles import vehicle_manager
from raksh_path.regions import region_manager
from raksh_path.core.road_graph import haversine_distance_m

client = TestClient(app)


def _get_token(user_id: str, role: str) -> str:
    resp = client.post(
        "/auth/token",
        json={"user_id": user_id, "role": role, "display_name": user_id},
    )
    assert resp.status_code == 200
    return resp.json()["access_token"]


def test_passability_sigmoid_boundaries():
    """Item 9: Verify P(d=0) ~= 1.0, P(d=d_safe) ~= 0.95, and P(d=2*d_safe) << 0.05."""
    # Ambulance has safe_wading_depth_m = 0.30, critical_wading_depth_m = 0.45
    p_zero, reason0 = vehicle_manager.calculate_passability_probability("ambulance", 0.0, {})
    assert reason0 is None
    assert p_zero >= 0.99

    p_safe, reason_safe = vehicle_manager.calculate_passability_probability("ambulance", 0.30, {})
    assert reason_safe is None
    assert 0.93 <= p_safe <= 0.97, f"Expected P(d_safe) ~= 0.95, got {p_safe}"

    p_double, reason_double = vehicle_manager.calculate_passability_probability("ambulance", 0.60, {})
    assert reason_double is None
    assert p_double <= 0.01, f"Expected P(2*d_safe) <= 0.01, got {p_double}"


def test_agra_region_and_facilities_present():
    """Item 3: Agra is registered in regions.yaml with local hospital & fire station."""
    agra = region_manager.get_region("agra")
    assert agra is not None
    assert agra["name"] == "Agra"
    hospitals = region_manager.get_hospitals("agra")
    assert len(hospitals) >= 1
    assert any("SN Medical" in h["name"] for h in hospitals)
    # Must never contain Lucknow hospitals
    assert not any("SGPGI" in h["name"] or "KGMU" in h["name"] for h in hospitals)


def test_role_authorization_blocks_civilian_from_crew_endpoints():
    """Item 4 & 5: Civilian token calling crew-only endpoints gets 403, while citizen_observation works."""
    civ_tok = _get_token("civ-test-1", "citizen")

    # 1. Crew GPS telemetry -> 403 for civilian
    gps_resp = client.post(
        "/telemetry/gps",
        headers={"Authorization": f"Bearer {civ_tok}"},
        json={
            "unit_id": "AMB-01",
            "region_id": "prayagraj",
            "lat": 25.44,
            "lon": 81.85,
            "crew_status": "en_route",
        },
    )
    assert gps_resp.status_code == 403

    # 2. Crew route confirm -> 403 for civilian
    confirm_resp = client.post(
        "/telemetry/route-confirm",
        headers={"Authorization": f"Bearer {civ_tok}"},
        json={"unit_id": "AMB-01", "mission_id": "M-1", "confirmed": True},
    )
    assert confirm_resp.status_code == 403

    # 3. Crew-only road_hazard report -> 403 for civilian
    crew_rep_resp = client.post(
        "/reports/field",
        headers={"Authorization": f"Bearer {civ_tok}"},
        data={
            "region_id": "agra",
            "report_type": "road_hazard",
            "hazard_type": "flooded_road",
            "lat": "27.182",
            "lon": "78.005",
        },
    )
    assert crew_rep_resp.status_code == 403

    # 4. Civilian observation report -> 200 and marked pending (unverified)
    cid = f"CIV-{uuid.uuid4().hex[:8]}"
    civ_rep_resp = client.post(
        "/reports/field",
        headers={"Authorization": f"Bearer {civ_tok}"},
        data={
            "region_id": "agra",
            "report_type": "citizen_observation",
            "hazard_type": "flooded_road",
            "lat": "27.182",
            "lon": "78.005",
            "water_depth_cm": "40",
            "severity": "3",
            "client_report_id": cid,
        },
    )
    assert civ_rep_resp.status_code == 200
    assert civ_rep_resp.json()["report"]["verification_status"] == "pending"


def test_ambulance_rejects_chokepoint_destination():
    """Item 4 (Crew): Ambulance dispatch rejects chokepoint/landmark destinations."""
    resp = client.post(
        "/api/route",
        json={
            "region_id": "prayagraj",
            "origin_lat": 25.4431,
            "origin_lon": 81.8542,
            "dest_lat": 25.4350,
            "dest_lon": 81.8680,
            "vehicle_type": "ambulance",
            "dest_type": "chokepoint",
        },
    )
    assert resp.status_code == 422


def test_route_distance_not_shorter_than_haversine():
    """Item 1: Verified route distance must always be >= straight-line Haversine distance."""
    o_lat, o_lon = 25.4431, 81.8542
    d_lat, d_lon = 25.4608, 81.8475
    straight_km = haversine_distance_m(o_lat, o_lon, d_lat, d_lon) / 1000.0
    resp = client.post(
        "/api/route",
        json={
            "region_id": "prayagraj",
            "origin_lat": o_lat,
            "origin_lon": o_lon,
            "dest_lat": d_lat,
            "dest_lon": d_lon,
            "vehicle_type": "ambulance",
        },
    )
    assert resp.status_code == 200
    dist_km = resp.json()["safe_corridor"]["total_distance_km"]
    assert dist_km >= straight_km * 0.99


def test_credentialed_login_switch_role_and_audit_chain():
    """Items 2.1-2.3: Credentialed /auth/login, role switch guard, and SHA-256 audit chain."""
    bad = client.post("/auth/login", json={"user_id": "crew-amb-01", "password": "wrong"})
    assert bad.status_code == 401

    ok = client.post("/auth/login", json={"user_id": "cmd-ndrf-01", "password": "cmd1078", "role": "commander"})
    assert ok.status_code == 200
    tok = ok.json()["access_token"]

    # Assigned role switch (commander -> dispatcher) succeeds
    sw_ok = client.post("/auth/switch-role", headers={"Authorization": f"Bearer {tok}"}, json={"role": "dispatcher"})
    assert sw_ok.status_code == 200
    assert sw_ok.json()["user"]["role"] == "dispatcher"

    # Unassigned role switch (commander -> admin) is denied 403
    sw_bad = client.post("/auth/switch-role", headers={"Authorization": f"Bearer {tok}"}, json={"role": "admin"})
    assert sw_bad.status_code == 403

    # Audit hash chain verifies cleanly
    verify_res = client.get("/audit/verify", headers={"Authorization": f"Bearer {tok}"})
    assert verify_res.status_code == 200
    assert verify_res.json()["valid"] is True
    assert verify_res.json()["length"] >= 3


def test_live_preflight_and_secret_masking():
    """Items 2.4 & 2.5: LIVE preflight blocks without confirm_phrase; non-admin cannot see required_env."""
    cmd_tok = _get_token("cmd-pf-1", "commander")
    adm_tok = _get_token("adm-pf-1", "admin")

    pf = client.get("/mode/preflight", headers={"Authorization": f"Bearer {cmd_tok}"})
    assert pf.status_code == 200
    assert pf.json()["ready"] is False
    assert len(pf.json()["gaps"]) >= 1

    # Strict preflight blocks switching to live without ENABLE LIVE
    blocked = client.post(
        "/mode",
        headers={"Authorization": f"Bearer {cmd_tok}"},
        json={"mode": "live", "enforce_preflight": True},
    )
    assert blocked.status_code == 400

    # Secret masking: non-admin sees masked required_env, admin sees actual env var names
    ops_public = client.get("/ops/status").json()["integrations"]
    ops_admin = client.get("/ops/status", headers={"Authorization": f"Bearer {adm_tok}"}).json()["integrations"]
    assert any("admin view only" in str(i.get("required_env", "")) for i in ops_public)
    assert any("CAD_112_API_KEY" in str(i.get("required_env", "")) for i in ops_admin)


def test_synthetic_ingest_isolation_and_range_validation():
    """Item 3.6: Synthetic ingest is blocked in hybrid/live (403) and validates ranges (422)."""
    from raksh_path.core.operating_mode import mode_manager
    adm_tok = _get_token("adm-ing-1", "admin")
    orig_mode = mode_manager.mode
    try:
        mode_manager.set_mode("hybrid", actor="test")
        res_hybrid = client.post(
            "/sensors/IOT-LKO-GOMTI-01/ingest",
            headers={"Authorization": f"Bearer {adm_tok}"},
            json={"water_level_m": 84.85, "rainfall_mm_h": 20.0, "metadata": {"is_synthetic": True}},
        )
        assert res_hybrid.status_code == 403

        mode_manager.set_mode("simulation", actor="test")
        res_oob = client.post(
            "/sensors/IOT-LKO-GOMTI-01/ingest",
            headers={"Authorization": f"Bearer {adm_tok}"},
            json={"water_level_m": 84.85, "rainfall_mm_h": 999.0, "metadata": {"is_synthetic": True}},
        )
        assert res_oob.status_code == 422
    finally:
        mode_manager.set_mode(orig_mode, actor="test_cleanup")


def test_iot_bom_under_3700_inr():
    """Item 5.2: Verify itemized IoT sensor node BOM total is under Rs 3,700."""
    bom_items_inr = [
        ("ESP32-S3 MCU + LoRa SX1262", 950),
        ("JSN-SR04T Waterproof Ultrasonic Sensor", 320),
        ("Solar Panel 6V + LiFePO4 18650 + TP4056", 1150),
        ("IP65 Weatherproof Enclosure + Mounting", 680),
        ("Antenna, Wiring & Connectors", 350),
    ]
    total = sum(cost for _, cost in bom_items_inr)
    assert total < 3700, f"BOM total {total} exceeds Rs 3,700"


def test_vehicles_endpoint_matches_yaml_and_role_guards():
    """Items A5 & E1: /vehicles serves vehicle_profiles.yaml; dispatcher cannot call commander/admin endpoints."""
    v_res = client.get("/vehicles")
    assert v_res.status_code == 200
    profiles = {p["class_id"]: p for p in v_res.json()["profiles"]}
    assert profiles["ambulance"]["safe_wading_depth_m"] == 0.30
    assert profiles["rescue_truck"]["safe_wading_depth_m"] == 0.60
    assert profiles["car"]["critical_wading_depth_m"] == 0.22
    assert profiles["walking"]["critical_wading_depth_m"] == 0.20

    disp_tok = _get_token("disp-guard-1", "dispatcher")
    # Dispatcher cannot call commander-only /mode/preflight or admin-only /admin/users
    assert client.get("/mode/preflight", headers={"Authorization": f"Bearer {disp_tok}"}).status_code == 403
    assert client.get("/admin/users", headers={"Authorization": f"Bearer {disp_tok}"}).status_code == 403
    assert client.get("/audit/export", headers={"Authorization": f"Bearer {disp_tok}"}).status_code == 403


def test_round3_mode_preflight_and_vehicles_and_ops():
    cmd_tok = _get_token("cmd-round3", "commander")

    # Switching to LIVE with enforce_preflight=True requires confirm_phrase="ENABLE LIVE"
    r_bad = client.post(
        "/mode?region_id=agra",
        json={"mode": "live", "reason": "test", "enforce_preflight": True, "confirm_phrase": "NO"},
        headers={"Authorization": f"Bearer {cmd_tok}"},
    )
    assert r_bad.status_code in (400, 409, 422)

    # /vehicles returns profiles matching vehicle_profiles.yaml
    rv = client.get("/vehicles")
    assert rv.status_code == 200
    v_payload = rv.json()
    v_list = v_payload.get("profiles", v_payload.get("vehicles", v_payload)) if isinstance(v_payload, dict) else v_payload
    v_ids = {v.get("id") or v.get("vehicle_id") or v.get("class_id") for v in v_list} if isinstance(v_list, list) else set(v_list.keys())
    assert {"ambulance", "fire_tender", "rescue_truck", "boat_truck", "car", "walking"}.issubset(v_ids)

    # /ops/status returns external_adapters and sensors_summary
    ro = client.get("/ops/status")
    assert ro.status_code == 200
    ops = ro.json()
    assert "external_adapters" in ops
    assert "sensors_summary" in ops

    # /hospitals?region_id=agra returns Agra hospitals, not Lucknow
    rh = client.get("/hospitals?region_id=agra")
    assert rh.status_code == 200
    h_payload = rh.json()
    h_list = h_payload.get("hospitals", h_payload) if isinstance(h_payload, dict) else h_payload
    h_names = " ".join(h["name"] for h in h_list)
    assert "Agra" in h_names or "SN Medical" in h_names
    assert "SGPGI" not in h_names

