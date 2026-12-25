# RakshaPath Phase 1D Local Verification Report

- **Date (UTC):** 2026-12-25T13:50:00Z
- **Branch:** `codex/phase1-stabilization`
- **Baseline / Ancestry:** Verified `0b06bfb0650fbf8a057c12b05087dea3c1783597` and `50d2177` in branch history
- **Environment:** Local Windows 11, Python 3.11.9 (`PYTHONPATH=backend`), Node/Vite staging build (`VITE_APP_ENV=staging`, `VITE_ENABLE_DEMO_FALLBACKS=false`, `VITE_API_BASE_URL=http://127.0.0.1:8123`), Playwright Chrome
- **Hosted Acceptance Verdict:** **NO-GO** (local checks only; no live OSRM provider, no verified live safety/hazard feed, and no hosted staging deployment)

---

## 1. Reconciled Defects & Local Engineering Fixes

| Defect / Gap | Root Cause | Fix & Verification |
|---|---|---|
| `backend/tests/test_phase1c.py` failed 44/45 when run without outer `RAKSHAPATH_DATA_DIR` | Module-scoped `identities` fixture called `fixtures.staging_accounts(...)` before `RAKSHAPATH_DATA_DIR` was set | Added `tmp_path_factory.mktemp("phase1c")` for `RAKSHAPATH_DATA_DIR` inside `identities`; all 45 tests in `test_phase1c.py` pass standalone |
| Refresh tokens lacked `jti` and were not revoked on logout; `/auth/switch-role` did not issue a new `refresh_token`; `/auth/refresh` had a 3x duplicate check | `create_refresh_token` omitted `jti`, `/auth/logout` only revoked access `jti`, `/auth/refresh` lacked live-mode demo guard | Added `jti` to `create_refresh_token`, optional `refresh_token` revocation in `/auth/logout`, `refresh_token` issuance in `/auth/switch-role`, and live-mode demo guard + cleanup in `/auth/refresh` |
| Non-demo `Portal.jsx` lacked session refresh, role-keyed state clearing on `<Roads>`/`<Snapshot>`, and read-only scoped workflow cards | `Portal.jsx` only stored `rp-session`, omitted `key` on role-scoped components, and did not surface `/api/v1/company/dashboard`, `/api/v1/transport/dashboard`, `/ops/status`, `/vehicles`, `/regions` | Added `rp-refresh` + `Refresh session` button, `key={sub:role}` isolation + `AbortController` on snapshot/feed fetches, timestamp/row validation, and read-only `ReadOnlyFeeds` cards |

---

## 2. 22-Role x 2-Org Browser & API Verification Matrix

All 22 roles from `ROLES` (`backend/raksh_path/core/security.py`) were exercised in isolated Playwright Chrome sessions across `alpha` and `beta` (44 browser sessions in `scripts/phase1d_browser_matrix.py`), plus same-org cross-region (`north` vs `south`) and cross-facility (`one` vs `two`) checks:

| Role Group | Roles (`ROLES`) | `/fleet` | `/incidents` | `/hospitals` | `/api/v1/company/dashboard` | `/api/v1/transport/dashboard` | Browser & API Result |
|---|---|---|---|---|---|---|---|
| Public (4) | `citizen`, `traveller`, `rider`, `individual_driver` | 403 | 403 | 403 | 403 | 403 | **PASS** — `No dashboard dataset available for this role` |
| Gov / Transport (7) | `field_crew`, `transport_officer`, `depot_manager` | 403 | 403 | 403 | 403 | `transport_officer`, `depot_manager`: 503 (`Unavailable`); `field_crew`: 403 | **PASS** |
| Gov / Command (4) | `dispatcher`, `district_officer`, `commander`, `gov_admin` | 403 | **200** (scoped) | 403 | 403 | `district_officer`, `commander`, `gov_admin`: 503 (`Unavailable`); `dispatcher`: 403 | **PASS** — `incidents-<org>-north-one` |
| Company (5) | `company_driver`, `delivery_partner` | 403 | 403 | 403 | 403 | 403 | **PASS** |
| Company Admin/Ops (3) | `fleet_manager`, `safety_officer`, `company_admin` | **200** (scoped) | 403 | 403 | **200** (org-scoped) | 403 | **PASS** — `fleet-<org>-north-one` & `Company fleet \| <org>` |
| Healthcare (4) | `ambulance_crew` | 403 | 403 | 403 | 403 | 403 | **PASS** |
| Healthcare Dispatch/Admin (3) | `ambulance_dispatcher`, `hospital_operator`, `hospital_admin` | 403 | 403 | **200** (scoped) | 403 | 403 | **PASS** — `hospitals-<org>-north-one` |
| Platform (2) | `tech_operator`, `admin` | 403 | 403 | 403 | `admin`: **200**; `tech_operator`: 403 | `admin`: 503 (`Unavailable`); `tech_operator`: 403 | **PASS** |

### Lifecycle, Scoping, Realtime & Snapshot Checks

| Check | Expected | Observed | Status |
|---|---|---|---|
| Same-org cross-region (`alpha-north-one` vs `alpha-south-one`) | Isolated `/fleet` records & no cross-region `staging.sync` | `alpha-south-one` got `fleet-alpha-south-one`; `Sync events 0` on `alpha-south-one` | **PASS** |
| Same-org cross-facility (`alpha-north-one` vs `alpha-north-two`) | Isolated `/fleet` records & no cross-facility `staging.sync` | `alpha-north-two` got `fleet-alpha-north-two`; `Sync events 0` on `alpha-north-two` | **PASS** |
| Query param spoofing (`?organization_id=beta`, `?region_id=south`, `?facility_id=two`) | Denied with HTTP 403 | HTTP 403 on all spoofed queries | **PASS** |
| Browser reload & `Refresh session` (`/auth/refresh`) | Reload retains session; refresh rotates access token | Token rotated; session and scoped data preserved | **PASS** |
| Role change (`fleet_manager` -> `citizen`) | Old cards & map route cleared; unauthorized `staging.sync` blocked | `fleet-alpha-north-one` & `<canvas>` removed; `Sync events 0` | **PASS** |
| Stale `/routing/road` response after form edit | Delayed response discarded | `OSRM 1` did not render after form change | **PASS** |
| Logout & revoked access (`/auth/me`, `/auth/refresh`) | `sessionStorage` cleared; old access & refresh tokens return 401 | Both returned `[401, 401]` | **PASS** |
| Expired/invalid token in `sessionStorage` on reload | Session cleared, returned to Sign in | `rp-session` cleared, `Sign in` shown | **PASS** |
| Snapshot expiry (>300s), malformed JSON, missing file | Returns 503 (`stale` / `unavailable`); no silent timestamp renewal | UI showed `Stale snapshot` / `Unavailable`; file timestamp unchanged | **PASS** |
| Explicit `python -m raksh_path.staging_fixtures refresh` | Restores 200 synthetic staging snapshot | UI restored `fleet-alpha-north-one` | **PASS** |
| Backend stop & restart | `Realtime connected` hidden on stop, restored on start | Reconnected within 30s and delivered `staging.sync` | **PASS** |

---

## 3. Dashboard & Workflow Provenance Inventory

### Non-Demo Portal (`frontend/src/Portal.jsx`)

| Card / Workflow | UI Location | API | Source / Origin | Units | Timestamp / Freshness | Access Scope | Fallback / Failure State | Evidence |
|---|---|---|---|---|---|---|---|---|
| Staging Snapshot (`fleet` / `incidents` / `hospitals`) | `Portal.jsx` (`Snapshot`) | `GET /fleet`, `/incidents`, `/hospitals` | `staging-reads.json` (`data_origin="staging"`, synthetic) | Records/labels | Unix `timestamp`; 300s TTL (no silent renewal) | Role + `organization_id` + `jurisdiction_id` + `facility_id` | `Stale snapshot` (503) or `Unavailable` (503) | `test_phase1d.py`, `phase1d_browser_matrix.py` |
| Company Fleet Summary | `Portal.jsx` (`ReadOnlyFeeds`) | `GET /api/v1/company/dashboard` | In-memory org store (`enterprise.py`) | Counts (vehicles, drivers, active) | Request-time | `company_admin`, `fleet_manager`, `safety_officer`, `admin` + org | `Unavailable` on 403/503 | `test_phase1d.py`, `phase1d_browser_matrix.py` |
| Gov Transport Feed | `Portal.jsx` (`ReadOnlyFeeds`) | `GET /api/v1/transport/dashboard` | Gated (`503` in live/staging) | Depots, buses | N/A | `transport_officer`, `depot_manager`, `district_officer`, `commander`, `gov_admin`, `admin` + region | `Unavailable (live transport feed not configured)` | `test_phase1d.py`, `phase1d_browser_matrix.py` |
| Platform Status | `Portal.jsx` (`ReadOnlyFeeds`) | `GET /ops/status` | Backend runtime & adapter registry | Status strings, SHA | `checked_at` (UTC ISO) | Public (integrations masked unless `admin`) | `Unavailable` on error | `phase1d_browser_matrix.py` |
| Reference Catalog | `Portal.jsx` (`ReadOnlyFeeds`) | `GET /vehicles`, `GET /regions` | `vehicle_profiles.yaml` & `region_manager` | Profile/region counts | Static config | Public | `Unavailable` on error | `phase1d_browser_matrix.py` |
| Road Routing & Map | `Portal.jsx` (`Roads` + `MapView roadOnly`) | `POST /routing/road` | `road_provider` (OSRM adapter); `hazard_verified=false` | `distance_m` (m), `duration_s` (s) | Request-time | Authenticated user | `Road routing unavailable` / `Request timed out` | `phase1c.py`, `phase1d_browser_matrix.py` |
| Session Sync | `Portal.jsx` (`Snapshot`) | `WS /ws` (first-frame auth) | In-memory `staging._peers` (`data_origin="staging"`) | Event counter | Session-local | Matching `(sub, org, facility, role, region)` | `Realtime disconnected` / `reconnecting` | `phase1c.py`, `phase1d_browser_matrix.py` |

### Legacy Demo Dashboards (`frontend/src/App.jsx`, gated behind `VITE_APP_ENV=demo` + `VITE_ENABLE_DEMO_FALLBACKS=true`)

| Legacy View | UI Location | API(s) | Data Status in Live/Staging | Parity / Dependency Gap |
|---|---|---|---|---|
| Home / Route Output | `HomeInputView.jsx`, `RouteOutputView.jsx` | `POST /routes`, `/api/v1/routes/alternatives` | **503** (`_SCENARIO_PATHS`) | Requires verified live hazard/flood feed before enabling |
| Citizen Alerts & Nearby | `CitizenPortalView.jsx` | `/civilian/safety-summary`, `/shelters` | **403** in staging | Requires verified shelter/alert feed |
| My Reports & Crew Terminal | `MyReportsView.jsx`, `FleetTerminalView.jsx` | `/reports/field`, `/telemetry/gps` | **403** in staging | Write/dispatch disabled in Phase 1 |
| Officer Command | `CollaborativeCommandPanel.jsx` | `/command-center/state`, `/dispatch/*` | **403** in staging | Live incident/dispatch bus unverified |
| National Basins | `NationalDashboardView.jsx` | `/national/dashboard`, `/weather/live` | **403** in staging | Requires verified CWC/IMD hydrological feed |
| Ops & Sensors | `OpsStatusView.jsx` | `/ops/status`, `/sensors`, `/audit/logs` | `/ops/status` **200**; `/sensors` & `/audit/logs` **403** | Read-only `/ops/status` surfaced in `Portal.jsx` |
| Simulation Lab | `EngineeringLabView.jsx` | `/simulation/results` | **503** (`_SCENARIO_PATHS`) | Scenario-only |
| Gov Transport & Company | `GovTransportDashboardView.jsx`, `CompanyDashboardView.jsx` | `/api/v1/transport/dashboard`, `/api/v1/company/dashboard` | Read-only surfaced in `Portal.jsx`; writes **403** | Transport live feed unverified (503) |

---

## 4. Test Results

| Command | Result | Notes |
|---|---|---|
| `py -3.11 -m pytest backend/tests tests -q --tb=short` (`PYTHONPATH=backend`) | **170 passed, 1 warning** (44.43s) | Includes 5 new tests in `backend/tests/test_phase1d.py` |
| `npm.cmd run lint` (in `frontend`) | **0 errors, 151 warnings** | +1 pre-existing/hook warning vs 150 |
| `npm.cmd run build` (in `frontend`, staging env) | **PASS** (961ms) | `VITE_APP_ENV=staging`, `VITE_ENABLE_DEMO_FALLBACKS=false`, `VITE_API_BASE_URL=http://127.0.0.1:8123` |
| `py -3.11 scripts/phase1d_browser_matrix.py` | **PASS** (1m34s) | 44 role sessions + multi-session isolation + lifecycle + snapshot expiry + reconnect |
| `py -3.11 scripts/phase1c.py` | **PASS** | Re-verified after final edits |

---

## 5. Changed Files

- `backend/raksh_path/core/security.py`
- `backend/raksh_path/api/app.py`
- `backend/tests/test_phase1c.py`
- `backend/tests/test_phase1d.py`
- `frontend/src/Portal.jsx`
- `scripts/phase1d_browser_matrix.py`
- `PHASE_1D_LOCAL_REPORT.md`

---

## 6. Remaining Owner Decisions & Next Prompt

- **Hosted Acceptance:** Remains **NO-GO**.
- **Owner Decisions Required Before Prompt 2:**
  1. Approve a specific HTTPS OSRM endpoint (`RAKSHAPATH_OSRM_URL`), optional bearer (`RAKSHAPATH_OSRM_BEARER`), and public test journey (`RAKSHAPATH_OSRM_PROBE`).
  2. Confirm authorization for outbound network calls to that endpoint during Prompt 2 verification.
- **Next Prompt:** Execute **Prompt 2 — Verify the real routing provider** from `ANTIGRAVITY_HANDOFF.md`.
