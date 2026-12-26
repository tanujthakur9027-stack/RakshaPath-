# RakshaPath — Phase 7 Acceptance Checklist (Prompt 1 of 2)

| Gate | Requirement | Status | Evidence |
|---|---|---|---|
| P7-01 | Restore Phase 1–6 context & create `codex/phase7-final-integration` | PASS | Branched from `77ca750` (includes deployed `d0a6199`) |
| P7-02 | Audit & fix broken/incomplete workflows across 22 roles | PASS | `lon` resource input, `ambulance_crew` resolve, optional facility coords, shelter/desc inputs, incident handoff, map layers, feed refresh |
| P7-03 | End-to-end workflow verified (report → close → analytics → audit) | PASS | `test_phase7_full_e2e_workflow_including_ambulance_crew_resolve` |
| P7-04 | Optional facility `lat`/`lon` stored honestly & validated | PASS | `test_phase7_facility_optional_coordinates_and_validation` |
| P7-05 | 22 roles × 2 orgs (`alpha`/`beta`) verified | PASS | `test_phase7_all_22_roles_across_both_orgs` (44/44) |
| P7-06 | Full repo-root backend `pytest` suite | PASS | **291 passed, 0 failed, 1 warning** (`47.80s`) |
| P7-07 | Modified Phase 7 frontend `oxlint` | PASS | **0 warnings, 0 errors** (4 files) |
| P7-08 | Full repo `oxlint` (incl. legacy `App.jsx`) | PASS (Warnings) | **151 warnings, 0 errors** (56 files) |
| P7-09 | Staging-format frontend build | PASS | `vite build` exit `0` (`925ms`), entry JS `242.97 kB` |
| P7-10 | Responsive Chromium check (`360, 390, 768, 1280, 1440px`) | PASS | `RESPONSIVE_5_VIEWPORT_PASS` (`overflow=0`, `0` page errors) |
| P7-11 | Phase 7 docs created & branch pushed (no deploy) | IN PROGRESS | Final commit & push next |
| P7-12 | Hosted staging deployment & live smoke (Prompt 2) | PENDING | Reserved for Phase 7 Prompt 2 |
| P7-13 | Dedicated hosted OSRM routing | BLOCKED (External) | Owner infrastructure/cost approval required |
| P7-14 | Hosted authenticated live-credential FLOW A–G | UNTESTED | Requires owner-supplied staging fixture credentials |
