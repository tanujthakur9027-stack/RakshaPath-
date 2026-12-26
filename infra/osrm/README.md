# Self-Hosted OSRM Deployment (India / Regional)

Recommended **Phase 2** self-hosted routing engine compatible with RakshaPath's `backend/raksh_path/api/road.py` (`RAKSHAPATH_OSRM_URL`, optional `RAKSHAPATH_OSRM_BEARER`, `RAKSHAPATH_OSRM_PROBE`).

## Resource Sizing & Cost Estimate
- **Regional (recommended initial start — Geofabrik `northern-zone-latest.osm.pbf`, covers UP/Delhi/Lucknow/Prayagraj):** ~4–8 GB RAM for preprocessing, ~2–4 GB runtime RAM, ~5–10 GB disk. Fits a ~$6–$12/mo VPS (Hetzner/DigitalOcean) or dedicated Railway Hobby+ service.
- **Full India (`india-latest.osm.pbf`, ~2.5–3.5 GB):** 16–32 GB RAM for preprocessing (or swap), ~8–12 GB runtime RAM, ~15–20 GB disk.

## One-Time Preprocessing Commands
```bash
mkdir -p infra/osrm/data && cd infra/osrm/data
curl -LO https://download.geofabrik.de/asia/india/northern-zone-latest.osm.pbf
docker run --rm -t -v "$(pwd):/data" osrm/osrm-backend:v5.27.1 osrm-extract -p /opt/car.lua /data/northern-zone-latest.osm.pbf
docker run --rm -t -v "$(pwd):/data" osrm/osrm-backend:v5.27.1 osrm-partition /data/northern-zone-latest.osrm
docker run --rm -t -v "$(pwd):/data" osrm/osrm-backend:v5.27.1 osrm-customize /data/northern-zone-latest.osrm
cd .. && docker compose -f docker-compose.osrm.yml up -d
```

Place behind Caddy/Nginx TLS (`https://osrm.your-domain.example`) with Bearer header validation, then set on Railway:
- `RAKSHAPATH_OSRM_URL=https://osrm.your-domain.example`
- `RAKSHAPATH_OSRM_BEARER=<your-generated-token>`
- `RAKSHAPATH_OSRM_PROBE={"start":{"lat":26.8467,"lon":80.9462},"end":{"lat":26.8606,"lon":80.9165}}`
