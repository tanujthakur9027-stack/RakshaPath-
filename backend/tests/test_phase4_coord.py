import pytest
from fastapi.testclient import TestClient

from raksh_path.api import coordination
from raksh_path.api.app import app
from raksh_path.core.operating_mode import mode_manager
from raksh_path.core.security import ROLES, create_access_token, normalize_role

client = TestClient(app)


@pytest.fixture(autouse=True)
def isolated_coord(monkeypatch, tmp_path):
    monkeypatch.setattr(mode_manager, "environment", "staging")
    monkeypatch.setattr(mode_manager, "mode", "live")
    monkeypatch.setattr(mode_manager, "synthetic_scenarios_active", False)
    monkeypatch.setenv("RAKSHAPATH_DATA_DIR", str(tmp_path))
    monkeypatch.delenv("RAKSHAPATH_DB_PATH", raising=False)


def _auth(uid, role, org="alpha", reg="north", fac="one"):
    tok, _ = create_access_token(uid, role, jurisdiction_id=reg, organization_id=org, facility_id=fac)
    return {"Authorization": f"Bearer {tok}"}


def test_sos_consent_dedup_ack_cancel_and_isolation():
    cit = _auth("c1", "citizen")
    disp = _auth("d1", "dispatcher")
    beta = _auth("b1", "dispatcher", org="beta")

    # Missing location consent rejected
    assert client.post("/coord/sos", headers=cit, json={"category": "medical", "lat": 26.8, "lon": 80.9, "location_consent": False}).status_code == 422

    payload = {"category": "medical", "description": "Test", "lat": 26.85, "lon": 80.95, "location_consent": True, "client_request_id": "sos-1"}
    r1 = client.post("/coord/sos", headers=cit, json=payload)
    assert r1.status_code == 200 and r1.json()["external_services_notified"] is False
    sos_id = r1.json()["sos"]["id"]

    # Idempotent dedup
    assert client.post("/coord/sos", headers=cit, json=payload).json()["duplicate"] is True

    # Cross-org isolation & RBAC
    assert client.post(f"/coord/sos/{sos_id}/acknowledge", headers=beta).status_code == 403
    assert client.post(f"/coord/sos/{sos_id}/acknowledge", headers=cit).status_code == 403
    assert client.post(f"/coord/sos/{sos_id}/acknowledge", headers=disp).json()["sos"]["status"] == "acknowledged"
    assert client.post(f"/coord/sos/{sos_id}/cancel", headers=cit).json()["sos"]["status"] == "cancelled"
    assert client.post(f"/coord/sos/{sos_id}/acknowledge", headers=disp).status_code == 409


def test_dispatch_recommend_atomic_confirm_and_conflict():
    cit = _auth("c1", "citizen")
    disp = _auth("d1", "dispatcher")
    hosp = _auth("h1", "hospital_admin")

    res_inc = client.post("/ops/incidents", headers=cit, json={"category": "medical", "severity": "critical", "title": "Injury", "lat": 26.85, "lon": 80.95})
    inc_id = res_inc.json()["incident"]["id"]
    res_inc2 = client.post("/ops/incidents", headers=cit, json={"category": "medical", "severity": "high", "title": "Second", "lat": 26.86, "lon": 80.95})
    inc_id2 = res_inc2.json()["incident"]["id"]

    r_amb = client.post("/coord/resources", headers=hosp, json={"name": "AMB-1", "resource_type": "ambulance", "status": "available", "lat": 26.851, "lon": 80.951})
    rid = r_amb.json()["resource"]["id"]

    recs = client.get(f"/coord/dispatch/recommend/{inc_id}", headers=disp)
    assert recs.status_code == 200 and recs.json()["road_eta_available"] is False and recs.json()["recommendations"][0]["distance_type"] == "straight_line_km"

    # First confirm succeeds, second confirm on same resource MUST 409 Conflict
    assert client.post("/coord/dispatch/confirm", headers=disp, json={"incident_id": inc_id, "resource_id": rid}).status_code == 200
    assert client.post("/coord/dispatch/confirm", headers=disp, json={"incident_id": inc_id2, "resource_id": rid}).status_code == 409

    # Release resource back to available
    assert client.post(f"/coord/resources/{rid}/status", headers=hosp, json={"status": "available"}).json()["resource"]["assigned_incident_id"] is None


def test_tracking_consent_deletion_and_messages_isolation():
    cit = _auth("c1", "citizen")
    crew = _auth("cr1", "field_crew")
    disp = _auth("d1", "dispatcher")
    beta = _auth("b1", "dispatcher", org="beta")

    assert client.post("/coord/tracking", headers=cit, json={"lat": 26.8, "lon": 80.9, "consent": True}).status_code == 403
    assert client.post("/coord/tracking", headers=crew, json={"lat": 26.8, "lon": 80.9, "consent": False}).status_code == 422
    assert client.post("/coord/tracking", headers=crew, json={"lat": 26.85, "lon": 80.95, "accuracy_m": 12.0, "consent": True}).status_code == 200
    assert len(client.get("/coord/tracking", headers=disp).json()["responders"]) == 1
    assert client.get("/coord/tracking", headers=beta).json()["responders"] == []
    assert client.delete("/coord/tracking", headers=crew).json()["deleted"] is True
    assert client.get("/coord/tracking", headers=disp).json()["responders"] == []

    inc_id = client.post("/ops/incidents", headers=cit, json={"category": "flood", "severity": "moderate", "title": "Msg test", "lat": 26.85, "lon": 80.95}).json()["incident"]["id"]
    other_cit = _auth("c2", "citizen")  # SAME org & region, NOT reporter/assignee/command
    assert client.post(f"/coord/incidents/{inc_id}/messages", headers=disp, json={"message_type": "instruction", "body": "Proceed carefully"}).status_code == 200
    assert client.get(f"/coord/incidents/{inc_id}/messages", headers=beta).status_code == 403
    assert client.get(f"/coord/incidents/{inc_id}/messages", headers=other_cit).status_code == 403
    assert client.post(f"/coord/incidents/{inc_id}/messages", headers=other_cit, json={"message_type": "chat", "body": "intrude"}).status_code == 403
    assert len(client.get(f"/coord/incidents/{inc_id}/messages", headers=cit).json()["messages"]) == 1

    # Automatic tracking termination when linked incident is resolved
    assert client.post("/coord/tracking", headers=crew, json={"lat": 26.85, "lon": 80.95, "incident_id": inc_id, "consent": True}).status_code == 200
    assert client.post(f"/ops/incidents/{inc_id}/transition", headers=disp, json={"action": "verify"}).status_code == 200
    assert client.post(f"/ops/incidents/{inc_id}/transition", headers=crew, json={"action": "resolve"}).status_code == 200
    assert client.get("/coord/tracking", headers=disp).json()["responders"] == []


@pytest.mark.parametrize("org", ["alpha", "beta"])
@pytest.mark.parametrize("raw_role", ROLES)
def test_all_22_roles_coord_permissions(raw_role, org):
    role = normalize_role(raw_role)
    h = _auth(f"u-{org}-{raw_role}", raw_role, org=org)
    assert client.get("/coord/sos", headers=h).status_code == 200
    assert client.get("/coord/resources", headers=h).status_code == 200
    assert client.get("/coord/tracking", headers=h).status_code == 200
    rr = client.post("/coord/resources", headers=h, json={"name": "R1", "resource_type": "ambulance"})
    assert rr.status_code == (200 if role in coordination.RESOURCE_ROLES else 403)
