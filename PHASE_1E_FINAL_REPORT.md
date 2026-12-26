# RakshaPath Phase 1E Final Report

- **Date (UTC):** 2026-12-25T14:25:00Z
- **Branch:** `codex/phase1-stabilization`
- **Last Verified Code Baseline:** `b50a188fb95fce6f142f1e96aae3cece9ab10046`
- **Hosted Staging Acceptance:** **NO-GO** (blocked on owner authorization for backend hosting capacity + dedicated routing provider key)
- **Phase 2 Readiness:** **BLOCKED**

---

## 1. Backend Hosting Evaluation (FastAPI + Persistent `/data` + Authenticated WSS + HTTPS + 1 Worker)

| Option | Free Allowance | Paid Cost (Verified) | Persistent `/data` | WebSockets & Always-On | Effort / Fit |
|---|---|---|---|---|---|
| **Railway Free (Current)** | 2-project limit (**2/2 used**: `agentic-dermaguard-api`, prod `rakshapath-api`) | N/A | Blocked by resource limit | Supported | **BLOCKED** — `Free plan resource provision limit exceeded` |
| **Railway Hobby (Recommended)** | None beyond existing free limit | **\$5/mo** (minimum usage credit covering RAM/CPU/volume/egress) | Up to **5 GB** per service (\$0.15/GB/mo metered) | Yes (1 worker/1 replica, native HTTPS/WSS) | **Lowest effort** — `railway.json`, `Dockerfile.backend`, and `railway_mcp` already ready |
| **Fly.io** | **\$5/mo credit with card** (or \$1 / 7-day trial, 5-min runtime cap without card) | `shared-cpu-1x` (256 MB) ~\$2.19/mo + \$0.15/GB/mo volume; India egress \$0.12/GB | Up to **5 GB** NVMe volume (10 GB snapshots free) | Yes (requires disabling auto-stop for WSS) | Medium — requires `fly.toml`, card on file, and `flyctl` |
| **Render** | Free tier exists (**NOT viable**) | **\$7/mo** Starter + **\$0.25/GB/mo** disk | Paid only (no disk on free tier) | Paid only (free sleeps after 15 min) | Medium — requires `render.yaml` staging config |

*No upgrade, purchase, account creation, or deletion of existing resources was performed.*

---

## 2. Dedicated Staging Routing Provider Evaluation

| Provider | Exact HTTPS Base URL | Auth | India Coverage & OSRM v1 | Free / Pricing | Staging Fit |
|---|---|---|---|---|---|
| **SimpleRouting (Recommended)** | `https://api.simplerouting.io/osrm` | `Authorization: Bearer <KEY>` | Global OSM incl. India; `/route/v1/driving`, GeoJSON, alternatives | Free tier (no card); flat **\$15–\$30/mo** | **Best staging fit** — exact match for `road.py`, zero Railway RAM |
| **Geofabrik Managed OSRM** | Dedicated server domain | Contract credential | Global/India OSM extracts | EUR 40/mo (100k req) – EUR 160/mo (10M req), annual | Production managed SLA alternative |
| **Self-Hosted OSRM** (`osrm/osrm-backend`) | Owner HTTPS proxy | Optional Bearer | `india-latest.osm.pbf` (~2.5–3.5 GB) or regional extract | Infra cost only (16–32 GB RAM for full India extract) | Best long-term privacy & zero per-call fees |
| **Public Demo** (`router.project-osrm.org`) | `https://router.project-osrm.org` | None | Global OSM incl. India | Free, ~1 req/s, **no commercial/staging SLA** | **Local testing only — NEVER for hosted staging** |

---

## 3. Current Staging URLs & Deployment Identities

- **Vercel Staging Frontend (DEPLOYED):** `https://rakshapath-staging-frontend.vercel.app`
  - Project ID: `prj_zIrFeP8EHvfkzfOVjl9W2Ht4NkFZ` | Deployment ID: `dpl_6Uhm1JRYrJsSCiZJRomuCruYVNUk`
  - Deployed from: `codex/phase1-stabilization` commit `95eca84b6dcab74577913079679106dd33e68497`
  - Status: `200 OK` (`text/html`) on `/` and `/spa/refresh-check`; fails closed cleanly with `VITE_API_BASE_URL is required for production builds.` (zero production references).
- **Railway Staging Backend:** **NOT PROVISIONED** (free-plan limit).

---

## 4. Test Results & Hosted Acceptance Gates

- **Local Engineering Baseline (PASS):** `177 passed, 1 warning` (`pytest`), `0 warnings, 0 errors` on Phase 1 frontend files (`150 warnings, 0 errors` full `oxlint`), staging Vite build PASS, `phase1c.py` PASS, `phase1d_browser_matrix.py` (44 role sessions) PASS, `phase1d_routing_verify.py` (local + `--live` 3-req non-commercial check) PASS.
- **Hosted `STAGING_ACCEPTANCE_CHECKLIST.md` (7/7 gates):** **BLOCKED / UNTESTED** — pending isolated backend provisioning and dedicated routing provider key.

---

## 5. Exact Owner Decisions Needed to Complete Objectives 3 & 4
1. Choose and authorize one backend hosting option:
   - **Option A (Recommended):** Upgrade Railway to **Hobby (\$5/mo credit)** to provision `rakshapath-staging-backend` with persistent `/data` volume, 1 worker, 1 replica.
   - **Option B:** Authorize **Fly.io** (requires credit card on file for \$5/mo allowance) or **Render Starter (\$7/mo + disk)**.
2. Sign up at `simplerouting.io` (free tier) and configure `RAKSHAPATH_OSRM_URL=https://api.simplerouting.io/osrm` + `RAKSHAPATH_OSRM_BEARER` privately in the staging backend environment (never paste secrets in chat).
3. Once ready, resume Phase 1E Objective 3 & 4 to deploy the backend, cross-link `VITE_API_BASE_URL` and `RAKSHAPATH_CORS_ORIGINS`, and execute all 7 hosted gates in `STAGING_ACCEPTANCE_CHECKLIST.md`.
