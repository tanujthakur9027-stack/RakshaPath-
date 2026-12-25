# RakshaPath — Phase 5 Staging Report

- **Railway Project:** `agentic-dermaguard-api` (`d1373297-2091-4e44-ad93-054833c33124`)
- **Railway Service:** `rakshapath-staging-backend` (`a43840b4-2078-42a1-b551-e616a5d60f3e`)
- **Railway Environment:** `production` (`9910fd34-6f31-4106-993c-5fc826f1aea8`)
- **Persistent Volume:** `rakshapath-staging-data` (`6f6e080d-0851-4f45-97a5-18027508a745`) → `/data` (500 MB)
- **Replicas / Workers:** `1` replica, single worker
- **Active Deployment:** `5859ada8-bb9f-4b6d-94a0-4211bcaa15e7` (`SUCCESS`)
- **Backend URL:** `https://rakshapath-staging-backend-production.up.railway.app`
- **Vercel Project:** `rakshapath-staging-frontend` (`prj_zIrFeP8EHvfkzfOVjl9W2Ht4NkFZ`)
- **Active Deployment:** `dpl_BjE3LzE36pHRtn8p84Rx6kM1vVZf` (`READY`)
- **Frontend URL:** `https://rakshapath-staging-frontend.vercel.app`
- **Deployed Git Revision:** `aa0eb2da93ef94875462490dbd3fd1ba595c8f23` (`codex/phase5-intelligence-analytics`)
- **Smoke Test:** `py -3.11 scripts/staging_smoke.py` → `Staging status, revision, CORS and frontend HTML passed`
- **Production Untouched:** `main`, `raksha-path`, `rakshapath-api` never modified.

## Deployment Incident & Resolution
- Initial Railway deploy `2f3ca184` (`dc07cdf`) crashed with `ModuleNotFoundError: No module named 'reportlab'`.
- Fixed by adding `reportlab>=4.0.0` to `backend/requirements.txt` (`aa0eb2d`).
- Redeployed cleanly as `5859ada8-bb9f-4b6d-94a0-4211bcaa15e7`; `/ops/status` verified `environment=staging`, `api_status=healthy`, `build_sha=aa0eb2da93ef94875462490dbd3fd1ba595c8f23`.
- Accidental duplicate service `RakshaPath-` (`ee814644-21d5-49ab-a30a-ad9006911a8d`) created during retry was deleted immediately.
