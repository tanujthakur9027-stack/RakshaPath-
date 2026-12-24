# RakshaPath Real-World Final — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan phase-by-phase. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform RakshaPath into a unified, role-based, geography-aware disaster-navigation and emergency coordination platform for India (Mountain Travellers, Coastal Communities, Government Transport, plus Enterprise/Healthcare) while preserving the existing orange/white frontend and working core.

**Architecture:** One common React/Vite + FastAPI/SQLite platform. Travel modes (`auto`, `mountain`, `coastal`, `urban`, `public_transport`, `commercial_fleet`, `emergency_response`) are strictly decoupled from RBAC account roles (`Group A–E`) and organization/jurisdiction scopes. All hazard data carries standardized provenance, freshness, and synthetic/forecast flags.

**Tech Stack:** Python 3.11, FastAPI, SQLite, PyJWT, LightGBM, NetworkX, React 19, Vite 8, Tailwind CSS, MapLibre GL, Web Speech API.

**Spec:** User Request + `PROJECT_AUDIT.md`

## Global Constraints

- Preserve existing white (`#FFF9F5`) & orange (`#F28C45`/`#E87532`) theme, branding, typography, buttons, cards, and 5-tab mobile nav (`Home`, `Alerts`, `Report`, `Nearby`, `Profile`).
- Never invent live data, fake hospital beds, fake ambulance positions, fake dispatch confirmations, or fictional government partnerships.
- Never display unknown roads (`GREY`) as safe (`GREEN`), and never label a route officially closed (`RED`) without official confirmation.
- Production mode must exclude synthetic records and disable uncredentialed `/auth/token` role switching.
- Do not expose admin/developer/simulation controls to citizens.

## Review Focus

- Unauthenticated or citizen users attempting to access officer/government/company/hospital dashboards or APIs -> must return HTTP 403 and hide UI tabs.
- Expired official road closures -> must transition to `GREY` (unknown/requires clearance), never `GREEN`.
- Empty origin/destination -> must display "Plan your journey" / "Select your starting location and destination", never "Route Blocked".
- Unknown hospital bed availability -> must display "Availability not verified — call hospital to confirm."
- Offline queued citizen report -> must show "Saved locally" / "Waiting for network", never "Sent" or "Acknowledged".

---

### Phase 1: Critical Safety & UI Fixes
- [ ] **1.1** Unify `incidentsCount` in `Header.jsx` / `App.jsx` with `selectAlerts()` so header badge and Alerts view match exactly.
- [ ] **1.2** Audit & fix `reportUtils.js`, `RouteOutputView.jsx`, `HomeInputView.jsx`, `CitizenPortalView.jsx` to remove any remaining "Safe (Verified)", "All segments clear", or raw cm clearance values from citizen views.
- [ ] **1.3** Ensure `HomeInputView.jsx` and `/hospitals` endpoint prioritize GPS/selected-region facilities, support radius filtering, and separate hospital reception numbers from 108/112 helplines.
- [ ] **1.4** Verify empty route state, Report pin selection, SOS GPS/pin accuracy, and Alerts vs Nearby separation.
- [ ] **1.5** Add/run unit & API tests for Phase 1.

### Phase 2: Real Data Foundation & Freshness
- [ ] **2.1** Add standardized hazard metadata schema (`hazard_id`, `source_id`, `source_name`, `source_type`, `observed_at`, `collected_at`, `effective_at`, `expires_at`, `is_synthetic`, `is_forecast`, `freshness_status`, `affected_vehicle_types`, `confidence_information`) and configurable per-provider freshness/expiry rules.
- [ ] **2.2** Ensure expired official closures become `unknown` (`GREY`), never `safe` (`GREEN`).
- [ ] **2.3** Add credential-aware inactive adapters for INCOIS, BRO/Mountain Passes, Landslide Monitoring, and GTFS-Realtime in `adapters.py`; expose `GET /api/v1/sources/health`.
- [ ] **2.4** Enforce strict environment separation (`production`, `development`, `testing`, `demonstration`) in `operating_mode.py` and `app.py`.
- [ ] **2.5** Add/run tests for Phase 2.

### Phase 3: Colour-Coded Risk Map & Contextual Travel Modes
- [ ] **3.1** Implement backend risk classification engine (`RED`, `ORANGE`, `YELLOW`, `GREEN`, `GREY`) in `backend/raksh_path/core/risk_classifier.py` + `GET /api/v1/map/risk-overlay`.
- [ ] **3.2** Implement 7 contextual travel modes (`auto`, `mountain`, `coastal`, `urban`, `public_transport`, `commercial_fleet`, `emergency_response`) in `backend/raksh_path/core/travel_modes.py` and integrate into `HomeInputView.jsx` ("Advanced Route Options") without granting any RBAC permissions.
- [ ] **3.3** Update `MapView.jsx` and `Fallback2DMap.jsx` with 5-colour risk segments/zones, compact mobile-friendly legend, hazard/source filters, colour-blind icons/patterns, and clickable hazard detail drawer with "Alternative Route" action.
- [ ] **3.4** Add/run tests for Phase 3.

### Phase 4: Role-Based Access Control & Organization Isolation
- [ ] **4.1** Expand `security.py` to Role Groups A–E (`citizen`, `field_crew`, `dispatcher`, `transport_officer`, `depot_manager`, `district_officer`, `commander`, `gov_admin`, `company_driver`, `delivery_partner`, `fleet_manager`, `safety_officer`, `company_admin`, `ambulance_crew`, `ambulance_dispatcher`, `hospital_operator`, `hospital_admin`, `tech_operator`, `admin`) with `organization_id`, `jurisdiction_id`, `facility_id` scoping and session revocation.
- [ ] **4.2** Disable uncredentialed `/auth/token` officer/admin issuance in production mode; enforce server-side object/org/jurisdiction checks across all endpoints.
- [ ] **4.3** Add/run RBAC & isolation regression tests.

### Phase 5: Mountain, Coastal & Government Transport Modules
- [ ] **5.1** Add Mountain & Coastal regions to `backend/config/regions.yaml` (Uttarakhand, Himachal, J&K, Ladakh, Sikkim, Mumbai, Chennai, Coastal Kerala, Odisha, Assam, Bihar) and terrain/elevation/width/hairpin/flood routing constraints.
- [ ] **5.2** Add Trekking Mode (established trail metadata, elevation profile, check-in, expected return time) and Coastal Evacuation support (verified shelters, official advisories).
- [ ] **5.3** Build Government Transport & Public Bus module (backend endpoints + `GovTransportDashboardView.jsx` integrated into Ops/Command navigation for authorized transport roles): bus fleet, routes, disruption workflow, Hindi/English passenger alerts, field inspection/reopening.
- [ ] **5.4** Add/run tests for Phase 5.

### Phase 6: Company Enterprise Module & B2B Safety API (`/api/v1`)
- [ ] **6.1** Implement SQLite tables & endpoints for `organizations`, `company_vehicles`, `company_drivers`, `api_keys` (hashed, rotatable, scoped, rate-limited), `delivery_zones`, and `delay_evidence`.
- [ ] **6.2** Implement all versioned `/api/v1/*` B2B Safety API endpoints (`POST /api/v1/routes/risk`, `POST /api/v1/routes/alternatives`, `POST /api/v1/vehicles/accessibility`, `GET /api/v1/hazards/nearby`, `GET /api/v1/roads/closures`, `GET /api/v1/zones/risk`, `GET /api/v1/facilities/nearby`, `POST /api/v1/incidents/report`, `GET /api/v1/incidents/{id}/status`, `POST /api/v1/transport/route-assessment`, `GET /api/v1/alerts/region`).
- [ ] **6.3** Build `CompanyDashboardView.jsx` (fleet, drivers, delivery safety zones, delay evidence, honest analytics) isolated per `organization_id`.
- [ ] **6.4** Add/run tests for Phase 6.

### Phase 7: Fake Report Detection, Hospital/Ambulance Dashboards, Family Sharing & Offline PWA
- [ ] **7.1** Enhance `reporting.py` with 10-stage report lifecycle and multi-signal fake-report reliability scoring (GPS consistency, duplicate detection, weather/sensor cross-check, never auto-rejecting emergencies).
- [ ] **7.2** Build Hospital & Ambulance Provider Dashboards (`HospitalDashboardView.jsx`, `AmbulanceDashboardView.jsx`) with capacity expiry, "Availability not verified — call hospital to confirm", and 8-state dispatch coordination.
- [ ] **7.3** Enhance Family Sharing (`FamilyShareViewer.jsx`, `RouteOutputView.jsx`) with cross-page continuity, safe arrival / overdue check-in with user confirmation, and server-confirmed revocation.
- [ ] **7.4** Add Offline PWA support (`public/sw.js`, `frontend/src/api/offlineQueue.js`) with `Saved locally` / `Waiting for network` / `Sent` / `Acknowledged` / `Failed` states and cached emergency contacts/route summary.
- [ ] **7.5** Add/run tests for Phase 7.

### Phase 8: AI Model Audit, Full Verification, Documentation & Final Report
- [ ] **8.1** Audit `flood_model.py` and document real-world gaps, synthetic origin, and metrics in `AI_MODEL_VALIDATION.md`.
- [ ] **8.2** Create all required documentation (`REAL_DATA_INTEGRATION.md`, `DATA_SOURCE_REGISTER.md`, `RISK_CLASSIFICATION.md`, `ROLE_PERMISSION_MATRIX.md`, `MOUNTAIN_TRAVEL_MODULE.md`, `COASTAL_SAFETY_MODULE.md`, `GOVERNMENT_TRANSPORT_MODULE.md`, `ENTERPRISE_API_DOCUMENTATION.md`, `HOSPITAL_AMBULANCE_INTEGRATION.md`, `PILOT_IMPLEMENTATION_PLAN.md`, `PRODUCTION_READINESS.md`, `REMAINING_EXTERNAL_DEPENDENCIES.md`, `ENVIRONMENT_SETUP.md`, `TEST_REPORT.md`) and update `.env.example`.
- [ ] **8.3** Run full backend `pytest`, frontend `vite build`, and live UI/responsive verification (360px, 390px, 412px, 768px, 1366px, 1440px, 1920px).
- [ ] **8.4** Deliver comprehensive final report with status labels for every feature.
