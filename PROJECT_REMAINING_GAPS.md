# RakshaPath — Project Remaining Gaps

1. **Dedicated Hosted OSRM Routing (External):** Railway free plan is 2/2 used (`rakshapath-api` prod + `rakshapath-staging-backend` staging). Requires owner approval for a regional VPS (`northern-zone-latest.osm.pbf`, ~$6–$12/mo) or managed OSRM provider to enable `road_eta_available: true`.
2. **Government Emergency Integrations (External):** 112 ERSS, 108 Ambulance CAD, Hospital HMIS, IMD radar, CWC river gauges, and GTFS-Realtime feeds require official agency credentials/onboarding.
3. **Live Shelter Occupancy (External):** OSM provides static locations only; real-time occupancy relies on operator entry (`ops_facilities`).
4. **Operator Facility Coordinates (Minor Technical):** `ops_facilities` does not yet store `lat`/`lon` columns; UI honestly lists facilities without plotting fake coordinates.
5. **Hosted Authenticated Live-Credential Acceptance:** Staging `RAKSHAPATH_FIXTURE_PASSWORD` was not printed/rotated to avoid exposing secrets; rerun authenticated FLOW A–G when owner supplies credentials.
6. **MapView Chunk Size (Optimization):** `MapView-*.js` (`maplibre-gl`, `1.1 MB` raw / `300 kB` gzip) is now lazy-loaded only when the map renders; initial entry JS is down to `242 kB`.
7. **Predictive Forecasting:** Intentionally gated off (`"Insufficient historical data"`) until ≥30 distinct days and ≥30 resolved real incidents exist.
