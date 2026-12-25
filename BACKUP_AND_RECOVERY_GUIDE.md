# RakshaPath — Backup, Recovery & Rollback Guide

## 1. SQLite Backup (Persistent `/data` Volume)
Because WAL mode is enabled (`PRAGMA journal_mode=WAL`), **always** use SQLite's online backup API rather than copying a live `.db` file blindly:
```bash
python -c "import sqlite3; src=sqlite3.connect('/data/raksh_path.db'); dst=sqlite3.connect('/data/backup_raksh_path.db'); src.backup(dst); dst.close(); src.close()"
```
Verify integrity immediately:
```bash
python -c "import sqlite3; c=sqlite3.connect('/data/backup_raksh_path.db'); print(c.execute('PRAGMA integrity_check;').fetchone())"
```

## 2. Restoration Procedure
1. Scale Railway backend replicas to `0` (or stop the single worker).
2. Move the corrupt DB aside: `mv /data/raksh_path.db /data/raksh_path.db.corrupt` (also remove `-wal` and `-shm` files).
3. Restore: `mv /data/backup_raksh_path.db /data/raksh_path.db`.
4. Restart the single backend worker and verify `/readyz` returns `{"status": "ready", "db": "ok"}`.

## 3. Rollback Procedure (Isolated Staging)
1. **Railway:** Roll back to the previous verified `SUCCESS` deployment (all Phase 1–6 migrations are additive `CREATE TABLE IF NOT EXISTS`).
2. **Vercel:** Promote the previous `READY` deployment in `rakshapath-staging-frontend`.
3. **Verify:** Run `python scripts/staging_smoke.py <API_URL> <WEB_URL> <EXPECTED_40_CHAR_SHA>`.
