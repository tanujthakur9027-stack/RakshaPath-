import json
import time

import httpx
import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from raksh_path.api.app import app, CORS_ORIGINS
from raksh_path.api.staging import READS
from raksh_path.core.operating_mode import mode_manager
from raksh_path.core.security import ROLES, create_access_token, revoke_token_jti

client = TestClient(app)
journey = {"start": {"lat": 12, "lon": 75}, "end": {"lat": 12.01, "lon": 75}}
ws_path = "/ws?region_id=prayagraj"


@pytest.fixture(autouse=True)
def stage(monkeypatch, tmp_path):
    monkeypatch.setattr(mode_manager, "environment", "staging")
    monkeypatch.setattr(mode_manager, "mode", "live")
    monkeypatch.setenv("RAKSHAPATH_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("RAKSHAPATH_OSRM_URL", "https://routing.invalid")
    monkeypatch.delenv("RAKSHAPATH_OSRM_BEARER", raising=False)


def issue(role="citizen", account="alice", org="a", **kw):
    return create_access_token(account, role, jurisdiction_id="prayagraj", organization_id=org, **kw)


def auth(**kw):
    return {"Authorization": "Bearer " + issue(**kw)[0]}


@pytest.mark.parametrize("failure", ["timeout", "distance", "duration", "geometry", "status", None])
def test_provider(monkeypatch, failure):
    async def get(self, url, headers, params):
        assert "/driving/75.0,12.0;75.0,12.01" in url
        assert headers == {"Authorization": "Bearer example"}
        if failure == "timeout":
            raise httpx.ReadTimeout("timeout")
        route = {"distance": 1112, "duration": 100, "geometry": {
            "type": "LineString", "coordinates": [[75, 12], [75, 12.01]]}}
        if failure:
            route[failure] = -1
        return httpx.Response(502 if failure == "status" else 200, request=httpx.Request("GET", url),
                              json={"code": "Ok", "routes": [route]})

    monkeypatch.setattr(httpx.AsyncClient, "get", get)
    monkeypatch.setenv("RAKSHAPATH_OSRM_BEARER", "example")
    monkeypatch.setenv("RAKSHAPATH_OSRM_PROBE", json.dumps(journey))
    response = client.post("/routing/road", headers=auth(), json=journey)
    assert response.status_code == (503 if failure else 200)
    assert client.get("/routing/health", headers=auth()).status_code == response.status_code
    if not failure:
        assert response.json()["hazard_verified"] is False
        assert "risk" not in response.text


def test_boundaries():
    assert client.post("/routing/road", json=journey).status_code == 401
    assert client.post("/routing/road", headers=auth(), json=dict(journey, start={
        "lat": 91, "lon": 75})).status_code == 422
    for path in [*READS, "/api/hazard/suggest", "/sos", "/reports"]:
        assert client.post(path, headers=auth(role="admin")).status_code == 403
    for path in READS:
        assert client.get(path).status_code == 401


@pytest.mark.parametrize("role", ROLES)
def test_read_scope(role, tmp_path):
    rows = [{"organization_id": org, "region_id": "prayagraj"} for org in ("a", "b")]
    source = tmp_path / "staging-reads.json"
    snapshot = {path[1:]: rows for path in READS}
    snapshot.update(timestamp=time.time(), data_origin="staging")
    source.write_text(json.dumps(snapshot))
    headers = auth(role=role)
    for path, permitted in READS.items():
        response = client.get(path, headers=headers)
        assert response.status_code == (200 if role in permitted else 403)
        if role in permitted:
            assert response.json()[path[1:]] == rows[:1]
        assert client.get(path + "?organization_id=b", headers=headers).status_code == 403
    source.write_text(json.dumps(dict(snapshot, timestamp=1)))
    assert client.get("/fleet", headers=auth(role="fleet_manager")).status_code == 503


def connect(path=ws_path, origin=CORS_ORIGINS[0]):
    return client.websocket_connect(path, headers={"origin": origin})


def test_socket_denials():
    with pytest.raises(WebSocketDisconnect), connect(origin="https://other.invalid"):
        pass
    for token, path in [("invalid", ws_path), (issue(ttl_minutes=-5)[0], ws_path),
                        (issue(is_demo=True)[0], ws_path), (issue()[0], "/ws?region_id=other")]:
        with connect(path) as ws:
            ws.send_json({"token": token})
            assert ws.receive()["code"] == 1008


@pytest.mark.parametrize("other", [{"account": "bob"}, {"org": "b"}, {"role": "dispatcher"}])
def test_socket_scope(other):
    token, claims = issue()
    with connect() as a, connect() as b, connect() as c:
        for ws, key in [(a, token), (b, issue()[0]), (c, issue(**other)[0])]:
            ws.send_json({"token": key})
            assert ws.receive_json()["type"] == "ready"
        a.send_json({"type": "sync"})
        assert a.receive_json() == b.receive_json()
        c.send_json({"type": "ping"})
        assert c.receive_json() == {"type": "pong"}
        revoke_token_jti(claims["jti"])
        a.send_json({"type": "ping"})
        assert a.receive()["code"] == 1008
