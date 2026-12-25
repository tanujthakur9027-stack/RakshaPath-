# RakshaPath Phase 1 final verification

2026-12-25 · codex/phase1-stabilization · **NO-GO**

Reviewed 9c54e25, dedf9ef and 1d0c1ff and the Phase 1 section of docs/superpowers/plans/2026-12-24-rakshapath-real-world-final.md. This audit covers that available plan and the release request. Evidence is local unless explicitly stated.

## 1. Completed requirements

With demo fallbacks disabled, failed hospital, shelter, fleet and incident reads now return empty lists and failed incident creation throws. The Chrome rerun verified the missing false badge. Other data paths still require review.

| Requirement | Result | Evidence |
|---|---|---|
| Startup and local API availability | VERIFIED | Python 3.11 Uvicorn responded before and after restart |
| Session expiration and logout revocation | VERIFIED | API tests rejected expired and reused tokens with 401 |
| Local database persistence and recovery | VERIFIED | Process restart and test restore detailed below |
| Staging restrictions on reports, dispatch and notifications | VERIFIED | Local staging HTTP allowlist, disabled sensor loop and WebSocket, negative request tests |
| Phase 1.5 automated checks | VERIFIED | Backend and integration suites, frontend build and lint ran |

## 2. Remaining checklist

| Requirement | Result | Evidence or gap |
|---|---|---|
| 1.1 Header and modal count agreement | PARTIALLY COMPLETE | Chrome initially displayed 1 after incidents returned 403. After the fix the badge disappeared and Alerts opened. Agreement with nonempty data remains unverified |
| 1.2 Citizen safety wording and depth presentation | PARTIALLY COMPLETE | Old Safe (Verified) and All segments clear strings absent in search. All depth displays not exercised |
| 1.3 GPS radius, hospital reception and 108/112 distinctions | PARTIALLY COMPLETE | Alerts opened with hospitals, shelters and 112. No verified nearby feed or full GPS test |
| 1.4 Empty route, Report pin, SOS GPS and Alerts vs Nearby | PARTIALLY COMPLETE | Alerts opened. Pin handling and empty route UI unverified |
| Calculation and alternatives | BLOCKED | Existing graph uses scenario scores and substitutes endpoints. Live requests now fail closed |
| Vehicle routing and accessibility | BLOCKED | No verified live vehicle constraints or successful route |
| Mountain trails and coastal evacuation | BLOCKED | No validated live source |
| Hazard submission and retrieval | PARTIALLY COMPLETE | Pending report restore covered. Public submission forbidden in staging, citizen retrieval unavailable |
| Login and role enforcement | PARTIALLY COMPLETE | Minted citizen and anonymous denials verified. Real account workflow unverified |
| Company and government isolation | PARTIALLY COMPLETE | Company and transport denials tested. Government and cross-tenant positive/negative matrix outstanding |
| Family and location sharing | PARTIALLY COMPLETE | Creation, restart, read and revoke verified. Added position checks and expiry check on update. Contact permissions and full UI flow unverified |
| Live/simulation separation and upstream outages | PARTIALLY COMPLETE | Scenario route APIs blocked in live mode. Browser outage tested. Badge and provider-specific failure handling unresolved |
| Hosted isolation, identity, redeploy and acceptance | BLOCKED | Railway CLI execution denied. No isolated release pair verified |

## 3. Test results

Default Python 3.14 stopped at collection with 15 errors including missing LightGBM. With PYTHONPATH=backend and a fresh temporary RAKSHAPATH_DATA_DIR, ran
`py -3.11 -m pytest backend/tests tests -q`. Baseline 85 passed. Final 87 passed in 44.88 s with one Starlette deprecation warning. Added two API contract tests in backend/tests/test_phase1_api_contract.py.

`npm.cmd --prefix frontend run build` passed with a chunk size warning. `npm.cmd --prefix frontend run lint` returned 0 errors and 150 warnings. Built with VITE_ENABLE_DEMO_FALLBACKS=false and loopback API.

Two Playwright Chrome smoke runs served dist on port 5173 and API on 8123. External requests were blocked. Opened Alerts in the UI. Used browser fetch for API probes and share lifecycle. No uncaught page exception observed. Stopping Uvicorn produced Failed to fetch on /ops/status. HTTP failures below remain relevant even without a page exception.

## 4. Local HTTP results

| Request | Status | Context |
|---|---|---|
| GET /mode, /ops/status | 200 | Chrome |
| GET /fleet, /incidents, /hospitals, /api/hazard/suggest | 403 | Staging allowlist also blocks read workflows |
| GET /auth/me | 401 / 200 | Anonymous Chrome / citizen test |
| GET /api/v1/company/dashboard, /api/v1/transport/dashboard | 401 / 403 | Anonymous Chrome / citizen test |
| POST /auth/logout | 200 | Test, subsequent token use 401 |
| POST /routes | 503 | Verified live data unavailable |
| /api/v1/routes/alternatives | 503 | Contract test |
| GET /api/v1/mountain/trails, /api/v1/coastal/evacuation | 503 | Chrome |
| POST /reports, /civilian/sos | 403 | Chrome |
| POST /shares | 200 / 422 | Valid browser request / invalid position test |
| GET /shares/{id}, DELETE, GET again | 200, 200, 410 | Browser after restart |

## 5. Verified staging URLs

None. No hosted deployment, remote database, CORS pairing or deployed SHA verified.

## 6. Persistence evidence

Created a synthetic location share at latitude 12. Stopped the backend, observed connection failure and started a new process with the same temporary SQLite directory. GET returned latitude 12. After DELETE the link returned 410. Separate database tests cover restoration of pending field report and inactive share state. Railway volume retention remains untested.

## 7. Security and authorization

Keep staging isolated. The allowlist in backend/raksh_path/api/app.py restricts the test surface. A share URL is sensitive because possession allows access and updates. Do not log tokens or use real locations. No public dispatch test was performed. Denial tests alone cannot establish tenant isolation.

## 8. Bugs and dependencies

Distinguish unavailable feeds from empty results, investigate repeated /ws 403 responses, validate data provenance throughout the UI, provide live routing and hazard sources, and test upstream timeouts. Review staging read permissions before enabling additional endpoints. Verify authorized dashboard accounts and family access with synthetic fixtures. Keep release blocked until these checks pass.

## 9. Deployment and rollback

Vercel whoami succeeded. Windows Application Control denied railway.exe even for version inspection. Railway authentication is unknown. On a machine approved to run Railway, use PowerShell and complete browser sign-in with the staging account.

```powershell
npx.cmd --yes @railway/cli login
npx.cmd --yes @railway/cli whoami
npx.cmd --yes vercel whoami
git rev-parse HEAD
```

If Vercel authentication expires run `npx.cmd --yes vercel login` and complete browser approval. Login alone cannot resolve Windows application control.

1. Use a clean export of the verified local commit without existing CLI links, local env files or media. Create separate staging-only projects without production integrations. Reserve the exact HTTPS frontend origin and backend domain. Verify project IDs, team, environment and volume ownership before uploading.
2. Configure Railway at repository root with railway.json, Dockerfile.backend, /ops/status and a new persistent /data mount. Set RAKSHAPATH_ENV=staging, RAKSHAPATH_DATA_DIR=/data, RAKSHAPATH_CORS_ORIGINS to the single frontend origin, RAKSHAPATH_JWT_SECRET to a fresh secret in the provider vault and BUILD_SHA to the exported revision. Use only the new SQLite database. Omit notification and dispatch credentials. Restrict outbound traffic.
3. Link only the new Railway project with `npx.cmd --yes @railway/cli link`. Confirm `npx.cmd --yes @railway/cli status` before `npx.cmd --yes @railway/cli up`. Compare deployment source and status metadata to HEAD. Verify health and allowed and disallowed origins.
4. Set Vercel project root to frontend, VITE_API_BASE_URL to the isolated Railway HTTPS URL and VITE_ENABLE_DEMO_FALLBACKS=false. Link from export root using `npx.cmd --yes vercel link` and run `npx.cmd --yes vercel deploy` for preview only. Confirm the preview alias matches CORS. Repeat browser, role, route and outage tests. Create synthetic data, redeploy the same backend revision and verify retention and revocation.
5. For rollback stop staging traffic, snapshot the staging volume and restore the last verified staging deployments and matching configuration. Restore a compatible staging snapshot if schema changes require it. If no known good release exists, keep staging offline. Recheck identity, health, CORS and persistence before reopening.

## 10. Acceptance verdict

**NO-GO.** Local regression checks passed. Critical live workflows and hosted acceptance remain incomplete. No push, merge or production change.
