# RakshaPath Hosted Data Provenance Report

- **Date (UTC):** 2026-12-25T14:20:00Z
- **Vercel Staging URL:** `https://rakshapath-staging-frontend.vercel.app` (`dpl_6Uhm1JRYrJsSCiZJRomuCruYVNUk`)
- **Railway Staging Backend:** **BLOCKED** (free-plan project limit 2/2 occupied)

## Observed Hosted Staging Evidence
- **HTTP & SPA rewrite check:** `GET /` -> `200 OK` (`text/html`), `GET /spa/refresh-check` -> `200 OK` (`text/html`).
- **Fail-closed backend guard:** With `VITE_API_BASE_URL=""` (no staging backend yet), Playwright Chrome observed `PAGEERR: VITE_API_BASE_URL is required for production builds.` and **no** requests to production `raksha-path-zeta.vercel.app` or `rakshapath-backend-production.up.railway.app`.
- **No fabricated/demo data served:** Staging build uses `VITE_APP_ENV=staging` and `VITE_ENABLE_DEMO_FALLBACKS=false`.
- **Hosted backend cards, snapshots, WSS, routing, and share links:** **BLOCKED / UNTESTED** pending Railway staging backend + dedicated staging routing provider (`SimpleRouting` / self-hosted OSRM). See `DASHBOARD_DATA_PROVENANCE.md` for complete local card-by-card audit.
