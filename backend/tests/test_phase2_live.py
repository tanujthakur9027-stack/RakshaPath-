import httpx
import pytest
from fastapi.testclient import TestClient

from raksh_path.api import live_data, road
from raksh_path.api.app import app
from raksh_path.core.operating_mode import mode_manager
from raksh_path.core.security import create_access_token

client = TestClient(app)


@pytest.fixture(autouse=True)
def reset_live(monkeypatch, tmp_path):
    live_data._WEATHER_CACHE.clear()
    live_data._HAZARD_CACHE.clear()
    monkeypatch.setattr(mode_manager, "environment", "staging")
    monkeypatch.setattr(mode_manager, "mode", "live")
    monkeypatch.setattr(mode_manager, "synthetic_scenarios_active", False)
    monkeypatch.setenv("RAKSHAPATH_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("RAKSHAPATH_OSRM_URL", "https://routing.invalid")


def _auth():
    tok, _ = create_access_token("p2user", "citizen", jurisdiction_id="north", organization_id="alpha")
    return {"Authorization": f"Bearer {tok}"}


def test_live_endpoints_require_auth():
    assert client.get("/live/weather?lat=26.84&lon=80.94").status_code == 401
    assert client.get("/live/hazards").status_code == 401
    assert client.post("/live/route-risk", json={"start": {"lat": 26.8, "lon": 80.9}, "end": {"lat": 26.9, "lon": 80.95}}).status_code == 401


def test_weather_success_cache_invalid_and_503(monkeypatch):
    headers = _auth()
    assert client.get("/live/weather?lat=95&lon=80", headers=headers).status_code == 422

    calls = {"n": 0}

    async def ok_get(self, url, params=None):
        calls["n"] += 1
        return httpx.Response(200, request=httpx.Request("GET", url), json={
            "latitude": 26.85,
            "longitude": 80.95,
            "current": {
                "time": "2026-12-25T14:00",
                "temperature_2m": 22.5,
                "precipitation": 0.0,
                "wind_speed_10m": 8.2,
                "wind_direction_10m": 120,
                "visibility": 6000,
                "weather_code": 1,
            },
        })

    monkeypatch.setattr(httpx.AsyncClient, "get", ok_get)
    r1 = client.get("/live/weather?lat=26.8467&lon=80.9462", headers=headers)
    assert r1.status_code == 200 and r1.json()["source"] == "open_meteo" and r1.json()["cached"] is False
    r2 = client.get("/live/weather?lat=26.8467&lon=80.9462", headers=headers)
    assert r2.status_code == 200 and r2.json()["cached"] is True and calls["n"] == 1

    live_data._WEATHER_CACHE.clear()

    async def fail_get(self, url, params=None):
        raise httpx.ReadTimeout("timeout")

    monkeypatch.setattr(httpx.AsyncClient, "get", fail_get)
    assert client.get("/live/weather?lat=26.8467&lon=80.9462", headers=headers).status_code == 503


def test_ndma_cap_parsing_dedup_expiry_and_polygon():
    active_xml = """<cap:alert xmlns:cap="urn:oasis:names:tc:emergency:cap:1.2">
      <cap:identifier>IN-ACTIVE-1</cap:identifier>
      <cap:sender>UP-SDMA</cap:sender>
      <cap:sent>2026-12-25T12:00:00+05:30</cap:sent>
      <cap:info>
        <cap:language>hi-IN</cap:language>
        <cap:event>बाढ़</cap:event>
      </cap:info>
      <cap:info>
        <cap:language>en-IN</cap:language>
        <cap:category>Met</cap:category>
        <cap:event>Flood</cap:event>
        <cap:severity>Severe</cap:severity>
        <cap:expires>2099-01-01T00:00:00+00:00</cap:expires>
        <cap:area>
          <cap:areaDesc>Lucknow</cap:areaDesc>
          <cap:polygon>26.80,80.90 26.80,81.00 26.90,81.00 26.90,80.90 26.80,80.90</cap:polygon>
        </cap:area>
      </cap:info>
    </cap:alert>"""
    parsed = live_data.parse_cap_alert_xml(active_xml, "https://example.invalid")
    assert parsed is not None
    assert parsed["event"] == "Flood"  # en-IN preferred
    assert parsed["polygon"]["type"] == "Polygon"

    expired_xml = active_xml.replace("2099-01-01T00:00:00+00:00", "2020-01-01T00:00:00+00:00")
    assert live_data.parse_cap_alert_xml(expired_xml, "https://example.invalid") is None


def test_route_risk_comparison_and_never_safe(monkeypatch):
    async def mock_road(journey):
        return {
            "provider": "osrm",
            "data_origin": "road_provider",
            "hazard_verified": False,
            "routes": [
                {"distance_m": 3000, "duration_s": 200, "geometry": {"type": "LineString", "coordinates": [[80.92, 26.85], [80.95, 26.85]]}},
                {"distance_m": 3500, "duration_s": 260, "geometry": {"type": "LineString", "coordinates": [[80.70, 26.70], [80.75, 26.75]]}},
            ],
        }

    async def mock_hazards():
        return {
            "hazard_coverage": "official_cap_india_sampled",
            "alerts": [{
                "identifier": "IN-TEST-POLY",
                "event": "Flood",
                "severity": "Severe",
                "area_desc": "Central",
                "source": "ndma_sachet",
                "polygon": {"type": "Polygon", "coordinates": [[[80.90, 26.80], [81.00, 26.80], [81.00, 26.90], [80.90, 26.90], [80.90, 26.80]]]},
            }],
        }

    async def mock_weather(lat, lon):
        return {"available": True, "source": "open_meteo", "temperature_c": 24.0}

    monkeypatch.setattr(road, "road", mock_road)
    monkeypatch.setattr(live_data, "_fetch_ndma_hazards", mock_hazards)
    monkeypatch.setattr(live_data, "_fetch_weather", mock_weather)

    res = client.post(
        "/live/route-risk",
        headers=_auth(),
        json={"start": {"lat": 26.85, "lon": 80.92}, "end": {"lat": 26.85, "lon": 80.95}},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["hazard_verified"] is False
    assert body["fastest_index"] == 0
    assert body["lowest_known_risk_index"] == 1
    assert body["routes"][0]["risk_level"] == "elevated"
    assert body["routes"][1]["risk_level"] == "unknown"  # NEVER "safe"
    assert "safe" not in body["routes"][1]["risk_level"].lower()
