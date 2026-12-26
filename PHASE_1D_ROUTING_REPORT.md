# RakshaPath Phase 1D Routing Verification Report

- **Date (UTC):** 2026-12-25T14:15:00Z
- **Branch:** `codex/phase1-stabilization`
- **Baseline:** `688cdb8a1c1bcab3838d8787ac3806328ad7a748`
- **Environment:** Local Windows 11, Python 3.11.9 (`PYTHONPATH=backend`), Vite staging build (`VITE_APP_ENV=staging`, `VITE_ENABLE_DEMO_FALLBACKS=false`), Playwright Chrome
- **Local Live Routing Verdict:** **PASS** (limited non-commercial test against `https://router.project-osrm.org`, 3 requests total, >=2.5s spacing)
- **Hosted Staging Routing Verdict:** **NO-GO** (public demo server MUST NOT be configured for hosted staging; owner must provision/approve a dedicated staging provider)

---

## 1. Authorized Limited Live Routing Verification (Real Provider — No Interception)

Executed via `py -3.11 scripts/phase1d_routing_verify.py --live` with:
- `RAKSHAPATH_OSRM_URL=https://router.project-osrm.org`
- `RAKSHAPATH_OSRM_PROBE={"start":{"lat":26.8467,"lon":80.9462},"end":{"lat":26.8606,"lon":80.9165}}`
- `RAKSHAPATH_OSRM_BEARER` unset
- Total outbound HTTPS requests: **3** (max authorized: 10), spaced **>= 2.5 s** apart (max authorized: 1 req / 2 s).

| Check | Observed Result | Status |
|---|---|---|
| `GET /routing/health` (live HTTPS, unintercepted) | HTTP `200`, `{'provider': 'osrm', 'available': True, 'hazard_verified': False}` | **PASS** |
| `POST /routing/road` (live HTTPS, unintercepted) | HTTP `200`, `data_origin="road_provider"`, `hazard_verified=false`, `routes_returned=1` | **PASS** |
| Straight-line vs road distance | Straight-line `3327.2 m`, road distance `4985 m` (1.50x urban road ratio) | **PASS** |
| Travel duration & average speed | `duration_s=328.9 s` (~5.5 min), average `54.6 km/h` (realistic free-flow arterial) | **PASS** |
| GeoJSON geometry & `[lon, lat]` ordering | `LineString`, `156` vertices; `first_coord=[80.946147, 26.846706]` (`5.3 m` from start), `last_coord=[80.916019, 26.86103]` (`67.5 m` from end) | **PASS** |
| Alternative routes | Provider returned `1` route for this Lucknow pair (alternative selection verified via controlled 2-route fixture) | **PASS (Single-route live)** |
| Playwright Chrome UI (live, unintercepted) | `OSRM 1` button shown, `<canvas>` rendered, `Hazard assessment unavailable. Road geometry only.` visible, `0` page errors | **PASS** |

---

## 2. Controlled Failure & Security Safeguards (Fixtures Only)

| Check | Expected | Observed | Status |
|---|---|---|---|
| Anonymous `GET /routing/health` & `POST /routing/road` | HTTP 401 | HTTP 401 on both | **PASS** |
| Empty / non-HTTPS `RAKSHAPATH_OSRM_URL` or missing `RAKSHAPATH_OSRM_PROBE` | HTTP 503 | HTTP 503 | **PASS** |
| Identical endpoints (`start == end`) | HTTP 422 | HTTP 422 | **PASS** |
| Timeout (`httpx.ReadTimeout`) & upstream `502` | HTTP 503 | HTTP 503 | **PASS** |
| Malformed responses (`code != "Ok"`, empty `routes`, offset >500m, speed >100 m/s, length mismatch) | HTTP 503 | HTTP 503 on all 5 cases | **PASS** |
| Multi-route cap & `hazard_verified=false` | Capped at 3 routes, `hazard_verified=false` | 3 routes, `hazard_verified=false` | **PASS** |
| UI error/single/multi-route handling | `Road routing unavailable` + 0 `<canvas>` on error; `OSRM 2` `aria-pressed="true"` on 2-route | All UI assertions passed | **PASS** |

---

## 3. Verified Dedicated Staging Routing Provider Recommendation

| Provider | Exact HTTPS Base URL | Auth Method | India Coverage | OSRM Compatibility | Pricing / Limits | Recommendation |
|---|---|---|---|---|---|---|
| **SimpleRouting** (`https://simplerouting.io`) | `https://api.simplerouting.io/osrm` | `Authorization: Bearer YOUR_API_KEY` (exact match for `road.py`) | Global OSM incl. India | Drop-in `/route/v1/driving`, GeoJSON, alternatives | Free tier (no card) for small projects; flat **$15–$30/mo** paid (up to 50k req/day) | **Recommended for Staging** (zero `road.py` changes, zero Railway RAM overhead) |
| **Geofabrik Managed OSRM** (`https://www.geofabrik.de/en/services/routing.html`) | Dedicated server domain assigned on contract | Contract credential / endpoint token | Global/India OSM extracts | Standard OSRM v1 | EUR 40/mo (100k req), EUR 80/mo (1M req), EUR 160/mo (10M req), billed annually | **Alternative Managed SLA** for production |
| **Self-Hosted OSRM** (`osrm/osrm-backend` Docker + Geofabrik `.osm.pbf`) | Owner-hosted HTTPS proxy URL | Optional owner Bearer token | Full India (`india-latest.osm.pbf` ~2.5–3.5 GB) or regional sub-extract | Native OSRM v1 | Infra cost only (India preprocessing needs 16–32 GB RAM; regional far less); unlimited rate | **Recommended for Long-Term Production** (best location privacy, no per-call fees) |
| **Public Demo** (`router.project-osrm.org`) | `https://router.project-osrm.org` | None | Global OSM incl. India | Native OSRM v1 | ~1 req/s, **commercial/production prohibited**, no SLA | **Local non-commercial testing only — NEVER for hosted staging** |

### Configuration Steps for Owner-Approved Staging Provider
Set these privately in Railway Dashboard Variables (never commit to Git):
- `RAKSHAPATH_OSRM_URL=https://api.simplerouting.io/osrm` *(or approved self-hosted HTTPS URL)*
- `RAKSHAPATH_OSRM_BEARER=<owner-generated-api-key>`
- `RAKSHAPATH_OSRM_PROBE={"start":{"lat":26.8467,"lon":80.9462},"end":{"lat":26.8606,"lon":80.9165}}`

---

## 4. Remaining Limitations & Staging Requirements
- Live routing verified **only** for a single-route Lucknow pair locally against `router.project-osrm.org`; real multi-route alternatives and hosted Railway-to-provider routing remain **UNTESTED** until a dedicated staging provider is configured.
- `hazard_verified=false` remains mandatory; OSRM proves road geometry only, not flood/hazard safety.
