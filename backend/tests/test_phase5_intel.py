"""Phase 5 Intelligence, Analytics, Decision Support, Notifications & Reporting tests."""
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

from raksh_path.api import app as app_mod
from raksh_path.api import intelligence, live_data
from raksh_path.core import security


def _hdr(user_id: str, role: str, org: str = "org-a", region: str = "lucknow", facility: str = "fac-1") -> dict:
    tok, _ = security.create_access_token(
        user_id=user_id,
        role=role,
        roles=[role],
        display_name=user_id,
        organization_id=org,
        jurisdiction_id=region,
        facility_id=facility,
    )
    return {"Authorization": f"Bearer {tok}"}


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("RAKSHAPATH_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("RAKSHAPATH_DB_PATH", str(tmp_path / "phase5.db"))
    intelligence._clear_intel_cache()
    return TestClient(app_mod.app)


def test_risk_separates_env_and_ops_and_handles_missing_feeds(client):
    with patch.object(live_data, "_fetch_weather", new=AsyncMock(side_effect=RuntimeError("down"))), \
         patch.object(live_data, "_fetch_ndma_hazards", new=AsyncMock(side_effect=RuntimeError("down"))):
        r = client.get("/intel/risk?fresh=true", headers=_hdr("cmd-1", "commander"))
    assert r.status_code == 200
    data = r.json()
    assert data["is_validated_ai_prediction"] is False
    assert data["is_official_forecast"] is False
    assert data["environmental_hazard"]["classification"] == "unknown"
    assert data["environmental_hazard"]["classification"] != "safe"
    assert "weather_open_meteo" in data["missing_sources"]
    assert "hazards_ndma_sachet" in data["missing_sources"]
    assert data["data_completeness"] < 1.0


def test_risk_scores_active_weather_alerts_and_ops(client):
    client.post(
        "/ops/incidents",
        headers=_hdr("cit-1", "citizen"),
        json={"category": "flood", "severity": "critical", "title": "Flooded underpass", "lat": 26.85, "lon": 80.95},
    )
    fake_weather = {"precipitation_mm": 25.0, "wind_speed_kmh": 65.0, "visibility_m": 500, "observed_at": "2026-12-25T10:00:00Z"}
    fake_hazards = {"alerts": [{"severity": "Severe", "event": "Flood"}], "fetched_at": "2026-12-25T10:00:00Z"}
    with patch.object(live_data, "_fetch_weather", new=AsyncMock(return_value=fake_weather)), \
         patch.object(live_data, "_fetch_ndma_hazards", new=AsyncMock(return_value=fake_hazards)):
        r = client.get("/intel/risk?fresh=true", headers=_hdr("disp-1", "dispatcher"))
    assert r.status_code == 200
    body = r.json()
    assert body["environmental_hazard"]["score"] >= 75
    assert body["environmental_hazard"]["classification"] == "critical"
    assert body["operational_resource_pressure"]["score"] >= 20


def test_analytics_empty_shows_insufficient_data_and_forecast_disabled(client):
    r = client.get("/intel/analytics?range=7d&fresh=true", headers=_hdr("gov-1", "gov_admin"))
    assert r.status_code == 200
    d = r.json()
    assert d["summary"]["total_incidents"] == 0
    assert d["response_time_minutes"]["status"] == "Insufficient data"
    assert d["resolution_time_minutes"]["status"] == "Insufficient data"
    assert d["forecast_readiness"]["enabled"] is False
    assert d["forecast_readiness"]["status"] == "Insufficient historical data"


def test_analytics_custom_date_validation_and_real_metrics(client):
    bad = client.get("/intel/analytics?range=custom", headers=_hdr("gov-1", "gov_admin"))
    assert bad.status_code == 422

    bad2 = client.get("/intel/analytics?range=custom&start=2026-12-10&end=2026-12-01", headers=_hdr("gov-1", "gov_admin"))
    assert bad2.status_code == 422

    # Create incident, assign, ack, resolve
    created = client.post(
        "/ops/incidents",
        headers=_hdr("cit-1", "citizen"),
        json={"category": "medical", "severity": "high", "title": "=cmd|test", "lat": 26.85, "lon": 80.95},
    ).json()["incident"]
    client.post(f"/ops/incidents/{created['id']}/transition", headers=_hdr("disp-1", "dispatcher"), json={"action": "assign", "assignee_id": "crew-1"})
    client.post(f"/ops/incidents/{created['id']}/transition", headers=_hdr("crew-1", "field_crew"), json={"action": "acknowledge"})
    client.post(f"/ops/incidents/{created['id']}/transition", headers=_hdr("crew-1", "field_crew"), json={"action": "resolve"})

    r = client.get("/intel/analytics?range=7d&fresh=true", headers=_hdr("gov-1", "gov_admin"))
    assert r.status_code == 200
    d = r.json()
    assert d["summary"]["total_incidents"] == 1
    assert d["summary"]["resolved_incidents"] == 1
    assert d["response_time_minutes"]["sample_size"] == 1
    assert d["resolution_time_minutes"]["sample_size"] == 1

    # Citizen cannot view dispatcher workload
    rc = client.get("/intel/analytics?range=7d&fresh=true", headers=_hdr("cit-1", "citizen"))
    assert rc.status_code == 200
    assert rc.json()["dispatcher_workload"] == []

    # Org B sees 0 incidents (isolation)
    rb = client.get("/intel/analytics?range=7d&fresh=true", headers=_hdr("gov-b", "gov_admin", org="org-b"))
    assert rb.status_code == 200
    assert rb.json()["summary"]["total_incidents"] == 0


def test_recommendations_straight_line_and_human_confirmation(client):
    client.post(
        "/ops/incidents",
        headers=_hdr("cit-1", "citizen"),
        json={"category": "medical", "severity": "critical", "title": "Medical emergency", "lat": 26.85, "lon": 80.95},
    )
    res = client.post(
        "/coord/resources",
        headers=_hdr("cmd-1", "commander"),
        json={"name": "AMB-101", "resource_type": "ambulance", "status": "available", "lat": 26.86, "lon": 80.96},
    )
    assert res.status_code == 200, res.text
    r = client.get("/intel/recommendations", headers=_hdr("disp-1", "dispatcher"))
    assert r.status_code == 200
    body = r.json()
    assert body["road_eta_available"] is False
    recs = body["recommendations"]
    assert any(x["type"] == "unassigned_priority_incident" for x in recs)
    unassigned = next(x for x in recs if x["type"] == "unassigned_priority_incident")
    assert unassigned["requires_human_confirmation"] is True
    assert unassigned["supporting_data"]["road_eta_available"] is False
    assert unassigned["supporting_data"]["straight_line_km"] is not None


def test_notifications_lifecycle_dedup_and_prefs(client):
    hdr = _hdr("disp-1", "dispatcher")
    r1 = client.post("/intel/notifications", headers=hdr, json={
        "category": "escalation", "severity": "high", "title": "Escalation", "body": "Review INC-1", "dedup_key": "k1"
    })
    assert r1.status_code == 200 and r1.json()["duplicate"] is False
    r2 = client.post("/intel/notifications", headers=hdr, json={
        "category": "escalation", "severity": "high", "title": "Escalation", "body": "Review INC-1", "dedup_key": "k1"
    })
    assert r2.status_code == 200 and r2.json()["duplicate"] is True
    nid = r1.json()["notification"]["id"]

    listing = client.get("/intel/notifications", headers=hdr).json()
    assert listing["unread_count"] == 1
    assert client.post(f"/intel/notifications/{nid}/read", headers=hdr).status_code == 200
    assert client.get("/intel/notifications", headers=hdr).json()["unread_count"] == 0

    # Other user cannot mark read
    assert client.post(f"/intel/notifications/{nid}/read", headers=_hdr("disp-2", "dispatcher")).status_code == 404

    # Citizen cannot manually create operational notification
    assert client.post("/intel/notifications", headers=_hdr("cit-1", "citizen"), json={
        "category": "system", "severity": "low", "title": "Test", "body": "Nope"
    }).status_code == 403

    # Preferences update
    put = client.put("/intel/notifications/preferences", headers=hdr, json={"min_severity": "high", "categories": ["escalation"]})
    assert put.status_code == 200 and put.json()["min_severity"] == "high"


def test_exports_csv_formula_injection_pdf_and_rbac(client):
    client.post(
        "/ops/incidents",
        headers=_hdr("cit-1", "citizen"),
        json={"category": "other", "severity": "moderate", "title": "=SUM(A1:A2)", "lat": 26.85, "lon": 80.95},
    )
    csv_res = client.get("/intel/export/incident_summary?format=csv", headers=_hdr("gov-1", "gov_admin"))
    assert csv_res.status_code == 200
    assert "'=SUM(A1:A2)" in csv_res.text

    pdf_res = client.get("/intel/export/incident_summary?format=pdf", headers=_hdr("gov-1", "gov_admin"))
    assert pdf_res.status_code == 200
    assert pdf_res.content.startswith(b"%PDF-")

    assert client.get("/intel/export/audit_summary?format=csv", headers=_hdr("cit-1", "citizen")).status_code == 403
    assert client.get("/intel/export/audit_summary?format=csv", headers=_hdr("gov-1", "gov_admin")).status_code == 200


def test_map_layers_privacy_and_hotspots(client):
    # Create 2 nearby incidents to form a hotspot cluster
    for i in range(2):
        client.post(
            "/ops/incidents",
            headers=_hdr("cit-1", "citizen"),
            json={"category": "flood", "severity": "high", "title": f"Flood point {i}", "lat": 26.85, "lon": 80.95},
        )
    with patch.object(live_data, "_fetch_weather", new=AsyncMock(return_value=None)), \
         patch.object(live_data, "_fetch_ndma_hazards", new=AsyncMock(return_value=None)):
        r = client.get("/intel/map-layers", headers=_hdr("cit-2", "citizen"))
    assert r.status_code == 200
    data = r.json()
    assert "Individual SOS" in data["privacy_notice"]
    assert data["layers"]["resources"]["count"] == 0


def test_all_22_roles_analytics_access(client):
    for org in ("alpha", "beta"):
        for role in sorted(security.ROLES):
            r = client.get("/intel/analytics?range=7d", headers=_hdr(f"u-{org}-{role}", role, org=org))
            assert r.status_code == 200, f"org={org} role={role} failed with {r.status_code}: {r.text}"


def test_exact_avg_median_and_all_7_report_exports(client):
    now = datetime.now(timezone.utc)
    with intelligence._conn() as conn:
        for idx, ack_mins in enumerate([10, 20, 60]):
            inc_id = f"INC-MATH-{idx}"
            created = (now - timedelta(hours=2)).isoformat()
            acked = (now - timedelta(hours=2) + timedelta(minutes=ack_mins)).isoformat()
            conn.execute(
                """INSERT INTO ops_incidents (
                    id, client_request_id, organization_id, region_id, facility_id,
                    reporter_id, reporter_role, category, severity, title, description,
                    lat, lon, status, assignee_id, created_at, updated_at
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (inc_id, f"math-{idx}", "org-a", "lucknow", "fac-1", "cit-1", "citizen", "flood", "high", f"Math {idx}", None, 26.85, 80.95, "acknowledged", "crew-1", created, acked),
            )
            conn.execute(
                "INSERT INTO ops_incident_history (incident_id, actor_id, actor_role, action, from_status, to_status, note, timestamp_utc) VALUES (?,?,?,?,?,?,?,?)",
                (inc_id, "crew-1", "field_crew", "acknowledge", "assigned", "acknowledged", "ok", acked),
            )
        conn.commit()
    a = client.get("/intel/analytics?range=7d&fresh=true", headers=_hdr("gov-1", "gov_admin")).json()
    assert a["response_time_minutes"]["avg"] == 30.0
    assert a["response_time_minutes"]["median"] == 20.0
    assert a["response_time_minutes"]["sample_size"] == 3

    with patch.object(live_data, "_fetch_weather", new=AsyncMock(return_value=None)), \
         patch.object(live_data, "_fetch_ndma_hazards", new=AsyncMock(return_value={"alerts": []})):
        for rtype in sorted(intelligence.EXPORT_REPORT_TYPES):
            c_res = client.get(f"/intel/export/{rtype}?format=csv", headers=_hdr("gov-1", "gov_admin"))
            assert c_res.status_code == 200, f"CSV {rtype} failed: {c_res.status_code}"
            p_res = client.get(f"/intel/export/{rtype}?format=pdf", headers=_hdr("gov-1", "gov_admin"))
            assert p_res.status_code == 200 and p_res.content.startswith(b"%PDF-"), f"PDF {rtype} failed"
