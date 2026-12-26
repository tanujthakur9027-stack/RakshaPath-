# RakshaPath Phase 4 Data Provenance

| Feature | API | Origin | Freshness / Persistence | Guardrail |
|---|---|---|---|---|
| Emergency SOS | `POST/GET /coord/sos`, `.../acknowledge`, `.../cancel` | `operator_entered` | SQLite `coord_sos` + linked `ops_incidents` | Always `external_services_notified: false` |
| Resources | `GET/POST /coord/resources`, `.../status` | `operator_entered` | SQLite `coord_resources` | Default `unknown`; never invents capacity |
| Dispatch Recommendations | `GET /coord/dispatch/recommend/{id}`, `POST /coord/dispatch/confirm` | Derived from `coord_resources` + `ops_incidents` | Request-time | `straight_line_km` only; `road_eta_available: false` |
| Responder Tracking | `POST/GET/DELETE /coord/tracking` | Consent-based browser GPS | SQLite `coord_tracking`; `stale: true` after `120s` | Immediate delete on consent withdrawal |
| Incident Messages | `GET/POST /coord/incidents/{id}/messages` | `operator_entered` | SQLite `coord_messages` | Scoped to `(organization_id, region_id)` |
