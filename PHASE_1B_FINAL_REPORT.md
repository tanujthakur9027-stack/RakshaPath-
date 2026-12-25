# RakshaPath Phase 1B verification

25 December 2026 | codex/phase1-stabilization | implementation a9e2652

**NO-GO for staging acceptance.** Local checks passed. No deployment, push, production changes or verified staging URLs. The hosted revision, persistent volume, provider coverage and browser workflows on separate staging domains remain unverified.

## Findings and changes

| Area | Finding and disposition | Files |
| --- | --- | --- |
| Routing | Scenario engines depend on unverified inputs. The live guard still returns 503. Added a separate authenticated OSRM driving adapter and canary. | backend/raksh_path/api/road.py, backend/raksh_path/api/app.py |
| Realtime | Staging previously closed every connection. Added a separate in-memory channel, first-frame authentication, origin checks, heartbeat and bounded retries. Removed browser broadcast forwarding. | backend/raksh_path/api/staging.py, frontend/src/api/realtimeClient.js |
| Access | The allowlist blocked useful reads. Added scoped GET handlers for three paths, skipped staging seeding and background work, tightened access token validation. | backend/raksh_path/api/app.py, backend/raksh_path/api/staging.py, backend/raksh_path/core/security.py |
| Provenance | Changed the initial mode to live, added a staging warning and corrected the ticker's fallback message. | frontend/src/App.jsx, frontend/src/main.jsx, frontend/src/components/NationalAlertTicker.jsx |
| Regression | Added provider, authorization, scope and socket tests. | backend/tests/test_phase1b.py |

### Routing and provenance - PARTIALLY COMPLETE

POST /routing/road accepts start and end objects with numeric lat and lon. The adapter requests full GeoJSON and alternatives, returns up to three routes and checks coordinate bounds, endpoint proximity, geometry length, distance and duration. HTTP timeout is five seconds with an eight-second request deadline. Invalid provider responses and outages return 503. GET /routing/health exercises the same validation with a configured probe. Controlled HTTP responses passed. No external OSRM service was verified.

Road responses carry data_origin=road_provider and hazard_verified=false. There is no verified hazard score, evacuation assessment, trail guidance or vehicle-specific clearance. Existing scenario screens still use guarded APIs. The new driving endpoint has no verified end-to-end route selection in the UI.

Staging snapshots identify test data. Stale and unavailable snapshots return distinct 503 responses. The staging banner applies across screens. CitizenPortalView, RouteOutputView and TacticalDrawer have demo labeling. SimulationView and EngineeringLabView contain scenario material. Individual cards, map overlays, alerts and facilities have not all been verified under loss of connectivity or stale data. Treat any remaining unverified indicators as a release blocker. No live safety feed was certified.

### Authorization and realtime - PARTIALLY COMPLETE

| Staging GET | Permitted roles |
| --- | --- |
| /fleet | fleet_manager, company_admin, safety_officer |
| /incidents | dispatcher, district_officer, commander, gov_admin |
| /hospitals | hospital_admin, hospital_operator, ambulance_dispatcher |

The handlers require non-demo access tokens, organization and jurisdiction. Records must match organization_id, region_id and facility_id. Use only a private staging-reads.json in the staging data directory with data_origin set to staging, Unix timestamp in seconds and arrays named fleet, incidents and hospitals. Snapshots expire after 300 seconds. No automatic feed is configured. Writes and /api/hazard/suggest remain disabled. No verified suggestion source was available.

The role matrix tests cover registered roles for these reads, including scope denial. They do not certify every dashboard login, logout or role switch. Company and transport rejected anonymous Chrome requests. Full multi-tenant UI validation needs isolated accounts for each role and at least two organizations. Government access beyond permitted reads remains restricted.

Staging /ws requires an allowed origin, matching region_id and an access token in the first JSON frame. Query tokens are rejected. The server checks signed role membership, jurisdiction and session validity. Only matching subject, organization, facility, role and region receive staging.sync. This is a single-worker session synchronization test channel with no production event bus. Tests covered invalid, expired, demo, revoked and out-of-scope sessions. The client pings every 20 seconds, limits retries to six and stops on explicit policy or authentication rejection. Browser handshake failures can hide the rejection code and consume the retry budget.

## Local evidence

- Python 3.11 with PYTHONPATH=backend and isolated temporary storage. python -m pytest backend/tests tests -q --tb=short passed 120 tests (87 previous and 33 additional), one Starlette deprecation warning, 61.72 seconds.
- npm.cmd --prefix frontend run build passed with staging settings and demo fallbacks disabled. npm.cmd --prefix frontend run lint returned zero errors and 150 warnings.
- Automated Chrome checks used a local staging-mode API. Two browser sessions authenticated and exchanged staging.sync. These browser API and socket checks cover a subset of UI workflows.

| Chrome operation | Observed |
| --- | --- |
| GET /ops/status | 200, staging |
| Anonymous GET /auth/me, /api/v1/company/dashboard, /api/v1/transport/dashboard | 401 |
| Mountain trails, coastal evacuation, POST /routes | 503 |
| POST /reports and /civilian/sos | 403 |
| Create share | 200 |
| Fetch during backend shutdown | Failed to fetch |
| Read after restart with same local storage | 200, latitude 12 retained |
| Revoke then read | 200 then 410 |

Local process restart verifies storage reuse. Railway redeployment recovery remains untested.

## Isolated deployment procedure - BLOCKED

Vercel CLI authentication succeeded. Railway CLI identity could not be confirmed (exit 1, no identity). Windows Application Control previously blocked the executable. Leave that control enabled. Use the Railway dashboard with an authorized staging workspace. Deployment authorization and verified resource isolation are outstanding.

1. Sign in to Railway and Vercel in the browser. Create separate staging-only projects without production links, inherited secrets, shared volumes or production domains. Reserve a dedicated Vercel hostname. Disable automatic deployments while preparing resources. Check project IDs and access permissions before attaching source.
2. After deployment authorization, select a separately authorized private source containing the reviewed revision. The local commit is unpublished. Do not deploy an older remote branch or push without separate permission. In Railway configure the service at repository root with Dockerfile.backend, one worker, health check /ops/status and a new persistent /data volume for staging SQLite only.
3. Set RAKSHAPATH_ENV=staging, RAKSHAPATH_DATA_DIR=/data, BUILD_SHA to the actual source revision, RAKSHAPATH_CORS_ORIGINS to the exact HTTPS frontend origin and RAKSHAPATH_JWT_SECRET to a unique generated secret in Railway. Keep dispatch, public reporting and notification integrations disabled. Omit their credentials. Limit outbound access to approved staging dependencies.
4. Set RAKSHAPATH_OSRM_URL to an approved HTTPS OSRM base, RAKSHAPATH_OSRM_BEARER only if required and RAKSHAPATH_OSRM_PROBE to a JSON journey inside coverage. Use test coordinates only. Provision scoped staging identities and isolated test snapshots. Never copy production data.
5. Configure Vercel root frontend, VITE_APP_ENV=staging, VITE_API_BASE_URL equal to the dedicated Railway HTTPS origin and VITE_ENABLE_DEMO_FALLBACKS=false. Keep secrets out of Vite. Confirm both origins, database path, volume, secrets and source identity before releasing either service.
6. Compare deployed source metadata and GET / build_sha with the reviewed revision. Check /ops/status, authenticated provider health, routes and alternatives, denied origins and writes, per-role dashboards, logout, expired sessions and two-browser delivery. Redeploy with the same volume between share creation and retrieval, then revoke and require 410. Record hosted URLs and results before reconsidering acceptance.
7. On failure disable staging ingress, revert both staging services to the last verified compatible revisions and recheck health and access denial. Preserve the volume and restore a staging-only backup if required. For a first deployment with no verified rollback target leave the services stopped.
