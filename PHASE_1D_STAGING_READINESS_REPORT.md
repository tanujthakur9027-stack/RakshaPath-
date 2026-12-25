# RakshaPath Phase 1D Staging Readiness Report

- **Date (UTC):** 2026-12-25T13:55:00Z
- **Branch:** `codex/phase1-stabilization`
- **Verified Code Baseline:** `82eb08421ce545bde03ecdadfb26d89f388c18c2`
- **Provisioning / Deployment Status:** **NOT PROVISIONED / NOT DEPLOYED** (pending explicit owner authorization for resource creation, costs, and publication)

---

## 1. Account & Configuration Verification

| Check | Observed Result | Notes |
|---|---|---|
| Vercel CLI identity (`npx.cmd --yes vercel whoami`) | `tanujthakur9027-stack` (exit `0`) | Authenticated; no staging project created |
| Railway CLI | Not invoked (blocked by Windows Application Control per prior reports) | Use Railway Dashboard for manual project/volume/env setup |
| GitHub remote (`git remote -v`) | `origin` -> `https://github.com/tanujthakur9027-stack/RakshaPath-.git` | `codex/phase1-stabilization` is local-only |
| CI workflow (`.github/workflows/ci.yml`) | Triggers only on `push` / `pull_request` to `main` | No Railway/Vercel deploy steps in `ci.yml`; verify Vercel/Railway production projects ignore `codex/phase1-stabilization` |
| Backend container (`Dockerfile.backend`, `railway.json`) | `python:3.11-slim`, single `uvicorn` worker, `healthcheckPath: /ops/status` | Matches 1-worker, 1-replica requirement for in-memory `staging._peers` |
| Backend config (`backend/raksh_path/config.py`) | `validate_runtime_config()` enforces `RAKSHAPATH_JWT_SECRET`, `RAKSHAPATH_DATA_DIR` (or `RAKSHAPATH_DB_PATH`), `RAKSHAPATH_CORS_ORIGINS` (no `*`) in `staging`/`production` | **Important:** `BUILD_SHA` reads `RAILWAY_GIT_COMMIT_SHA`, `GIT_COMMIT_SHA`, or `SOURCE_COMMIT` (not `BUILD_SHA`) — set `GIT_COMMIT_SHA=<FULL_SHA>` explicitly |
| Frontend config (`frontend/vercel.json`) | `framework: vite`, SPA rewrite `/(.*) -> /index.html` | Root `vercel.json` builds `frontend/` too; staging Vercel project must set Root Directory = `frontend` |

---

## 2. Isolated Staging Setup Checklist (Do Not Provision Without Owner Approval)

### A. Railway Backend Staging (Empty Project via Railway Dashboard)
1. **Project & Service:** Create a brand-new empty staging project (separate from any production project), add an empty service, and **disable automatic deployments** until all settings and volume are verified.
2. **Build & Scaling:**
   - Root Directory: repository root (`/`)
   - `RAILWAY_DOCKERFILE_PATH=Dockerfile.backend`
   - Replicas: **1** | Workers: **1** (mandatory because `staging._peers` WebSocket registry is process-local)
   - Health check path: `/ops/status`
3. **Persistent Storage:** Attach a new empty volume mounted at `/data` (staging SQLite only; never copy production data).
4. **Environment Variables (template: `staging.backend.example`):**
   - `RAKSHAPATH_ENV=staging`
   - `RAKSHAPATH_DATA_DIR=/data`
   - `RAKSHAPATH_JWT_SECRET=<unique high-entropy secret generated in password manager>`
   - `RAKSHAPATH_CORS_ORIGINS=<exact Vercel staging HTTPS origin, no trailing slash>` *(set/confirmed after Vercel hostname is reserved)*
   - `GIT_COMMIT_SHA=<full 40-char approved SHA>`
   - Optional (Prompt 2 live routing, only if owner-approved): `RAKSHAPATH_OSRM_URL`, `RAKSHAPATH_OSRM_PROBE`, `RAKSHAPATH_OSRM_BEARER`
   - **Real-world side effects:** Keep SMS/email/webhook/dispatch credentials unset; restrict outbound network access if supported.

### B. Vercel Frontend Staging (Separate Empty Project)
1. **Project & Build:**
   - Root Directory: `frontend`
   - Framework Preset: `Vite` | Output Directory: `dist` | Rewrites: `frontend/vercel.json`
   - Disable automatic production/branch deploys from `main` or unapproved branches.
   - Reserve a stable staging HTTPS hostname (e.g. `https://<staging-host>.vercel.app`) for `RAKSHAPATH_CORS_ORIGINS`.
2. **Environment Variables (template: `staging.frontend.example`, Preview/Staging scope only, NO secrets):**
   - `VITE_APP_ENV=staging`
   - `VITE_ENABLE_DEMO_FALLBACKS=false`
   - `VITE_API_BASE_URL=<Railway staging HTTPS origin>` *(requires Railway domain generation first)*

### C. Settings Requiring First Deployment / Cross-Linking
1. **Railway Public Domain** must be generated on the Railway service before `VITE_API_BASE_URL` can be finalized in Vercel.
2. **Vercel Stable Staging Hostname** must be reserved/assigned before `RAKSHAPATH_CORS_ORIGINS` can be finalized in Railway.
3. **Synthetic Test Fixtures (temporary for Prompt 5 only):** Set `RAKSHAPATH_TEST_FIXTURES=synthetic` and `RAKSHAPATH_FIXTURE_PASSWORD=<24+ char disposable secret>`, restart, and run `python -m raksh_path.staging_fixtures refresh` in the Railway service shell; remove both and rotate `RAKSHAPATH_JWT_SECRET` after Prompt 5.

---

## 3. Sanitized Target List, Publication Method & Rollback Plan

- **Sanitized Targets (Pending Creation):**
  - Production (DO NOT TOUCH): `https://raksha-path-zeta.vercel.app/` and `main` branch.
  - Staging Backend (pending): Dedicated Railway staging project/service (`https://<pending-railway-staging-host>`).
  - Staging Frontend (pending): Dedicated Vercel staging project (`https://<pending-vercel-staging-host>`).
- **Immutable Proposed SHA:** `82eb08421ce545bde03ecdadfb26d89f388c18c2` (or updated commit including this report, prior to Prompt 4 publication).
- **Publication Method (Pending Owner Approval in Prompt 4):**
  - Never push `main`, merge, or force-push.
  - Only after explicit owner approval, push `codex/phase1-stabilization` (or a clean staging-only branch/tag pointing to the approved full SHA) to `origin` and trigger manual deployment on the two isolated staging targets.
- **Rollback Plan:**
  1. Immediately disable/restrict staging ingress (or pause the staging Railway service / Vercel deployment).
  2. Snapshot the staging `/data` volume before any recovery action.
  3. Revert Railway and Vercel staging services to the last known-good verified staging revision and matching environment configuration (and restore the compatible `/data` volume backup if schema changed).
  4. If no prior known-good staging release exists (first deployment), keep both staging services stopped/offline.
  5. Rotate `RAKSHAPATH_JWT_SECRET` on any isolation concern and re-run `scripts/staging_smoke.py` before reopening.

---

## 4. Remaining Owner Authorizations Before Prompt 4

1. Approve provisioning of the isolated Railway staging project/volume and Vercel staging project (and any associated costs).
2. Confirm both created project IDs, reserved HTTPS origins, and that production (`raksha-path-zeta.vercel.app` / `main`) has no auto-deploy link to `codex/phase1-stabilization`.
3. Provide separate explicit approval to publish the exact full SHA and deploy it to the two named staging targets (Prompt 4).
