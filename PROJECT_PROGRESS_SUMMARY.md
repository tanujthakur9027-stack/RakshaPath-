# RakshaPath Project Progress Summary

| Phase | Branch | Status | Tests | Key Deliverables |
|---|---|---|---|---|
| **Phase 1** | `codex/phase1-stabilization` | Local GO / Live routing deferred | 177 pass | Auth, RBAC (22 roles), staging isolation, WSS, `/data` persistence, Railway+Vercel staging |
| **Phase 2** | `codex/phase2-live-integration` | Engineering GO / Live PARTIAL | 183 pass | Open-Meteo weather, NDMA SACHET CAP 1.2, segment-crossing route-risk, OSM Overpass facilities & transport, OSRM Docker config |
| **Phase 3** | `codex/phase3-operational-dashboards` | Engineering GO / Rollback PASS | 229 pass | SQLite incidents (7-step lifecycle, concurrency, search/filter), facility capacity, audit trail, `OpsWorkflowPanel`, cross-phase rollback |
| **Phase 4** | `codex/phase4-emergency-coordination` | Engineering GO / Hosted A–G PASS | 276 pass | Consent SOS, atomic dispatch (`[200, 409]`), resources, GPS tracking w/ auto-cleanup, private messaging (`403` non-member), `CoordinationPanel` |
| **Phase 5** | `codex/phase5-intelligence-analytics` | Engineering GO / Hosted Smoke PASS | 286 pass | Explainable risk, IST analytics, decision support (`road_eta_available: false`), privacy map layers, persistent notifications w/ prefs, 7 PDF/CSV exports, `IntelligencePanel` |
| **Phase 6** | `codex/phase6-production-readiness` | Prompt 1 GO / Prompt 2 pending | **288 pass** | Code splitting (`-82.7%` entry JS), UI/UX header & section nav, security headers, `/healthz` & `/readyz`, SQLite WAL, backup/recovery & production checklist |

- **Current Staging:** `https://rakshapath-staging-frontend.vercel.app` (`dpl_BjE3LzE36pHRtn8p84Rx6kM1vVZf`) ↔ `https://rakshapath-staging-backend-production.up.railway.app` (`5859ada8-bb9f-4b6d-94a0-4211bcaa15e7`, `aa0eb2d`)
- **Production:** Untouched (`main`, `raksha-path`, `rakshapath-api`).
- **Sole External Blocker:** Dedicated hosted OSRM routing provider selection (`INFRASTRUCTURE_DECISION_REPORT.md`).
