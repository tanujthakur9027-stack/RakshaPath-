# RakshaPath Phase 3 Data Provenance

| Workflow / Card | API | Data Origin | Freshness / Persistence | Distinction / Guardrail |
|---|---|---|---|---|
| Incidents | `GET/POST /ops/incidents`, `POST /ops/incidents/{id}/transition`, `GET .../history` | `operator_entered` | SQLite (`ops_incidents`, `ops_incident_history`) — persists across restarts | No external emergency dispatch sent; duplicate `client_request_id` deduplicated |
| Facility & Resource Capacity | `GET /ops/facilities`, `PUT /ops/facilities/{key}`, `GET .../history` | `operator_entered` | SQLite (`ops_facilities`, `ops_facility_history`) — persists across restarts | Explicitly distinct from OSM mapped locations; unset beds/ambulances remain `Unknown` |
| Audit Trail | `GET /ops/audit` | `operator_entered` | SQLite (`ops_audit_log`) — persists across restarts | Restricted to `AUDIT_VIEW_ROLES` and caller's `(org, region)` |
| Live Weather | `GET /live/weather` | `open_meteo` | 300s TTL cache | Verified live; `503` on failure |
| Official Alerts | `GET /live/hazards` | `ndma_sachet` | 600s TTL cache | Official CAP 1.2 XML; expired/cancelled filtered; `503` on failure |
| Mapped Facilities & Transport | `GET /live/facilities`, `GET /live/transport` | `openstreetmap_overpass` | 1800s TTL cache | Infrastructure only (`availability="unknown"`, `live_tracking=false`) |
| Road Routing & Route Risk | `POST /routing/road`, `POST /live/route-risk` | `road_provider` | Request-time | Honest `503` when OSRM unconfigured; never labels route `"safe"` |
