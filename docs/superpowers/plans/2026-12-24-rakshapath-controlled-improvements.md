# RakshaPath Controlled Improvements — Implementation Plan

**Goal:** Incrementally improve RakshaPath's safety, reliability, real-world readiness, and citizen UX across 4 phases while strictly preserving the existing white-and-orange visual identity, working APIs, real GPS, and administrative/technical dashboards.

**Architecture:** React 19 + Vite + Tailwind + MapLibre GL frontend (`frontend/src/`) communicating with a FastAPI + SQLite + NetworkX/LightGBM/SimPy backend (`backend/raksh_path/`).

**Global Constraints:**
- Preserve white (`#FFF9F5`) and orange (`#F28C45` / `#E87532`) theme, typography, logo, card/button styling, and existing animations.
- Do not remove existing working features, backend logic, or admin/technical dashboards.
- Never fabricate live hospital bed counts, ambulance locations, AI predictions, or emergency dispatch confirmations.
- Never initialize SOS or live GPS from hardcoded/city-centre coordinates.

---

## Phase 1 — Critical Bug Fixes

1. **WebGL2 Map Crash & Fallback (`frontend/src/components/MapView.jsx`)**
   - Add WebGL2 capability detection (`isWebGL2Supported()`) before `new maplibregl.Map(...)`.
   - Wrap MapLibre initialization and tile error handling in `try/catch` + `map.on('error', ...)` with component-level error isolation, Retry Map button, graceful tile failure banner, and a lightweight 2D SVG/Canvas map + text-based route summary fallback when WebGL2 is unavailable or map init fails.
   - Ensure SOS, emergency calling, navigation, reports, alerts, hospitals, and profile remain accessible.

2. **Incorrect SOS Coordinate Initialization (`frontend/src/components/CivilianSOSModal.jsx`, `frontend/src/App.jsx`)**
   - Never initialize `coords` from `userLocation` / `mapCenter` / hardcoded Prayagraj `[81.8463, 25.4358]` as confirmed GPS.
   - Start with `coords = null`, `locationSource = 'unset'`. Auto-attempt `getDevicePosition()` when the modal opens (showing GPS accuracy & timestamp when granted), and allow explicit manual landmark/area confirmation when GPS is denied/unavailable.
   - Add emergency categories (`Medical Emergency`, `Road Accident`, `Trapped in Flood`, `Fire Emergency`, `Collapsed Structure`, `Other Emergency`), short cancellable accidental-activation countdown, and move contact management out of the active SOS flow (link to Profile) while preserving saved contacts notification with consent.
   - Ensure status messages never claim "Ambulance dispatched" / "Rescue team confirmed" unless backend/operator actually confirms; clearly label demo vs operational mode.

3. **Live GPS Accuracy & Location Handling (`frontend/src/App.jsx`, `frontend/src/components/HomeInputView.jsx`)**
   - Track `gpsPermissionState`, `gpsAccuracyM`, `gpsUpdatedAt`, and `gpsError` cleanly.
   - Do not assume selected city centre is the user's live GPS location; show a clear permission-denied/unavailable state and keep manual search available.

4. **Family Sharing Location & Revocation (`frontend/src/components/FamilyShareViewer.jsx`, `frontend/src/components/RouteOutputView.jsx`, `frontend/src/App.jsx`, `backend/raksh_path/api/app.py`)**
   - Render an interactive map (via `MapView` with 2D fallback) on `#/share/:token` showing live marker, area/coordinates, accuracy, last GPS update time, trip status, expiry time, and permitted destination/ETA.
   - Fix "Open RakshaPath Map" to open the relevant shared location view/route context instead of a generic blank home.
   - Distinguish `expired`, `revoked`, `unavailable`, and `network_error` states; stop polling (`clearInterval`) when permanently expired or revoked; clear stale location data on expiry/revocation.
   - Support durations: Share Once, 15m, 30m, 1h, 2h, Until Journey Ends, and Stop Sharing. Confirm server-side revocation (`DELETE /shares/{id}`) before showing success; show retry on failure.
   - Add optional Safe Arrival Notification & Unexpected Stop Check-in (asks traveller for confirmation before escalating to trusted contacts; never auto-contacts authorities).

5. **Incorrect Nearby Hospital Filtering & Demo/Real Separation (`frontend/src/components/CitizenPortalView.jsx`, `frontend/src/components/RouteOutputView.jsx`, `backend/raksh_path/api/app.py`, `backend/raksh_path/integrations/emergency_services.py`)**
   - Filter hospitals & shelters using actual user GPS (when granted) or explicitly selected search/district location, sorted by distance (`haversineKm`), excluding unrelated distant cities. Add a "Search other areas" toggle.
   - Display `"Availability not verified — call hospital to confirm."` whenever `bed_availability_verified` is false; show unknown shelter fields as `"Unknown"`.

6. **Conditional Report Form Fields (`frontend/src/components/MyReportsView.jsx`)**
   - Hide water depth completely for non-water hazards (accidents, potholes, damaged bridges, fallen trees, electric wire, fire, etc.).
   - Show water depth only for water-related hazards (`waterlogging`, `flooded_road`), make it optional, allow `"Unknown"`, and add safety note never to enter floodwater to measure depth.

---

## Phase 2 — Citizen Experience

1. **Home Page Live Map & Simplified Controls (`frontend/src/components/HomeInputView.jsx`, `frontend/src/App.jsx`)**
   - Integrate the existing `MapView` on the Home page showing user GPS when granted and nearby hazard markers, without redesigning the page.
   - Make automatic hazard detection the default; move manual hazard selection & technical modes (Shaking Sensor, raw confidence %, model/WS/OSRM/HYBRID technical details) into a collapsible `"Advanced Route Options"` section (or technical/admin views), keeping a clear Demo Mode / Unverified Data indicator.
   - Vehicle selection: support Walking, Bike / Scooty, Car, Auto Rickshaw, Bus (plus emergency/commercial where already present), remove technical cm values and universal safe depth claims from citizen labels, and implement vehicle-specific accessibility filtering in `embeddedEngine.js` & `vehicle_profiles.yaml`/`vehicle_profiles.py`.
   - Remove duplicate GPS buttons on the same screen.

2. **Route Comparison & Reconsideration (`frontend/src/components/RouteOutputView.jsx`, `frontend/src/App.jsx`, `frontend/src/api/reportUtils.js`)**
   - Display route comparison with: Route name, Distance, Estimated travel time, Hazard status, Road restrictions, Reason for recommending, Last updated time, Data verification status.
   - Replace technical labels (`Alternative Corridor`, `OSRM Geometry`, etc.) with citizen-friendly labels (`Recommended Route`, `Alternative Route`, `Road Closure`, `Waterlogging Reported`, `Hazard Information Unavailable`) and move technical metrics to `Advanced Route Details`.
   - Auto-reconsider active route when a verified hazard affects the journey; never recommend a known closed road or label unverified/missing-data routes as completely safe.

3. **Simplified Hazard Reporting (`frontend/src/components/MyReportsView.jsx`)**
   - 4-step mobile-friendly flow: Step 1 What Happened (11 categories), Step 2 Location (GPS / Map / Search Road or Landmark / explicit Approximate), Step 3 Road Condition (`Completely Blocked`, `Partially Blocked`, `Difficult to Pass`, `Not Sure`, removing mandatory numeric severity from citizen UI), Step 4 Optional Evidence (Photo, Voice Note, Description).

4. **Improved Alerts Page (`frontend/src/components/CitizenPortalView.jsx`, `frontend/src/api/reportUtils.js`)**
   - Fix map crashes (via `MapView` fallback), organize alerts into `Critical`, `Warning`, `Advisory`, `Resolved`, `Information`, add location/route-aware filtering, and distinguish Forecast vs Community-reported vs Sensor-observed vs Authority-verified hazards.

5. **Profile Simplification & Mobile Navigation (`frontend/src/components/ProfileView.jsx`, `frontend/src/components/Header.jsx`, `frontend/src/App.jsx`)**
   - Organize Profile into Personal Information, Emergency Contacts, Optional Emergency Info (with consent/secure storage notice), Safety Settings, and Activity (My Reports, Journey/SOS history, Account/Data controls).
   - Move staff role switching & Guided Demo Scenarios out of normal citizen Profile (keep accessible in authorized demo/testing environment).
   - Organize mobile primary nav into: `Home`, `Alerts`, `Report`, `Nearby`, `Profile` (with Nearby reusing hospital/shelter components), preserve `#/route` and active Resume Journey action, and keep SOS permanently accessible.

6. **Hindi & English Voice Alerts (`frontend/src/api/voiceAlerts.js`, `frontend/src/components/RouteOutputView.jsx`)**
   - Add voice templates & queuing/deduplication for upcoming waterlogging, road closure ahead, alternative route available, approaching hazard, route changed, destination reached, and GPS signal lost, with Repeat instruction and text fallback, preserving all 6 languages in `i18n.js`.

---

## Phase 3 — Verification and Coordination

1. **Fake Report Detection, Verification Workflow & My Reports (`backend/raksh_path/core/reporting.py`, `backend/raksh_path/api/app.py`, `backend/raksh_path/db/database.py`, `frontend/src/components/MyReportsView.jsx`)**
   - Support statuses: `Submitted`, `Under Verification`, `Community Confirmed`, `Authority Verified`, `Action in Progress`, `Resolved`, `Rejected` (mapped cleanly with existing `pending`/`verified`/`rejected`/`duplicate`).
   - Add location consistency check, duplicate report/image hash detection, timestamp check, nearby community confirmation aggregation, spam/rate-limiting—without rejecting genuine reports solely on AI predictions.
   - Enforce backend `require_roles` for official verification/rejection/resolution and hospital/dispatch updates.
   - Add `My Reports` tracking section with Report ID, hazard type, location, submission time, verification status, action status, resolution details, and last updated time.

2. **Family Tracking & Safe Arrival (`backend/raksh_path/api/app.py`, `frontend/src/components/RouteOutputView.jsx`)**
   - Support Share Once / 15m / 30m / 1h / 2h / Until Journey Ends, Safe Arrival notification, and Unexpected Stop Check-in confirmation.

---

## Phase 4 — External Integrations & Regression Testing

1. **Real-World Data Adapters (`backend/raksh_path/integrations/`, `backend/raksh_path/sensors/adapters.py`, `.env.example`)**
   - Clean integration adapters with env var placeholders and documentation for IMD, CWC, NDMA/Sachet, Traffic Police, HMIS hospitals, and 108/112 CAD—disabled until configured, with explicit `Source`, `Observation timestamp`, `Received timestamp`, `Verification status`, `Expiry`, `Hazard category`, and `Confidence`.
2. **Comprehensive Testing & Verification (`tests/`, `frontend/src/`)**
   - Add backend pytest regression tests and frontend unit/E2E verification across all 23 scenarios listed in Section 18.
