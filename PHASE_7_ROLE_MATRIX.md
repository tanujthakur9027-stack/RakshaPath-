# RakshaPath — Phase 7 Role Matrix (All 22 Roles)

All 22 canonical roles in `raksh_path.core.security.ROLES` were verified across both `alpha` and `beta` organizations (**44 role-org combinations**) in `test_phase7_all_22_roles_across_both_orgs`.

| Group | Role | Key Authorized Capabilities | Phase 7 Update |
|---|---|---|---|
| **A — Public** | `citizen`, `traveller`, `rider`, `individual_driver` | Personal SOS (consent-gated), own incidents (`citizen` report), personal `incident_summary` export, coarsened map | Full incident description input & Coordinate link |
| **B — Gov & Transport** | `field_crew` | Assigned/active incidents, ack/progress/resolve, consent GPS tracking, scoped messaging | Smooth handoff from Operations to Coordination |
| **B — Gov & Transport** | `dispatcher`, `district_officer`, `commander`, `gov_admin` | Full org/region queue, verify/assign/close, human-supervised dispatch (`[200, 409]`), notifications, exports (`audit_summary` gated to `AUDIT_VIEW_ROLES`) | Direct Coordinate button, resource status control, Intel Map layers |
| **B — Gov & Transport** | `transport_officer`, `depot_manager` | Facility/depot capacity updates, transport dashboard, resources, analytics, exports | Shelter capacity/occupied + optional `lat`/`lon` inputs |
| **C — Enterprise** | `company_driver`, `delivery_partner` | Scoped read access to org/region incidents/facilities/analytics | Verified `200` across both orgs in `test_phase7_all_22_roles_across_both_orgs` |
| **C — Enterprise** | `fleet_manager`, `safety_officer`, `company_admin` | Company fleet dashboard, resource management, analytics (`audit_summary` for `company_admin`) | Resource `lon` bug fixed + inline status selector |
| **D — Healthcare** | `ambulance_crew` | Assigned/active incidents, ack, progress, **resolve (Phase 7 fix)**, consent GPS tracking, scoped messaging | Added to `RESOLVE_ROLES` (backend + frontend) |
| **D — Healthcare** | `ambulance_dispatcher` | Facility capacity, resource management, ack/progress, analytics, exports | Shelter/coords inputs + resource status selector |
| **D — Healthcare** | `hospital_operator`, `hospital_admin` | Hospital capacity (beds/shelter/ambulances + optional coords), resources, analytics (`audit_summary` for `hospital_admin`) | Optional facility `lat`/`lon` & shelter inputs |
| **E — Platform** | `tech_operator`, `admin` | Full system/admin monitoring (`admin` has command + audit + resource + facility controls) | Verified `200` across both orgs |
