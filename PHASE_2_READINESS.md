# RakshaPath Phase 2 Readiness Assessment

- **Date (UTC):** 2026-12-25T14:20:00Z
- **Verdict:** **BLOCKED** (do not begin Phase 2 until Phase 1 hosted staging acceptance reaches **GO**)

## Prerequisites to Unblock Phase 2
1. Provision isolated Railway staging backend (`rakshapath-staging-backend`, `/data` volume, 1 worker, 1 replica) — requires owner action on Railway plan capacity.
2. Configure dedicated staging routing provider (`https://api.simplerouting.io/osrm` + `RAKSHAPATH_OSRM_BEARER`, or self-hosted OSRM HTTPS service).
3. Link `rakshapath-staging-frontend` (`VITE_API_BASE_URL`) and `rakshapath-staging-backend` (`RAKSHAPATH_CORS_ORIGINS`), redeploy both, and pass all 7 gates in `STAGING_ACCEPTANCE_CHECKLIST.md` (including hosted 22-role matrix, WSS, share persistence across redeploy, JWT rotation, and rollback).
4. Owner sign-off on Phase 1 hosted staging GO before opening Phase 2 (live hazard/flood/weather/shelter/dispatch feed integrations).
