# RakshaPath Hosted Role Verification Matrix

- **Date (UTC):** 2026-12-25T14:20:00Z
- **Staging Frontend:** `https://rakshapath-staging-frontend.vercel.app` (`prj_zIrFeP8EHvfkzfOVjl9W2Ht4NkFZ`, `dpl_6Uhm1JRYrJsSCiZJRomuCruYVNUk`)
- **Staging Backend:** **BLOCKED** (Railway free-plan limit: `Free plan resource provision limit exceeded. Please upgrade to provision more resources!`; existing 2 projects `agentic-dermaguard-api` and production `rakshapath-api` preserved untouched)
- **Hosted Role Status:** **BLOCKED / UNTESTED** for all 22 roles (local verification passed 22×2 = 44 sessions — see `PHASE_1_ROLE_VERIFICATION_MATRIX.md`)

| Group | Roles | Local Result | Hosted Staging Result | Blocker |
|---|---|---|---|---|
| A — Public (4) | `citizen`, `traveller`, `rider`, `individual_driver` | **PASS** | **BLOCKED / UNTESTED** | Railway staging backend not provisioned |
| B — Gov/Transport (7) | `field_crew`, `dispatcher`, `transport_officer`, `depot_manager`, `district_officer`, `commander`, `gov_admin` | **PASS** | **BLOCKED / UNTESTED** | Railway staging backend not provisioned |
| C — Company (5) | `company_driver`, `delivery_partner`, `fleet_manager`, `safety_officer`, `company_admin` | **PASS** | **BLOCKED / UNTESTED** | Railway staging backend not provisioned |
| D — Healthcare (4) | `ambulance_crew`, `ambulance_dispatcher`, `hospital_operator`, `hospital_admin` | **PASS** | **BLOCKED / UNTESTED** | Railway staging backend not provisioned |
| E — Platform (2) | `tech_operator`, `admin` | **PASS** | **BLOCKED / UNTESTED** | Railway staging backend not provisioned |
