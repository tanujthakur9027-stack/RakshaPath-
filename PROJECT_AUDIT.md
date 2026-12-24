# RakshaPath — Complete Project Audit

**Audit Date:** 2026-12-24  
**Base Commit:** `49c6336` (`origin/main` / PR #1 `feature/rakshapath-controlled-improvements`)  
**Backup Branch:** `backup/pre-real-world-final`  
**Active Working Branch:** `feature/rakshapath-real-world-final`  
**Baseline Verification:**
- Backend `pytest` (Python 3.11, `PYTHONPATH=backend`): **66 passed, 1 warning**
- Frontend `vite build`: **Passed (2.59s)**

---

## 1. Architecture Summary

- **Frontend:** React 19 + Vite 8 + Tailwind CSS + MapLibre GL (`frontend/src/App.jsx`) with 2D SVG/Canvas fallback (`Fallback2DMap.jsx`), orange/white RakshaPath theme, 5-tab mobile bottom nav (`Home`, `Alerts`, `Report`, `Nearby`, `Profile`), and WebSocket + polling fallback (`realtimeClient.js`).
- **Backend:** FastAPI + Uvicorn + SQLite (`backend/raksh_path/db/database.py`, 15 tables) + NetworkX road graphs + LightGBM flood model + SimPy simulation engine + PyJWT RBAC.
- **Deployment Config:** Vercel (`vercel.json` -> `frontend/dist`) and Railway (`railway.json` -> `Dockerfile.backend`, healthcheck `/ops/status`).

---

## 2. Feature Classification Matrix

| Module / Feature | Classification | Notes & Evidence |
|---|---|---|
| Frontend Shell, Branding, Orange/White Theme | **WORKING** | Preserved in `App.jsx`, `Header.jsx`, `index.css`; builds cleanly. |
| Interactive MapLibre GL + 2D Fallback Map | **PARTIALLY WORKING** | `MapView.jsx` & `Fallback2DMap.jsx` work; missing 5-colour risk segment/zone overlays, compact legend, and rich hazard click details. |
| GPS Location (`watchPosition` / `getDevicePosition`) | **WORKING** | Real browser geolocation in `geolocation.js`; SOS & Report pin selection implemented. |
| OSRM Road Geometry Routing | **REAL DATA CONNECTED** | Uses `router.project-osrm.org` (or `VITE_OSRM_BASE_URL`) with local graph fallback. |
| Open-Meteo Weather & GloFAS Flood Adapters | **REAL DATA CONNECTED / FORECAST BASED** | `OpenMeteoWeatherAdapter` & `OpenMeteoFloodAdapter` make live HTTP calls; forecast vs observation distinction needs explicit UI/API enforcement. |
| IMD / CWC / NDMA Sachet / Sentinel-1 / Bhuvan / Google Flood Hub | **REQUIRES EXTERNAL ACCESS** | `ConfiguredOfficialAdapter` in `adapters.py` returns `not_configured` when env vars are absent. |
| INCOIS / BRO Mountain Passes / GTFS-RT | **NOT IMPLEMENTED** | No adapters or schemas exist yet; must be added as credential-aware inactive adapters. |
| Operating Mode Isolation (`simulation`/`live`/`hybrid`) | **PARTIALLY WORKING** | `OperatingModeManager` defaults to `hybrid`; lacks strict `production`/`development`/`testing`/`demonstration` separation. |
| Authentication & Role-Based Access Control | **PARTIALLY WORKING** | 5 roles exist (`citizen`, `field_crew`, `dispatcher`, `commander`, `admin`). `/auth/token` still allows uncredentialed role selection outside `live` mode. Missing Gov Transport, Company, Healthcare roles and org/jurisdiction isolation. |
| Contextual Travel Modes (7 modes) | **NOT IMPLEMENTED** | Currently only `disasterType` (`auto`, `flood`, etc.) and vehicle selector exist. |
| Alert Count Consistency (Header vs Alerts View) | **BROKEN / PARTIALLY WORKING** | `Header.jsx` uses `incidentsCount` while Alerts view uses `selectAlerts()`. Needs unified count. |
| Vehicle Clearance Labels | **PARTIALLY WORKING** | Some internal cm/m clearance values still leak into labels/summaries; must be hidden from citizen UI. |
| Hospital & Shelter Filtering & Contacts | **PARTIALLY WORKING** | `CitizenPortalView.jsx` filters by 35km/district, but `HomeInputView.jsx` & backend `/hospitals` need consistent distance sorting, radius filtering, and separation of reception vs 108/112 helplines. |
| Smart Citizen Hazard Reporting (4-step) | **WORKING** | 4-step workflow exists in `MyReportsView.jsx`; needs 10-stage verification lifecycle & fake-report checks. |
| Family Live Location Sharing | **PARTIALLY WORKING** | `/shares` & `FamilyShareViewer.jsx` exist; needs seamless continuity across internal navigation, safe arrival/overdue check-in, and confirmed revocation. |
| Voice Alerts (Hindi & English) | **WORKING** | `voiceAlerts.js` supports `hi-IN` & `en-IN` with deduplication and text fallback. |
| Offline & Low-Network PWA Support | **NOT IMPLEMENTED** | No Service Worker / offline shell / offline report queue with sync states yet. |
| LightGBM Flood Model (`flood_model.py`) | **SIMULATED** | Trained on 100% synthetic Prayagraj data (`generate_training_data`); must be marked advisory/experimental and audited in `AI_MODEL_VALIDATION.md`. |
| Mountain & Trekking Module | **NOT IMPLEMENTED** | Missing mountain regions, terrain/hairpin/width constraints, and trekking trail mode. |
| Coastal & Flood Evacuation Module | **NOT IMPLEMENTED** | Missing coastal regions, tide/cyclone/storm surge/tsunami advisories, and verified evacuation routes. |
| Government Transport & Public Bus Module | **NOT IMPLEMENTED** | Missing transport dashboard, bus-specific routing, disruption workflow, and passenger alerts. |
| Company Enterprise Module & B2B `/api/v1` API | **NOT IMPLEMENTED** | Missing org-isolated company dashboard, fleet/driver CRUD, delivery safety zones, delay evidence, and versioned `/api/v1/*` endpoints. |
| Hospital & Ambulance Provider Dashboards | **NOT IMPLEMENTED** | Missing hospital capacity dashboard, expiry, and 8-state ambulance dispatch coordination. |
