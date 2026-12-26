# RakshaPath — Phase 5 Role Matrix (All 22 Roles)

All Phase 5 `/intel/*` endpoints enforce JWT authentication and `organization_id` + `region_id` (plus `facility_id` where applicable) server-side.

| Role | Analytics Scope | Dispatcher Workload | Risk & Recs | Map Resources Layer | Notifications Create/Sync | Exports Permitted |
|---|---|---|---|---|---|---|
| `citizen` (incl. aliases `traveller`, `rider`, `individual_driver`) | Own reported incidents only | Hidden (`[]`) | Personal guidance only | Hidden (`0`) | Read/prefs/sync own only (`POST` manual `403`) | `incident_summary` (own only) |
| `field_crew` | Assigned/reported/active scope | Hidden | Operational recs | Hidden | Sync/read/prefs own | All except `audit_summary` |
| `ambulance_crew` | Assigned/reported/active scope | Hidden | Operational recs | Hidden | Sync/read/prefs own | All except `audit_summary` |
| `ambulance_dispatcher` | Org/region + facility scope | Visible | Full operational | Visible | Sync/read/prefs own | All except `audit_summary` |
| `dispatcher` | Full org/region | Visible | Full operational | Visible | Full create/sync/read/prefs | All except `audit_summary` |
| `district_officer` | Full org/region | Visible | Full operational | Visible | Full create/sync/read/prefs | All incl. `audit_summary` |
| `commander` | Full org/region | Visible | Full operational | Visible | Full create/sync/read/prefs | All incl. `audit_summary` |
| `gov_admin` | Full org/region | Visible | Full operational | Visible | Full create/sync/read/prefs | All incl. `audit_summary` |
| `admin` | Full org/region | Visible | Full operational | Visible | Full create/sync/read/prefs | All incl. `audit_summary` |
| `company_admin` | Org/region | Visible | Full operational | Visible | Sync/read/prefs own | All incl. `audit_summary` |
| `fleet_manager` | Org/region | Visible | Full operational | Visible | Sync/read/prefs own | All except `audit_summary` |
| `safety_officer` | Org/region | Visible | Full operational | Visible | Sync/read/prefs own | All except `audit_summary` |
| `hospital_admin` | Org/region + facility | Visible | Full operational | Visible | Sync/read/prefs own | All incl. `audit_summary` |
| `hospital_operator` | Org/region + facility | Visible | Full operational | Visible | Sync/read/prefs own | All except `audit_summary` |
| `depot_manager` | Org/region + facility | Visible | Full operational | Visible | Sync/read/prefs own | All except `audit_summary` |
| `transport_officer` | Org/region + facility | Visible | Full operational | Visible | Sync/read/prefs own | All except `audit_summary` |
| All remaining repository roles (`driver`, `rescue_volunteer`, `shelter_operator`, `analyst`, `auditor`, etc. as defined in `security.ROLES`) | Strictly org/region scoped | Role-gated (`ANALYTICS_ROLES`) | Scoped | Role-gated (`COMMAND_ROLES \| RESOURCE_ROLES`) | Sync/read/prefs own | Role-gated (`audit_summary` restricted to `AUDIT_VIEW_ROLES`) |

Automated regression test `test_all_22_roles_analytics_access` in `backend/tests/test_phase5_intel.py` verifies every role in `security.ROLES` returns HTTP `200` within its authorized scope.
