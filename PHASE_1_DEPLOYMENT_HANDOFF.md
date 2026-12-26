# RakshaPath Phase 1 Deployment Handoff

- **Date (UTC):** 2026-12-25T14:15:00Z
- **Branch:** `codex/phase1-stabilization`
- **Production Guardrail:** Never modify `main`, `https://raksha-path-zeta.vercel.app/`, or production databases/variables.

## 1. Verified Readiness

### Railway Backend Staging (Ready for Provisioning)
- **Root directory:** repository root (`/`)
- **Dockerfile / Builder:** `RAILWAY_DOCKERFILE_PATH=Dockerfile.backend` (`python:3.11-slim`, binds `0.0.0.0:${PORT:-8000}`, **1 worker**)
- **Replicas:** **1** (required for in-memory `staging._peers` WebSocket registry)
- **Health check:** `/ops/status` (configured in `railway.json`)
- **Persistent storage:** New empty volume mounted at `/data` (`RAKSHAPATH_DATA_DIR=/data`; SQLite at `/data/raksh_path.db`)
- **Required env vars:**
  - `RAKSHAPATH_ENV=staging`
  - `RAKSHAPATH_DATA_DIR=/data`
  - `RAKSHAPATH_JWT_SECRET=<fresh high-entropy secret>`
  - `RAKSHAPATH_CORS_ORIGINS=<exact Vercel staging HTTPS origin, no trailing slash>`
  - `GIT_COMMIT_SHA=<full 40-char approved SHA>` *(note: `config.py` reads `RAILWAY_GIT_COMMIT_SHA`, `GIT_COMMIT_SHA`, or `SOURCE_COMMIT`, not `BUILD_SHA`)*
- **Recommended staging routing env vars (dedicated provider — NOT `router.project-osrm.org`):**
  - `RAKSHAPATH_OSRM_URL=https://api.simplerouting.io/osrm` *(or approved self-hosted HTTPS OSRM URL)*
  - `RAKSHAPATH_OSRM_BEARER=<owner-supplied-api-key>`
  - `RAKSHAPATH_OSRM_PROBE={"start":{"lat":26.8467,"lon":80.9462},"end":{"lat":26.8606,"lon":80.9165}}`

### Vercel Frontend Staging (Ready for Provisioning)
- **Root directory:** `frontend` (separate project from production `raksha-path`)
- **Framework / Build / Output:** `Vite`, `npm run build`, `dist`
- **SPA rewrites:** `frontend/vercel.json` (`/(.*) -> /index.html`)
- **Env vars (NO secrets in `VITE_*`):**
  - `VITE_APP_ENV=staging`
  - `VITE_ENABLE_DEMO_FALLBACKS=false`
  - `VITE_API_BASE_URL=<exact Railway staging HTTPS origin>`

### CI / Auto-Deploy Safety Check
- `.github/workflows/ci.yml` triggers only on `push` / `pull_request` to `main` and contains no deployment steps.
- Before pushing `codex/phase1-stabilization`, verify in Vercel and Railway dashboards that production projects do not auto-deploy non-`main` branches.

## 2. Owner Approvals & Credentials Required
1. Approve provisioning costs and create isolated Railway staging project/volume + separate Vercel staging project (use Railway Dashboard if CLI is blocked by Windows Application Control).
2. Obtain and store privately a dedicated staging routing API key (recommended: SimpleRouting free/\$15 tier at `https://api.simplerouting.io/osrm`).
3. Provide explicit approval to publish `codex/phase1-stabilization` to `origin` and separate approval to deploy the exact full 40-char SHA to both named staging targets.
4. Provide explicit approval for hosted acceptance testing (temporary synthetic fixtures, restart, redeploy, rollback, JWT rotation).

## 3. Safe Deployment Sequence & Acceptance
1. Provision empty Railway + Vercel staging projects with auto-deploy disabled.
2. Generate Railway HTTPS domain & reserve Vercel staging hostname; cross-link `VITE_API_BASE_URL` and `RAKSHAPATH_CORS_ORIGINS`.
3. Push approved branch/SHA to `origin` (never `main`, never force-push) and trigger manual staging deploys.
4. Run `python scripts/staging_smoke.py <BACKEND_HTTPS> <FRONTEND_HTTPS> <FULL_SHA>`.
5. Complete all 7 items in `STAGING_ACCEPTANCE_CHECKLIST.md`.
6. Remove temporary `RAKSHAPATH_TEST_FIXTURES` / `RAKSHAPATH_FIXTURE_PASSWORD`, rotate `RAKSHAPATH_JWT_SECRET`, and restart.

## 4. Rollback Instructions
1. Disable staging ingress / pause staging services immediately.
2. Snapshot the staging `/data` volume before any changes.
3. Revert both Railway and Vercel staging services to the last verified compatible staging SHA and matching environment variables (restore compatible `/data` backup if needed).
4. If no known-good staging release exists, keep staging offline.
5. Rotate `RAKSHAPATH_JWT_SECRET` on any isolation concern and re-run `scripts/staging_smoke.py` before reopening.
