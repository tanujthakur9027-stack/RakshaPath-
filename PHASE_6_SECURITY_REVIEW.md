# RakshaPath — Phase 6 Security Review

## New Controls Added in Phase 6
- **HTTP Security Headers Middleware (`app.py`):** Applied to all API responses:
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: geolocation=(self), camera=(), microphone=()`
- **Health & Readiness Endpoints:** `/healthz` and `/readyz` expose minimal non-sensitive status (`status`, `db`, `environment`, `build_sha`) and return HTTP `503` on DB failure.
- **SQLite WAL & Busy Timeout:** Prevents transient lock DoS under concurrent single-worker requests.
- **Regression Tests (`backend/tests/test_phase6_hardening.py`):** Verify security headers, `/healthz`, `/readyz`, and `PRAGMA journal_mode = wal`.

## Preserved Controls (Phases 1–5)
- JWT `jti` + refresh revocation, staging allowlist, exact CORS origins, CSV formula-injection neutralization, XML-escaped PDF exports, privacy-suppressed map hotspots, consent-based GPS tracking with auto-delete on incident resolve/close, private incident messaging (`403` non-members), and disabled external emergency broadcasts.
