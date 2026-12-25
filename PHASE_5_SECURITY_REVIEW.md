# RakshaPath — Phase 5 Security & Privacy Review

## 1. Controls Implemented
- **Server-side RBAC & tenant isolation:** Every `/intel/*` endpoint requires `get_current_user` and scopes queries by `organization_id`, `region_id`, and (for facility-scoped roles) `facility_id`.
- **Citizen privacy boundary:** Citizens only see their own reported incidents, cannot inspect dispatcher workload, cannot create manual operational notifications (`403`), cannot view shared resource coordinates, and can only export their own `incident_summary`.
- **Map layer privacy suppression:** Individual `SOS:` incidents and live responder GPS trails (`coord_tracking`) are excluded from `/intel/map-layers`. Non-command incident coordinates are coarsened to `0.01°`, and hotspot clusters suppress cells with `< 2` incidents.
- **CSV formula injection prevention:** `_safe_csv_cell()` prefixes any cell beginning with `=`, `+`, `-`, `@`, `\t`, or `\r` with `'`. Tested with `=SUM(A1:A2)`.
- **PDF export hygiene:** ReportLab PDFs escape XML entities, truncate long cells to avoid layout overflow, and exclude private GPS coordinates, private incident chat messages, credentials, and tokens. Responses set `Cache-Control: no-store`.
- **Audit export gate:** `/intel/export/audit_summary` strictly enforces `AUDIT_VIEW_ROLES` (`403` for citizens and non-audit roles).
- **Notification isolation & dedup:** `intel_notifications` enforces `UNIQUE(organization_id, user_id, dedup_key)`. `POST /intel/notifications/sync` respects saved `min_severity` and `categories` preferences. Mark-read enforces ownership (`user_id`, `organization_id`, `region_id`) returning `404` on mismatch. External SMS/email/WhatsApp/push remain disabled.
- **Cache scoping:** `_INTEL_CACHE` keys include `(endpoint, org, reg, fac, role, ...params)` with 30s TTL and `fresh=true` bypass.
- **Human-in-the-loop safety:** All recommendations carry `requires_human_confirmation: true` and `road_eta_available: false`. No automated dispatch, closure, or public alert broadcast exists.
- **Staging allowlist:** `/intel/` prefix added to `enforce_release_boundaries` in `backend/raksh_path/api/app.py`; no demo fallbacks enabled.
- **Single-worker compatibility:** Uses existing SQLite `ops_workflows._conn()` and `staging.broadcast_scoped()`.
