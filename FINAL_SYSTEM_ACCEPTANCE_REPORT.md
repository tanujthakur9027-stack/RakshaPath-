# RakshaPath — Final System Acceptance Report (Phases 1–7)

| Flow / Gate | Local Verification | Hosted Verification | Classification |
|---|---|---|---|
| **FLOW A** — Citizen emergency lifecycle (report → verify → assign → ack → progress → resolve → close → history) | **PASS** (`test_phase7_full_e2e_workflow_including_ambulance_crew_resolve`) | **UNTESTED** (credentials unavailable) | Locally verified |
| **FLOW B** — SOS (consent → dedup → ack → cancel → invalid transition) | **PASS** (`test_phase4_coord.py` in 291-test suite) | **UNTESTED** (prior P4 hosted pass; not re-run in P7) | Locally verified |
| **FLOW C** — Resource dispatch (create w/ lat/lon → recommend → atomic `[200, 409]` → assign) | **PASS** (`test_phase4_coord.py` + `test_phase7_integration.py`) | **UNTESTED** (credentials unavailable) | Locally verified |
| **FLOW D** — Hospital & shelter capacity (+ optional `lat`/`lon`, `422` validation, history) | **PASS** (`test_phase3_ops.py` + `test_phase7_integration.py`) | **UNTESTED** (credentials unavailable) | Locally verified |
| **FLOW E** — Tracking & communication (GPS consent → stale → private messaging → auto-delete) | **PASS** (`test_phase4_coord.py` in 291-test suite) | **UNTESTED** (credentials unavailable) | Locally verified |
| **FLOW F** — Intelligence (risk, IST analytics, recommendations, map layers, notifications, CSV/PDF) | **PASS** (`test_phase5_intel.py` in 291-test suite) | **UNTESTED** (credentials unavailable) | Locally verified |
| **FLOW G** — Live data providers (Open-Meteo, NDMA SACHET CAP, OSM Overpass) | **PASS** (`test_phase2_live.py` in 291-test suite) | **PARTIAL** (`/ops/status` honest adapter status) | Locally verified / Hosted partial |
| **FLOW H** — Realtime WebSocket sync, scoping & isolation | **PASS** (`test_phase1_isolation.py` + P3/P4 suites) | **UNTESTED** (prior P1 5-socket pass) | Locally verified |
| **FLOW I** — SQLite persistence, WAL mode & share revocation | **PASS** (`test_phase6_hardening.py` + P1/P3 suites) | **PASS** (prior P1 redeploy + P6 `/readyz` `db: ok`) | Locally & hosted verified |
| Dedicated hosted OSRM road routing & ETA | HTTP `503`, `road_eta_available: false` | HTTP `503` live | **Externally blocked** |
| Government CAD / HMIS / 112 / 108 / IMD / CWC / GTFS-RT | `not_configured` adapters | `demonstration_adapter` / `not_polled` | **Externally blocked** |
| External SMS / Email / WhatsApp / Push broadcasts | Disabled by design | Disabled | **Externally blocked / Not authorized** |
