# Staging acceptance

Record SHA, time and sanitized results for each item.
Hosted staging pair verified at `2026-12-25T14:32Z` against commit `ec2044710b5539154ad7e1fe2f5054d21eea2c44`:
- **Backend:** `https://rakshapath-staging-backend-production.up.railway.app` (service `a43840b4-2078-42a1-b551-e616a5d60f3e`, deployment `9a6f5ede-2c7d-4c7b-b828-e5f0a999c255`, volume `/data` `6f6e080d-0851-4f45-97a5-18027508a745`)
- **Frontend:** `https://rakshapath-staging-frontend.vercel.app` (project `prj_zIrFeP8EHvfkzfOVjl9W2Ht4NkFZ`, deployment `dpl_5gmZ5cUbTkDsQT6LER9MCzLiQG3w`)

- [x] Confirm dedicated projects, exact origins, separate secrets, empty staging storage and no production connections. *(Note: `rakshapath-staging-backend` deployed into cleared non-production project `d1373297-2091-4e44-ad93-054833c33124` after owner-approved deletion of `dermaguard-api` & `dermaguard-history-data`; production `rakshapath-api` & `raksha-path` untouched.)*
- [x] Run `python scripts/staging_smoke.py https://rakshapath-staging-backend-production.up.railway.app https://rakshapath-staging-frontend.vercel.app ec2044710b5539154ad7e1fe2f5054d21eea2c44`. **PASS** (`Staging status, revision, CORS and frontend HTML passed`).
- [ ] Verify CORS rejects an unrelated origin (**PASS**), anonymous route denial (**PASS**, `401`), unavailable hazard assessment (**PASS**), AND **dedicated live provider health/geometry/alternatives** (**PENDING** owner SimpleRouting API key — currently returns honest `503`).
- [ ] Check alpha and beta users, other facilities and regions, refresh, role switch, expiry and logout deny obsolete access. *(Hosted smoke passed for `fleet_manager` alpha/beta/north/south/one/two, refresh, switch-role, logout revocation `401`, and JWT rotation `401`; full 22-role hosted sweep pending.)*
- [x] Sync two sessions of one identity and check a third account receives nothing (plus cross-region & cross-facility exclusion). Redeploy (JWT rotation), observe new login & WSS ready. **PASS**.
- [ ] Check stale snapshots after five minutes and explicitly refresh synthetic records on `/data`. *(Side-effect disabling verified: `/reports` `403`, `/civilian/sos` `403`, `/routes` `503`, `/fleet` `503 unavailable` without fixture refresh; explicit `/data` snapshot refresh + 300s expiry check pending.)*
- [ ] Create a synthetic share, redeploy against the same volume, retrieve (`200`, `lat=12`), revoke (`200`) and confirm `410` (**PASS**). **Rollback execution** (**PENDING** — previous Vercel deployment `dpl_6Uhm1JRYrJsSCiZJRomuCruYVNUk` available; Railway rollback enabled).
