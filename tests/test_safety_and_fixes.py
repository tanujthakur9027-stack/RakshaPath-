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
