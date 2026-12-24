# RakshaPath — Real-World Data Integration

## 1. Environment & Simulation Separation
- `RAKSHAPATH_ENV` (`production` | `development` | `testing` | `demonstration`) in `backend/raksh_path/core/operating_mode.py`.
- In `production`, `mode_manager` locks to `live` mode, excludes all `is_synthetic=True` records, and disables uncredentialed `/auth/token` non-citizen role switching.
- Every hazard is normalized by `backend/raksh_path/core/hazard_schema.py` with `source_id`, `source_name`, `source_type`, `observed_at`, `collected_at`, `effective_at`, `expires_at`, `is_synthetic`, `is_forecast`, `freshness_status`, and `confidence_information`.

## 2. Live & Credential-Aware Adapters
- **Open-Meteo Weather & Precipitation Forecast (`open_meteo_weather`)**: Live HTTP integration (`https://api.open-meteo.com/v1/forecast`). Forecast data is tagged `is_forecast=True` and never presented as confirmed waterlogging.
- **Open-Meteo GloFAS River Discharge (`open_meteo_flood`)**: Live HTTP integration (`https://flood-api.open-meteo.com/v1/flood`).
- **OSRM Road Geometry**: Uses `VITE_OSRM_BASE_URL` (default `https://router.project-osrm.org`) for road geometry only; road geometry never certifies accessibility.
- **Inactive Official Adapters (`not_configured` until credentials are provided)**: `imd_radar`, `cwc_gauge`, `ndma_sachet`, `sentinel1_flood`, `isro_bhuvan`, `google_flood_hub`, `incois_coastal`, `bro_mountain`, `gsi_landslide`, `gtfs_realtime`.

## 3. Source Health Monitoring
- `GET /api/v1/sources/health` exposes real-time adapter status, credential requirements, last sync timestamps, and per-provider freshness limits (`FRESHNESS_LIMITS_SECONDS`).
