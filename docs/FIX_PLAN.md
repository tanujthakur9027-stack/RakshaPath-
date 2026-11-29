# RakshaPath Comprehensive Audit & Fix Plan

## Phase 1 — Safety-Critical (All Roles)
- **1.1 Fake / straight-line route & wrong distance**:
  - *Root cause*: `client.js` calls public OSRM without retry/cache or configurable `VITE_OSRM_BASE_URL` and falls back silently to `embeddedEngine.js` straight-line segments.
  - *Fix*: Add configurable `VITE_OSRM_BASE_URL`, OSRM retry with backoff + `(origin, dest, profile)` cache, explicit degraded banner `"Road routing unavailable. Straight-line reference only"`, Haversine sanity check, and `Out of coverage / inter-city route (X km)` confirmation gate.
  - *Files*: `frontend/src/api/client.js`, `frontend/src/api/reportUtils.js`, `frontend/src/components/RouteOutputView.jsx`, `.env.example`, `README.md`.
- **1.2 ETA math consistency**:
  - *Root cause*: Different views compute ETA independently (`RouteMetricsHUD`, `RouteOutputView`, `FleetTerminalView`, `client.js`, `embeddedEngine.js`).
  - *Fix*: One shared `computeConsistentEta(distanceKm, vehicleType, floodSpeedFactor)` helper using unified `VEHICLE_PROFILES` (`vehicle_profiles.yaml` speeds) across headline, route card, dock, and telemetry.
  - *Files*: `frontend/src/api/reportUtils.js`, `frontend/src/api/client.js`, `frontend/src/components/RouteMetricsHUD.jsx`, `frontend/src/components/RouteOutputView.jsx`, `frontend/src/components/FleetTerminalView.jsx`.
- **1.3 Destination / endpoint validation**:
  - *Root cause*: `Launch Dispatch` / `Find Safe Route` don't uniformly validate `origin == destination` or `chokepoint` vs `incident/hospital/shelter`.
  - *Fix*: Single endpoint validation, block `origin == destination` and empty endpoints, enforce `["incident", "hospital", "shelter"]` for unit dispatch.
  - *Files*: `frontend/src/App.jsx`, `frontend/src/components/HomeInputView.jsx`, `frontend/src/components/CollaborativeCommandPanel.jsx`, `backend/raksh_path/api/app.py`.
- **1.4 Simulated telemetry vs Live; En Route without GPS**:
  - *Root cause*: `RouteMetricsHUD` / `MissionSimulationControl` animate simulated vehicle telemetry with `"LIVE DISPATCH MISSION TELEMETRY / VEHICLE EN ROUTE"` while device GPS is `NO LIVE FIX`.
  - *Fix*: Label any non-GPS telemetry `"SIMULATION"` (gated behind `DEMO_SIMULATION` flag), show `"last seen X s ago"` / `"Signal lost"` (>30s), unify mission/unit state.
  - *Files*: `frontend/src/components/RouteMetricsHUD.jsx`, `frontend/src/components/FleetTerminalView.jsx`, `frontend/src/components/NationalDashboardView.jsx`.
- **1.5 Wrong-city data**:
  - *Root cause*: `INITIAL_INCIDENTS` / `TacticalDrawer` / `iot_registry` / `alerts` sometimes mix Lucknow/Prayagraj defaults with Agra.
  - *Fix*: Strictly filter incidents, weather, alerts, IoT nodes, hospitals, and shelters by resolved region; show `"No data for your area"` when missing.
  - *Files*: `frontend/src/api/client.js`, `frontend/src/components/TacticalDrawer.jsx`, `frontend/src/components/CitizenPortalView.jsx`, `backend/raksh_path/sensors/iot_registry.py`.
- **1.6 Alerts store & threshold-based generation**:
  - *Root cause*: Header badge uses `incidents.length`, Alerts page uses `safetySummary.nearby_warnings`, Route page uses `routeAlerts.alerts` + `incidents`.
  - *Fix*: Single alerts selector (`deriveUnifiedAlerts`) so header badge, Alerts page, Route page, and dock show consistent counts; generate alerts only from real thresholds or tag `DEMO`.
  - *Files*: `frontend/src/api/reportUtils.js`, `frontend/src/App.jsx`, `frontend/src/components/CitizenPortalView.jsx`, `backend/raksh_path/core/route_alerts.py`.
- **1.7 Unsafe "Passable" vehicle logic**:
  - *Root cause*: `App.jsx` defaults `vehicleType` to `'car'` for all roles; `embeddedEngine.js` had `85cm` vs `60cm`.
  - *Fix*: Default to role-appropriate asset (`ambulance` for crew/dispatcher, `null`/car for citizen) and check route max hazard depth against clearance * 1.25 safety margin.
  - *Files*: `frontend/src/App.jsx`, `frontend/src/api/reportUtils.js`, `backend/config/vehicle_profiles.yaml`.

## Phase 2 — Security, Roles, Audit, Modes
- **2.1 Backend user store & credentialed role auth**:
  - *Root cause*: `/auth/token` issues a JWT for any requested `role` without password/PIN verification, and `AuthModal.jsx` allows switching any ID to any role.
  - *Fix*: Add backend user store with hashed passwords/PINs (PBKDF2/bcrypt-style), short-lived JWT (15 min) + refresh, rate-limit/lockout on failed logins, demo accounts flagged `DEMO ACCOUNT` and disabled in `live` mode, and explicit role-switch logging.
  - *Files*: `backend/raksh_path/core/security.py`, `backend/raksh_path/api/app.py`, `frontend/src/components/AuthModal.jsx`, `frontend/src/components/AuthPage.jsx`, `frontend/src/api/client.js`.
- **2.2 Role separation of views & route guards**:
  - *Fix*: Enforce route guards on `/#/officer`, `/#/national`, `/#/ops`, `/#/crew` and backend `require_roles` on all privileged endpoints.
  - *Files*: `frontend/src/App.jsx`, `backend/raksh_path/api/app.py`.
- **2.3 Hash-chained append-only audit trail**:
  - *Root cause*: Only `auth.token_issued` is logged in-memory/DB without hash chain or full action coverage.
  - *Fix*: Add SHA-256 hash chain + `/audit/verify` endpoint, log all state-changing actions (login/logout/failed login, mode change, dispatch, incident claim/resolve, report submit/verify/reject/delete, telemetry ingest, denied 403 attempts), CSV export, and unified count.
  - *Files*: `backend/raksh_path/core/security.py`, `backend/raksh_path/api/app.py`, `frontend/src/components/OpsStatusView.jsx`.
- **2.4 Admin-only LIVE mode preflight**:
  - *Root cause*: `switch_operating_mode` allows switching to `live` with 0 feeds/sensors and demo adapters.
  - *Fix*: Restrict to `admin`, run preflight checklist (feeds, sensors, adapters, auth, demo accounts), block or require typed `"ENABLE LIVE"` confirmation with gaps listed, and audit.
  - *Files*: `backend/raksh_path/api/app.py`, `frontend/src/components/OpsStatusView.jsx`.
- **2.5 Config / secret exposure**:
  - *Fix*: Show missing env var names only to verified `admin` tokens; other roles see `"Not configured"`.
  - *Files*: `backend/raksh_path/api/app.py`, `backend/raksh_path/integrations/emergency_services.py`.

## Phase 3 — Data Integrity & Consistency
- **3.1 Single status store** (`deriveConnectivityStatus`, low confidence `< 50%`).
- **3.2 Single metrics & registries** (unified SimPy results, live vs simulated incident counters, heartbeat dispatcher presence).
- **3.3 Hospital / shelter capacities** (per-hospital values or `"Capacity unknown"`, `DEMO / SEED` tags).
- **3.4 National Grid & Risk levels** (`UNKNOWN (no data)` when unmonitored, `"Forecast only (model data)"` for Open-Meteo/GloFAS, no `"100% Fully Passable"` on unverified routes).
- **3.5 System Health Hub** (`"Never"` for unconfigured `last_sync_at`, group all 12+ IoT nodes by region).
- **3.6 Telemetry ingest isolation & validation** (synthetic ingest allowed only in `simulation` mode, separate `sim` namespace, 422 on out-of-range values).

## Phase 4 — Role-Specific Fixes
- **4.1 Hazard reports** (de-duplication, `system_note` vs `observation_notes`, civilian endpoint, queue Retry/Delete).
- **4.2 Crew Terminal** (consistent labels, no duplicate GPS chip, region-matched map).
- **4.3 Dispatcher Dock** (require Claim Lock before Resolve, remove stray `0`, fix `"vs x naive direct"` template & Safety Grade wrapping).
- **4.4 Admin Pages** (default view & audit/health/config controls).

## Phase 5 — Model, Benchmark, README
- **5.1–5.3**: Already partially updated (`P(0.95)` sigmoid, 30-seed SimPy, CI workflow, `.env.example`, BOM sum test).

## Phase 6 — UI, Text, Accessibility
- **6.1–6.6**: Unified IST + relative time formatter with UTC tooltip, `nowrap` header/overflow menu, WCAG AA contrast (`>= 14px`), map `fitBounds` + marker offset, render scan test for `undefined`/`NaN`/`null`/unresolved templates.
