# RakshaPath — Final 22-Role Verification Matrix (44 Accounts: `alpha` & `beta`)

- **Local API RBAC Verification (`test_phase7_all_22_roles_across_both_orgs`):** **44 / 44 PASS** (`/ops/incidents`, `/ops/facilities`, `/coord/sos`, `/coord/resources`, `/intel/analytics?range=7d`).
- **Hosted Authenticated Browser Dashboard Verification:** **BLOCKED / UNTESTED** in Phase 7 Prompt 2 because staging fixture credentials (`RAKSHAPATH_FIXTURE_PASSWORD`) are not present in this session and `rakshapath-staging-backend` is in a Railway workspace not attached to `railway_mcp`. Prior Phase 1 hosted API matrix passed `44/44`.

| # | Role | Group | `alpha` Local API | `beta` Local API | Hosted Browser (P7) |
|---|---|---|---|---|---|
| 1 | `citizen` | A — Public | PASS | PASS | UNTESTED |
| 2 | `traveller` | A — Public | PASS | PASS | UNTESTED |
| 3 | `rider` | A — Public | PASS | PASS | UNTESTED |
| 4 | `individual_driver` | A — Public | PASS | PASS | UNTESTED |
| 5 | `field_crew` | B — Gov/Transport | PASS | PASS | UNTESTED |
| 6 | `dispatcher` | B — Gov/Transport | PASS | PASS | UNTESTED |
| 7 | `transport_officer` | B — Gov/Transport | PASS | PASS | UNTESTED |
| 8 | `depot_manager` | B — Gov/Transport | PASS | PASS | UNTESTED |
| 9 | `district_officer` | B — Gov/Transport | PASS | PASS | UNTESTED |
| 10 | `commander` | B — Gov/Transport | PASS | PASS | UNTESTED |
| 11 | `gov_admin` | B — Gov/Transport | PASS | PASS | UNTESTED |
| 12 | `company_driver` | C — Enterprise | PASS | PASS | UNTESTED |
| 13 | `delivery_partner` | C — Enterprise | PASS | PASS | UNTESTED |
| 14 | `fleet_manager` | C — Enterprise | PASS | PASS | UNTESTED |
| 15 | `safety_officer` | C — Enterprise | PASS | PASS | UNTESTED |
| 16 | `company_admin` | C — Enterprise | PASS | PASS | UNTESTED |
| 17 | `ambulance_crew` | D — Healthcare | PASS | PASS | UNTESTED |
| 18 | `ambulance_dispatcher` | D — Healthcare | PASS | PASS | UNTESTED |
| 19 | `hospital_operator` | D — Healthcare | PASS | PASS | UNTESTED |
| 20 | `hospital_admin` | D — Healthcare | PASS | PASS | UNTESTED |
| 21 | `tech_operator` | E — Platform | PASS | PASS | UNTESTED |
| 22 | `admin` | E — Platform | PASS | PASS | UNTESTED |
