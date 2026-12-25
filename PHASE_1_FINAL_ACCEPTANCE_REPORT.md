# RakshaPath Phase 1 Final Acceptance Report

- **Date (UTC):** 2026-12-25T13:57:00Z
- **Branch:** `codex/phase1-stabilization`
- **Baseline:** `057ef4cd70942ec9311422167a25ad21cd56385c`
- **Final Verdict:** **NO-GO** (Hosted staging acceptance **NO-GO**; Production release **NO-GO**)

---

## 1. Executive Summary

All **local** Phase 1 stabilization, authorization, provenance, controlled routing, and multi-session browser verification gates have **PASSED** on `codex/phase1-stabilization`. However, **hosted staging acceptance (Prompt 5) is BLOCKED / NO-GO** because:

1. **No live OSRM routing provider** has been approved or configured (`RAKSHAPATH_OSRM_URL`, `RAKSHAPATH_OSRM_PROBE` missing — Prompt 2).
2. **No isolated Railway backend or Vercel frontend staging resources** have been provisioned (only production `raksha-path` at `https://raksha-path-zeta.vercel.app` exists on Vercel — Prompt 3).
3. **No publication or staging deployment** has been authorized or executed (Prompt 4).

Per `ANTIGRAVITY_HANDOFF.md`, any required gate missing or failed mandates a strict **NO-GO** verdict. No untested requirement is marked as passed.

---

## 2. Gate Status Summary (Prompts 1–5)

| Gate | Scope | Status | Evidence |
|---|---|---|---|
| **Prompt 1 — Local Gaps, 22-Role Matrix & Provenance** | Local backend + Chrome UI + isolated SQLite/snapshots | **PASS (Local)** | `PHASE_1D_LOCAL_REPORT.md`; 170 pytest pass, `phase1d_browser_matrix.py` (44 role sessions + isolation + lifecycle + 300s expiry + reconnect), `phase1c.py` pass, `oxlint` 0 errors (151 warnings), staging Vite build pass |
| **Prompt 2 — Controlled Routing Safeguards** | Local backend + Chrome UI (fixtures only) | **PASS (Controlled)** | `PHASE_1D_ROUTING_REPORT.md`; 177 pytest pass, `phase1d_routing_verify.py` local pass (401/503/malformed/single/multi-route/hazard unavailable) |
| **Prompt 2 — Live HTTPS OSRM Provider** | Real external OSRM endpoint without interception | **BLOCKED / UNTESTED** | Missing `RAKSHAPATH_OSRM_URL`, `RAKSHAPATH_OSRM_PROBE`, and outbound call approval |
| **Prompt 3 — Isolated Staging Provisioning** | Separate Railway + Vercel staging projects & `/data` volume | **BLOCKED / UNTESTED** | `PHASE_1D_STAGING_READINESS_REPORT.md`; setup checklist prepared; owner provisioning/cost approval pending |
| **Prompt 4 — Publication & Staging Deployment** | Publish `codex/phase1-stabilization` & deploy full SHA | **BLOCKED / UNTESTED** | Pending Prompt 3 resources + separate owner approvals for publication and deployment |
| **Prompt 5 — Hosted `STAGING_ACCEPTANCE_CHECKLIST.md`** | `scripts/staging_smoke.py`, hosted CORS, 22-role WSS, redeploy persistence, rollback, JWT rotation | **BLOCKED / UNTESTED** | All 7 checklist items in `STAGING_ACCEPTANCE_CHECKLIST.md` remain `[ ]` pending |

---

## 3. Remaining Dashboard Parity & Safety Notes

- **Non-demo portal (`frontend/src/Portal.jsx`):** Supports authenticated login, `/auth/refresh`, `/auth/switch-role`, `/auth/logout`, scoped `/fleet`/`/incidents`/`/hospitals` snapshots (`data_origin="staging"`, 300s TTL), read-only `/api/v1/company/dashboard`, `/api/v1/transport/dashboard` (`503` unavailable in live/staging), `/ops/status`, `/vehicles`, `/regions`, `/routing/road` (`hazard_verified=false`), `/shares/{id}` viewer, and first-frame authenticated `/ws`.
- **Unverified feeds remain gated:** Scenario `/routes`, `/api/v1/mountain/trails`, `/api/v1/coastal/evacuation`, `/api/hazard/suggest`, `/reports`, `/civilian/sos`, and `/api/v1/transport/dashboard` remain unavailable (`403`/`503`) in live/staging mode until independently verified live feeds exist.
- **Lint warnings:** `oxlint` reports `0` errors and `151` warnings across legacy demo components.

---

## 4. Exact Owner Actions Required to Resume

1. **Prompt 2 (Live Routing):** Supply owner-approved `RAKSHAPATH_OSRM_URL`, `RAKSHAPATH_OSRM_PROBE`, optional `RAKSHAPATH_OSRM_BEARER`, and outbound call approval; run `py -3.11 scripts/phase1d_routing_verify.py --live` and verify against independent reference evidence.
2. **Prompt 3 (Provisioning):** Approve costs and create isolated Railway staging (root `/`, `Dockerfile.backend`, 1 worker, 1 replica, empty `/data` volume, `GIT_COMMIT_SHA`) and separate Vercel staging (`frontend` root, Vite/`dist`, `VITE_APP_ENV=staging`, `VITE_ENABLE_DEMO_FALLBACKS=false`), confirming production (`raksha-path-zeta.vercel.app` / `main`) is untouched.
3. **Prompt 4 (Publish & Deploy):** Provide separate explicit approvals for publishing `codex/phase1-stabilization` to `origin` and deploying the exact full SHA to both named staging targets.
4. **Prompt 5 (Hosted Acceptance):** Authorize hosted test accounts, provider calls, restart, redeploy, and rollback testing; run `python scripts/staging_smoke.py <BACKEND_HTTPS> <FRONTEND_HTTPS> <FULL_SHA>`, complete all 7 items in `STAGING_ACCEPTANCE_CHECKLIST.md`, then disable fixtures, remove test access, and rotate `RAKSHAPATH_JWT_SECRET`.

**Stop here for owner review. Do not deploy to production or start Phase 2.**
