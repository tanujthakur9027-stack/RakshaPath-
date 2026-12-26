# RakshaPath — Final Staging Deployment Report

## 1. Authorized Staging Targets
- **Frontend (Vercel):** `https://rakshapath-staging-frontend.vercel.app` (`prj_zIrFeP8EHvfkzfOVjl9W2Ht4NkFZ`, `rakshapath-staging-frontend`)
- **Backend (Railway):** `https://rakshapath-staging-backend-production.up.railway.app` (`rakshapath-staging-backend`)
- **Production (`main`, `raksha-path`, `rakshapath-api`):** Completely untouched.

## 2. Currently Deployed Live State (`d0a6199`)
- **Railway Backend Deployment ID:** `79da3999-69dc-46b0-8424-9e5d1cf35520` (`build_sha: d0a61997091fc2b369d10dc54fca9abb2454a4d6`, `staging`, `healthy`, `/readyz` `db: ok`).
- **Vercel Frontend Deployment ID:** `dpl_3PGJFgSYQE1pxkFmvR5SAAeweacC` (`READY`, `githubCommitSha: d0a61997091fc2b369d10dc54fca9abb2454a4d6`, entry JS `242,374` B).
- **Live `scripts/staging_smoke.py`:** **PASS** (`Staging status, revision, CORS and frontend HTML passed`).

## 3. Phase 7 Release Candidate (`a53b249`) Deployment Status
- **Status:** **BLOCKED (Access)** — **not deployed ahead of backend**.
- **Reason:** The `railway_mcp` account connected to this session (`@tanujthakur9027-stack`) lists only `rakshapath-api` (production — DO NOT TOUCH) and `agentic-dermaguard-api`. It does not expose `rakshapath-staging-backend`.
- **Safety Decision:** Vercel staging frontend was intentionally kept at `d0a6199` so it stays compatible with the live staging backend (`FacilityUpdate` uses `extra="forbid"` and would reject the new optional `lat`/`lon` fields until `a53b249` is deployed to Railway staging).
- **Action Required:** Connect the Railway workspace/token hosting `rakshapath-staging-backend`, deploy `codex/phase7-final-integration` (`a53b249`), then redeploy `rakshapath-staging-frontend` (`prj_zIrFeP8EHvfkzfOVjl9W2Ht4NkFZ`) and re-run `scripts/staging_smoke.py`.
