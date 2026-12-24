# RakshaPath — Role Permission Matrix

Implemented in `backend/raksh_path/core/security.py` with server-side RBAC, organization isolation (`require_organization_access`), jurisdiction scoping (`require_jurisdiction_access`), and JWT revocation (`POST /auth/logout`).

| Role Group | Role | Key Permissions | Scope Isolation |
|---|---|---|---|
| **A: Public** | `citizen`, `traveller`, `rider`, `individual_driver` | `read:public`, `create:sos`, `create:citizen_report`, `share:own_location` | No ops/admin/company dashboards |
| **B: Government** | `field_crew`, `dispatcher`, `transport_officer`, `depot_manager`, `district_officer`, `commander`, `gov_admin` | Incident claim/dispatch, field verification, bus disruption confirmation, road closures | `jurisdiction_id` |
| **C: Company** | `company_driver`, `delivery_partner`, `fleet_manager`, `safety_officer`, `company_admin` | Own company fleet/drivers, delay evidence, B2B API keys | `organization_id` (strict cross-org denial) |
| **D: Healthcare** | `ambulance_crew`, `ambulance_dispatcher`, `hospital_operator`, `hospital_admin` | Own facility bed capacity (`expires_at` 6h), 8-state ambulance dispatch | `facility_id` / `unit_id` |
| **E: Platform** | `tech_operator`, `admin` | System/sensor health, full audit logs | Platform ops |
