# RakshaPath — Phase 6 Complete Feature Matrix

| Feature Area | Classification | Evidence |
|---|---|---|
| Auth, JWT `jti`, refresh & logout revocation | FULLY FUNCTIONAL AND HOSTED-VERIFIED | Phases 1–6 smoke + tests |
| 22-role RBAC & 2-org isolation | IMPLEMENTED AND LOCALLY VERIFIED | `44/44` pass across `alpha`/`beta` |
| `/healthz`, `/readyz` & HTTP security headers | FULLY FUNCTIONAL AND HOSTED-VERIFIED | Railway `79da3999` live `200` + 4 headers |
| Code-split lazy-loaded frontend | FULLY FUNCTIONAL AND HOSTED-VERIFIED | Vercel `dpl_3PGJFgSYQE1pxkFmvR5SAAeweacC` (`242,374` B) |
| Live Weather (Open-Meteo) | IMPLEMENTED AND LOCALLY VERIFIED | HTTP `200` in Chrome & pytest |
| Official Alerts (NDMA SACHET CAP 1.2) | IMPLEMENTED AND LOCALLY VERIFIED | HTTP `200` XML parsing + GeoJSON polygons |
| OSM Emergency Facilities & Transport | IMPLEMENTED AND LOCALLY VERIFIED | HTTP `200`, `availability="unknown"`, `live_tracking=false` |
| Incident Lifecycle (7-step + audit + concurrency) | IMPLEMENTED AND LOCALLY VERIFIED | SQLite WAL, `test_phase3_*` + Phase 4/5 regression |
| Emergency SOS, Dispatch, Tracking & Messaging | IMPLEMENTED AND LOCALLY VERIFIED | Consent-gated, atomic `[200, 409]`, auto-delete tracking |
| Dynamic Risk Assessment (explainable heuristic) | IMPLEMENTED AND LOCALLY VERIFIED | Env vs ops separation; never `"safe"` |
| Operational Analytics (IST/UTC + CSV/PDF exports) | IMPLEMENTED AND LOCALLY VERIFIED | Exact `avg=30.0`/`median=20.0`, 7 report types |
| Persistent In-App Notifications & Preferences | IMPLEMENTED AND LOCALLY VERIFIED | Pref filtering on sync, restart persistence |
| Dedicated Hosted OSRM Road Routing & ETA | EXTERNAL DEPENDENCY REQUIRED | HTTP `503`, `road_eta_available: false` |
| Live Shelter Occupancy / HMIS / 112 / 108 CAD | EXTERNAL DEPENDENCY REQUIRED | Explicitly `unknown` / `demonstration_adapter` |
| Live GTFS-Realtime Transit Arrivals | EXTERNAL DEPENDENCY REQUIRED | Explicitly unavailable |
| External SMS / Email / WhatsApp / Push | NOT IMPLEMENTED (Disabled by design) | Requires owner authorization |
| Validated Predictive Forecasting | NOT IMPLEMENTED (Disabled by design) | Requires ≥30 days & ≥30 resolved incidents |
| Legacy `App.jsx` synthetic demo dashboard | DEMO ONLY | Disabled outside `VITE_APP_ENV=demo` + `VITE_ENABLE_DEMO_FALLBACKS=true` |
