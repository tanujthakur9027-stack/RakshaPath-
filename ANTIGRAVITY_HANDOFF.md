# RakshaPath | Antigravity handoff after Phase 1C

Open the existing local checkout in Antigravity. Paste Prompt 1 first. Run each subsequent prompt separately when its prerequisites are met. In a fresh session, tell the agent to read this file and all completed reports before running the selected prompt. Only the selected prompt is active. This document grants no external permissions.

## Prompt 1 — Resume the correct project and close local gaps

```text
Continue RakshaPath Phase 1 from the existing Windows checkout at
C:\Users\Tanuj kumar singh\Desktop\Raksha Path
on codex/phase1-stabilization. Read ANTIGRAVITY_HANDOFF.md in full.
Execute Prompt 1 only. Apply the shared rules below throughout this project.

Verify git root, branch, status, log, and ancestry of
0b06bfb0650fbf8a057c12b05087dea3c1783597 before editing. The handoff
commit should follow that revision. If missing, locate the correct checkout.
Do not overwrite divergent work or assume GitHub has these local commits.
Read PHASE_1_FINAL_REPORT.md, PHASE_1B_FINAL_REPORT.md,
PHASE_1C_FINAL_REPORT.md, STAGING_DEPLOYMENT_GUIDE.md,
STAGING_ACCEPTANCE_CHECKLIST.md and both staging.*.example files.
Inspect the actual code and scripts and reconcile differences with the reports.

Complete Phase 1D local work now. Build a browser test matrix from the
actual role definitions for all 22 roles in alpha and beta. Include same-org
different regions and facilities, multiple sessions and negative tests.
Exercise reload, supported session refresh, expiry, role change, logout,
stale requests, reconnect and revoked access. Prove old data clears from
the map, cards and cached state and unauthorized events never arrive.
Check /fleet, /incidents and /hospitals against authorized scopes.
Test snapshot expiry after 300 seconds, explicit synthetic refresh and
missing, malformed and unavailable data. Do not renew timestamps silently.

Inventory legacy dashboards and non-demo workflows by role. For each card
record UI location, API, source, units, timestamp, freshness, access scope,
fallback and evidence. Implement missing read-only workflows supported by
existing scoped contracts in the non-demo portal. Preserve the map and demo
build. For missing feeds show unavailable, document the exact dependency
and keep unverified features gated. Do not expose legacy generated values.
Record remaining parity gaps and distinguish synthetic from verified data.

Fix reproducible defects, add regression tests and run the local suite below.
Write PHASE_1D_LOCAL_REPORT.md with the role matrix, provenance inventory,
results, failures, changed files, remaining owner decisions and next prompt.
Commit reviewed local changes. Keep hosted acceptance NO-GO.
```

## Shared rules and baseline for every prompt

- The GitHub repository is [RakshaPath-](https://github.com/tanujthakur9027-stack/RakshaPath-). Treat [the existing site](https://raksha-path-zeta.vercel.app/) as production. Never use it for tests, change production resources, merge, promote, change DNS or touch production data. Keep Phase 2 closed.
- Work locally by default. Obtain separate explicit owner authorization for provider calls, provisioning, publication, deployment and hosted tests. Record scope without credentials. A pasted plan or placeholder is insufficient. Continue independent local work if blocked.
- Preserve unrelated changes and untracked RakshaPath_5min_Demo.mp4. Stage only reviewed paths. Inspect git diff --cached and git diff --cached --check, commit on the working branch and report SHA and git status. No reset, clean, force push, mass staging, secrets, .env files, personal data, database files, session traces or generated artifacts in Git.
- Use isolated temporary storage, synthetic identities and public test coordinates. Keep reporting, dispatch, SOS, notifications and external effects disabled. Never bypass Windows Application Control. Use provider dashboards for manual authentication and secret entry. Never ask for credentials in chat.
- Preserve authenticated routing, fail-closed scenario guards, scoped reads and first-frame WebSocket auth. A road route proves no hazard assessment. Never label a route safe based on OSRM. Keep hazard_verified=false and unavailable states until independently verified safety data exists. Never restore demo fallbacks to conceal failures.
- For each step record candidate SHA, UTC time, environment, commands, observed versus expected results and sanitized evidence. Distinguish PASS, FAIL, BLOCKED and UNTESTED. Keep reports separate from the tested app revision. If code changes, retest affected gates against the new SHA. Never declare success from prior reports alone.

### History and evidence at handoff

| Local commits | Scope |
| --- | --- |
| 9c54e25, dedf9ef, 1d0c1ff | Runtime storage, deployment checks, authentication, test isolation and live-mode sample safeguards |
| 0999838, 2e3d39f | Scenario guards, sharing, incident and facility fallbacks, 87 tests reported |
| a9e2652, 74015da | OSRM adapter, scoped reads, authenticated realtime and Phase 1B report, 120 tests reported |
| 0b06bfb | Non-demo road map, scoped snapshots, browser checks, staging guide and smoke script, 165 tests reported |

Phase 1C reported 120 existing and 45 new passing backend tests, staging-configured frontend build passing and lint at 0 errors and 150 warnings. Chrome used intercepted two-route responses. Missing provider returned 503. Three browser contexts demonstrated scoped sync, restart and reconnection. Share access survived restart and changed from 200 to 410 after revocation. API role coverage exceeds browser coverage. No live provider, verified dashboard feed or hosted staging evidence exists at this baseline. Vercel login was previously reported working. Railway CLI was blocked. Recheck access before use.

Local regression baseline from the repo root with Python 3.11 and isolated test settings

```powershell
python -m pytest backend/tests tests -q --tb=short
Push-Location frontend
npm.cmd run lint
npm.cmd run build
Pop-Location
python scripts/phase1c.py
```

Inspect test harnesses, dependencies, ports and environment first. Use staging frontend settings pointing only to a local isolated backend for local tests. Check each command's exit code. Extend the Chrome harness as needed. Explain changes in counts or warnings.

## Prompt 2 — Verify the real routing provider

```text
Read ANTIGRAVITY_HANDOFF.md and the Phase 1D local report. Execute Prompt 2
only. Confirm owner approval for the specific HTTPS OSRM endpoint, test
journey and network calls. If absent, prepare a local validation script and
list the exact missing inputs. Do not select a public server by default.

Configure RAKSHAPATH_OSRM_URL, RAKSHAPATH_OSRM_PROBE and optional
RAKSHAPATH_OSRM_BEARER privately on an isolated backend. Use numeric
lat/lon in start and end objects. Verify /routing/health and authenticated
POST /routing/road without interception. Compare endpoints, coordinate
order, road alignment, distance and duration to independent reference
evidence. Verify the UI, alternative selection when available and a
single-route case. Test failures locally with controlled responses for
timeouts, malformed geometry and unavailable provider. Verify anonymous
denial, 503 safeguards and hazard assessment unavailable. Separate real
results from fixtures. Commit sanitized PHASE_1D_ROUTING_REPORT.md and
any tested fixes locally. Identify the proposed candidate SHA.
```

## Prompt 3 — Prepare isolated staging

```text
Read the handoff, current reports, guide and checklist. Execute Prompt 3
only. Verify the owner has approved provisioning and any costs before
creating resources. Without this approval produce a setup checklist only.
Use Railway dashboard if CLI execution is blocked. Verify account and
project identities. Create separate empty staging projects with automatic
deployment disabled. Do not connect a source that triggers a build yet.

Railway backend uses repository root, RAILWAY_DOCKERFILE_PATH=Dockerfile.backend,
one worker and one replica because the broker is process-local, persistent
empty /data, RAKSHAPATH_DATA_DIR=/data, RAKSHAPATH_ENV=staging, unique
RAKSHAPATH_JWT_SECRET, exact RAKSHAPATH_CORS_ORIGINS, approved provider
settings and /ops/status. Block all real-world side effects.
Vercel uses frontend root, Vite, dist, frontend/vercel.json, a stable
staging hostname, VITE_APP_ENV=staging, VITE_ENABLE_DEMO_FALLBACKS=false
and VITE_API_BASE_URL set to the Railway HTTPS origin. No VITE secrets.
Confirm staging-only storage, domains and integrations. Document any
settings that require first deployment. Inspect GitHub workflows and
automatic deploy hooks for production risks. Prepare a sanitized target
list, immutable proposed SHA, publication method and rollback plan.
Stop before publishing or deploying.
```

## Prompt 4 — Publish and deploy the approved revision

```text
Read the handoff and setup evidence. Execute Prompt 4 only. Require explicit
owner approval for publication to the named remote and branch and separate
approval for deployment of the exact full SHA to both named staging targets.
If either is missing leave that action pending. Recheck automatic triggers,
target identities, secrets isolation and source contents. Stop if any
production impact is possible. Never push main or merge. Publish only the
approved revision using the approved method. No force push.

Deploy the approved backend and frontend to isolated staging only.
Verify the actual build logs, /ops/status SHA, Vercel revision, exact
CORS origin, HTTPS and WSS destinations, volume mount and replica count.
Ensure no demo or production endpoints are used. Record sanitized URLs,
deployment identities, revision and rollback target. Keep staging restricted
if identity or isolation cannot be proved. Do not begin Phase 2.
```

## Prompt 5 — Run hosted acceptance and issue the verdict

```text
Read the handoff, deployment evidence and STAGING_ACCEPTANCE_CHECKLIST.md.
Execute Prompt 5 only on confirmed staging targets with owner approval for
test accounts, provider calls, restart, redeploy and rollback testing.
Inspect scripts/staging_smoke.py first. Replace placeholders with verified
values and run python scripts/staging_smoke.py BACKEND_HTTPS FRONTEND_HTTPS FULL_SHA.

Complete every checklist item. Test unrelated-origin denial and repeat the
role, facility, region, expiry, provenance and real routing checks in the
hosted browser. Use disposable synthetic fixtures per the guide. Verify
two authorized same-identity WSS sessions and an excluded third account,
restart and repeat. Verify stale snapshots and explicit refresh. Create
a synthetic share, redeploy on the same volume, confirm 200, revoke and
confirm 410. Test rollback with an approved known-good staging revision
and volume backup. If none exists, document the gap and follow the guide.
Confirm the final running revision and rerun smoke after rollback testing.

Disable fixtures, remove test access, rotate the staging JWT secret per
the guide, restart and check old sessions fail. Verify final service health.
Commit PHASE_1D_FINAL_REPORT.md and an evidence-linked checklist locally.
Report remaining dashboard parity, warnings, any unverified sources,
failed gates and exact next actions. Any required gate missing or failed
means NO-GO. A staging GO requires evidence for all required gates and
does not authorize production release. Stop for owner review before Phase 2.
```
