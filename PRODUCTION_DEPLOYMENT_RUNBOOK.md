# RakshaPath — Production Deployment Runbook

> **Status:** Production deployment is **NOT AUTHORIZED**. Execute only after owner sign-off, completion of staging promotion of `codex/phase7-final-integration`, and resolution of required external dependencies.

## Pre-Deployment Checklist
1. Merge reviewed Phase 7 branch into `main` only after PR review and CI green.
2. Back up persistent SQLite `/data/raksh_path.db` (see `BACKUP_AND_RECOVERY_GUIDE.md`).
3. Confirm required production environment variables (never commit values):
   - Backend: `APP_ENV=production`, `RAKSHAPATH_JWT_SECRET` (strong random), `RAKSHAPATH_DATA_DIR=/data`, `CORS_ORIGINS` (exact production HTTPS origin), `RAKSHAPATH_TEST_FIXTURES=false`.
   - Optional integrations (only when approved): `RAKSHAPATH_OSRM_URL`, `NDMA_SACHET_FEED_URL`, agency CAD/HMIS/IMD/CWC/GTFS-RT credentials.
   - Frontend: `VITE_APP_ENV=production`, `VITE_API_BASE_URL=<prod-https-url>`, `VITE_ENABLE_DEMO_FALLBACKS=false`.
4. Maintain single worker/replica for SQLite WAL safety unless migrated to managed PostgreSQL.

## Deployment Sequence
1. Deploy backend first (backward-compatible schema migration adds nullable `lat`/`lon` to `ops_facilities` automatically on first connection).
2. Verify `/healthz` (`200` + 4 security headers), `/readyz` (`200`, `db: ok`), and `/ops/status` (`build_sha`).
3. Deploy frontend build (`npm run build`) pointing at exact production API URL.
4. Run `py -3.11 scripts/staging_smoke.py <prod-api> <prod-fe> <sha>` (adapted for `production` environment check).
5. Confirm zero demo fallbacks, exact CORS match, anonymous `401` on `/ops/*`, `/coord/*`, `/intel/*`, and no test fixtures enabled.
