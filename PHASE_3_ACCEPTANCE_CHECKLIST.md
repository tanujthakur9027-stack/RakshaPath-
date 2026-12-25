# RakshaPath Phase 3 Acceptance Checklist

- [x] Branch `codex/phase3-operational-dashboards` created from `c0d9c196317f27d66d86bdaae1834821d26e076a`
- [x] SQLite-persisted incident lifecycle (report, dedup, verify, assign, acknowledge, progress, resolve, close, optimistic concurrency, search/filter, history)
- [x] SQLite-persisted facility/resource capacity management with validation (`available <= total`, `occupied <= capacity`)
- [x] Scoped audit log (`GET /ops/audit`) and isolated WebSocket broadcasts (`staging.broadcast_scoped`)
- [x] All 22 roles × 2 orgs authorization verified (`backend/tests/test_phase3_ops.py`)
- [x] `OpsWorkflowPanel.jsx` integrated into `Portal.jsx` with `0 warnings, 0 errors` in `oxlint`
- [x] Full local regression suite passed (`229 passed, 1 warning`) + staging Vite build (`955ms`)
- [x] Deployed `codex/phase3-operational-dashboards` (`4b813eb`) to isolated Railway + Vercel staging
- [x] Hosted FLOW A–E acceptance passed (`ops.incident`/`ops.facility`, WSS isolation, share persistence `200`/`410`, 5-viewport Chrome)
- [x] Temporary fixtures cleared and staging JWT secret rotated cleanly
- [x] Controlled cross-phase staging rollback & restore verified (`4b813eb` → `6e5cb81` → `4b813eb`, share `200` → `DELETE 200` → `410`)
- [ ] Outstanding external gate: dedicated hosted OSRM routing endpoint (`INFRASTRUCTURE_DECISION_REPORT.md`)
