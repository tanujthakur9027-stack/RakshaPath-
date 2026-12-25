# RakshaPath Phase 1C verification

**NO-GO for staging acceptance or release.** Local tests passed against isolated storage. No external deployment, production changes or live provider calls were made. Baseline 74015da on codex/phase1-stabilization.

## Implementation and provenance

The application entry point selects a restricted non-demo portal. The legacy application mixes scenario routes, generated metrics, example facilities, alerts and vehicle data across citizen, government, company, transport, hospital, fleet, map, simulation and engineering views. These screens remain demonstration functionality behind the explicit demo build settings. This isolates the examples but leaves a parity gap. The road controls are in the non-demo portal using the existing MapView, not embedded in the legacy scenario form. Full legacy dashboard workflows and individual card accuracy are not certified.

Authenticated POST /routing/road uses provider geometry, distance and duration. The portal offers alternatives, pending, timeout, retry and error handling and protects against older responses. Road-only map rendering suppresses scenario overlays and synthetic fallback rendering. Hazard assessment remains unavailable. Scenario guards remain in place. A provider response alone cannot establish route safety.

Staging snapshot reads use organization, region and facility claims. Synthetic records have generation timestamps. Only explicit synthetic refresh regenerates fixtures. Expired data is unavailable as stale, with no automatic timestamp renewal. No verified live dashboard feed was established. Authorized staging sync events update the session counter. They do not represent real alerts or emergency dispatch. The event broker is process-local and requires one worker and one replica.

## Local evidence

- Python 3.11, python -m pytest backend/tests tests -q --tb=short across the baseline 120 and 45 additional cases passed 165 tests in 58.78 seconds. Coverage includes provider response validation and failures, staging boundaries, scoped reads, expired tokens, socket rejection and revocation, role switching and fixture restrictions.
- Frontend production build with staging settings passed. Lint exited 0 with 150 warnings. Warnings remain open.
- scripts/phase1c.py with local Chrome and three isolated contexts passed. Two same-scope sessions received sync while the other organization was excluded. Checked role changes, logout, disconnect and delivery after restart. Local share access returned 200, failed to fetch during downtime, returned 200 after restart and 410 after revocation.
- Real local API with no provider returned 503. Successful road selection used an intercepted two-route fixture and canvas pixel verification. Backend OSRM tests used controlled HTTP responses. Neither proves upstream availability or geography. No live OSRM results or hosted smoke results are claimed.

## Dashboard verification matrix

| Roles | Authorized staging snapshot | Evidence |
| --- | --- | --- |
| fleet_manager, company_admin, safety_officer | /fleet | API role tests and fleet browser sessions |
| dispatcher, district_officer, commander, gov_admin | /incidents | API role tests |
| hospital_admin, hospital_operator, ambulance_dispatcher | /hospitals | API role tests |
| Citizen and remaining supported roles | No privileged snapshot by default | API role and denial tests |

Tests cover 22 role keys in alpha and beta with local test accounts, identity lookup, scoped access, switch and logout checks. API and socket scope checks complement the browser sample. Browser refresh, expiry and facility isolation across every role combination remain unverified. No deployed accounts were created.

## Changed files

- backend/raksh_path/api/app.py, backend/raksh_path/api/staging.py, backend/raksh_path/core/security.py, backend/raksh_path/staging_fixtures.py
- backend/tests/test_phase1c.py, scripts/phase1c.py, scripts/staging_smoke.py
- frontend/src/main.jsx, frontend/src/Portal.jsx, frontend/src/components/MapView.jsx, frontend/src/api/realtimeClient.js
- STAGING_DEPLOYMENT_GUIDE.md, STAGING_ACCEPTANCE_CHECKLIST.md, staging.backend.example, staging.frontend.example and this report

## Owner actions and deployment gates

1. Approve a dedicated HTTPS OSRM endpoint and probe journey. Configure RAKSHAPATH_OSRM_URL, RAKSHAPATH_OSRM_PROBE and any required bearer in the isolated backend. Verify /routing/health and real road results independently. Keep hazard-aware features unavailable until verified sources exist.
2. Follow STAGING_DEPLOYMENT_GUIDE.md to provision separate Railway and Vercel projects. Use Railway dashboard if Application Control blocks the CLI. Confirm root Dockerfile.backend build, persistent /data, unique JWT secret, exact frontend origin, staging API URL and disabled demo fallbacks. Keep external effects disabled. Use only synthetic staging identities and remove test access after verification.
3. Authorize publication and deployment separately. Check /ops/status against the intended revision, run scripts/staging_smoke.py and complete STAGING_ACCEPTANCE_CHECKLIST.md including WSS, scope checks, real routing, redeployment persistence and rollback. No staging URLs have been verified.
4. Resolve non-demo dashboard and workflow gaps and repeat browser checks across roles before sign-off.
