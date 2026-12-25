# RakshaPath Phase 1 Role Verification Matrix

- **Source of Truth:** `ROLES` in `backend/raksh_path/core/security.py` (22 roles across Groups A–E)
- **Test Harness:** `scripts/phase1d_browser_matrix.py` (44 Playwright Chrome sessions: 22 roles × `alpha`/`beta` + multi-session cross-region `north`/`south` & cross-facility `one`/`two`), `backend/tests/test_phase1c.py` (45 tests), `backend/tests/test_phase1d.py` (5 tests)
- **Scope Verified:** Local isolated staging backend + staging Vite frontend build

## Complete 22-Role Matrix

| # | Group | Role | `/fleet` | `/incidents` | `/hospitals` | `/api/v1/company/dashboard` | `/api/v1/transport/dashboard` | Login / Reload / Switch / Logout | Org / Region / Facility Isolation | WS `staging.sync` Visibility | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | A — Public | `citizen` | 403 | 403 | 403 | 403 | 403 | PASS | PASS | Own `(sub,org,fac,role,reg)` only | **PASS (Local)** |
| 2 | A — Public | `traveller` | 403 | 403 | 403 | 403 | 403 | PASS | PASS | Own scope only | **PASS (Local)** |
| 3 | A — Public | `rider` | 403 | 403 | 403 | 403 | 403 | PASS | PASS | Own scope only | **PASS (Local)** |
| 4 | A — Public | `individual_driver` | 403 | 403 | 403 | 403 | 403 | PASS | PASS | Own scope only | **PASS (Local)** |
| 5 | B — Gov/Transport | `field_crew` | 403 | 403 | 403 | 403 | 403 | PASS | PASS | Own scope only | **PASS (Local)** |
| 6 | B — Gov/Transport | `dispatcher` | 403 | **200** | 403 | 403 | 403 | PASS | PASS (`incidents-<org>-north-one`) | Own scope only | **PASS (Local)** |
| 7 | B — Gov/Transport | `transport_officer` | 403 | 403 | 403 | 403 | **503** (unavailable) | PASS | PASS (cross-region 403) | Own scope only | **PASS (Local)** |
| 8 | B — Gov/Transport | `depot_manager` | 403 | 403 | 403 | 403 | **503** (unavailable) | PASS | PASS | Own scope only | **PASS (Local)** |
| 9 | B — Gov/Transport | `district_officer` | 403 | **200** | 403 | 403 | **503** (unavailable) | PASS | PASS (`incidents-<org>-north-one`) | Own scope only | **PASS (Local)** |
| 10 | B — Gov/Transport | `commander` | 403 | **200** | 403 | 403 | **503** (unavailable) | PASS | PASS (`incidents-<org>-north-one`) | Own scope only | **PASS (Local)** |
| 11 | B — Gov/Transport | `gov_admin` | 403 | **200** | 403 | 403 | **503** (unavailable) | PASS | PASS (`incidents-<org>-north-one`) | Own scope only | **PASS (Local)** |
| 12 | C — Company | `company_driver` | 403 | 403 | 403 | 403 | 403 | PASS | PASS | Own scope only | **PASS (Local)** |
| 13 | C — Company | `delivery_partner` | 403 | 403 | 403 | 403 | 403 | PASS | PASS | Own scope only | **PASS (Local)** |
| 14 | C — Company | `fleet_manager` | **200** | 403 | 403 | **200** (org-scoped) | 403 | PASS | PASS (`fleet-<org>-north-one`, cross-org/reg/fac 403) | Own scope only (verified 5 browsers) | **PASS (Local)** |
| 15 | C — Company | `safety_officer` | **200** | 403 | 403 | **200** (org-scoped) | 403 | PASS | PASS (`fleet-<org>-north-one`) | Own scope only | **PASS (Local)** |
| 16 | C — Company | `company_admin` | **200** | 403 | 403 | **200** (org-scoped) | 403 | PASS | PASS (`fleet-<org>-north-one`) | Own scope only | **PASS (Local)** |
| 17 | D — Healthcare | `ambulance_crew` | 403 | 403 | 403 | 403 | 403 | PASS | PASS | Own scope only | **PASS (Local)** |
| 18 | D — Healthcare | `ambulance_dispatcher` | 403 | 403 | **200** | 403 | 403 | PASS | PASS (`hospitals-<org>-north-one`) | Own scope only | **PASS (Local)** |
| 19 | D — Healthcare | `hospital_operator` | 403 | 403 | **200** | 403 | 403 | PASS | PASS (`hospitals-<org>-north-one`) | Own scope only | **PASS (Local)** |
| 20 | D — Healthcare | `hospital_admin` | 403 | 403 | **200** | 403 | 403 | PASS | PASS (`hospitals-<org>-north-one`) | Own scope only | **PASS (Local)** |
| 21 | E — Platform | `tech_operator` | 403 | 403 | 403 | 403 | 403 | PASS | PASS | Own scope only | **PASS (Local)** |
| 22 | E — Platform | `admin` | 403 | 403 | 403 | **200** | **503** (unavailable) | PASS | PASS | Own scope only | **PASS (Local)** |

## Lifecycle & Negative Controls Verified
- **Token refresh (`POST /auth/refresh`):** Preserves `organization_id`, `jurisdiction_id`, `facility_id`, and `role`; rejects demo accounts in live mode (`403`); rejects revoked refresh tokens after logout (`401`).
- **Role switch (`POST /auth/switch-role`):** Issues new `access_token` + `refresh_token`; `Portal.jsx` uses `key={sub:role}` so old cards, route buttons, and `<canvas>` clear immediately and unauthorized `staging.sync` events never arrive.
- **Query parameter spoofing:** `?organization_id=beta`, `?region_id=south`, `?facility_id=two` denied with `403`.
- **Snapshot TTL & corruption:** `>300s` returns `503` (`data_origin="stale"`) without silent timestamp renewal; malformed JSON / wrong `data_origin` / missing file return `503` (`data_origin="unavailable"`).
- **Hosted Staging Matrix:** **UNTESTED / BLOCKED** until Railway + Vercel staging environments are provisioned and deployed.
