"""Phase 7 final integration, E2E workflow, facility coords, and 22-role security tests."""
import pytest
from fastapi.testclient import TestClient

from raksh_path.api import app as app_mod
from raksh_path.core.security import ROLES, create_access_token


def _hdr(user_id: str, role: str, org: str = "alpha", reg: str = "lucknow", fac: str | None = None):
    tok, _ = create_access_token(
        user_id=user_id,
        role=role,
        organization_id=org,
        jurisdiction_id=reg,
        facility_id=fac,
    )
    return {"Authorization": f"Bearer {tok}"}


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("RAKSHAPATH_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("RAKSHAPATH_DB_PATH", str(tmp_path / "phase7.db"))
    return TestClient(app_mod.app)


def test_phase7_full_e2e_workflow_including_ambulance_crew_resolve(client):
    cit = _hdr("cit-1", "citizen")
    disp = _hdr("disp-1", "dispatcher")
    hosp = _hdr("hosp-1", "hospital_admin", fac="fac-a")
    crew = _hdr("crew-1", "ambulance_crew", fac="fac-a")
    other_org = _hdr("disp-b", "dispatcher", org="beta")

    # 1. Citizen reports incident
    rep = client.post(
        "/ops/incidents",
        headers=cit,
        json={
            "category": "medical",
            "severity": "high",
            "title": "Heat stroke emergency near Hazratganj",
            "description": "Patient conscious, needs ambulance",
            "lat": 26.8467,
            "lon": 80.9462,
            "client_request_id": "p7-e2e-001",
        },
    )
    assert rep.status_code == 200
    inc_id = rep.json()["incident"]["id"]
    assert rep.json()["incident"]["description"] == "Patient conscious, needs ambulance"

    # Cross-org cannot see or transition
    assert client.post(f"/ops/incidents/{inc_id}/transition", headers=other_org, json={"action": "verify"}).status_code == 403

    # 2. Dispatcher verifies
    v = client.post(f"/ops/incidents/{inc_id}/transition", headers=disp, json={"action": "verify"})
    assert v.status_code == 200
    assert v.json()["incident"]["status"] == "verified"

    # 3. Hospital creates ambulance resource with lat/lon
    res = client.post(
        "/coord/resources",
        headers=hosp,
        json={
            "name": "AMB-108-A",
            "resource_type": "ambulance",
            "status": "available",
            "lat": 26.8500,
            "lon": 80.9500,
        },
    )
    assert res.status_code == 200
    res_id = res.json()["resource"]["id"]
    assert res.json()["resource"]["lat"] == 26.85
    assert res.json()["resource"]["lon"] == 80.95

    # 4. Dispatcher gets recommendation (no fabricated road ETA)
    rec = client.get(f"/coord/dispatch/recommend/{inc_id}", headers=disp)
    assert rec.status_code == 200
    assert rec.json()["requires_human_confirmation"] is True
    assert rec.json()["road_eta_available"] is False
    assert rec.json()["recommendations"][0]["resource_id"] == res_id
    assert rec.json()["recommendations"][0]["distance_type"] == "straight_line_km"

    # 5. Human dispatch confirmation (atomic assignment)
    cf = client.post("/coord/dispatch/confirm", headers=disp, json={"incident_id": inc_id, "resource_id": res_id})
    assert cf.status_code == 200
    assert cf.json()["external_dispatch_sent"] is False

    # Concurrent double-assign rejected with 409
    cf2 = client.post("/coord/dispatch/confirm", headers=disp, json={"incident_id": inc_id, "resource_id": res_id})
    assert cf2.status_code == 409

    # 6. Ambulance crew acknowledges, progresses, and resolves (Phase 7 fix)
    assert client.post(f"/ops/incidents/{inc_id}/transition", headers=crew, json={"action": "acknowledge"}).status_code == 200
    assert client.post(f"/ops/incidents/{inc_id}/transition", headers=crew, json={"action": "progress", "note": "En route"}).status_code == 200
    rs = client.post(f"/ops/incidents/{inc_id}/transition", headers=crew, json={"action": "resolve", "note": "Patient stabilized"})
    assert rs.status_code == 200
    assert rs.json()["incident"]["status"] == "resolved"

    # 7. Command closes
    cl = client.post(f"/ops/incidents/{inc_id}/transition", headers=disp, json={"action": "close"})
    assert cl.status_code == 200
    assert cl.json()["incident"]["status"] == "closed"

    # 8. History & Analytics
    hist = client.get(f"/ops/incidents/{inc_id}/history", headers=disp)
    assert hist.status_code == 200
    actions = [h["action"] for h in hist.json()["history"]]
    assert actions == ["report", "verify", "assign", "acknowledge", "progress", "resolve", "close"]

    ana = client.get("/intel/analytics?range=7d", headers=disp)
    assert ana.status_code == 200
    assert ana.json()["summary"]["total_incidents"] == 1
    assert ana.json()["summary"]["resolved_incidents"] == 1

    # 9. Audit log populated
    aud = client.get("/ops/audit", headers=_hdr("cmd-1", "commander"))
    assert aud.status_code == 200
    assert len(aud.json()["entries"]) >= 6


def test_phase7_facility_optional_coordinates_and_validation(client):
    hosp = _hdr("hosp-1", "hospital_admin", fac="fac-a")

    # Without coords -> stays None (never fabricated)
    f1 = client.put(
        "/ops/facilities/no-coords",
        headers=hosp,
        json={"facility_type": "hospital", "name": "City Clinic", "operational_status": "operational", "beds_total": 10, "beds_available": 4},
    )
    assert f1.status_code == 200
    assert f1.json()["facility"]["lat"] is None
    assert f1.json()["facility"]["lon"] is None

    # With valid coords -> stored and returned
    f2 = client.put(
        "/ops/facilities/with-coords",
        headers=hosp,
        json={
            "facility_type": "shelter",
            "name": "School Shelter",
            "operational_status": "operational",
            "shelter_capacity": 100,
            "shelter_occupied": 25,
            "lat": 26.8601,
            "lon": 80.9412,
        },
    )
    assert f2.status_code == 200
    assert f2.json()["facility"]["lat"] == 26.8601
    assert f2.json()["facility"]["lon"] == 80.9412

    # Invalid coords rejected with 422
    bad = client.put(
        "/ops/facilities/bad-coords",
        headers=hosp,
        json={"facility_type": "hospital", "name": "Bad", "lat": 99.0, "lon": 80.0},
    )
    assert bad.status_code == 422


def test_phase7_all_22_roles_across_both_orgs(client):
    assert len(ROLES) == 22
    for org in ("alpha", "beta"):
        for role in ROLES:
            h = _hdr(f"u-{org}-{role}", role, org=org, reg="lucknow")
            assert client.get("/ops/incidents", headers=h).status_code == 200
            assert client.get("/ops/facilities", headers=h).status_code == 200
            assert client.get("/coord/sos", headers=h).status_code == 200
            assert client.get("/coord/resources", headers=h).status_code == 200
            assert client.get("/intel/analytics?range=7d", headers=h).status_code == 200


def test_phase7_citizen_self_registration(client):
    # Weak password rejected
    assert client.post("/auth/register", json={"user_id": "newuser_1", "password": "short"}).status_code == 422

    # Valid registration forces lowest-privilege citizen role (ignores attempted role escalation)
    r = client.post(
        "/auth/register",
        json={
            "user_id": "newuser_1",
            "password": "secure-password-123",
            "display_name": "New Citizen",
            "region": "north",
            "role": "admin",
        },
    )
    assert r.status_code == 200
    body = r.json()
    assert body["user"]["role"] == "citizen"
    assert body["user"]["roles"] == ["citizen"]
    assert body["user"]["organization_id"] == "public"

    # Duplicate rejected with 409
    assert client.post("/auth/register", json={"user_id": "newuser_1", "password": "secure-password-123"}).status_code == 409

    # Can log in immediately
    lg = client.post("/auth/login", json={"user_id": "newuser_1", "password": "secure-password-123"})
    assert lg.status_code == 200
    assert lg.json()["user"]["role"] == "citizen"

