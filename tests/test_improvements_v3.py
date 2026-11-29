"""
Tests for RakshaPath 3.0 improvements:
- Verified road graphs and routing for Prayagraj, Varanasi, Agra, and Lucknow
- Car and walking vehicle profiles
- Role permissions on dispatch override, reoptimize, and live-mode test telemetry restriction
- Claimed-incident requirement before manual dispatch override
- Verified simulation results endpoint
"""
import uuid
import pytest
from fastapi.testclient import TestClient

from raksh_path.api.app import app
from raksh_path.core.road_graph import build_or_load_graph
from raksh_path.core.dispatch import dispatch_engine

client = TestClient(app)


def _login(user_id: str, role: str) -> str:
    res = client.post(
        "/auth/token",
        json={"user_id": user_id, "role": role, "display_name": user_id},
    )
    assert res.status_code == 200
    return res.json()["access_token"]


@pytest.mark.parametrize("city", ["prayagraj", "varanasi", "agra", "lucknow"])
def test_four_cities_road_graphs_and_routing(city):
    G = build_or_load_graph(city)
    assert G.graph.get("graph_source") == "city_road_network"
    assert len(G.nodes) >= 11
    assert len(G.edges) >= 24

    nodes = list(G.nodes(data=True))
    orig = nodes[0][1]
    dest = nodes[-1][1]

    for vehicle in ("ambulance", "car", "walking"):
        res = client.post(
            "/api/route",
            json={
                "region_id": city,
                "origin_lat": orig["y"],
                "origin_lon": orig["x"],
                "dest_lat": dest["y"],
                "dest_lon": dest["x"],
                "vehicle_type": vehicle,
                "disaster_type": "flood",
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert data["is_road_verified"] is True
        assert data["data_quality"] == "verified_road_graph"
        sc = data["safe_corridor"]
        assert len(sc["coordinates"]) >= 2
        if sc["is_fully_passable"] is False:
            assert sc["safety_grade"] == "ROUTE BLOCKED"
        else:
            assert sc["safety_grade"] in ("GRADE A - OPTIMAL", "GRADE B - CAUTION")


def test_role_permissions_and_claimed_dispatch_guard():
    citizen_tok = _login("cit-perm-01", "citizen")
    crew_tok = _login("crew-perm-01", "field_crew")
    disp_tok = _login("disp-perm-01", "dispatcher")

    # Create a test incident at Subhash Chauraha (distinct from AMB-01 test coords)
    inc_res = client.post(
        "/incidents",
        json={
            "region_id": "prayagraj",
            "title": "Test Dispatch Guard Incident",
            "incident_type": "medical_emergency",
            "severity": 4,
            "lat": 25.4525,
            "lon": 81.8340,
            "description": "Testing claim guard",
        },
    )
    assert inc_res.status_code == 200
    inc_id = inc_res.json()["incident"]["id"]

    if dispatch_engine.region_id != "prayagraj":
        dispatch_engine.switch_region("prayagraj")
    unit = next(
        (
            u for u in dispatch_engine.fleet
            if abs(u["lat"] - 25.4525) > 0.005 or abs(u["lon"] - 81.8340) > 0.005
        ),
        dispatch_engine.fleet[-1],
    )
    unit_id = unit["unit_id"]
    hosp_id = dispatch_engine.hospitals[0]["id"]

    # Citizen & Crew cannot override dispatch or reoptimize
    r_cit = client.post(
        f"/incidents/{inc_id}/override",
        headers={"Authorization": f"Bearer {citizen_tok}"},
        json={"incident_id": inc_id, "unit_id": unit_id, "hospital_id": hosp_id},
    )
    assert r_cit.status_code == 403

    r_crew = client.post(
        "/dispatch/reoptimize?region_id=prayagraj",
        headers={"Authorization": f"Bearer {crew_tok}"},
    )
    assert r_crew.status_code == 403

    # Unclaimed incident cannot be manually overridden even by dispatcher
    r_unclaimed = client.post(
        f"/incidents/{inc_id}/override",
        headers={"Authorization": f"Bearer {disp_tok}"},
        json={"incident_id": inc_id, "unit_id": unit_id, "hospital_id": hosp_id},
    )
    assert r_unclaimed.status_code == 409

    # Claim incident, then override succeeds
    claim_res = client.post(
        f"/incidents/{inc_id}/claim",
        headers={"Authorization": f"Bearer {disp_tok}"},
        json={"ttl_minutes": 15},
    )
    assert claim_res.status_code == 200

    r_ok = client.post(
        f"/incidents/{inc_id}/override",
        headers={"Authorization": f"Bearer {disp_tok}"},
        json={"incident_id": inc_id, "unit_id": unit_id, "hospital_id": hosp_id},
    )
    assert r_ok.status_code == 200


def test_live_mode_blocks_test_telemetry_ingest():
    cmd_tok = _login("cmd-mode-01", "commander")
    crew_tok = _login("crew-mode-01", "field_crew")

    # Crew cannot ingest sensor telemetry
    r_crew = client.post(
        "/sensors/IOT-PRYJ-RIV-01/ingest",
        headers={"Authorization": f"Bearer {crew_tok}"},
        json={"water_level_m": 80.5, "rainfall_mm_h": 10.0},
    )
    assert r_crew.status_code == 403

    # Switch to live mode and verify test telemetry packet is blocked
    try:
        m_res = client.post(
            "/mode?region_id=prayagraj",
            headers={"Authorization": f"Bearer {cmd_tok}"},
            json={"mode": "live", "reason": "Test live isolation"},
        )
        assert m_res.status_code == 200

        r_blocked = client.post(
            "/sensors/IOT-PRYJ-RIV-01/ingest",
            headers={"Authorization": f"Bearer {cmd_tok}"},
            json={
                "water_level_m": 82.0,
                "rainfall_mm_h": 25.0,
                "metadata": {"source": "ops_test_ingest", "is_synthetic": True},
            },
        )
        assert r_blocked.status_code == 403
    finally:
        client.post(
            "/mode?region_id=prayagraj",
            headers={"Authorization": f"Bearer {cmd_tok}"},
            json={"mode": "hybrid", "reason": "Restore default mode"},
        )


def test_simulation_results_endpoint():
    res = client.get("/simulation/results")
    assert res.status_code == 200
    data = res.json()
    assert "metrics" in data
    assert "baseline" in data["metrics"]
    assert "raksh_path" in data["metrics"]
    assert data["total_incidents"] > 0
