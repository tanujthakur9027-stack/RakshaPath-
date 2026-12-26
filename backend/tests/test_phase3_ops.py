import pytest
from fastapi.testclient import TestClient

from raksh_path.api import ops_workflows
from raksh_path.api.app import app
from raksh_path.core.operating_mode import mode_manager
from raksh_path.core.security import ROLES, create_access_token, normalize_role

client = TestClient(app)


@pytest.fixture(autouse=True)
def isolated_ops(monkeypatch, tmp_path):
    monkeypatch.setattr(mode_manager, "environment", "staging")
    monkeypatch.setattr(mode_manager, "mode", "live")
    monkeypatch.setattr(mode_manager, "synthetic_scenarios_active", False)
    monkeypatch.setenv("RAKSHAPATH_DATA_DIR", str(tmp_path))
    monkeypatch.delenv("RAKSHAPATH_DB_PATH", raising=False)


def _auth(uid, role, org="alpha", reg="north", fac="one"):
    tok, _ = create_access_token(uid, role, jurisdiction_id=reg, organization_id=org, facility_id=fac)
    return {"Authorization": f"Bearer {tok}"}


def test_incident_lifecycle_dedup_history_and_isolation():
    cit = _auth("cit1", "citizen")
    disp = _auth("disp1", "dispatcher")
    crew = _auth("crew1", "field_crew")
    beta_disp = _auth("bdisp", "dispatcher", org="beta")
    south_disp = _auth("sdisp", "dispatcher", reg="south")

    payload = {
        "category": "waterlogging", "severity": "high", "title": "Main road flooded",
        "lat": 26.8467, "lon": 80.9462, "client_request_id": "dup-key-1",
    }
    r1 = client.post("/ops/incidents", headers=cit, json=payload)
    assert r1.status_code == 200 and r1.json()["duplicate"] is False
    inc_id = r1.json()["incident"]["id"]

    r_dup = client.post("/ops/incidents", headers=cit, json=payload)
    assert r_dup.status_code == 200 and r_dup.json()["duplicate"] is True and r_dup.json()["incident"]["id"] == inc_id

    # Cross-org and cross-region isolation
    assert client.get("/ops/incidents", headers=beta_disp).json()["incidents"] == []
    assert client.get("/ops/incidents", headers=south_disp).json()["incidents"] == []
    assert client.post(f"/ops/incidents/{inc_id}/transition", headers=beta_disp, json={"action": "verify"}).status_code == 403
    assert client.get(f"/ops/incidents/{inc_id}/history", headers=south_disp).status_code == 403

    # Unauthorized role cannot verify
    assert client.post(f"/ops/incidents/{inc_id}/transition", headers=cit, json={"action": "verify"}).status_code == 403

    # Valid state transitions: verify -> assign -> ack -> resolve -> close
    assert client.post(f"/ops/incidents/{inc_id}/transition", headers=disp, json={"action": "verify"}).json()["incident"]["status"] == "verified"
    assert client.post(f"/ops/incidents/{inc_id}/transition", headers=disp, json={"action": "close"}).status_code == 409  # invalid jump
    assert client.post(f"/ops/incidents/{inc_id}/transition", headers=disp, json={"action": "assign", "assignee_id": "crew1"}).json()["incident"]["status"] == "assigned"
    assert client.post(f"/ops/incidents/{inc_id}/transition", headers=crew, json={"action": "acknowledge"}).json()["incident"]["status"] == "acknowledged"
    prog = client.post(f"/ops/incidents/{inc_id}/transition", headers=crew, json={"action": "progress", "note": "On scene"})
    assert prog.status_code == 200 and prog.json()["incident"]["status"] == "acknowledged"
    # Optimistic concurrency conflict check
    assert client.post(f"/ops/incidents/{inc_id}/transition", headers=crew, json={"action": "resolve", "expected_updated_at": "1999-01-01T00:00:00+00:00"}).status_code == 409
    assert client.post(f"/ops/incidents/{inc_id}/transition", headers=crew, json={"action": "resolve"}).json()["incident"]["status"] == "resolved"
    assert client.post(f"/ops/incidents/{inc_id}/transition", headers=disp, json={"action": "close"}).json()["incident"]["status"] == "closed"

    # Search and filter checks
    assert len(client.get("/ops/incidents?status=closed&q=flooded", headers=disp).json()["incidents"]) == 1
    assert client.get("/ops/incidents?status=reported", headers=disp).json()["incidents"] == []

    hist = client.get(f"/ops/incidents/{inc_id}/history", headers=disp).json()["history"]
    assert [h["action"] for h in hist] == ["report", "verify", "assign", "acknowledge", "progress", "resolve", "close"]


def test_facility_capacity_validation_isolation_and_audit():
    hosp = _auth("h1", "hospital_admin", fac="one")
    hosp2 = _auth("h2", "hospital_admin", fac="two")
    cit = _auth("c1", "citizen")

    assert client.put("/ops/facilities/main", headers=cit, json={"facility_type": "hospital", "name": "City Hosp"}).status_code == 403
    assert client.put("/ops/facilities/main", headers=hosp, json={
        "facility_type": "hospital", "name": "City Hosp", "beds_total": 10, "beds_available": 15,
    }).status_code == 422
    assert client.put("/ops/facilities/sh1", headers=hosp, json={
        "facility_type": "shelter", "name": "Camp A", "shelter_capacity": 50, "shelter_occupied": 60,
    }).status_code == 422

    ok = client.put("/ops/facilities/main", headers=hosp, json={
        "facility_type": "hospital", "name": "City Hosp", "beds_total": 20, "beds_available": 8,
        "ambulances_available": 3, "operational_status": "limited",
    })
    assert ok.status_code == 200
    fkey = ok.json()["facility"]["facility_key"]
    assert ok.json()["facility"]["data_origin"] == "operator_entered"

    # Facility two cannot see facility one's record or history
    assert client.get("/ops/facilities", headers=hosp2).json()["facilities"] == []
    assert client.get(f"/ops/facilities/{fkey}/history", headers=hosp2).status_code == 403
    assert len(client.get(f"/ops/facilities/{fkey}/history", headers=hosp).json()["history"]) == 1

    # Audit log restricted to AUDIT_VIEW_ROLES
    assert client.get("/ops/audit", headers=cit).status_code == 403
    assert len(client.get("/ops/audit", headers=hosp).json()["entries"]) >= 1


@pytest.mark.parametrize("org", ["alpha", "beta"])
@pytest.mark.parametrize("raw_role", ROLES)
def test_all_22_roles_ops_permissions(raw_role, org):
    role = normalize_role(raw_role)
    h = _auth(f"u-{org}-{raw_role}", raw_role, org=org)
    assert client.get("/ops/incidents", headers=h).status_code == 200
    assert client.get("/ops/facilities", headers=h).status_code == 200
    res_aud = client.get("/ops/audit", headers=h)
    assert res_aud.status_code == (200 if role in ops_workflows.AUDIT_VIEW_ROLES else 403)
    res_fac = client.put("/ops/facilities/t", headers=h, json={"facility_type": "hospital", "name": "Test Hosp"})
    assert res_fac.status_code == (200 if role in ops_workflows.FACILITY_EDIT_ROLES else 403)
