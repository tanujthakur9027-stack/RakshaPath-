# RakshaPath Phase 2 Progress Report (Prompt 1 of 2)

- **Date (UTC):** 2026-12-25T14:57:00Z
- **Branch:** `codex/phase2-live-integration` (branched from `codex/phase1-stabilization` `27e68f996040dae18e24d1895fdae6245c1780ce`)
- **Deployed Staging SHA:** `64ced323bda979e828cd351b8a02c08492889da8`
- **Production Safety:** `main`, `raksha-path`, and `rakshapath-api` untouched.

## 1. Implemented Functionality
- **Live Weather (`GET /live/weather`):** Keyless Open-Meteo integration (`temperature_2m`, `precipitation`, `wind_speed_10m`, `wind_direction_10m`, `visibility`, `weather_code`), 300s TTL cache, `8s`/`10s` timeout, `422` invalid coords, `503` on failure (never fabricates weather).
- **Live Official Hazards (`GET /live/hazards`):** Keyless official **NDMA SACHET CAP 1.2** integration (`rss_india.xml` → `FetchXMLFile`), `en-IN` preference, deduplication, expired-alert filtering, GeoJSON polygon conversion, 600s TTL cache, `503` on upstream failure.
- **Risk-Aware Route Comparison (`POST /live/route-risk`):** Integrates `road.road()` geometry with NDMA SACHET polygon intersection (ray-casting) and midpoint Open-Meteo weather; returns `fastest_index`, `lowest_known_risk_index`, `hazard_hits[]`, `risk_level` (`"elevated"` or `"unknown"` — **never `"safe"`**), `hazard_verified=false`, and honest `hazard_coverage` (`"official_cap_india_sampled"` or `"unavailable"`).
- **Self-Hosted OSRM Config (`infra/osrm/`):** Ready-to-run `docker-compose.osrm.yml` + `README.md` using `osrm/osrm-backend:v5.27.1` and Geofabrik `northern-zone-latest.osm.pbf` (recommended low-cost regional start) or `india-latest.osm.pbf`.
- **Frontend (`frontend/src/Portal.jsx`):** Added `LiveFeeds` card showing live Open-Meteo weather (age, source, observed timestamp) and active official NDMA SACHET CAP alerts with honest `Unavailable` fallback.

## 2. Live Providers & Verified Coverage
- **Open-Meteo (`api.open-meteo.com`):** Verified live `HTTP 200` (India coverage; Lucknow `26.8467, 80.9462`).
- **NDMA SACHET (`sachet.ndma.gov.in`):** Verified live `HTTP 200`, parsed **6** active official CAP 1.2 alerts (India-wide sampled feed).
- **Self-Hosted OSRM:** Docker/Geofabrik config ready; hosting deployment deferred pending owner VPS/hosting approval (hosted staging returns honest `503`).

## 3. Working Staging URLs
- **Frontend (Vercel):** `https://rakshapath-staging-frontend.vercel.app` (`dpl_EtqMrcjVHxFiLhuN26mkxakefsmV`, `READY`)
- **Backend (Railway):** `https://rakshapath-staging-backend-production.up.railway.app` (`bcfa6ae4-05c4-431c-82d6-68e168762cff`, `SUCCESS`, `/data` volume attached)

## 4. Test Results & Browser Evidence
- **Backend `pytest`:** **181 passed, 1 warning** (`33.84s`, +4 new tests in `backend/tests/test_phase2_live.py`).
- **Frontend lint & build:** Phase 1/2 files (`Portal.jsx`, `main.jsx`, `realtimeClient.js`): **0 warnings, 0 errors**; staging Vite build **PASS** (`954ms`).
- **Local browser (`scripts/phase1c.py`):** **PASS** (observed real `GET /live/hazards 200`, `GET /live/weather 200`, reconnect delivery, share `200`/`410`).
- **Hosted staging (`scripts/staging_smoke.py`):** **PASS** (`64ced323bda979e828cd351b8a02c08492889da8`).
- **Hosted anonymous auth guards:** `/live/weather`, `/live/hazards`, `/live/route-risk` all returned **`401`**.
- **Hosted desktop (`1280×800`) & mobile (`390×844`) Chrome:** **PASS** (no horizontal overflow, `0` page errors).

## 5. Infrastructure Requirements & Estimated Costs
- **Regional Self-Hosted OSRM (`northern-zone-latest.osm.pbf`):** 4–8 GB RAM preprocess, 2–4 GB runtime RAM, 5–10 GB disk (~**\$6–\$12/mo** VPS, or dedicated Railway Hobby+ service).
- **Full India Self-Hosted OSRM (`india-latest.osm.pbf`):** 16–32 GB RAM preprocess, 8–12 GB runtime RAM, 15–20 GB disk.

## 6. Remaining External Blockers & Work for Prompt 2
1. Provision owner-approved hosting for self-hosted `osrm/osrm-backend` (HTTPS proxy + Bearer token) and set `RAKSHAPATH_OSRM_URL`, `RAKSHAPATH_OSRM_BEARER`, and `RAKSHAPATH_OSRM_PROBE` on `rakshapath-staging-backend`.
2. Execute controlled staging rollback test (previous Railway deployment `3c026f6d-01ed-4dad-baff-1ecd83e3a357` available).
3. Wire `POST /live/route-risk` comparison badges & hazard polygon overlays onto `MapView` once live hosted OSRM is online, and complete remaining Prompt 2 live feed/dashboard/acceptance work.
