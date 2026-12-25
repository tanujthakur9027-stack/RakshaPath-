# RakshaPath Phase 4 Readiness

- **Verdict:** **BLOCKED** (do not start Phase 4 until remaining external staging gates are resolved)
- **Prerequisites:**
  1. Provision owner-approved hosting for self-hosted `osrm/osrm-backend` (`infra/osrm/docker-compose.osrm.yml`) behind HTTPS and configure `RAKSHAPATH_OSRM_URL`, `RAKSHAPATH_OSRM_BEARER`, and `RAKSHAPATH_OSRM_PROBE` on `rakshapath-staging-backend`.
  2. Complete one controlled Railway staging rollback check and verify live routing + `scripts/staging_smoke.py`.
  3. Obtain explicit owner sign-off before opening Phase 4.
