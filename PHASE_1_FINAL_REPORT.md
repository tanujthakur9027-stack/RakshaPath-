# RakshaPath Phase 1 Final Report

- **Date (UTC):** 2026-12-25T14:50:00Z
- **Branch:** `codex/phase1-stabilization`
- **Deployed Staging SHA:** `ec2044710b5539154ad7e1fe2f5054d21eea2c44`
- **Phase 1 Verdict:** **BLOCKED** (sole external blocker: owner deferred hosted live OSRM routing key in favor of self-hosted OSRM in Phase 2; all other engineering, security, 44-account hosted RBAC, WSS, persistence, revocation, and JWT rotation checks **PASS**)
- **Phase 2 Readiness:** **GO** (proceed to self-hosted OSRM + live hazard/weather/shelter/transport feeds when owner approves)
- **Production Release:** **NOT AUTHORIZED** (production `raksha-path`, `rakshapath-api`, and `main` untouched)

## 1. Live Staging URLs
- **Frontend (Vercel):** `https://rakshapath-staging-frontend.vercel.app` (`prj_zIrFeP8EHvfkzfOVjl9W2Ht4NkFZ`, `dpl_5gmZ5cUbTkDsQT6LER9MCzLiQG3w`, `READY`, `VITE_APP_ENV=staging`, `VITE_ENABLE_DEMO_FALLBACKS=false`)
- **Backend (Railway):** `https://rakshapath-staging-backend-production.up.railway.app` (service `rakshapath-staging-backend` / `a43840b4-2078-42a1-b551-e616a5d60f3e`, persistent `/data` volume `6f6e080d-0851-4f45-97a5-18027508a745`, 1 worker, 1 replica)

## 2. Final Test & Verification Evidence

| Check | Scope | Result |
|---|---|---|
| Local backend `pytest` (`backend/tests tests`) | 177 tests | **PASS** (`177 passed, 1 warning`, `42.19s`) |
| Local Phase 1 frontend `oxlint` (`Portal.jsx`, `main.jsx`, `realtimeClient.js`) | Phase 1 non-demo files | **PASS** (`0 warnings, 0 errors`; full repo `150 warnings, 0 errors`) |
| Staging Vite build | `VITE_APP_ENV=staging`, `VITE_ENABLE_DEMO_FALLBACKS=false` | **PASS** (`963ms`) |
| Local live OSRM routing (`router.project-osrm.org`, 3 reqs, >=2.5s) | Lucknow probe, unintercepted UI | **PASS** (`4985 m`, `328.9 s`, `156` pts, `hazard_verified=false`) |
| Hosted `scripts/staging_smoke.py` | Railway + Vercel staging | **PASS** (`Staging status, revision, CORS and frontend HTML passed`) |
| Hosted 22-role × 2-org matrix | **44/44 accounts** (`alpha`/`beta`) | **PASS** (`/auth/me`, `/fleet`, `/incidents`, `/hospitals`, company cross-org `403`, transport `503`/`403`, logout `401`) |
| Hosted CORS & side-effect guards | Unrelated origin, anonymous, writes | **PASS** (CORS denied, `401` anon, `403` reports/SOS, `503` scenario routes) |
| Hosted WSS isolation | 5 concurrent sockets (`alpha`×2, `beta`, facility `two`, region `south`) | **PASS** (sync delivered only to matching identity) |
| Hosted Chrome UI | Login, staging banner, WSS, routing `503`, logout | **PASS** (`0` page errors, `0` production requests) |
| Hosted `/data` persistence & share revocation | Create → Railway redeploy → GET → DELETE → GET | **PASS** (`200` `lat=12` after redeploy → `200` revoke → `410`) |
| Hosted JWT secret rotation | Rotate & redeploy | **PASS** (pre-rotation token `401`, new login & WSS `ready`) |
| Temporary fixtures cleanup | Post-test hardening | **PASS** (`RAKSHAPATH_TEST_FIXTURES` & `RAKSHAPATH_FIXTURE_PASSWORD` cleared, JWT rotated again, scratch files deleted) |
| Hosted live OSRM routing | Dedicated provider key | **BLOCKED / DEFERRED BY OWNER** to Phase 2 self-hosted OSRM (currently honest `503`) |

## 3. Phase 2 Handoff Notes
- Deploy self-hosted `osrm/osrm-backend` (Geofabrik India/regional `.osm.pbf`) behind HTTPS and set `RAKSHAPATH_OSRM_URL`, optional `RAKSHAPATH_OSRM_BEARER`, and `RAKSHAPATH_OSRM_PROBE` on `rakshapath-staging-backend` (zero backend code changes needed).
- Run `STAGING_ACCEPTANCE_CHECKLIST.md` routing check + one controlled rollback test before promoting any future release.
