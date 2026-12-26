# RakshaPath — Phase 5 Data Provenance

| Feature / Card | Source Table / Provider | Origin Class | Freshness / TTL | Missing / Unavailable Behavior |
|---|---|---|---|---|
| Environmental Hazard Risk | Open-Meteo + NDMA SACHET CAP 1.2 | Live public feed | 300s / 600s cache | Classified `unknown`; listed in `missing_sources` |
| Operational Resource Pressure | `ops_incidents`, `coord_resources`, `ops_facilities` | Verified operator-entered SQLite | 30s scope cache | Classified `unknown` when no inputs |
| Incident Counts & Trends | `ops_incidents` | Verified SQLite operational records | 30s scope cache | Empty chart + `"Insufficient historical data"` |
| Response & Resolution Times | `ops_incident_history` | Derived from timestamped events | 30s scope cache | `null` + `"Insufficient data"` |
| Facility Beds & Shelter Occupancy | `ops_facilities` | Operator-entered only | Real-time DB | `Unknown` (never filled from OSM) |
| Resource Utilization | `coord_resources` | Operator-entered only | Real-time DB | `null` when no known-status resources |
| Decision Recommendations | `ops_incidents`, `coord_resources`, `ops_facilities` | Transparent rule-based heuristic | Live query | `road_eta_available: false`; straight-line km only |
| Forecast Readiness | Historical DB check | Statistical readiness gate | Live query | `"Insufficient historical data"` (`enabled: false`) |
| Intelligence Map — Alerts | NDMA SACHET CAP 1.2 | Official public RSS/CAP feed | 600s cache | `available: false` |
| Intelligence Map — Weather | Open-Meteo | Live public weather API | 300s cache | `available: false` |
| Intelligence Map — Hotspots | `ops_incidents` aggregated `0.05°` grid | Derived privacy-suppressed aggregate | Live query | Suppressed below 2 incidents per cell |
| In-App Notifications | `intel_notifications` | Persistent SQLite | Scoped WS `intel.notification` | External SMS/email/WhatsApp/push disabled |
| CSV & PDF Exports | Authorized DB queries + ReportLab | Generated on demand | `Cache-Control: no-store` | Excludes GPS trails, messages, credentials |
| Road Routing / ETA | OSRM (deferred) | External provider (not provisioned) | N/A | Honest HTTP 503 / `road_eta_available: false` |
