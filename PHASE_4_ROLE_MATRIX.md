# RakshaPath Phase 4 Role Matrix

- **Source of Truth:** `ROLES` in `backend/raksh_path/core/security.py` (22 roles, aliases normalized)
- **Automated Verification:** `backend/tests/test_phase4_coord.py` (44 role×org checks + SOS, atomic dispatch, tracking & messaging tests)

| Role Group | Submit Own SOS | Ack / Cancel Any SOS | Recommend / Confirm Dispatch | Manage Resources | Share Responder GPS | Incident Messages |
|---|---|---|---|---|---|---|
| Public (`citizen`, `traveller`, `rider`, `individual_driver`) | YES | Cancel own only | NO (`403`) | NO (`403`) | NO (`403`) | Own org/region |
| Field (`field_crew`, `ambulance_crew`) | YES | Cancel own only | NO (`403`) | NO (`403`) | YES (consent req.) | Own org/region |
| Command (`dispatcher`, `commander`, `gov_admin`, `admin`) | YES | YES | YES | `commander`/`gov_admin`/`admin`: YES | YES | Own org/region |
| District (`district_officer`) | YES | Cancel own | NO (`403`) | YES | NO (`403`) | Own org/region |
| Transport / Depot (`transport_officer`, `depot_manager`) | YES | Cancel own | NO (`403`) | YES | NO (`403`) | Own org/region |
| Company (`fleet_manager`, `company_admin`) | YES | Cancel own | NO (`403`) | YES | NO (`403`) | Own org/region |
| Healthcare (`hospital_admin`, `hospital_operator`, `ambulance_dispatcher`) | YES | Cancel own | NO (`403`) | YES | `ambulance_dispatcher`: YES | Own org/region |
| Remaining (`safety_officer`, `company_driver`, `delivery_partner`, `tech_operator`) | YES | Cancel own | NO (`403`) | NO (`403`) | NO (`403`) | Own org/region |
