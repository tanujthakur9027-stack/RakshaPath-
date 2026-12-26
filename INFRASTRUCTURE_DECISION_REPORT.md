# RakshaPath Infrastructure Decision Report (Routing)

- **Date (UTC):** 2026-12-25T15:23:00Z
- **Current Railway Staging Capacity:** Free plan **2/2 projects used** (`rakshapath-api` prod + `rakshapath-staging-backend` staging). Running `osrm/osrm-backend` inside the existing FastAPI service would violate memory and 1-worker/1-replica safety constraints.
- **No paid upgrades or purchases performed.** Public demo server (`router.project-osrm.org`) is **NOT** used for hosted staging.

## Cheapest Viable Options

| Option | Ongoing Cost | RAM / Disk | API Fit | Owner Action |
|---|---|---|---|---|
| **SimpleRouting Free Tier** *(zero-cost staging)* | **\$0/mo** (no card; flat \$15–\$30/mo if upgraded) | 0 MB on Railway | Drop-in `https://api.simplerouting.io/osrm` + `Authorization: Bearer` | Copy key from `api.simplerouting.io/dashboard/` into Railway Variables (`RAKSHAPATH_OSRM_URL`, `RAKSHAPATH_OSRM_BEARER`, `RAKSHAPATH_OSRM_PROBE`) |
| **Regional Self-Hosted OSRM VPS** (`northern-zone-latest.osm.pbf`) | **~\$6–\$12/mo** | 4–8 GB preprocess / 2–4 GB runtime, 5–10 GB disk | Native `infra/osrm/docker-compose.osrm.yml` behind HTTPS + Bearer | Approve VPS, run preprocessing commands in `infra/osrm/README.md`, set `RAKSHAPATH_OSRM_URL` |
| **Full India Self-Hosted OSRM** (`india-latest.osm.pbf`) | **~\$25–\$60/mo** | 16–32 GB preprocess / 8–12 GB runtime, 15–20 GB disk | Native `infra/osrm/docker-compose.osrm.yml` behind HTTPS + Bearer | Approve VPS, preprocess full India extract, set `RAKSHAPATH_OSRM_URL` |
