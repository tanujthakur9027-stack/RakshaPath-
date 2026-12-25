# RakshaPath Project Progress Summary

| Phase | Branch | Status | Tests | Key Deliverables |
|---|---|---|---|---|
| **Phase 1** | `codex/phase1-stabilization` | Local GO / Live routing deferred | 177 pass | Auth, RBAC (22 roles), staging isolation, WSS, `/data` persistence, Railway+Vercel staging |
| **Phase 2** | `codex/phase2-live-integration` | Engineering GO / Live PARTIAL | 183 pass | Open-Meteo weather, NDMA SACHET CAP 1.2, segment-crossing route-risk, OSM Overpass facilities & transport, OSRM Docker config |
| **Phase 3** | `codex/phase3-operational-dashboards` | Engineering GO / Rollback PASS | 229 pass | SQLite incidents (7-step lifecycle, concurrency, search/filter), facility capacity, audit trail, `OpsWorkflowPanel`, cross-phase rollback |
| **Phase 4** | `codex/phase4-emergency-coordination` | Engineering GO / Hosted A–G PASS | **276 pass** | Consent SOS, atomic dispatch (`[200, 409]`), resources, GPS tracking w/ auto-cleanup, private messaging (`403` non-member), `CoordinationPanel` |

- **Current Staging:** `https://rakshapath-staging-frontend.vercel.app` ↔ `https://rakshapath-staging-backend-production.up.railway.app` (`dd7223c`)
- **Production:** Untouched (`main`, `raksha-path`, `rakshapath-api`).
- **Sole External Blocker:** Dedicated hosted OSRM routing provider selection (`INFRASTRUCTURE_DECISION_REPORT.md`).
