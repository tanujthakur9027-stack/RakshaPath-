# RakshaPath Phase 3 Staging Report

- **Backend:** `https://rakshapath-staging-backend-production.up.railway.app`
  - Service: `rakshapath-staging-backend` (`a43840b4-2078-42a1-b551-e616a5d60f3e`)
  - Final active deployment: `937dada9-4455-4c95-b02f-3e8a66f334c4` (`SUCCESS`, `iad`, 1 worker / 1 replica, `/data` volume `6f6e080d-0851-4f45-97a5-18027508a745`)
- **Frontend:** `https://rakshapath-staging-frontend.vercel.app`
  - Project: `rakshapath-staging-frontend` (`prj_zIrFeP8EHvfkzfOVjl9W2Ht4NkFZ`)
  - Active deployment: `dpl_C69bbDHnuTCqLQ74Prhkyib94SHr` (`READY`)
- **Deployed Code SHA:** `4b813eb091f43b0ec719e655fcfe535ba77df477`
- **Smoke check:** `scripts/staging_smoke.py` — **PASS**
- **Fixtures & JWT:** Temporary `RAKSHAPATH_TEST_FIXTURES` & `RAKSHAPATH_FIXTURE_PASSWORD` cleared; `RAKSHAPATH_JWT_SECRET` rotated cleanly.
