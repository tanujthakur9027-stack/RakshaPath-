"""
Tests for RakshaPath V1 Traveller Plan:
- Bus & Car vehicle routing via POST /routes with shared_crossings metadata
- V1 /reports creation, public GPS masking, and PATCH /reports/{id} RBAC verification
- V1 /alerts with evidence_tier, map_label, and version
- V1 /places nearby hospitals & shelters with honest straight_line distance and Unknown unverified beds
- V1 /shares creation, live update, revocation (DELETE), and 410 Gone after stop
"""
from fastapi.testclient import TestClient

from raksh_path.api.app import app

client = TestClient(app)


def _token(user_id: str, role: str) -> str:
    res = client.post("/auth/token", json={"user_id": user_id, "role": role})
    assert res.status_code == 200
    return res.json()["access_token"]


def test_v1_routes_bus_and_car_with_shared_crossings():
    for vehicle in ("car", "bus"):
        res = client.post(
            "/routes",
            json={
                "region_id": "prayagraj",
                "origin_lat": 25.4525,
                "origin_lon": 81.8340,
                "dest_lat": 25.4431,
                "dest_lon": 81.8542,
                "vehicle_type": vehicle,
                "disaster_type": "flood",
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert data["both_routes_closed"] is False
        assert "shared_crossings" in data
        assert "shares_critical_crossing" in data
        assert len(data["safe_corridor"]["coordinates"]) >= 2


def test_v1_reports_gps_masking_and_patch_verify():
    import uuid
    cit_tok = _token("cit-v1-01", "citizen")
    disp_tok = _token("disp-v1-01", "dispatcher")

    rep_res = client.post(
        "/reports",
        json={
            "region_id": "prayagraj",
            "hazard_type": "waterlogging",
            "lat": 25.461234,
            "lon": 81.824567,
            "water_depth_cm": 35,
            "description": "Underpass waterlogging",
            "client_report_id": f"V1-{uuid.uuid4().hex[:8]}",
        },
    )
    assert rep_res.status_code == 200
    rep_data = rep_res.json()
    assert rep_data["status"] == "pending"
    assert rep_data["map_label"] == "Orange / Reported"
    rep_id = rep_data["id"]

    # Public GET /reports masks exact GPS to 2 decimals
    pub_list = client.get("/reports?region_id=prayagraj&limit=500").json()["reports"]
    pub_item = next(r for r in pub_list if r["id"] == rep_id)
    assert pub_item["gps_precision"] == "area_masked"
    assert pub_item["lat"] == 25.46
    assert pub_item["lon"] == 81.82

    # Citizen cannot verify report
    r_forbidden = client.patch(
        f"/reports/{rep_id}",
        headers={"Authorization": f"Bearer {cit_tok}"},
        json={"status": "verified", "source": "citizen", "reason": "Unauthorized"},
    )
    assert r_forbidden.status_code == 403

    # Dispatcher verifies report with source & reason
    r_ok = client.patch(
        f"/reports/{rep_id}",
        headers={"Authorization": f"Bearer {disp_tok}"},
        json={"status": "verified", "source": "field_check", "reason": "Confirmed 35cm water"},
    )
    assert r_ok.status_code == 200


def test_v1_alerts_and_places():
    alerts_res = client.get("/alerts?region_id=prayagraj&vehicle=car")
    assert alerts_res.status_code == 200
    adata = alerts_res.json()
    assert "route_alerts" in adata
    if adata["route_alerts"]:
        first = adata["route_alerts"][0]
        assert "evidence_tier" in first
        assert "map_label" in first
        assert "version" in first

    places_res = client.get("/places?region_id=prayagraj&lat=25.4431&lon=81.8542")
    assert places_res.status_code == 200
    places = places_res.json()["places"]
    assert len(places) > 0
    hosps = [p for p in places if p["kind"] == "hospital"]
    assert len(hosps) > 0
    assert hosps[0]["distance_type"] == "straight_line"
    if not hosps[0]["bed_availability_verified"]:
        assert hosps[0]["live_beds"] == "Unknown"


def test_v1_family_share_lifecycle_and_revocation():
    create_res = client.post(
        "/shares",
        json={"lat": 25.4525, "lon": 81.8340, "accuracy_m": 15.0, "duration_minutes": 60},
    )
    assert create_res.status_code == 200
    share_id = create_res.json()["share_id"]
    assert len(share_id) >= 20

    get_res = client.get(f"/shares/{share_id}")
    assert get_res.status_code == 200
    assert get_res.json()["coordinates_available"] is True

    patch_res = client.patch(
        f"/shares/{share_id}",
        json={"lat": 25.4490, "lon": 81.8410, "accuracy_m": 10.0, "active": True},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["share"]["lat"] == 25.4490

    del_res = client.delete(f"/shares/{share_id}")
    assert del_res.status_code == 200
    assert del_res.json()["revoked"] is True

    # Re-opening revoked share link must return 410 Gone
    after_del = client.get(f"/shares/{share_id}")
    assert after_del.status_code == 410
