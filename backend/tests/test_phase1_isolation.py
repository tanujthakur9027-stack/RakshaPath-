import sqlite3

import pytest
from fastapi.testclient import TestClient

from raksh_path.api.app import app
from raksh_path.core.operating_mode import OperatingModeManager
from raksh_path.db import database as db


def test_staging_live(monkeypatch):
    monkeypatch.setenv("RAKSHAPATH_ENV", "staging")
    manager = OperatingModeManager("simulation")
    assert manager.mode == "live"
    with pytest.raises(ValueError):
        manager.set_mode("hybrid")


@pytest.mark.parametrize("sector", ["company", "transport"])
def test_dashboard_requires_login(sector):
    assert TestClient(app).get(f"/api/v1/{sector}/dashboard").status_code == 401


def test_restore(monkeypatch, tmp_path):
    monkeypatch.setattr(db, "DB_PATH", tmp_path / "source.db")
    monkeypatch.setattr(db, "_SCHEMA_INITIALIZED", False)
    db.init_db()
    db.save_field_report(dict(
        id="test", region_id="test", reporter_id="test", reporter_callsign="test",
        reporter_role="citizen", report_type="hazard", hazard_type="flood",
        verification_status="pending", data_origin="simulation",
    ))
    db.upsert_location_share(dict(
        token="test", lat=1, lon=2, updated_at="2026-01-01",
        expires_at="2027-01-01", active=False,
    ))
    restored = tmp_path / "restore.db"
    src = db.get_db_connection()
    dest = sqlite3.connect(restored)
    try:
        src.backup(dest)
    finally:
        src.close()
        dest.close()
    monkeypatch.setattr(db, "DB_PATH", restored)
    db.init_db()
    assert db.get_field_report_by_id("test")["verification_status"] == "pending"
    assert not db.get_location_share("test")["active"]


def test_session_lifecycle():
    from raksh_path.core.security import create_access_token
    client = TestClient(app)
    token, _ = create_access_token("isolated", "citizen")
    headers = {"Authorization": f"Bearer {token}"}
    assert client.get("/auth/me", headers=headers).status_code == 200
    for dashboard in ("company", "transport"):
        assert client.get(f"/api/v1/{dashboard}/dashboard", headers=headers).status_code == 403
    assert client.post("/auth/logout", headers=headers).status_code == 200
    assert client.get("/auth/me", headers=headers).status_code == 401
    expired, _ = create_access_token("isolated", "citizen", ttl_minutes=-10)
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401
