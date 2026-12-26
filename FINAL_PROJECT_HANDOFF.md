# RakshaPath — Final Project Handoff

- **Project Closure Date (UTC):** 2026-12-26
- **Branch:** `codex/phase7-final-integration`
- **Application Code Commit:** `a53b2490540baa31dee2ed45006aebb58d9a2163`
- **Previous Phase 7 Docs Commit:** `15e0d1225631f145683ae0ec6be835fa86a5061d`
- **Live Staging Code Commit:** `87958a4ed483ffa82e3c6ca764b8deb06fe082fa`
- **Production / `main`:** Untouched (`main`, `raksha-path`, `rakshapath-api`).
- **Untracked Artifact Preserved:** `RakshaPath_5min_Demo.mp4`

## 1. Release Verdict
- **Local Engineering / Test Suite Verdict:** **GO**
- **Hosted Staging Verification (Live `87958a4`):** **PASS (deployment/smoke/security/headers/CORS/5-viewport UI)** / **UNTESTED** for authenticated hosted FLOW A–I & 44-account browser checks (`RAKSHAPATH_FIXTURE_PASSWORD` not set locally; Railway MCP denies `list-variables`/`set-variables` on `a43840b4-2078-42a1-b551-e616a5d60f3e`).
- **Production Release Verdict:** **NO-GO** (`NOT AUTHORIZED` — requires explicit production release instruction, plus owner decisions on external dependencies).

## 2. Live Staging URLs & Deployment IDs (`87958a4`)
- **Frontend (Vercel):** `https://rakshapath-staging-frontend.vercel.app`
  - Project: `rakshapath-staging-frontend` (`prj_zIrFeP8EHvfkzfOVjl9W2Ht4NkFZ`)
  - Deployment: `dpl_uxdpbEpucSUyoso6Vn52T4KQiiS4` (`READY`, entry JS `/assets/index-8e2vXcrv.js` `242,975` B)
- **Backend (Railway):** `https://rakshapath-staging-backend-production.up.railway.app`
  - Project: `d1373297-2091-4e44-ad93-054833c33124` (UI name `agentic-dermaguard-api`)
  - Service: `rakshapath-staging-backend` (`a43840b4-2078-42a1-b551-e616a5d60f3e`) — `staging`, `healthy`, `/readyz` `db: ok`, `build_sha: 87958a4ed483ffa82e3c6ca764b8deb06fe082fa`

## 3. Verified Test Results (Fresh Phase 7 Evidence)
- **Full Repo-Root `pytest` (`py -3.11 -m pytest -q` on `a53b249`):** **`291 passed, 0 failed, 1 warning`** (`47.80s`)
  - Covers Phases 1–7, 22-role × 2-org RBAC (`44/44`), E2E citizen report → `ambulance_crew` resolve → close → history → analytics → audit, SOS, atomic dispatch (`[200, 409]`), optional facility `lat`/`lon` validation, WebSockets, SQLite WAL, `/healthz`, `/readyz`, security headers, CSV/PDF exports.
- **Frontend Lint (`oxlint`):**
  - Modified Phase 7 files (`Portal.jsx`, `OpsWorkflowPanel.jsx`, `CoordinationPanel.jsx`, `IntelligencePanel.jsx`): **`0 warnings, 0 errors`**
  - Full repo (56 files incl. legacy `App.jsx`): **`151 warnings, 0 errors`**
- **Staging Build (`VITE_APP_ENV=staging`):** **PASS** (`925ms`), entry JS **`242.97 kB`** (`76.28 kB` gzip).
- **Responsive Browser Verification (Chromium):**
  - Local `a53b249`: **`RESPONSIVE_5_VIEWPORT_PASS`** (`360×800`, `390×844`, `768×1024`, `1280×800`, `1440×900`, `overflow=0`, `0` page errors).
  - Hosted `87958a4`: **`HOSTED_5_VIEWPORT_PASS`** (`360×740`, `390×844`, `768×1024`, `1280×800`, `1440×900`, `overflow=0`, `0` prod requests, `0` page errors).
- **Live Staging Smoke & Security (`87958a4`):**
  - `scripts/staging_smoke.py`: **PASS**
  - `/healthz`: `200` (`700.2 ms`) with `nosniff`, `DENY`, `strict-origin-when-cross-origin`, `geolocation=(self), camera=(), microphone=()`
  - `/readyz`: `200` (`620.1 ms`, `db: ok`)
  - `/ops/status`: `200` (`692.1 ms`)
  - CORS: staging origin allowed, `https://evil.example.com` rejected
  - Anonymous `401`: **12/12** protected endpoints enforced
  - Boundaries: `/routes` `503`, `/api/v1/mountain/trails` `503`, `/reports` `403`, `/civilian/sos` `403`
  - Frontend `/`: `200` (`575.3 ms`, `1,235` B); `/assets/index-8e2vXcrv.js`: `200` (`602.5 ms`, `242,975` B)

## 4. Known Limitations & Owner-Dependent External Dependencies
1. **Dedicated OSRM Road Routing & ETA:** Deferred (`HTTP 503`, `road_eta_available: false`); requires approved regional VPS or managed OSRM instance (`RAKSHAPATH_OSRM_URL`).
2. **Official Agency Feeds:** IMD radar, CWC river gauges, dedicated NDMA SACHET URL, INCOIS, BRO/PWD, GSI, Sentinel-1/Bhuvan/Flood Hub, GTFS-Realtime, 112/108 CAD, and Hospital HMIS remain inactive `not_configured` / `demonstration_adapter` adapters.
3. **External Notifications:** SMS/email/WhatsApp/push emergency broadcasts are disabled by design.
4. **Live Shelter Occupancy:** Static OSM locations only; real-time occupancy relies on operator entry (`ops_facilities`).
5. **Predictive Forecasting:** Gated off until ≥30 distinct days and ≥30 resolved real incidents exist.
6. **Legacy Demo Mode:** `App.jsx` synthetic demo dashboard disabled outside `VITE_APP_ENV=demo` + `VITE_ENABLE_DEMO_FALLBACKS=true`.

## 5. Deployment & Closure Instructions
1. **Deploy Phase 7 to Staging (Backend First):** Reconnect the Railway workspace owning `rakshapath-staging-backend`, deploy `codex/phase7-final-integration` (`a53b249`), verify `/healthz` + `/readyz` + `/ops/status` (`build_sha`).
2. **Deploy Staging Frontend:** Redeploy `rakshapath-staging-frontend` (`prj_zIrFeP8EHvfkzfOVjl9W2Ht4NkFZ`) on Vercel from `codex/phase7-final-integration`. *(Do not deploy frontend ahead of backend due to `extra="forbid"` on `FacilityUpdate`.)*
3. **Run Final Hosted Checks:** Run `scripts/staging_smoke.py` and, when owner supplies `RAKSHAPATH_FIXTURE_PASSWORD`, run authenticated FLOW A–I and 44-account browser checks, then clear fixtures and rotate `RAKSHAPATH_JWT_SECRET`.
4. **Production Release (When Authorized):** Follow [PRODUCTION_DEPLOYMENT_RUNBOOK.md](PRODUCTION_DEPLOYMENT_RUNBOOK.md) and keep [PRODUCTION_ROLLBACK_RUNBOOK.md](PRODUCTION_ROLLBACK_RUNBOOK.md) ready. Phase 7 migration only adds nullable `lat`/`lon` columns to `ops_facilities` (no destructive downgrade needed).

## 6. Key Reference Reports
- [PHASE_7_FINAL_REPORT.md](PHASE_7_FINAL_REPORT.md)
- [FINAL_SYSTEM_ACCEPTANCE_REPORT.md](FINAL_SYSTEM_ACCEPTANCE_REPORT.md)
- [FINAL_22_ROLE_VERIFICATION_MATRIX.md](FINAL_22_ROLE_VERIFICATION_MATRIX.md)
- [FINAL_BROWSER_VERIFICATION.md](FINAL_BROWSER_VERIFICATION.md)
- [FINAL_SECURITY_PRIVACY_AUDIT.md](FINAL_SECURITY_PRIVACY_AUDIT.md)
- [FINAL_PERFORMANCE_REPORT.md](FINAL_PERFORMANCE_REPORT.md)
- [FINAL_DATA_PROVENANCE.md](FINAL_DATA_PROVENANCE.md)
- [FINAL_STAGING_DEPLOYMENT_REPORT.md](FINAL_STAGING_DEPLOYMENT_REPORT.md)
- [PROJECT_COMPLETION_SUMMARY.md](PROJECT_COMPLETION_SUMMARY.md)
- [REMAINING_EXTERNAL_DEPENDENCIES.md](REMAINING_EXTERNAL_DEPENDENCIES.md)
- [REMAINING_OWNER_ACTIONS.md](REMAINING_OWNER_ACTIONS.md)
