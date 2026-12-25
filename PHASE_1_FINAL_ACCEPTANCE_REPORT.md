# RakshaPath Phase 1 Final Acceptance Report

- **Date (UTC):** 2026-12-25T14:20:00Z
- **Branch:** `codex/phase1-stabilization` (pushed to `origin` at `95eca84b6dcab74577913079679106dd33e68497` prior to these final docs)
- **Production Safety:** Production `raksha-path` (`https://raksha-path-zeta.vercel.app`), production `rakshapath-api` (`https://rakshapath-backend-production.up.railway.app`), and `main` were **NOT** modified.

## Separate Verdicts

| Scope | Verdict |
|---|---|
| **LOCAL ENGINEERING** | **GO** |
| **HOSTED STAGING ACCEPTANCE** | **NO-GO** |
| **PRODUCTION RELEASE** | **NOT AUTHORIZED** |
| **PHASE 2 READINESS** | **BLOCKED** |

## Verified Hosted & Local Evidence
- **GitHub Branch Published:** `origin/codex/phase1-stabilization` (`95eca84b6dcab74577913079679106dd33e68497`); `.github/workflows/ci.yml` targets `main` only.
- **Vercel Staging Frontend (DEPLOYED):** `https://rakshapath-staging-frontend.vercel.app` (`prj_zIrFeP8EHvfkzfOVjl9W2Ht4NkFZ`, deployment `dpl_6Uhm1JRYrJsSCiZJRomuCruYVNUk`, `READY`, `ssoProtection: false`, `VITE_APP_ENV=staging`, `VITE_ENABLE_DEMO_FALLBACKS=false`, `VITE_API_BASE_URL=""`). `GET /` and `GET /spa/refresh-check` returned `200 OK` (`text/html`). Fails closed cleanly with `VITE_API_BASE_URL is required for production builds.` instead of calling production.
- **Railway Staging Backend (BLOCKED):** `railway_mcp:create-project` failed with **`Free plan resource provision limit exceeded. Please upgrade to provision more resources!`** (2/2 projects occupied by `agentic-dermaguard-api` and production `rakshapath-api`). No project deleted, no paid upgrade performed.
- **Dedicated Staging Routing Provider (BLOCKED):** No owner-supplied API key for `https://api.simplerouting.io/osrm` or self-hosted OSRM. Limited non-commercial local live routing against `router.project-osrm.org` PASSED (3 reqs, `4985 m`, `328.9 s`, `156` GeoJSON points, `hazard_verified=false`, live UI rendered) — never configured in hosted staging.
- **Local Test Suites (PASS):** `177 passed, 1 warning` (`pytest`), `0 warnings, 0 errors` on Phase 1 frontend files (`150 warnings, 0 errors` full `oxlint`), staging Vite build PASS, `phase1c.py` PASS, `phase1d_routing_verify.py` (local + `--live`) PASS, `phase1d_browser_matrix.py` (44 role sessions) PASS.
- **All 7 Hosted Acceptance Gates (`STAGING_ACCEPTANCE_CHECKLIST.md`):** Remain `[ ]` (**BLOCKED / UNTESTED**) pending Railway staging backend + dedicated routing provider.

## Remaining Owner Actions to Unblock Hosted Staging GO
1. Authorize a Railway plan upgrade (or provide an approved separate Railway workspace/account with free capacity) to create `rakshapath-staging-backend` with persistent `/data` volume, 1 worker, and 1 replica.
2. Provide a dedicated staging routing API key (recommended: SimpleRouting free/\$15 tier at `https://api.simplerouting.io/osrm`).
3. Set `VITE_API_BASE_URL` on `rakshapath-staging-frontend` to the new Railway staging HTTPS URL and `RAKSHAPATH_CORS_ORIGINS=https://rakshapath-staging-frontend.vercel.app` on Railway, redeploy both, and run `scripts/staging_smoke.py` + all 7 `STAGING_ACCEPTANCE_CHECKLIST.md` gates (incl. 22-role hosted matrix, WSS, share persistence across redeploy, JWT rotation, and rollback).
