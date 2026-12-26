# RakshaPath Phase 3 Role Matrix

- **Source of Truth:** `ROLES` in `backend/raksh_path/core/security.py` (22 roles, aliases normalized: `traveller`/`rider`/`individual_driver` → `citizen`)
- **Automated Coverage:** `backend/tests/test_phase3_ops.py` (`44` role×org tests + incident lifecycle + facility isolation + audit trail)

| Group | Role(s) | Report Incident | Verify / Assign / Close | Ack / Resolve | Edit Facility Capacity | View Audit Log | Scope Enforcement | Status |
|---|---|---|---|---|---|---|---|---|
| A — Public | `citizen`, `traveller`, `rider`, `individual_driver` | YES | NO (`403`) | NO (`403`) | NO (`403`) | NO (`403`) | `(org, region)` | **PASS (Local)** |
| B — Field | `field_crew` | YES | NO (`403`) | YES | NO (`403`) | NO (`403`) | `(org, region)` | **PASS (Local)** |
| B — Command | `dispatcher` | YES | YES | YES | NO (`403`) | NO (`403`) | `(org, region)` | **PASS (Local)** |
| B — Transport | `transport_officer`, `depot_manager` | NO (`403`) | NO (`403`) | NO (`403`) | YES | NO (`403`) | `(org, region, facility)` | **PASS (Local)** |
| B — Gov Command | `district_officer`, `commander`, `gov_admin` | YES | YES | YES | YES | YES | `(org, region)` | **PASS (Local)** |
| C — Company Field | `company_driver`, `delivery_partner` | NO (`403`) | NO (`403`) | NO (`403`) | NO (`403`) | NO (`403`) | `(org, region)` | **PASS (Local)** |
| C — Company Ops | `fleet_manager`, `safety_officer` | YES | NO (`403`) | NO (`403`) | NO (`403`) | NO (`403`) | `(org, region)` | **PASS (Local)** |
| C — Company Admin | `company_admin` | YES | NO (`403`) | NO (`403`) | NO (`403`) | YES | `(org, region)` | **PASS (Local)** |
| D — Ambulance Crew | `ambulance_crew` | YES | NO (`403`) | Ack only | NO (`403`) | NO (`403`) | `(org, region)` | **PASS (Local)** |
| D — Healthcare | `ambulance_dispatcher`, `hospital_operator` | `ambulance_dispatcher`: YES | NO (`403`) | `ambulance_dispatcher`: Ack | YES | NO (`403`) | `(org, region, facility)` | **PASS (Local)** |
| D — Hospital Admin | `hospital_admin` | NO (`403`) | NO (`403`) | NO (`403`) | YES | YES | `(org, region, facility)` | **PASS (Local)** |
| E — Platform | `tech_operator` | NO (`403`) | NO (`403`) | NO (`403`) | NO (`403`) | NO (`403`) | `(org, region)` | **PASS (Local)** |
| E — Admin | `admin` | YES | YES | YES | YES | YES | `(org, region)` | **PASS (Local)** |
