import secrets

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
def identities(tmp_path_factory):
    with pytest.MonkeyPatch.context() as patch:
        patch.setenv("RAKSHAPATH_DATA_DIR", str(tmp_path_factory.mktemp("phase1c")))
        patch.setenv("RAKSHAPATH_ENV", "staging")
        patch.setenv("RAKSHAPATH_TEST_FIXTURES", "synthetic")
        patch.setenv("RAKSHAPATH_FIXTURE_PASSWORD", password)
        patch.setattr(mode_manager, "environment", "staging")
        patch.setattr(mode_manager, "mode", "live")
        for key, value in fixtures.staging_accounts(security.ROLES, security.hash_password).items():
            patch.setitem(security.USER_STORE, key, value)
        yield


@pytest.mark.parametrize("org", ["alpha", "beta"])
@pytest.mark.parametrize("role", security.ROLES)
def test_sessions(identities, tmp_path, monkeypatch, role, org):
    monkeypatch.setenv("RAKSHAPATH_DATA_DIR", str(tmp_path))
    monkeypatch.setattr(security, "rate_limiter", security.SlidingWindowRateLimiter(240, 60))
    fixtures.refresh()
    uid = f"test-{org}-north-one-{role}"
    login = client.post("/auth/login", json=dict(user_id=uid, password=password, role=role))
    role = security.normalize_role(role)
    assert login.status_code == 200
    headers = {"Authorization": "Bearer " + login.json()["access_token"]}
    assert client.get("/auth/me", headers=headers).json()["user"]["role"] == role
    for path, allowed in READS.items():
        response = client.get(path, headers=headers)
        if role in allowed:
            rows = response.json()[path[1:]]
            assert [r["label"] for r in rows] == [f"{path[1:]}-{org}-north-one"]
        else:
            assert response.status_code == 403
    if role != "citizen":
        switched = client.post("/auth/switch-role", json={"role": "citizen"}, headers=headers)
        assert switched.status_code == 200
        headers["Authorization"] = "Bearer " + switched.json()["access_token"]
    assert client.post("/auth/logout", headers=headers).status_code == 200
    assert client.get("/auth/me", headers=headers).status_code == 401


def test_no_production(monkeypatch, tmp_path):
    monkeypatch.setenv("RAKSHAPATH_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("RAKSHAPATH_ENV", "production")
    monkeypatch.setenv("RAKSHAPATH_TEST_FIXTURES", "synthetic")
    with pytest.raises(RuntimeError):
        fixtures.refresh()
