# RakshaPath — Test Report

**Test Date:** 2026-12-24  
**Branch:** `feature/rakshapath-real-world-final`

## Automated Backend Suite (`pytest` on Python 3.11)
- Baseline before changes: **66 passed**
- After Phases 1–7 (`tests/test_real_world_final.py` + all existing suites): **77 passed, 1 warning in 82.64s** (`PYTHONPATH=backend py -3.11 -m pytest -q`).

## Frontend Build (`vite build`)
- Production bundle built cleanly (`dist/index.html`, `dist/assets/*.js`, `dist/assets/*.css`) with 0 errors.

## Covered Safety & Security Cases
- Hospital reception phone separated from `108`/`112` helplines.
- Expired official road closures transition to `GREY` (`expired_requires_clearance`), never `GREEN`.
- Missing data coverage transitions to `GREY`, never `GREEN`.
- Travel mode selection never grants RBAC dashboard permissions.
- Cross-organization company access returns HTTP 403.
- Citizen access to Government Transport & Company dashboards returns HTTP 403.
- JWT revocation via `POST /auth/logout` invalidates active session immediately.
- B2B API key issuance & `/api/v1/routes/risk` authentication verified.
