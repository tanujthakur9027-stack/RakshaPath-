"""Phase 6 hardening, health/readiness, security headers, and SQLite WAL tests."""
import pytest
from fastapi.testclient import TestClient

from raksh_path.api import app as app_mod
from raksh_path.api import ops_workflows


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("RAKSHAPATH_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("RAKSHAPATH_DB_PATH", str(tmp_path / "phase6.db"))
    return TestClient(app_mod.app)


def test_healthz_and_readyz_and_security_headers(client):
    h = client.get("/healthz")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"
    assert h.headers.get("x-content-type-options") == "nosniff"
    assert h.headers.get("x-frame-options") == "DENY"
    assert "strict-origin-when-cross-origin" in (h.headers.get("referrer-policy") or "")
    assert "geolocation=(self)" in (h.headers.get("permissions-policy") or "")

    r = client.get("/readyz")
    assert r.status_code == 200
    assert r.json()["status"] == "ready"
    assert r.json()["db"] == "ok"


def test_sqlite_wal_mode_enabled(client):
    with ops_workflows._conn() as conn:
        mode = conn.execute("PRAGMA journal_mode;").fetchone()[0]
    assert str(mode).lower() == "wal"
