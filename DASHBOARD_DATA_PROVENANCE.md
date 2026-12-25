# RakshaPath Dashboard Data Provenance Audit

- **Date (UTC):** 2026-12-25T14:15:00Z
- **Branch:** `codex/phase1-stabilization`
- **Build Boundary:** Non-demo / staging builds load `frontend/src/Portal.jsx` only. Legacy dashboards in `frontend/src/App.jsx` require **both** `VITE_APP_ENV=demo` **and** `VITE_ENABLE_DEMO_FALLBACKS=true`, preventing silent fallback to demo data in staging or production.

## Provenance Classification Legend
- **Verified backend data:** Live external or authoritative runtime state verified end-to-end.
- **Derived backend data:** Computed deterministically from backend config/state (no fabricated hazard claims).
- **Authorized staging fixture:** Explicit synthetic test snapshot (`staging-reads.json`, `data_origin="staging"`, 300s TTL, manual refresh only).
- **Explicit demonstration data:** Scenario/mock UI gated behind `VITE_APP_ENV=demo` + `VITE_ENABLE_DEMO_FALLBACKS=true`.
- **Unavailable data:** Honest `Unavailable` / `503` / `403` state shown; no fictional fallback substituted.

## Non-Demo Portal (`frontend/src/Portal.jsx`) — Card-by-Card Audit

| Card / Control | Role Scope | API | Source Classification | Timestamp / Freshness | Failure / Empty State |
|---|---|---|---|---|---|
| Staging Snapshot (`fleet` / `incidents` / `hospitals`) | Role-mapped in `staging.READS` | `GET /fleet`, `/incidents`, `/hospitals` | **Authorized staging fixture** (`data_origin="staging"`) | Unix `timestamp`; 300s TTL, no silent renewal | `Stale snapshot` (`503`), `Unavailable` (`503`), or `No records` |
| Company Fleet Summary | `company_admin`, `fleet_manager`, `safety_officer`, `admin` | `GET /api/v1/company/dashboard` | **Derived backend data** (empty in-memory org store unless added) | Request-time | `Unavailable` on `403`/`503` |
| Gov Transport Feed | `transport_officer`, `depot_manager`, `district_officer`, `commander`, `gov_admin`, `admin` | `GET /api/v1/transport/dashboard` | **Unavailable data** (gated `503` in live/staging) | N/A | `Unavailable (live transport feed not configured)` |
| Platform Status | All authenticated users | `GET /ops/status` | **Verified backend data** (runtime health, mode, `build_sha`; integrations masked unless `admin`) | `checked_at` (UTC ISO) | `Unavailable` on error |
| Reference Catalog | All authenticated users | `GET /vehicles`, `GET /regions` | **Derived backend data** (static YAML config counts) | Static config | `Unavailable` on error |
| Road Routing & Map (`MapView roadOnly`) | All authenticated users | `POST /routing/road` | **Verified backend data** (`data_origin="road_provider"`, `hazard_verified=false`) | Request-time | `Road routing unavailable` / `Request timed out` (0 `<canvas>`) |
| Hazard / Safety Assessment | All roles | N/A (scenario paths return `503`) | **Unavailable data** | N/A | Explicitly states `Hazard assessment unavailable. Road geometry only.` |
| Realtime Session Sync | All authenticated users | `WS /ws` (first-frame auth) | **Authorized staging fixture** (process-local `staging._peers`, `data_origin="staging"`) | Session-local event counter | `Realtime disconnected` / `reconnecting` |
| Family Share Viewer (`#/share/<id>`) | Link-token holder | `GET /shares/{id}` | **Verified backend data** (SQLite-persisted share record) | `updated_at` with stale indicator | `410` after revocation; unavailable on error |

## Legacy Demo Dashboards (`frontend/src/App.jsx`) — Parity Gaps

| Legacy View | APIs | Staging/Live Status | Classification | Remaining Parity Gap |
|---|---|---|---|---|
| `HomeInputView` / `RouteOutputView` | `POST /routes`, `/api/v1/routes/alternatives` | `503` (`_SCENARIO_PATHS`) | **Explicit demonstration data** | Requires verified live flood/hazard feed before enabling |
| `CitizenPortalView` | `/civilian/safety-summary`, `/shelters` | `403` in staging | **Explicit demonstration data** | Requires verified shelter/alert feed |
| `MyReportsView` / `FleetTerminalView` | `/reports/field`, `/telemetry/gps` | `403` in staging | **Explicit demonstration data** | Write/dispatch/SOS intentionally disabled in Phase 1 |
| `CollaborativeCommandPanel` | `/command-center/state`, `/dispatch/*` | `403` in staging | **Explicit demonstration data** | Live incident/dispatch bus unverified |
| `NationalDashboardView` | `/national/dashboard`, `/weather/live` | `403` in staging | **Explicit demonstration data** | Requires verified CWC/IMD hydrological feed |
| `OpsStatusView` | `/ops/status`, `/sensors`, `/audit/logs` | `/ops/status` `200`; others `403` | **Explicit demonstration data** (except `/ops/status` read-only card in `Portal.jsx`) | Sensor & audit UI deferred until live ingestion approved |
| `EngineeringLabView` | `/simulation/results` | `503` (`_SCENARIO_PATHS`) | **Explicit demonstration data** | Scenario-only |
| `GovTransportDashboardView` | `/api/v1/transport/dashboard`, `/disruptions/*/confirm` | Read `503` in `Portal.jsx`; writes `403` | **Unavailable data** (read) / **Explicit demonstration data** (writes) | Requires live GTFS-RT/transport feed |
| `CompanyDashboardView` | `/api/v1/company/dashboard`, `/vehicles`, `/delay-evidence`, `/api-keys` | Read `200` in `Portal.jsx`; writes `403` | **Derived backend data** (read) / **Explicit demonstration data** (writes) | Write workflows deferred past Phase 1 |
