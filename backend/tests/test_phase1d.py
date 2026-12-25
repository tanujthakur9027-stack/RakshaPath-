import json
import secrets
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from raksh_path import staging_fixtures as fixtures
from raksh_path.api.app import app
from raksh_path.api.staging import READS
from raksh_path.core import security
from raksh_path.core.operating_mode import mode_manager

client = TestClient(app)
password = secrets.token_urlsafe(32)


@pytest.fixture(scope="module")
def staging_env(tmp_path_factory):
    data_dir = tmp_path_factory.mktemp("phase1d")
    with pytest.MonkeyPatch.context() as patch:
        patch.setenv("RAKSHAPATH_DATA_DIR", str(data_dir))
        patch.setenv("RAKSHAPATH_ENV", "staging")
        patch.setenv("RAKSHAPATH_TEST_FIXTURES", "synthetic")
        patch.setenv("RAKSHAPATH_FIXTURE_PASSWORD", password)
        patch.setattr(mode_manager, "environment", "staging")
        patch.setattr(mode_manager, "mode", "live")
        patch.setattr(mode_manager, "synthetic_scenarios_active", False)
        patch.setattr(security, "rate_limiter", security.SlidingWindowRateLimiter(500, 60))
        for key, value in fixtures.staging_accounts(security.ROLES, security.hash_password).items():
            patch.setitem(security.USER_STORE, key, value)
        yield data_dir


def _login(uid, role=None):
    payload = {"user_id": uid, "password": password}
    if role:
        payload["role"] = role
    res = client.post("/auth/login", json=payload)
    assert res.status_code == 200, res.text
    return res.json()


def test_refresh_switch_and_logout_revocation(staging_env):
    data = _login("test-alpha-north-one-fleet_manager", "fleet_manager")
    access = data["access_token"]
    refresh = data["refresh_token"]

    refreshed = client.post("/auth/refresh", json={"refresh_token": refresh})
    assert refreshed.status_code == 200
    assert refreshed.json()["user"]["organization_id"] == "alpha"
    assert refreshed.json()["user"]["jurisdiction_id"] == "north"
    assert refreshed.json()["user"]["facility_id"] == "one"
    assert refreshed.json()["user"]["role"] == "fleet_manager"

    switched = client.post(
        "/auth/switch-role",
        json={"role": "citizen"},
        headers={"Authorization": f"Bearer {access}"},
    )
    assert switched.status_code == 200
    switched_refresh = switched.json()["refresh_token"]
    refreshed_citizen = client.post("/auth/refresh", json={"refresh_token": switched_refresh})
    assert refreshed_citizen.status_code == 200
    assert refreshed_citizen.json()["user"]["role"] == "citizen"

    logout = client.post(
        "/auth/logout",
        json={"refresh_token": switched_refresh},
        headers={"Authorization": f"Bearer {switched.json()['access_token']}"},
    )
    assert logout.status_code == 200
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {switched.json()['access_token']}"}).status_code == 401
    assert client.post("/auth/refresh", json={"refresh_token": switched_refresh}).status_code == 401


def test_scoped_reads_and_negative_boundaries(staging_env):
    fixtures.refresh()
    alpha_fm = _login("test-alpha-north-one-fleet_manager")["access_token"]
    headers = {"Authorization": f"Bearer {alpha_fm}"}

    ok = client.get("/fleet", headers=headers)
    assert ok.status_code == 200
    assert [r["label"] for r in ok.json()["fleet"]] == ["fleet-alpha-north-one"]

    # Cross-org, cross-region, cross-facility query spoofing must be denied
    assert client.get("/fleet?organization_id=beta", headers=headers).status_code == 403
    assert client.get("/fleet?region_id=south", headers=headers).status_code == 403
    assert client.get("/fleet?facility_id=two", headers=headers).status_code == 403
    assert client.get("/incidents", headers=headers).status_code == 403
    assert client.get("/hospitals", headers=headers).status_code == 403

    # Same-org different region & different facility accounts get only their own records
    south_fm = _login("test-alpha-south-one-fleet_manager")["access_token"]
    res_south = client.get("/fleet", headers={"Authorization": f"Bearer {south_fm}"})
    assert res_south.status_code == 200
    assert [r["label"] for r in res_south.json()["fleet"]] == ["fleet-alpha-south-one"]

    fac2_fm = _login("test-alpha-north-two-fleet_manager")["access_token"]
    res_fac2 = client.get("/fleet", headers={"Authorization": f"Bearer {fac2_fm}"})
    assert res_fac2.status_code == 200
    assert [r["label"] for r in res_fac2.json()["fleet"]] == ["fleet-alpha-north-two"]


def test_snapshot_expiry_malformed_and_explicit_refresh(staging_env):
    fixtures.refresh()
    snap_path = Path(staging_env) / "staging-reads.json"
    token = _login("test-alpha-north-one-dispatcher")["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Expire snapshot (>300s) and verify timestamp is NOT renewed silently
    original = json.loads(snap_path.read_text(encoding="utf8"))
    stale_ts = int(time.time()) - 301
    original["timestamp"] = stale_ts
    snap_path.write_text(json.dumps(original), encoding="utf8")

    stale_res = client.get("/incidents", headers=headers)
    assert stale_res.status_code == 503
    assert stale_res.json()["data_origin"] == "stale"
    assert json.loads(snap_path.read_text(encoding="utf8"))["timestamp"] == stale_ts

    # Malformed JSON & wrong data_origin
    snap_path.write_text("{malformed", encoding="utf8")
    mal_res = client.get("/incidents", headers=headers)
    assert mal_res.status_code == 503
    assert mal_res.json()["data_origin"] == "unavailable"

    snap_path.write_text(json.dumps({"data_origin": "demo", "timestamp": int(time.time()), "incidents": []}), encoding="utf8")
    bad_origin = client.get("/incidents", headers=headers)
    assert bad_origin.status_code == 503
    assert bad_origin.json()["data_origin"] == "unavailable"

    # Missing file
    snap_path.unlink()
    missing_res = client.get("/incidents", headers=headers)
    assert missing_res.status_code == 503
    assert missing_res.json()["data_origin"] == "unavailable"

    # Explicit refresh restores 200
    fixtures.refresh()
    fresh_res = client.get("/incidents", headers=headers)
    assert fresh_res.status_code == 200
    assert fresh_res.json()["data_origin"] == "staging"


def test_company_and_transport_scoped_contracts(staging_env):
    fm_tok = _login("test-alpha-north-one-fleet_manager")["access_token"]
    assert client.get("/api/v1/company/dashboard?organization_id=alpha", headers={"Authorization": f"Bearer {fm_tok}"}).status_code == 200
    assert client.get("/api/v1/company/dashboard?organization_id=beta", headers={"Authorization": f"Bearer {fm_tok}"}).status_code == 403

    tr_tok = _login("test-alpha-north-one-transport_officer")["access_token"]
    assert client.get("/api/v1/transport/dashboard?region_id=north", headers={"Authorization": f"Bearer {tr_tok}"}).status_code == 503
    assert client.get("/api/v1/transport/dashboard?region_id=south", headers={"Authorization": f"Bearer {tr_tok}"}).status_code == 403


def test_ws_region_facility_and_revocation_isolation(staging_env):
    tok_a1 = _login("test-alpha-north-one-fleet_manager")["access_token"]
    tok_a2 = _login("test-alpha-north-one-fleet_manager")["access_token"]
    tok_fac2 = _login("test-alpha-north-two-fleet_manager")["access_token"]
    tok_south = _login("test-alpha-south-one-fleet_manager")["access_token"]
    origin = {"origin": "http://localhost:5173"}

    with (
        client.websocket_connect("/ws?region_id=north", headers=origin) as ws1,
        client.websocket_connect("/ws?region_id=north", headers=origin) as ws2,
        client.websocket_connect("/ws?region_id=north", headers=origin) as ws_fac2,
        client.websocket_connect("/ws?region_id=south", headers=origin) as ws_south,
    ):
        for ws, tok in ((ws1, tok_a1), (ws2, tok_a2), (ws_fac2, tok_fac2), (ws_south, tok_south)):
            ws.send_json({"token": tok})
            assert ws.receive_json()["type"] == "ready"

        ws1.send_json({"type": "sync"})
        evt1 = ws1.receive_json()
        evt2 = ws2.receive_json()
        assert evt1["event_type"] == "staging.sync"
        assert evt2["event_id"] == evt1["event_id"]

        # Verify ws_fac2 and ws_south did NOT receive ws1's sync (ping responds immediately without queued sync)
        ws_fac2.send_json({"type": "ping"})
        assert ws_fac2.receive_json() == {"type": "pong"}
        ws_south.send_json({"type": "ping"})
        assert ws_south.receive_json() == {"type": "pong"}
