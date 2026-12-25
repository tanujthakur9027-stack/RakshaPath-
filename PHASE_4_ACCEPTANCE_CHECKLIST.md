# RakshaPath Phase 4 Acceptance Checklist

- [x] Branch `codex/phase4-emergency-coordination` created from `3e7c26537762623a80739e8c4614b6a1a7e5629d`
- [x] Emergency SOS (consent, dedup, linked incident, ack/cancel, honest no-external-dispatch disclaimer)
- [x] Human-supervised dispatch recommendation (straight-line distance, transparent reasons) & atomic confirm (`409` conflict)
- [x] Resource management (create, status transition, release, maintenance, `unknown` default)
- [x] Consent-based responder GPS tracking (stale indicator `120s`, immediate deletion on withdrawal)
- [x] Incident-specific scoped communication & `coord.*` WebSocket broadcasts
- [x] `CoordinationPanel.jsx` integrated into `Portal.jsx` with `0 warnings, 0 errors` in `oxlint`
- [x] All 22 roles × 2 orgs authorization tests added (`backend/tests/test_phase4_coord.py`)
- [ ] Phase 4 Prompt 2: deploy `codex/phase4-emergency-coordination` to isolated staging & run hosted multi-browser verification
- [ ] Outstanding external gate: hosted OSRM routing endpoint (`INFRASTRUCTURE_DECISION_REPORT.md`)
