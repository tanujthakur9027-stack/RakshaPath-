# Staging acceptance

Record SHA, time and sanitized results for each item.
Verified `2026-12-25T14:48Z` against deployed commit `ec2044710b5539154ad7e1fe2f5054d21eea2c44`:
- **Backend:** `https://rakshapath-staging-backend-production.up.railway.app` (service `a43840b4-2078-42a1-b551-e616a5d60f3e`, volume `/data` `6f6e080d-0851-4f45-97a5-18027508a745`)
- **Frontend:** `https://rakshapath-staging-frontend.vercel.app` (project `prj_zIrFeP8EHvfkzfOVjl9W2Ht4NkFZ`, deployment `dpl_5gmZ5cUbTkDsQT6LER9MCzLiQG3w`)

- [x] Confirm dedicated projects, exact origins, separate secrets, empty staging storage and no production connections. *(Production `rakshapath-api` & `raksha-path` untouched; temporary fixtures removed and JWT secret rotated post-test.)*
- [x] Run `python scripts/staging_smoke.py https://rakshapath-staging-backend-production.up.railway.app https://rakshapath-staging-frontend.vercel.app ec2044710b5539154ad7e1fe2f5054d21eea2c44`. **PASS**.
- [ ] Verify CORS rejects an unrelated origin (**PASS**), anonymous route denial (**PASS**, `401`), unavailable hazard assessment (**PASS**), AND **dedicated live hosted OSRM provider health/geometry/alternatives** (**BLOCKED / DEFERRED BY OWNER to Phase 2 self-hosted OSRM** — hosted staging returns honest `503`).
- [x] Check alpha and beta users (**44/44 accounts: all 22 roles × alpha/beta**), other facilities and regions, refresh, role switch, expiry, logout (`401`) and JWT rotation (`401`). **PASS**.
- [x] Sync two sessions of one identity and check a third account receives nothing (plus cross-region & cross-facility exclusion). Redeploy, observe new login & WSS ready. **PASS**.
- [x] Verify reporting, dispatch and notifications stay disabled (`/reports` `403`, `/civilian/sos` `403`, `/routes` `503`, `/fleet` `503 unavailable` without fixture refresh). *(Local 300s stale/refresh cycle verified in `test_phase1d.py` & `phase1d_browser_matrix.py`; hosted `/data/staging-reads.json` stays unpopulated so no synthetic data appears.)*
- [x] Create a synthetic share, redeploy against the same `/data` volume, retrieve (`200`, `lat=12`), revoke (`200`) and confirm `410`. **PASS** *(Controlled rollback test not executed; rollback targets documented in `STAGING_ROLLBACK_REPORT.md`.)*
