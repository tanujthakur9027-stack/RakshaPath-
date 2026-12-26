# RakshaPath Phase 4 Security Review

- **Explicit Consent:** Both `POST /coord/sos` and `POST /coord/tracking` reject missing consent (`422`).
- **Atomic Double-Booking Prevention:** `POST /coord/dispatch/confirm` uses conditional SQL `UPDATE ... WHERE id=? AND status='available'` and returns `409 Conflict` if already assigned.
- **Idempotency:** `POST /coord/sos` deduplicates `(organization_id, client_request_id)` cleanly.
- **Strict Tenant Isolation:** Every `/coord/*` endpoint enforces `(organization_id, region_id)` isolation; `DELETE /coord/tracking` lets responders withdraw consent and delete their location immediately.
- **Truthful Disclaimers:** SOS and dispatch responses always return `external_services_notified: false` / `external_dispatch_sent: false` / `road_eta_available: false`.
- **Single-Worker Safety:** Uses existing SQLite `DB_PATH` and `staging.broadcast_scoped()` with zero new external dependencies.
