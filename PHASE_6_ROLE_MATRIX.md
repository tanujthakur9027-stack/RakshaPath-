# RakshaPath — Phase 6 Role Matrix (All 22 Roles)

Verified across both `alpha` and `beta` organizations with backend-enforced RBAC (`organization_id`, `region_id`, `facility_id`, ownership, and incident membership).

| Role Group | Roles | Verified Capabilities |
|---|---|---|
| Citizen | `citizen` (aliases: `traveller`, `rider`, `individual_driver`) | Personal SOS (consent-gated), own incidents, personal `incident_summary` export, coarsened map, no dispatcher workload, `403` on `audit_summary` |
| Field & Ambulance Crews | `field_crew`, `ambulance_crew` | Assigned/active incidents, ack/progress/resolve, consent GPS tracking (auto-delete on close), scoped incident messaging |
| Dispatch & Command | `dispatcher`, `ambulance_dispatcher`, `district_officer`, `commander`, `gov_admin`, `admin` | Full org/region queue, human-supervised dispatch (`[200, 409]`), notifications create/sync, all exports (`audit_summary` restricted to `AUDIT_VIEW_ROLES`) |
| Hospital & Facilities | `hospital_admin`, `hospital_operator`, `shelter_operator` (where registered) | Facility capacity updates (`422` validation), resource availability, facility-scoped analytics |
| Transport & Fleet | `transport_officer`, `depot_manager`, `fleet_manager`, `company_admin`, `safety_officer`, remaining `security.ROLES` | Org/region-scoped dashboards, analytics, recommendations, notifications, and exports |

- **Automated check:** `44/44` pass (`test_all_22_roles_analytics_access` across `alpha` and `beta`).
