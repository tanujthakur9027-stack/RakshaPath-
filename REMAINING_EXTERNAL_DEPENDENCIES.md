# RakshaPath — Remaining External Dependencies

All external integrations without approved infrastructure or agency credentials remain honest, inactive adapters (`not_configured` / `unavailable`):

1. **Dedicated Hosted OSRM Routing Provider** (regional VPS or managed OSRM instance; required to enable `road_eta_available: true` and remove HTTP `503` on `/routing/road`)
2. **IMD Weather & Radar** (`IMD_API_URL`, `IMD_API_KEY`) — public Open-Meteo is active for live weather
3. **CWC River Gauges** (`CWC_API_URL`, `CWC_API_KEY`)
4. **NDMA Sachet CAP Feed (Official Dedicated Endpoint)** (`NDMA_SACHET_FEED_URL`) — public sampled CAP feed is active
5. **INCOIS Coastal/Tsunami/Storm Surge** (`INCOIS_API_URL`, `INCOIS_API_KEY`)
6. **BRO / State PWD Mountain Advisories** (`BRO_ADVISORY_URL`, `BRO_API_KEY`)
7. **GSI Landslide Feed** (`GSI_LANDSLIDE_URL`, `GSI_API_KEY`)
8. **Copernicus Sentinel-1 / ISRO Bhuvan / Google Flood Hub** (`SENTINEL1_API_URL`, `BHUVAN_API_URL`, `GOOGLE_FLOOD_HUB_URL`)
9. **State Transport GTFS-Realtime** (`GTFS_RT_FEED_URL`, `GTFS_RT_API_KEY`)
10. **112 / 108 CAD & Hospital HMIS** (`CAD_112_API_URL`, `CAD_108_API_URL`, `HMIS_API_URL`)
11. **External Emergency Broadcasts (SMS / Email / WhatsApp / Push)** — disabled by design until owner approval and provider onboarding
12. **Validated Predictive Forecasting** — intentionally gated off until ≥30 distinct days and ≥30 resolved real incidents exist
