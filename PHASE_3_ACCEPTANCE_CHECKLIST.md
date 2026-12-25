# RakshaPath Phase 3 Acceptance Checklist

- [x] Branch `codex/phase3-operational-dashboards` created from `c0d9c196317f27d66d86bdaae1834821d26e076a`
- [x] SQLite-persisted incident lifecycle (report, dedup, verify, assign, acknowledge, resolve, close, history)
- [x] SQLite-persisted facility/resource capacity management with validation (`available <= total`, `occupied <= capacity`)
- [x] Scoped audit log (`GET /ops/audit`) and isolated WebSocket broadcasts (`staging.broadcast_scoped`)
- [x] All 22 roles × 2 orgs authorization verified (`backend/tests/test_phase3_ops.py`)
- [x] `OpsWorkflowPanel.jsx` integrated into `Portal.jsx` with `0 warnings, 0 errors` in `oxlint`
- [x] Full local regression suite passed (`pytest` + staging Vite build)
- [ ] Phase 3 Prompt 2: deploy `codex/phase3-operational-dashboards` to isolated staging, run hosted multi-browser ops sync & persistence-across-redeploy test
- [ ] Outstanding Phase 2 gate: self-hosted OSRM deployment & controlled staging rollback test (kept unchecked)
