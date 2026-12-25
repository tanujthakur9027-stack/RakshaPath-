# RakshaPath Phase 3 Final Report

- **Date (UTC):** 2026-12-25T15:18:00Z
- **Branch:** `codex/phase3-operational-dashboards`
- **Deployed Code SHA (Both Staging Services):** `4b813eb091f43b0ec719e655fcfe535ba77df477`
- **Production Safety:** `main`, `raksha-path`, and `rakshapath-api` untouched.

## Separate Verdicts

| Scope | Verdict |
|---|---|
| **Phase 3 engineering** | **GO** |
| **Hosted staging acceptance** | **NO-GO** *(sole remaining external blockers: self-hosted OSRM deployment & controlled staging rollback execution)* |
| **Production readiness** | **NO-GO** *(NOT AUTHORIZED)* |
| **Phase 4 readiness** | **BLOCKED** *(pending self-hosted OSRM & controlled rollback)* |

## 1. Staging URLs & Deployment Identities
- **Frontend (Vercel):** `https://rakshapath-staging-frontend.vercel.app` (`prj_zIrFeP8EHvfkzfOVjl9W2Ht4NkFZ`, `dpl_C69bbDHnuTCqLQ74Prhkyib94SHr`, `READY`)
- **Backend (Railway):** `https://rakshapath-staging-backend-production.up.railway.app` (`a43840b4-2078-42a1-b551-e616a5d60f3e`, final cleaned-up deployment `937dada9-4455-4c95-b02f-3e8a66f334c4`, `SUCCESS`, persistent `/data` volume `6f6e080d-0851-4f45-97a5-18027508a745`, 1 worker / 1 replica)

## 2. Test & Hosted Acceptance Summary
- **Local `pytest` (`backend/tests tests`):** **229 passed, 0 failed** (`1` Starlette deprecation warning, `45.08s`).
- **Frontend `oxlint` (Phase 1–3 files):** **0 warnings, 0 errors**.
- **Staging Vite build:** **PASS** (`955ms`).
- **Hosted `scripts/staging_smoke.py`:** **PASS** (`4b813eb091f43b0ec719e655fcfe535ba77df477`).
- **Hosted anonymous `401`:** All `/ops/*` and `/live/*` endpoints denied `401`.
- **Hosted FLOW A (Incident lifecycle):** Citizen report → idempotent dedup → `beta` `403` → dispatcher verify → assign → crew ack → progress → resolve → close → 7-step history — **PASS**.
- **Hosted FLOW B (Facility capacity):** Invalid `422` rejected → hospital update `200` → dispatcher reads → `beta` sees `[]` — **PASS**.
- **Hosted FLOW C (WSS isolation):** Simultaneous `ops.incident` delivered to `alpha` dispatcher, `beta` excluded — **PASS**.
- **Hosted FLOW D (Persistence across redeploy):** Share survived final Railway redeploy (`200` → `DELETE 200` → `GET 410`) — **PASS**.
- **Hosted FLOW E (UI + 5 viewports):** `360px`, `390px`, `768px`, `1280px`, `1440px` Playwright Chrome — **PASS** (`0` overflow, `0` page errors, `0` production requests).
- **Cleanup:** Temporary `RAKSHAPATH_TEST_FIXTURES` & `RAKSHAPATH_FIXTURE_PASSWORD` removed, `RAKSHAPATH_JWT_SECRET` rotated cleanly, scratch files deleted.

## 3. Remaining External Blockers
1. Self-hosted `osrm/osrm-backend` infrastructure (`infra/osrm/docker-compose.osrm.yml`, ~\$6–\$12/mo VPS for regional Northern Zone India) behind HTTPS + `RAKSHAPATH_OSRM_URL` / `RAKSHAPATH_OSRM_BEARER` / `RAKSHAPATH_OSRM_PROBE`.
2. Controlled staging rollback execution test.
