# RakshaPath Phase 1D Routing Verification Report

- **Date (UTC):** 2026-12-25T13:52:00Z
- **Branch:** `codex/phase1-stabilization`
- **Baseline:** `816992828f1c8eda26570f2cfceed273009e4275` (Prompt 1 verified commit)
- **Environment:** Local Windows 11, Python 3.11.9 (`PYTHONPATH=backend`), Vite staging build (`VITE_APP_ENV=staging`, `VITE_ENABLE_DEMO_FALLBACKS=false`), Playwright Chrome
- **Live Routing Verdict:** **NO-GO (BLOCKED on missing owner-approved HTTPS OSRM configuration)**

---

## 1. Owner Approval & Missing Configuration

Per `ANTIGRAVITY_HANDOFF.md` Prompt 2, no public OSRM server may be selected by default and outbound provider calls require explicit owner authorization. The following required inputs are absent:

1. `RAKSHAPATH_OSRM_URL` — Owner-approved HTTPS OSRM base URL (non-HTTPS, credentials-in-URL, query/fragment rejected).
2. `RAKSHAPATH_OSRM_PROBE` — Public test journey JSON (`{"start":{"lat":<num>,"lon":<num>},"end":{"lat":<num>,"lon":<num>}}`) within provider coverage.
3. `RAKSHAPATH_OSRM_BEARER` (optional) — Bearer token configured privately in environment/secret store if required by the endpoint.
4. Explicit owner approval to execute outbound HTTPS network calls to that endpoint.

---

## 2. Controlled Local Verification Results (Fixtures Only — Not Real Provider Evidence)

| Check | Scope / Condition | Expected | Observed | Status |
|---|---|---|---|---|
| Anonymous denial (`GET /routing/health`, `POST /routing/road`) | Unauthenticated requests | HTTP 401 | HTTP 401 on both | **PASS** |
| Unconfigured 503 safeguards | Empty / `http://` `RAKSHAPATH_OSRM_URL`, missing `RAKSHAPATH_OSRM_PROBE` | HTTP 503 | HTTP 503 on both | **PASS** |
| Identical endpoints (`start == end`) | Valid user, identical lat/lon | HTTP 422 | HTTP 422 | **PASS** |
| Upstream timeout & HTTP 502 | `httpx.ReadTimeout` and upstream `502` | HTTP 503 | HTTP 503 | **PASS** |
| Malformed provider responses | `code != "Ok"`, empty `routes`, endpoint offset >500m, speed >100 m/s, distance/length mismatch (<0.75x or >1.25x) | HTTP 503 | HTTP 503 on all 5 cases | **PASS** |
| Alternative cap & safety label | 4-route mock response | Capped at 3 routes, `data_origin="road_provider"`, `hazard_verified=false` | 3 routes, `hazard_verified=false` | **PASS** |
| Chrome UI failure & selection | Isolated backend 503, malformed payload, single-route, 2-route alternative selection | `Road routing unavailable` + 0 `<canvas>` on error; `OSRM 1` single-route; `OSRM 2` `aria-pressed="true"` + `<canvas>`; `Hazard assessment unavailable. Road geometry only.` | All UI assertions passed, 0 page errors | **PASS** |
| Live-mode fail-closed guard | `py -3.11 scripts/phase1d_routing_verify.py --live` without env vars | Exit non-zero with exact missing inputs | Exited 2 (`BLOCKED: Missing owner-approved configuration: RAKSHAPATH_OSRM_URL, RAKSHAPATH_OSRM_PROBE`) | **PASS** |

---

## 3. Live Provider Verification (Real OSRM — Pending Owner Input)

| Check | Status | Blocker |
|---|---|---|
| `GET /routing/health` against real HTTPS OSRM | **BLOCKED** | Missing `RAKSHAPATH_OSRM_URL` and `RAKSHAPATH_OSRM_PROBE` |
| `POST /routing/road` without interception | **BLOCKED** | Missing `RAKSHAPATH_OSRM_URL` and outbound call approval |
| Endpoint, `[lon, lat]` order, road alignment, distance & duration vs independent reference | **UNTESTED** | Requires live provider response |
| Live UI single-route & alternative selection without interception | **UNTESTED** | Requires live provider response |

---

## 4. Test Suite & Validation Script

- `py -3.11 scripts/phase1d_routing_verify.py` (controlled local): **PASS** (`local_exit=True`)
- `py -3.11 scripts/phase1d_routing_verify.py --live` (unconfigured): **BLOCKED** (`live_exit=False`, exit 2)
- `py -3.11 -m pytest backend/tests tests -q --tb=short` (`PYTHONPATH=backend`): **177 passed, 1 warning** in 36.02s (includes 7 new tests in `backend/tests/test_phase1d_routing.py`)

---

## 5. Changed Files & Next Action

- `backend/tests/test_phase1d_routing.py`
- `scripts/phase1d_routing_verify.py`
- `PHASE_1D_ROUTING_REPORT.md`

**Next Action:** Once the owner supplies `RAKSHAPATH_OSRM_URL`, `RAKSHAPATH_OSRM_PROBE`, optional `RAKSHAPATH_OSRM_BEARER`, and outbound call approval, run:
```powershell
py -3.11 scripts/phase1d_routing_verify.py --live
```
and compare the printed live route metrics and map alignment against independent reference evidence before proceeding to **Prompt 3**.
