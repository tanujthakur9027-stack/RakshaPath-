# RakshaPath — Phase 7 Feature Matrix

| Feature Area | Status | Notes / Evidence |
|---|---|---|
| Auth, JWT `jti`, refresh & logout revocation | VERIFIED (Local + Prior Hosted P6) | Preserved unchanged; staging hosted check scheduled in Prompt 2 |
| 22-role RBAC & 2-org isolation (`alpha` / `beta`) | VERIFIED (Local) | `test_phase7_all_22_roles_across_both_orgs` + Phase 5/6 suites |
| Incident lifecycle (7-step + `ambulance_crew` resolve + description + audit) | VERIFIED (Local) | `test_phase7_full_e2e_workflow_including_ambulance_crew_resolve` |
| Operations → Coordination incident handoff | VERIFIED (Local) | **Coordinate** button passes `selectedIncidentId` across panels |
| Resource creation with `lat` & `lon` + status update UI | VERIFIED (Local) | Missing `lon` input fixed; `/coord/resources/{id}/status` wired |
| Human-supervised dispatch & atomic reservation (`[200, 409]`) | VERIFIED (Local) | Straight-line distance only; `road_eta_available: false` |
| Facility capacity (beds, shelter, ambulances) + optional `lat`/`lon` | VERIFIED (Local) | `test_phase7_facility_optional_coordinates_and_validation` |
| Emergency SOS (consent-gated) & private incident messaging | VERIFIED (Local) | No external emergency calls; non-members blocked (`403`) |
| Consent-based GPS tracking & auto-delete on resolve/close | VERIFIED (Local) | Preserved from Phase 4 |
| Intelligence Map layers (incidents, hotspots, resources, facilities) | VERIFIED (Local) | Geocoded resources/facilities plotted; un-geocoded listed honestly |
| Live feeds (Open-Meteo, NDMA SACHET, OSM) + Refresh button | VERIFIED (Local) | No fabricated occupancy or live transit tracking |
| Dynamic explainable risk & IST operational analytics | VERIFIED (Local) | Exact UTC storage / IST reporting; forecast gated off |
| Persistent in-app notifications & CSV/PDF exports | VERIFIED (Local) | Formula-safe CSV & XML-escaped PDF; external push disabled |
| `/healthz`, `/readyz`, HTTP security headers & SQLite WAL | VERIFIED (Local + Prior Hosted P6) | `test_phase6_hardening.py` passing in full 291-test suite |
| Dedicated hosted OSRM road routing & ETA | EXTERNAL DEPENDENCY | Deferred (`road_eta_available: false`, HTTP `503`) |
| Government CAD / HMIS / 112 / 108 / IMD / CWC / GTFS-RT | EXTERNAL DEPENDENCY | Inactive `not_configured` adapters |
| External SMS / Email / WhatsApp / Push notifications | DISABLED BY DESIGN | Requires owner authorization & provider credentials |
| Legacy `App.jsx` synthetic demo dashboard | DEMO ONLY | Disabled outside `VITE_APP_ENV=demo` + `VITE_ENABLE_DEMO_FALLBACKS=true` |
