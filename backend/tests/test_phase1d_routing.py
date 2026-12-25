import json

import httpx
import pytest
from fastapi.testclient import TestClient

from raksh_path.api.app import app
from raksh_path.core.operating_mode import mode_manager
from raksh_path.core.security import create_access_token

client = TestClient(app)
journey = {"start": {"lat": 26.0, "lon": 80.0}, "end": {"lat": 26.02, "lon": 80.02}}


@pytest.fixture(autouse=True)
def staging_live(monkeypatch, tmp_path):
    monkeypatch.setattr(mode_manager, "environment", "staging")
    monkeypatch.setattr(mode_manager, "mode", "live")
    monkeypatch.setattr(mode_manager, "synthetic_scenarios_active", False)
    monkeypatch.setenv("RAKSHAPATH_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("RAKSHAPATH_OSRM_URL", "https://routing.invalid")
    monkeypatch.delenv("RAKSHAPATH_OSRM_BEARER", raising=False)
    monkeypatch.delenv("RAKSHAPATH_OSRM_PROBE", raising=False)


def _auth():
    tok, _ = create_access_token("alice", "citizen", jurisdiction_id="north", organization_id="alpha")
    return {"Authorization": f"Bearer {tok}"}


def test_routing_anonymous_and_unconfigured_safeguards(monkeypatch):
    assert client.get("/routing/health").status_code == 401
    assert client.post("/routing/road", json=journey).status_code == 401

    headers = _auth()
    # Missing probe -> 503
    assert client.get("/routing/health", headers=headers).status_code == 503

    # Non-HTTPS or empty OSRM URL -> 503
    monkeypatch.setenv("RAKSHAPATH_OSRM_URL", "http://routing.invalid")
    assert client.post("/routing/road", headers=headers, json=journey).status_code == 503
    monkeypatch.setenv("RAKSHAPATH_OSRM_URL", "")
    assert client.post("/routing/road", headers=headers, json=journey).status_code == 503

    # Identical endpoints -> 422
    assert client.post("/routing/road", headers=headers, json={"start": journey["start"], "end": journey["start"]}).status_code == 422


@pytest.mark.parametrize(
    "case",
    ["bad_code", "empty_routes", "endpoint_far", "impossible_speed", "length_mismatch"],
)
def test_routing_malformed_provider_responses(monkeypatch, case):
    async def get(self, url, headers, params):
        base_route = {
            "distance": 3100,
            "duration": 300,
            "geometry": {"type": "LineString", "coordinates": [[80.0, 26.0], [80.02, 26.02]]},
        }
        payload = {"code": "Ok", "routes": [base_route]}
        if case == "bad_code":
            payload["code"] = "NoRoute"
        elif case == "empty_routes":
            payload["routes"] = []
        elif case == "endpoint_far":
            base_route["geometry"]["coordinates"][0] = [81.0, 26.0]
        elif case == "impossible_speed":
            base_route["duration"] = 1  # > 100 m/s
        elif case == "length_mismatch":
            base_route["distance"] = 9000  # > 1.25x polyline length
        return httpx.Response(200, request=httpx.Request("GET", url), json=payload)

    monkeypatch.setattr(httpx.AsyncClient, "get", get)
    monkeypatch.setenv("RAKSHAPATH_OSRM_PROBE", json.dumps(journey))
    headers = _auth()
    assert client.post("/routing/road", headers=headers, json=journey).status_code == 503
    assert client.get("/routing/health", headers=headers).status_code == 503


def test_routing_alternatives_capped_at_three_and_hazard_unverified(monkeypatch):
    async def get(self, url, headers, params):
        routes = [
            {
                "distance": 3000 + i * 50,
                "duration": 300 + i * 10,
                "geometry": {"type": "LineString", "coordinates": [[80.0, 26.0], [80.02, 26.02]]},
            }
            for i in range(4)
        ]
        return httpx.Response(200, request=httpx.Request("GET", url), json={"code": "Ok", "routes": routes})

    monkeypatch.setattr(httpx.AsyncClient, "get", get)
    res = client.post("/routing/road", headers=_auth(), json=journey)
    assert res.status_code == 200
    body = res.json()
    assert body["provider"] == "osrm"
    assert body["data_origin"] == "road_provider"
    assert body["hazard_verified"] is False
    assert len(body["routes"]) == 3
