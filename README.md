# 🛡️ RakshaPath 3.0 (रक्षापथ)
### Flood-Safe Emergency Routing, Field Crew Telemetry & Disaster Dispatch Platform

> **Phase 7 Status (`codex/phase7-final-integration`):** Local release candidate `a53b249` verified (**291 passed, 0 failed, 1 warning**, Phase 7 frontend `oxlint` `0 warnings / 0 errors`, staging build `242.97 kB` entry JS, 5-viewport Chromium `PASS`). Live isolated staging remains aligned at `d0a6199` ([frontend](https://rakshapath-staging-frontend.vercel.app) / [backend](https://rakshapath-staging-backend-production.up.railway.app)) pending Railway staging workspace access ([FINAL_STAGING_DEPLOYMENT_REPORT.md](FINAL_STAGING_DEPLOYMENT_REPORT.md)). Dedicated OSRM road routing, 112/108 CAD, HMIS, GTFS-RT, and external SMS/push remain disabled/honestly unavailable ([REMAINING_EXTERNAL_DEPENDENCIES.md](REMAINING_EXTERNAL_DEPENDENCIES.md)). See [PHASE_7_FINAL_REPORT.md](PHASE_7_FINAL_REPORT.md), [PROJECT_COMPLETION_SUMMARY.md](PROJECT_COMPLETION_SUMMARY.md), [PRODUCTION_DEPLOYMENT_RUNBOOK.md](PRODUCTION_DEPLOYMENT_RUNBOOK.md), and [REMAINING_OWNER_ACTIONS.md](REMAINING_OWNER_ACTIONS.md).

[![RakshaPath CI](https://github.com/tanujthakur9027-stack/RakshaPath-/actions/workflows/ci.yml/badge.svg)](https://github.com/tanujthakur9027-stack/RakshaPath-/actions/workflows/ci.yml)
[![Vercel Deployment](https://img.shields.io/badge/Vercel-Edge%20Ready-black.svg?logo=vercel)](https://vercel.com)
[![Python](https://img.shields.io/badge/Python-3.11-blue)](https://python.org)
[![FastAPI](https://img.shields.io/badge/FastAPI-3.0.0-cyan)](https://fastapi.tiangolo.com)
[![React](https://img.shields.io/badge/React-19-blue)](https://react.dev)
[![MapLibre](https://img.shields.io/badge/MapLibre%20GL-6.13-purple)](https://maplibre.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

> 🏆 **Evaluator Quick Links**:
> - 🌐 **Live Deployed App (Vercel)**: [https://raksha-path-zeta.vercel.app](https://raksha-path-zeta.vercel.app)
> - ⚡ **Live Backend API (Railway)**: [https://rakshapath-backend-production.up.railway.app](https://rakshapath-backend-production.up.railway.app)
> - 📄 [Hackathon Submission Dossier (Pitch & Q&A)](HACKATHON_SUBMISSION.md)
> - 🎬 [Live Presentation & Demo Script](DEMO_SCRIPT.md)
> - 💻 **Local Dev**: `http://localhost:5173` (Vite) + `http://localhost:8000` (FastAPI)

**Repository Topics**: `disaster-response` · `emergency-routing` · `flood-prediction` · `hungarian-algorithm` · `fastapi` · `react` · `maplibre-gl` · `simpy` · `lightgbm` · `rakshapath`

---

## 1. Problem Statement
Commercial navigation engines (Google Maps, Apple Maps) cannot predict whether a road is passable for emergency vehicles during severe floods. In monsoon inundations, ambulances drive blindly into submerged lowlands (suffering engine hydrolocking and fatal delays), and 108/112 dispatchers send critical patients to the nearest hospital without knowing if trauma or ICU beds are already full.

**RakshaPath** is an operational full-stack GIS, ML, and dispatch platform engineered to solve this crisis across India. Covering major disaster-vulnerable regions in `backend/config/regions.yaml` (*Prayagraj, Patna, Guwahati, Mumbai, Delhi, Lucknow, Varanasi, Dehradun, Agra*):
1. **Predicts Road Passability**: Hour-by-hour water depth and passability probabilities for 6 vehicle classes (including pedestrian and passenger car).
2. **Generates Dual Safe Corridors**: A safe **Primary route** and a geographically diverse **Backup route**, each scored for reliability ($R = \prod p_e$, assuming independent road segments).
3. **Understandable Turn-by-Turn Navigation**: Plain-language route explanations showing *why* routes were chosen (e.g., elevated bridge decks vs avoided submerged underpasses).
4. **Pan-India Flood Command Center**: Interactive national overview monitoring all configured regions in `regions.yaml` with instant city switching and live/demo status transparency.
5. **Hungarian Dispatch Optimizer**: Jointly matches emergency calls to vehicles with safe wading depth and hospitals with verified bed availability.
6. **Closed-Loop Crew Feedback**: Roadblock reporting from field crews triggering instant failover to backup corridors.
7. **SimPy Discrete-Event Simulation**: Synthetic 30-seed Monte Carlo benchmark showing **40.5% reduction in P90 tail response time** and **89.8% reduction in hospital capacity diversions**.

---

## 2. System Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend — React 19 + Vite + MapLibre GL (Vercel)"]
        UI["Role Views: Citizen Home · Safe Route · Fleet Terminal · Officer Command · National Basins · Ops & Sim Lab"]
        OFF["Offline Sync Queue (localStorage) & Device GPS / Geolocation"]
        WS_C["Realtime WebSocket Client + BroadcastChannel Fallback"]
        EMB["Embedded Fallback Engine + OSRM Road Geometry"]
        UI --> OFF
        UI --> WS_C
        UI --> EMB
    end

    subgraph API["Backend API — FastAPI + JWT RBAC (Render / Railway)"]
        REST["REST Endpoints (/api/route, /api/hazard/suggest, /incidents, /reports/field, /telemetry/gps, /ops/status)"]
        WS_S["WebSocket Manager (Dispatcher Presence & Live Broadcasts)"]
        MODE["Operating Mode Isolation (Simulation / Hybrid / Live)"]
        REST --> MODE
    end

    subgraph Core["Core Intelligence & Dispatch Engines"]
        RG["City Road Graphs (Prayagraj, Varanasi, Agra, Lucknow)"]
        FM["Flood Model (Runoff Physics + LightGBM)"]
        VP["Vehicle Wading Profiles (Walking, Car, Ambulance, Fire, Rescue, Boat)"]
        RT["Time-Dependent Routing (Primary & Diverse Backup)"]
        DP["Hungarian Dispatch Optimizer (linear_sum_assignment)"]
        CC["Collaborative Command Center (Incident Claiming & Locking)"]
        NM["National 8-Basin Monitor & Predictive Route Alerts"]
        RG --> RT
        FM --> RT
        VP --> RT
        RT --> DP
        DP --> CC
    end

    subgraph Data["Persistence & External Data Feeds"]
        DB["SQLite (Incidents, Field Reports, Telemetry, Audit Logs)"]
        METEO["Open-Meteo Weather & GloFAS River Discharge"]
        IOT["IoT Sensor Registry & Unconfigured Official Feeds (CWC / IMD / HMIS)"]
        SIM["SimPy Benchmark Results (backend/data/simulation_results.json)"]
    end

    UI -->|HTTPS / Bearer JWT| REST
    WS_C <-->|WSS /ws| WS_S
    REST --> Core
    Core --> DB
    REST --> METEO
    REST --> IOT
    REST --> SIM
```

### Core Components
| Module | Location | Purpose |
| :--- | :--- | :--- |
| **National Registry** | `backend/raksh_path/regions.py` | Pan-India registry (`regions.yaml`) with 9 regions: Prayagraj, Patna, Guwahati, Mumbai, Delhi, Lucknow, Varanasi, Dehradun, Agra. |
| **National Overview** | `frontend/src/components/NationalOverviewModal.jsx` | Pan-India overview modal displaying river basin warnings, flood severity, and active rescue alerts. |
| **Turn-by-Turn Navigation** | `frontend/src/components/TurnByTurnNavigation.jsx` | Plain-language step-by-step navigation explaining elevated bridge choices and avoided flood hazards. |
| **Interactive User Guide** | `frontend/src/components/GuideModal.jsx` | 4-step quick guide for 108/112 dispatchers and field crews to operate the platform. |
| **Road Graph** | `backend/raksh_path/core/road_graph.py` | GIS road network, bridge elevations, lowlands, and connectivity. |
| **Flood Model** | `backend/raksh_path/core/flood_model.py` | Rational runoff physics + Calibrated LightGBM classifier & regressor. |
| **Vehicle Profiles** | `backend/raksh_path/core/vehicle_profiles.py` | Soft-sigmoid passability curves, safe wading limits, weight/height constraints. |
| **Time Routing** | `backend/raksh_path/core/routing.py` | Time-dependent Dijkstra at arrival time $t_e$, penalty-diverse backup routes. |
| **Joint Dispatch** | `backend/raksh_path/core/dispatch.py` | Hungarian algorithm (`linear_sum_assignment`) with candidate pruning and bed checks. |
| **Scenario Updater** | `backend/raksh_path/core/updater.py` | Hourly flood evolution, crew roadblock ingestion, automated backup switch. |
| **SimPy Simulation** | `backend/raksh_path/simulation/sim_engine.py` | 24h Poisson incident stream comparing Baseline naive vs. RakshaPath. |
| **FastAPI REST API** | `backend/raksh_path/api/app.py` | REST & WebSocket endpoints for GIS layers, national overview, dispatch, mode preflight, and alerts. |
| **Interactive UI** | `frontend/src/` | React 19 + MapLibre GL map, 5 role views (`HomeInputView`, `FleetTerminalView`, `TacticalDrawer`, `NationalDashboardView`, `OpsStatusView`, `EngineeringLabView`), and single-source-of-truth helpers (`reportUtils.js`). |

### Five Role Views & Safety-First Honesty Guarantees
- **Citizen Evacuee**: Auto-detected emergency priority (`autoDetectPriority`), empty-by-default destination, 50 km out-of-coverage guard (`Reference route` dashed legend, hidden ETA when unverified), Agra/regional hospitals & shelters, and SOS reporting.
- **Field Crew**: Multi-vehicle selector (`Ambulance`, `Fire Tender`, `Rescue Truck`, `Boat`, `Car`), live/manual GPS state machine, depth/severity hazard reporting (no empty templates), and closed-loop roadblock alerts.
- **EMS Dispatcher**: Claim-lock / release / resolve workflow, Hungarian dispatch queue, `What-if (simulation only)` vs live telemetry separation, and per-unit ETA via `getDisplayEta()`.
- **NDRF Tactical Lead (Commander)**: Pan-India 8-basin National Grid (`Baseline risk (no live feed)` / `No data` honesty), IST timestamps (`Daily value` for GloFAS), and `"ENABLE LIVE"` preflight confirmation for LIVE mode.
- **System Administrator**: External adapter health (`NOT_CONFIGURED` vs `LIVE`), regional IoT sensor counts, `JSN-SR04T ±1 cm` / `CN3791` / `IN865` Engineering & IoT Lab, and role-authenticated audit trail.

---

## 3. Quickstart & Installation

### Option A: Local Run (Recommended for Dev)

#### 1. Backend Setup (Python 3.11)
```bash
# From workspace root
py -3.11 -m venv .venv
# Activate virtual environment (Windows PowerShell: .venv\Scripts\Activate.ps1)
pip install -e backend

# Initialize database, road network, train ML model, and run simulation
py -3.11 backend/seed.py

# Run test suite to verify all 22 tests pass
py -3.11 -m pytest

# Start FastAPI backend server
py -3.11 -m uvicorn raksh_path.api.app:app --port 8000
```
Backend will be live at `http://localhost:8000` (Swagger docs at `http://localhost:8000/docs`).

#### 2. Frontend Setup (Node.js 18+)
```bash
cd frontend
npm install
npm run dev
```
Frontend will be live at `http://localhost:5173`.

---

### Option B: Docker Compose (One-Click)
```bash
docker-compose up --build
```
- Frontend UI: `http://localhost:5173`
- Backend API: `http://localhost:8000`

---

## 4. Vehicle Class Profiles (`backend/config/vehicle_profiles.yaml`)

| Vehicle Type | Safe Wading ($P \approx 0.95$) | Critical Limit | Speed (Dry) | Role in Flood Operations |
| :--- | :--- | :--- | :--- | :--- |
| **Pedestrian (Walking)** | **12 cm** | 20 cm | 4.8 km/h | Pedestrian evacuation & walkway access |
| **Passenger Car** | **15 cm** | 22 cm | 40 km/h | Civilian transport (low air-intake limit) |
| **Standard Ambulance** | **30 cm** | 45 cm | 45 km/h | Urban corridors, dry highways, rapid medical transfer |
| **Fire Tender** | **50 cm** | 70 cm | 38 km/h | Structural collapse, heavy pumping, moderate standing water |
| **High-Clearance Rescue Truck** | **60 cm** | 85 cm | 35 km/h | Inundated lowland approach, trapped victim evacuation |
| **Inflatable Boat Carrier Truck** | **60 cm (70+ cm boat)** | 120 cm | 32 km/h | Deep riverbank ghats, fully submerged streets |

Passability is evaluated using a shifted soft-sigmoid curve calibrated so $P \approx 0.95$ at $d = d_{\text{safe}}$:
$$P(\text{pass}) = \frac{1}{1 + e^{k(d - d_{\text{safe}}) - \ln 19}}$$
Where $d$ is water depth (meters), $d_{\text{safe}}$ is safe wading clearance (meters), and $k$ controls steepness. Route reliability $R = \prod p_e$ assumes independent road segments.

---

## 5. Discrete-Event Simulation Results (SimPy — Synthetic 30-Seed Benchmark)

Simulating a 24-hour synthetic monsoon surge event (`heavy_monsoon`, 25 Poisson-distributed incidents per seed across 30 random seeds in Prayagraj, mean ± 95% confidence interval):

| Metric | Baseline (Naive Dispatch) | RakshaPath (Predictive) | Impact |
| :--- | :--- | :--- | :--- |
| **P90 Response Time (Tail 10%)** | 26.18 ± 1.62 min | **15.57 ± 0.76 min** | **40.5% Faster Tail Response** |
| **Mean Response Time** | 11.41 ± 0.77 min | **9.89 ± 0.40 min** | Note: on individual low-flood seeds, safety detours can slightly increase mean response time (safety vs distance trade-off) |
| **Hospital Capacity Diversions** | 5.90 ± 0.75 diversions | **0.60 ± 0.29 diversions** | **89.8% Reduction in Diversions** |

*Note: All simulation inputs and hydrological profiles are synthetic.*

---

## 6. Deployed Demo vs. Full Stack

- **Vercel Edge Demo**: Runs the React frontend with the **Embedded Standalone Engine** (and OSRM public road geometry when reachable). Routes are labeled as estimated/unverified when the FastAPI backend is absent, and all hospital/shelter capacities are marked `DEMO / SEED DATA`.
- **Full Stack (Docker / FastAPI)**: Runs the Python FastAPI backend (`backend/raksh_path/api/app.py`) with regional road graphs (`backend/data/*_road_graph.json`), LightGBM flood depth predictions, Hungarian dispatch, and role-authenticated telemetry endpoints.

---

## 6. Project Structure

```
Raksha Path/
├── backend/
│   ├── config/
│   │   ├── regions.yaml              # National region profiles (Prayagraj, Patna, Guwahati, Mumbai)
│   │   ├── vehicle_profiles.yaml     # Wading depths, speeds, weight constraints
│   │   ├── routing_weights.yaml      # Severity λ, diversity penalties, alert thresholds
│   │   └── scenarios.yaml            # Rain mm/h and river surge profiles (Light, Heavy, Extreme)
│   ├── data/                         # Cached graphs, trained LightGBM weights, simulation logs
│   ├── raksh_path/
│   │   ├── api/app.py                # FastAPI REST router and handlers
│   │   ├── core/
│   │   │   ├── road_graph.py         # GIS graph, bridges, lowlands, node elevations
│   │   │   ├── flood_model.py        # LightGBM depth & passability prediction model
│   │   │   ├── vehicle_profiles.py   # Sigmoid curves and fleet initialization
│   │   │   ├── routing.py            # Time-dependent Dijkstra & diverse backup router
│   │   │   ├── dispatch.py           # Multi-criteria Hungarian dispatch optimizer
│   │   │   ├── updater.py            # Scenario advancement & crew roadblock feedback
│   │   │   └── region_manager.py     # Pan-India region registry & bounding box loader
│   │   ├── db/                       # SQLite schema and session handlers
│   │   └── simulation/sim_engine.py  # SimPy discrete-event benchmark engine
│   ├── seed.py                       # Single-command setup script
│   └── pyproject.toml                # Backend package metadata & dependencies
├── frontend/
│   ├── src/
│   │   ├── api/
│   │   │   ├── client.js             # REST API wrapper & embedded fallback
│   │   │   └── reportUtils.js        # Single sources of truth (ETA, route state, legend, alerts, IST time, auto-priority)
│   │   ├── components/
│   │   │   ├── Header.jsx            # Mode | Data header, role pill, language switcher, SOS
│   │   │   ├── AuthPage.jsx          # 5-role JWT sign-in & registration
│   │   │   ├── HomeInputView.jsx     # Citizen/operator route planner with Auto-detect priority
│   │   │   ├── MapView.jsx           # MapLibre GL map with OSRM & hazard overlays
│   │   │   ├── RouteOutputView.jsx   # Dual corridors, turn-by-turn steps, regional hospitals
│   │   │   ├── FleetTerminalView.jsx # Mobile in-cab crew terminal & hazard reporting
│   │   │   ├── TacticalDrawer.jsx    # Dispatcher command, corridor, comparison & fleet tabs
│   │   │   ├── OpsStatusView.jsx     # LIVE preflight, adapters, IoT sensors & audit trail
│   │   │   ├── NationalDashboardView.jsx # Pan-India 8-basin drilldown
│   │   │   ├── EngineeringLabView.jsx # Vehicle wading physics & IoT hardware BOM
│   │   │   └── SimulationView.jsx    # SimPy comparison dashboard & charts
│   │   ├── App.jsx                   # Main orchestration & unauthenticated route guard
│   │   └── index.css                 # Tailwind CSS & custom glassmorphism styles
│   ├── tests/verify_report_utils.mjs # Frontend single-source-of-truth unit tests
│   ├── nginx.conf                    # Production container web server config
│   └── package.json                  # Frontend dependencies
├── tests/                            # 52 comprehensive pytest unit and integration tests
├── Dockerfile.backend                # Backend container
├── Dockerfile.frontend               # Frontend multi-stage container
├── docker-compose.yml                # Multi-container orchestration
├── DEMO_SCRIPT.md                    # Live presentation walkthrough with 3 test cases
└── README.md                         # Comprehensive system documentation
```

---

## 7. Data Sources & Limitations

### Synthetic vs. Real Data Documentation
- **Road Network Coordinates & Bridges**: Geographically calibrated to Prayagraj, UP (Shastri Bridge, Curzon Bridge, New Yamuna Bridge, Lowland Daraganj, Sangam, Civil Lines, Beli Hospital, Kareli).
- **Hospital Registry & Capacities**: Real major healthcare centers (Swaroop Rani Nehru Hospital, MLN District Hospital, Cantonment Hospital, Dufferin Hospital, Beli Hospital) with dynamic bed tracking.
- **Hydrological Surge**: Synthetic monsoon rainfall rates (25–110 mm/h) and river surge elevations calibrated to historical Central Water Commission (CWC) Sangam gauge trends.
- **Elevation Model**: Synthetic Height Above Nearest Drainage (HAND) values reflecting riverbank lowlands vs. elevated bridge decks.

### Operational Limitations
- Real-world production deployment requires live integration with India Meteorological Department (IMD) doppler radar feeds and CWC river telemetry stations.
- For non-pilot regions (Patna, Guwahati, Mumbai), bounding-box road extraction utilizes the national profile schema and can ingest real OSM PBF dumps.

---

## 8. Vercel Cloud Deployment Guide

RakshaPath is fully configured for zero-configuration, 1-click deployment on **Vercel**:

### 1-Click Deploy via GitHub
1. Push this repository to GitHub:
   ```bash
   git add .
   git commit -m "Deploy RakshaPath to Vercel"
   git push origin main
   ```
2. Log in to [vercel.com](https://vercel.com) and import the repository.
3. Vercel automatically detects `vercel.json` and builds the frontend with Vite in ~1.5s:
   - **Framework**: `Vite`
   - **Build Command**: `npm run build`
   - **Output Directory**: `frontend/dist`
4. Deploy! The application runs with the **Embedded Standalone Engine**, allowing complete routing, city jumps, and hazard calculations directly on the Vercel edge without requiring an external backend server.

