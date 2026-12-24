"""
Focused regression tests for RakshaPath controlled improvements (Phases 1-4).
Uses isolated FastAPI TestClient without touching production data or external services.
"""
from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient

from raksh_path.api.app import app
from raksh_path.core.reporting import evaluate_report_checks, submit_field_report
from raksh_path.core.vehicle_profiles import vehicle_manager
from raksh_path.db.database import upsert_location_share


client = TestClient(app)


def test_bike_and_auto_vehicle_profiles_present():
    profiles = vehicle_manager.profiles
    assert "bike" in profiles
    assert "auto" in profiles
    assert "bus" in profiles
    assert "car" in profiles
    assert "walking" in profiles
    assert profiles["bike"]["critical_wading_depth_m"] < profiles["bus"]["critical_wading_depth_m"]


def test_report_verification_checks_duplicate_and_location():
    region = "lucknow"
    now_iso = datetime.now(timezone.utc).isoformat()
    res1 = submit_field_report(
        region_id=region,
        reporter_id="test-user-a",
        reporter_callsign="Citizen A",
        reporter_role="citizen",
        report_type="citizen_observation",
        hazard_type="waterlogging",
        lat=26.8467,
        lon=80.9462,
        water_depth_cm=15,
        severity=3,
        description="Test waterlogging",
        reported_at=now_iso,
        create_linked_incident=False,
        data_origin="test",
    )
    assert res1["verification_status"] == "pending"
    assert res1["verification_checks"]["location_consistent"] is True

    # Same user submitting nearby -> flagged as potential duplicate, not auto-rejected
    checks_dup = evaluate_report_checks(
        region_id=region,
        reporter_id="test-user-a",
        hazard_type="waterlogging",
        lat=26.8468,
        lon=80.9463,
        created_ts=now_iso,
    )
    assert checks_dup["is_potential_duplicate"] is True

    # Far coordinates -> location_consistent False
    checks_far = evaluate_report_checks(
        region_id=region,
        reporter_id="test-user-b",
        hazard_type="waterlogging",
        lat=13.0827,
        lon=80.2707,
        created_ts=now_iso,
    )
    assert checks_far["location_consistent"] is False


def test_family_share_active_revoked_and_expired_states():
    create_res = client.post(
        "/shares",
        json={"lat": 26.8467, "lon": 80.9462, "accuracy_m": 12.0, "duration_minutes": 30},
    )
    assert create_res.status_code == 200
    token = create_res.json()["share_id"]

    get_res = client.get(f"/shares/{token}")
    assert get_res.status_code == 200
    assert get_res.json()["link_status"] == "active"

    del_res = client.delete(f"/shares/{token}")
    assert del_res.status_code == 200
    assert del_res.json()["revoked"] is True

    revoked_get = client.get(f"/shares/{token}")
    assert revoked_get.status_code == 410
    assert revoked_get.json()["link_status"] == "revoked"
    assert revoked_get.json()["coordinates_available"] is False

    # Expired link check
    expired_token = "TEST-EXPIRED-TOKEN-001"
    upsert_location_share({
        "token": expired_token,
        "sos_id": None,
        "lat": 26.8467,
        "lon": 80.9462,
        "accuracy_m": 10.0,
        "authorized_contacts": [],
        "active": True,
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "expires_at": (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat(),
    })
    exp_get = client.get(f"/shares/{expired_token}")
    assert exp_get.status_code == 410
    assert exp_get.json()["link_status"] == "expired"


def test_unauthorized_citizen_cannot_verify_reports():
    tok_res = client.post("/auth/token", json={"role": "citizen", "user_id": "test-citizen-1", "display_name": "Guest Citizen"})
    assert tok_res.status_code == 200
    token = tok_res.json()["access_token"]

    verify_res = client.post(
        "/reports/field/FREP-NONEXISTENT/verify",
        json={"verification_status": "verified", "notes": "Attempt"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert verify_res.status_code == 403


def test_hospitals_unverified_by_default():
    res = client.get("/hospitals?region_id=lucknow")
    assert res.status_code == 200
    data = res.json()
    hospitals = data.get("hospitals") if isinstance(data, dict) else data
    assert isinstance(hospitals, list)
    if hospitals:
        assert hospitals[0].get("bed_availability_verified") is False
    # Restore default prayagraj graph for subsequent unit tests using global router
    client.get("/hospitals?region_id=prayagraj")
