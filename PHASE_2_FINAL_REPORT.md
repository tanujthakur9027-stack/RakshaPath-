# RakshaPath Phase 2 Final Report

- **Date (UTC):** 2026-12-25T15:04:00Z
- **Branch:** `codex/phase2-live-integration`
- **Deployed Staging SHA (Both Services):** `6e5cb8113c8703101ee46a57654f5901336db72a`
- **Production Safety:** `main`, `raksha-path`, and `rakshapath-api` were **NOT** modified.

## Separate Verdicts

| Scope | Verdict |
|---|---|
| **Phase 2 engineering** | **GO** |
| **Live data integration** | **PARTIAL** *(Open-Meteo weather, NDMA SACHET CAP 1.2 alerts, and OSM Overpass facilities/transport are **LIVE**; self-hosted OSRM routing & live GTFS-RT/shelter-occupancy feeds remain pending owner infra)* |
| **Hosted staging acceptance** | **NO-GO** *(pending hosted self-hosted OSRM deployment & live routing check + controlled rollback execution)* |
| **Production release** | **NOT AUTHORIZED** |
| **Phase 3 readiness** | **BLOCKED** *(pending self-hosted OSRM + rollback test)* |

## 1. Live Staging URLs & Deployment Identities
- **Frontend (Vercel):** `https://rakshapath-staging-frontend.vercel.app` (`prj_zIrFeP8EHvfkzfOVjl9W2Ht4NkFZ`, `dpl_G21QkLMezb5E6Z92o2U5UXg3U8pa`, `READY`, `VITE_APP_ENV=staging`, `VITE_ENABLE_DEMO_FALLBACKS=false`)
- **Backend (Railway):** `https://rakshapath-staging-backend-production.up.railway.app` (service `rakshapath-staging-backend` / `a43840b4-2078-42a1-b551-e616a5d60f3e`, deployment `64f43cff-6268-45a1-bdbd-19e5225f8a6c`, `SUCCESS`, persistent `/data` volume `6f6e080d-0851-4f45-97a5-18027508a745`, 1 worker, 1 replica)

## 2. Implemented & Verified Live Features
- **Live Weather (`GET /live/weather`):** Open-Meteo keyless API, India coverage, 300s TTL cache, `8s`/`10s` timeout, `422` invalid coords, `503` on failure. Verified live `HTTP 200`.
- **Official Disaster Alerts (`GET /live/hazards`):** NDMA SACHET CAP 1.2 XML (`en-IN` preference), deduplication, expired & `Cancel`/`Test`/`Draft` filtering, GeoJSON polygons, 600s TTL cache, `503` on failure. Verified live `HTTP 200` (6 active alerts).
- **Risk-Aware Route Comparison (`POST /live/route-risk`):** Ray-casting + segment-edge intersection detection (catches routes crossing through polygons), `fastest_index` vs `lowest_known_risk_index`, **never** labels a route `"safe"`, **never** ranks `"unavailable"` coverage as lower risk (`lowest_known_risk_index: null`), midpoint weather note, `hazard_verified=false`.
- **Emergency Facilities (`GET /live/facilities`):** OpenStreetMap Overpass API (`hospital`, `clinic`, `police`, `fire_station`, `shelter`), deduplicated, Haversine distance sorted, 1800s cache, explicit `availability: "unknown"` (never invents bed counts/capacity). Verified live `HTTP 200` (**24** mapped facilities in central Lucknow).
- **Transport Infrastructure (`GET /live/transport`):** OpenStreetMap Overpass API (`bus_stop`, `bus_station`, `railway_station`), 1800s cache, explicit `data_class: "static_infrastructure"` & `live_tracking: false` (never invents live arrivals/tracking). Verified live `HTTP 200` (**14** stops in central Lucknow).
- **Provider Health (`GET /live/health`):** Reports configured status & cache ages for `open_meteo`, `ndma_sachet`, `openstreetmap_overpass`, and `osrm_routing`.
- **Self-Hosted OSRM Config (`infra/osrm/`):** Ready-to-run `docker-compose.osrm.yml` + `README.md` (`osrm/osrm-backend:v5.27.1` + Geofabrik `northern-zone-latest.osm.pbf` / `india-latest.osm.pbf`).
- **Frontend (`frontend/src/Portal.jsx`):** Added `LiveFeeds` cards for Open-Meteo weather, NDMA SACHET alerts, filterable OSM emergency facilities (`Availability unknown`), and OSM transport infrastructure (`Static only — no live tracking`). Demo fallbacks stay disabled.

## 3. Automated & Hosted Test Results
- **Backend `pytest`:** **183 passed, 1 warning, 0 failed** (`38.07s`, includes `test_phase2_live.py` covering segment-crossing, cancelled alerts, unknown coverage, facilities dedup/sort, transport static labels, health, and auth `401`).
- **Frontend `oxlint` (Phase 1/2 files):** **0 warnings, 0 errors**.
- **Staging Vite build:** **PASS** (`927ms`).
- **Local browser (`scripts/phase1c.py`):** **PASS** (live weather `200`, live NDMA hazards `200`, reconnect delivery, share `200`/`410`).
- **Hosted `scripts/staging_smoke.py`:** **PASS** (`6e5cb8113c8703101ee46a57654f5901336db72a`).
- **Hosted anonymous auth guards:** All 6 `/live/*` endpoints returned **`401`**.
- **Hosted responsive Chrome:** Desktop (`1280×800`) and mobile (`390×844`) **PASS** (`0` overflow, `0` page errors).
- **Rollback status:** Previous Railway deployment `bcfa6ae4-05c4-431c-82d6-68e168762cff` (and Phase 1 `3c026f6d-01ed-4dad-baff-1ecd83e3a357`) available; controlled rollback execution remains pending.

## 4. Remaining Owner Actions & Estimated Costs
1. Provision hosting for self-hosted `osrm/osrm-backend` (regional `northern-zone-latest.osm.pbf`: 4–8 GB RAM preprocess / 2–4 GB runtime, ~**\$6–\$12/mo** VPS) behind HTTPS and configure `RAKSHAPATH_OSRM_URL`, `RAKSHAPATH_OSRM_BEARER`, and `RAKSHAPATH_OSRM_PROBE` on `rakshapath-staging-backend`.
2. Execute one controlled rollback verification on Railway staging and confirm `staging_smoke.py` + live routing pass.
