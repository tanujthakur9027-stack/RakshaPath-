# RakshaPath — Phase 5 Acceptance Checklist (Prompt 1 of 2)

| Gate | Requirement | Status | Evidence |
|---|---|---|---|
| P5-01 | Explainable risk separates environmental hazard vs operational pressure | PASS (local) | `test_risk_scores_active_weather_alerts_and_ops`, `GET /intel/risk` |
| P5-02 | Missing/unavailable feeds classified `unknown`, never `safe` | PASS (local) | `test_risk_separates_env_and_ops_and_handles_missing_feeds` |
| P5-03 | Operational analytics uses real SQLite records & IST boundaries | PASS (local) | `test_analytics_custom_date_validation_and_real_metrics` |
| P5-04 | Empty datasets show `"Insufficient data"` / `"Insufficient historical data"` | PASS (local) | `test_analytics_empty_shows_insufficient_data_and_forecast_disabled` |
| P5-05 | Decision-support recommendations require human confirmation & `road_eta_available: false` | PASS (local) | `test_recommendations_straight_line_and_human_confirmation` |
| P5-06 | Persistent in-app notifications with dedup, read status & preferences | PASS (local) | `test_notifications_lifecycle_dedup_and_prefs` |
| P5-07 | External SMS/email/WhatsApp/push remain disabled | PASS (local) | `external_channels_enabled: false` verified |
| P5-08 | CSV formula-injection neutralization & ReportLab PDF export | PASS (local) | `test_exports_csv_formula_injection_pdf_and_rbac` |
| P5-09 | Audit summary export restricted to `AUDIT_VIEW_ROLES` | PASS (local) | `citizen` → `403`, `gov_admin` → `200` |
| P5-10 | Map layers exclude individual SOS & live GPS tracking trails | PASS (local) | `test_map_layers_privacy_and_hotspots` |
| P5-11 | All 22 roles scoped access on `/intel/analytics` | PASS (local) | `test_all_22_roles_analytics_access` |
| P5-12 | Frontend `oxlint` & staging Vite build clean | PASS (local) | `0 warnings, 0 errors`, build `1.83s` |
| P5-13 | Local Chrome regression + 5-viewport responsive check | PASS (local) | `phase1c.py` PASS; `overflow=0` at `360/390/768/1280/1440px` |
| P5-14 | Hosted staging deployment & acceptance | PENDING (Prompt 2) | Deferred by prompt scope |
| P5-15 | Dedicated OSRM routing / road ETA | BLOCKED (External) | Railway free plan 2/2 used; owner approval needed for paid VPS |
