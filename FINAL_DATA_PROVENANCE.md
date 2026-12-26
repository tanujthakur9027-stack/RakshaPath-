# RakshaPath — Final Data Provenance

| Source / Dataset | Status | Origin / Attribution | Limitations |
|---|---|---|---|
| **Open-Meteo Weather & Precipitation** | Active (live public API) | `open-meteo.com` | Forecast/model data; no radar nowcasting |
| **NDMA SACHET CAP 1.2 Alerts** | Active (sampled public CAP feed) | NDMA SACHET | Official dedicated endpoint requires `NDMA_SACHET_FEED_URL` |
| **OpenStreetMap Overpass Facilities & Transport** | Active (static mapping) | `© OpenStreetMap contributors` | `availability="unknown"`, `live_tracking=false`; no occupancy or arrivals |
| **Incidents, SOS, Resources, Facility Capacity** | Active (`operator_entered` / SQLite WAL) | Authenticated operators & citizens | Optional `lat`/`lon` on `ops_facilities` are `NULL` unless explicitly supplied |
| **Risk Assessment** | Active (explainable heuristic) | Verified live + operational inputs | Never labels routes or missing data as `"safe"`; not validated AI |
| **Operational Analytics** | Active (SQLite aggregates) | UTC stored, IST (`UTC+05:30`) reported | Predictive forecasting gated off until ≥30 days & ≥30 resolved real incidents |
| **Dedicated OSRM Road Routing & ETA** | **Inactive / Deferred** | HTTP `503`, `road_eta_available: false` | Straight-line distances labeled accurately; no fabricated road geometry |
| **112 / 108 CAD & Hospital HMIS** | **Inactive (`demonstration_adapter`)** | External agency credentials missing | Real emergency services are never contacted |
| **IMD Radar, CWC, INCOIS, BRO, GSI, Sentinel-1, Bhuvan, Flood Hub, GTFS-RT** | **Inactive (`not_polled`)** | Credentials required | Listed in `REMAINING_EXTERNAL_DEPENDENCIES.md` |
| **Legacy `App.jsx` Demo Mode** | **Disabled in staging/prod** | Synthetic only | Requires `VITE_APP_ENV=demo` + `VITE_ENABLE_DEMO_FALLBACKS=true` |
