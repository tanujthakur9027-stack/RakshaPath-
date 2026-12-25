# RakshaPath Phase 1 Final Acceptance Report

- **Date (UTC):** 2026-12-25T14:33:00Z
- **Branch:** `codex/phase1-stabilization`
- **Deployed SHA (Both Staging Services):** `ec2044710b5539154ad7e1fe2f5054d21eea2c44`
- **Production Safety:** Production `raksha-path` (`https://raksha-path-zeta.vercel.app`), production `rakshapath-api` (`https://rakshapath-backend-production.up.railway.app`), and `main` were **NOT** modified.

## Separate Verdicts

| Scope | Verdict |
|---|---|
| **LOCAL ENGINEERING** | **GO** |
| **HOSTED STAGING DEPLOYMENT** | **LIVE (Verified End-to-End)** |
| **HOSTED STAGING ACCEPTANCE** | **NO-GO (Pending SimpleRouting key + remaining 3 checklist sub-items)** |
| **PRODUCTION RELEASE** | **NOT AUTHORIZED** |
| **PHASE 2 READINESS** | **BLOCKED** |

## Live Staging URLs & Deployment Identities
- **Staging Backend (Railway):** `https://rakshapath-staging-backend-production.up.railway.app`
  - Service: `rakshapath-staging-backend` (`a43840b4-2078-42a1-b551-e616a5d60f3e`) in cleared project `d1373297-2091-4e44-ad93-054833c33124` (owner-authorized deletion of `dermaguard-api` & `dermaguard-history-data`; rename project in Railway Settings anytime)
  - Active Deployment: `9a6f5ede-2c7d-4c7b-b828-e5f0a999c255` (`SUCCESS`, `iad`, 1 worker, 1 replica)
  - Persistent Volume: `rakshapath-staging-data` (`6f6e080d-0851-4f45-97a5-18027508a745`) mounted at `/data`
- **Staging Frontend (Vercel):** `https://rakshapath-staging-frontend.vercel.app`
  - Project: `rakshapath-staging-frontend` (`prj_zIrFeP8EHvfkzfOVjl9W2Ht4NkFZ`)
  - Active Deployment: `dpl_5gmZ5cUbTkDsQT6LER9MCzLiQG3w` (`READY`, `VITE_APP_ENV=staging`, `VITE_ENABLE_DEMO_FALLBACKS=false`, `VITE_API_BASE_URL=https://rakshapath-staging-backend-production.up.railway.app`)

## Passed Hosted Evidence
- `scripts/staging_smoke.py`: **PASS** (`Staging status, revision, CORS and frontend HTML passed`)
- CORS unrelated-origin denial: **PASS**
- Anonymous `401` (`/routing/health`, `/routing/road`, `/auth/me`) & side-effect guards (`403` `/reports`, `/civilian/sos`; `503` `/routes`, `/api/v1/mountain/trails`, `/api/v1/coastal/evacuation`): **PASS**
- Auth scope spoofing (`?organization_id=beta`, `?region_id=south`, `?facility_id=two` -> `403`), `/auth/refresh`, `/auth/switch-role`, `/auth/logout` revocation (`401`): **PASS**
- Hosted WSS two-session `staging.sync` + cross-org/region/facility exclusion: **PASS**
- Hosted Chrome UI login, `STAGING TEST ONLY` banner, `Realtime connected`, `Hazard assessment unavailable. Road geometry only.`, `Road routing unavailable` (`503`), logout, `0` page errors, `0` production requests: **PASS**
- **Persistent `/data` survival across Railway redeploy:** Share created before redeploy retrieved after redeploy (`200`, `lat=12`), revoked (`DELETE 200`), confirmed `410`: **PASS**
- **Staging JWT Secret Rotation:** Secret rotated and redeployed; pre-rotation JWT returned **`401`**; new login & WSS returned `200`/`ready`: **PASS**

## Remaining Owner Actions for Full Hosted GO
1. Add your free SimpleRouting API key directly in Railway Dashboard Variables for `rakshapath-staging-backend`:
   - `RAKSHAPATH_OSRM_URL=https://api.simplerouting.io/osrm`
   - `RAKSHAPATH_OSRM_BEARER=<your-api-key>`
   - `RAKSHAPATH_OSRM_PROBE={"start":{"lat":26.8467,"lon":80.9462},"end":{"lat":26.8606,"lon":80.9165}}`
2. Run live routing verification against hosted staging, refresh `/data/staging-reads.json` for full 22-role hosted + 300s expiry check, and execute one controlled rollback test.
3. After testing, remove temporary `RAKSHAPATH_TEST_FIXTURES` and `RAKSHAPATH_FIXTURE_PASSWORD` and rotate `RAKSHAPATH_JWT_SECRET` again.
