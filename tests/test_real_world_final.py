"""
Comprehensive regression & safety verification suite for RakshaPath Real-World Final.
Tests Phases 1-7: hospital contact separation, hazard freshness/expiry,
5-colour risk classification, travel mode non-escalation, RBAC & org isolation,
Mountain/Coastal/Gov Transport, B2B /api/v1, and Hospital/Ambulance workflows.
"""
from datetime import datetime, timezone, timedelta
from fastapi.testclient import TestClient

from raksh_path.api.app import app
from raksh_path.core.hazard_schema import normalize_hazard_record
from raksh_path.core.risk_classifier import classify_segment_risk
from raksh_path.core.travel_modes import detect_travel_context
from raksh_path.core.security import create_access_token
from raksh_path.core.verification_and_care import (
    evaluate_report_reliability,
    transition_report_lifecycle,
    get_hospital_capacity,
    update_hospital_capacity,
    update_dispatch_coordination_state,
)

client = TestClient(app)


def test_places_never_uses_108_as_hospital_reception():
    resp = client.get("/places?region_id=prayagraj")
    assert resp.status_code == 200
    data = resp.json()
    for p in data.get("places", []):
        if p.get("kind") == "hospital":
            assert p.get("reception_phone") not in ("108", "112", "1078")
            assert "112" in p.get("emergency_helplines", [])


def test_expired_official_closure_becomes_grey_never_green():
    past = (datetime.now(timezone.utc) - timedelta(hours=10)).isoformat()
    rec = normalize_hazard_record({
        "hazard_id": "CL-01",
        "source_id": "official_road_closure",
        "source_type": "government",
        "hazard_category": "road_closed",
        "is_official_closure": True,
        "observed_at": past,
        "expires_at": (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat(),
    })
    assert rec["freshness_status"] == "expired"
    assert rec["risk_category"] == "GREY"
    assert rec["verification_status"] == "expired_requires_clearance"


def test_segment_risk_never_green_without_coverage():
    res = classify_segment_risk({"water_depth_m": 0.0, "passability_prob": 0.99}, has_recent_coverage=False)
    assert res["risk_category"] == "GREY"


def test_travel_mode_never_escalates_citizen_permissions():
    ctx = detect_travel_context(selected_mode="emergency_response", region_id="dehradun", user_role="citizen")
    assert ctx["grants_dashboard_access"] is False
    assert ctx["downgraded_from_restricted"] is True
    assert ctx["selected_mode"] == "auto"


def test_sources_health_lists_all_adapters():
    resp = client.get("/api/v1/sources/health")
    assert resp.status_code == 200
    ids = {s["source_id"] for s in resp.json()["sources"]}
    assert {"open_meteo_weather", "open_meteo_flood", "incois_coastal", "bro_mountain", "gsi_landslide", "gtfs_realtime"}.issubset(ids)


def test_rbac_blocks_citizen_from_transport_and_company_dashboards():
    token, _ = create_access_token("cit-1", "citizen")
    headers = {"Authorization": f"Bearer {token}"}
    assert client.get("/api/v1/transport/dashboard", headers=headers).status_code == 403
    assert client.get("/api/v1/company/dashboard", headers=headers).status_code == 403


def test_company_org_isolation_blocks_cross_org_access():
    token, _ = create_access_token("comp-1", "company_admin", organization_id="ORG-A")
    headers = {"Authorization": f"Bearer {token}"}
    assert client.get("/api/v1/company/dashboard?organization_id=ORG-A", headers=headers).status_code == 200
    assert client.get("/api/v1/company/dashboard?organization_id=ORG-B", headers=headers).status_code == 403


def test_token_revocation_on_logout():
    token, _ = create_access_token("disp-1", "dispatcher")
    headers = {"Authorization": f"Bearer {token}"}
    assert client.get("/auth/me", headers=headers).status_code == 200
    assert client.post("/auth/logout", headers=headers).status_code == 200
    assert client.get("/auth/me", headers=headers).status_code == 401


def test_b2b_api_key_flow_and_endpoints():
    token, _ = create_access_token("comp-adm", "company_admin", organization_id="ORG-DEMO-LOGISTICS")
    key_res = client.post(
        "/api/v1/company/api-keys",
        json={"label": "test-key"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert key_res.status_code == 200
    raw_key = key_res.json()["key"]["api_key_once"]

    r = client.post("/api/v1/routes/risk", json={"region_id": "prayagraj"}, headers={"X-API-Key": raw_key})
    assert r.status_code == 200
    assert r.json()["api_version"] == "v1"


def test_mountain_coastal_and_transport_endpoints():
    assert client.get("/api/v1/mountain/trails").status_code == 200
    assert client.get("/api/v1/coastal/evacuation?region_id=mumbai").status_code == 200

    token, _ = create_access_token("tr-1", "transport_officer")
    headers = {"Authorization": f"Bearer {token}"}
    dash = client.get("/api/v1/transport/dashboard", headers=headers)
    assert dash.status_code == 200
    assert "summary" in dash.json()


def test_report_reliability_never_auto_rejects_and_hospital_capacity():
    rel = evaluate_report_reliability({"lat": 25.43, "lon": 81.84, "hazard_type": "landslide"})
    assert rel["auto_rejected"] is False
    lc = transition_report_lifecycle("REP-TEST-1", "community_confirmed", "sys")
    assert lc["status"] == "community_confirmed"

    unverified = get_hospital_capacity("H-UNKNOWN")
    assert unverified["bed_availability_verified"] is False
    assert "call hospital to confirm" in unverified["availability_status"].lower()

    updated = update_hospital_capacity("H-SRN", {"beds_icu_avail": 4}, "hosp-op-1")
    assert updated["bed_availability_verified"] is True

    disp = update_dispatch_coordination_state("REQ-1", "Acknowledged", "amb-disp-1")
    assert disp["acknowledged"] is True
