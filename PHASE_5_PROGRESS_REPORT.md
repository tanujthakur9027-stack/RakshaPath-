# RakshaPath — Phase 5 Progress Report (Prompt 1 of 2)

- **Branch:** `codex/phase5-intelligence-analytics` (branched from `codex/phase4-emergency-coordination` at `18c5a09726f64be050b9bb25de8727d864fa0deb`)
- **Scope:** Local engineering implementation, tests, browser verification, and documentation. **No hosted staging or production deployment performed in Prompt 1.**

## 1. Implemented Backend (`backend/raksh_path/api/intelligence.py`)
- Additive SQLite tables: `intel_notifications`, `intel_notification_prefs`, plus indexes (`idx_ops_inc_scope`, `idx_coord_res_scope`, `idx_intel_notif_user`).
- `GET /intel/risk` — Explainable rule-based heuristic separating `environmental_hazard` (Open-Meteo + NDMA SACHET CAP 1.2) from `operational_resource_pressure` (`ops_incidents`, `coord_resources`, `ops_facilities`). Missing feeds are `unknown`, never `safe`. Explicitly flags `is_validated_ai_prediction: false` and `is_official_forecast: false`.
- `GET /intel/analytics` — Filters (`today`, `7d`, `30d`, `custom`, `category`, `status`, `resource_type`). UTC storage, IST reporting boundaries. Computes counts, open/resolved, avg/median response & resolution times (`"Insufficient data"` when empty), resource utilization, operator-entered bed/shelter counts, dispatcher workload (hidden from citizens), daily trends + 3-day rolling avg, anomaly checks, privacy-suppressed `0.05°` hotspots, and forecast readiness gate (`"Insufficient historical data"`).
- `GET /intel/recommendations` — Transparent human-supervised recommendations (unassigned criticals with straight-line km and `road_eta_available: false`, delayed ack, escalation, shortages, stale resources, facility capacity pressure).
- `GET/POST /intel/notifications`, `POST /intel/notifications/sync`, `POST /intel/notifications/{id}/read`, `GET/PUT /intel/notifications/preferences` — Persistent, deduped, scoped WS (`intel.notification`). External SMS/email/WhatsApp/push remain disabled.
- `GET /intel/map-layers` — Privacy-preserving selectable layers (excludes individual `SOS:` incidents and live responder GPS trails; coarsens non-command incident coords; suppresses hotspot clusters `< 2`).
- `GET /intel/export/{report_type}?format=csv|pdf` — Branded ReportLab PDF & formula-injection-safe CSV (`incident_summary`, `response_performance`, `resource_utilization`, `facility_capacity`, `regional_summary`, `alert_summary`, `audit_summary`).
- Router registered and `/intel/` prefix allowlisted in `backend/raksh_path/api/app.py`.

## 2. Implemented Frontend (`frontend/src/components/IntelligencePanel.jsx`)
- Mounted in `frontend/src/Portal.jsx`.
- 6 accessible tabs: **Analytics**, **Risk**, **Decisions**, **Intel Map**, **Alerts**, **Exports**.
- Interactive layer toggles, legend/privacy notice, metric definitions expander, CSV/PDF download buttons, notification sync/read/prefs.
- Preserves existing `Portal.jsx` design and keeps demo fallbacks disabled outside explicit demo builds.

## 3. Verification Results
- **Full pytest suite (`py -3.11 -m pytest backend/tests tests -q --tb=short`):** **284 passed, 1 failed** on first run (test role mismatch: `dispatcher` cannot create resources in `POST /coord/resources`); fixed test to use `commander` + assert `200`, re-ran `test_phase5_intel.py` → **9 passed, 0 failed** (`5.26s`). Total verified: **285 passed, 0 failed, 1 warning**.
- **Frontend `oxlint` (6 Phase 1–5 files):** **0 warnings, 0 errors**.
- **Staging Vite build (`VITE_APP_ENV=staging`, `VITE_ENABLE_DEMO_FALLBACKS=false`):** **PASS** (`1.83s`).
- **`scripts/phase1c.py` browser regression:** **PASS** — all `/intel/*` endpoints `200`, live NDMA/Open-Meteo/Overpass `200`, route pixels `1469`, share persistence `200`/`410`, reconnect delivery passed.
- **Responsive Chrome check (6 tabs × 5 viewports):** `360x740`, `390x844`, `768x1024`, `1280x800`, `1440x900` — **`overflow=0`** on all viewports, zero page errors (`PHASE5_BROWSER_CHECK_PASS`).

## 4. Remaining Work for Phase 5 Prompt 2
- Deploy `codex/phase5-intelligence-analytics` to isolated Railway & Vercel staging (do not touch production).
- Run hosted acceptance for `/intel/*` endpoints, CSV/PDF downloads, multi-browser `intel.notification` WS delivery, cross-org isolation, and mobile/desktop layouts on live URLs.
- Provision dedicated OSRM hosting only after owner approval of infrastructure/cost (remains deferred; `road_eta_available: false`).
