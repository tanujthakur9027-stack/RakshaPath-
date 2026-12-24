# RakshaPath — Data Source Register

| Source ID | Official Provider | Doc / Endpoint | Purpose | Credentials | Geographic Coverage | Update Freq | Status |
|---|---|---|---|---|---|---|---|
| `open_meteo_weather` | Open-Meteo Weather API | https://open-meteo.com/en/docs | Weather & hourly rain forecast | None | Global / India | 10 min | **REAL DATA CONNECTED (FORECAST)** |
| `open_meteo_flood` | Open-Meteo GloFAS Flood API | https://open-meteo.com/en/docs/flood-api | River discharge forecast | None | Global basins | 30 min | **REAL DATA CONNECTED (FORECAST)** |
| `osrm` | OpenStreetMap / OSRM | https://project-osrm.org/docs/v5.24.0/api/ | Road network geometry | None (self-host for prod) | India | Continuous | **REAL DATA CONNECTED** |
| `imd_radar` | India Meteorological Dept | https://mausam.imd.gov.in/ | Official rainfall & weather warnings | `IMD_API_URL`, `IMD_API_KEY` | India | 10 min | **REQUIRES EXTERNAL CREDENTIALS** |
| `cwc_gauge` | Central Water Commission | https://ffs.india-water.gov.in/ | River gauge & flood warnings | `CWC_API_URL`, `CWC_API_KEY` | India river basins | 15 min | **REQUIRES EXTERNAL CREDENTIALS** |
| `ndma_sachet` | NDMA Sachet CAP | https://sachet.ndma.gov.in/ | Official CAP disaster alerts | `NDMA_SACHET_FEED_URL` | India | 5 min | **REQUIRES EXTERNAL CREDENTIALS** |
| `incois_coastal` | INCOIS | https://incois.gov.in/ | Tsunami, high wave, storm surge | `INCOIS_API_URL`, `INCOIS_API_KEY` | Indian coastline | 15 min | **REQUIRES EXTERNAL CREDENTIALS** |
| `bro_mountain` | BRO / State PWD | — | Mountain pass & road closures | `BRO_ADVISORY_URL`, `BRO_API_KEY` | Himalayan corridors | 30 min | **REQUIRES EXTERNAL CREDENTIALS** |
| `gsi_landslide` | Geological Survey of India | https://www.gsi.gov.in/ | Landslide susceptibility & warnings | `GSI_LANDSLIDE_URL`, `GSI_API_KEY` | Hill states | 60 min | **REQUIRES EXTERNAL CREDENTIALS** |
| `sentinel1_flood` | Copernicus Sentinel-1 | https://dataspace.copernicus.eu/ | SAR flood extent | `SENTINEL1_API_URL`, `SENTINEL_HUB_TOKEN` | India | 60 min+ | **REQUIRES EXTERNAL CREDENTIALS** |
| `isro_bhuvan` | ISRO / NRSC Bhuvan | https://bhuvan.nrsc.gov.in/ | Satellite flood layers | `BHUVAN_API_URL`, `BHUVAN_API_TOKEN` | India | 60 min+ | **REQUIRES EXTERNAL CREDENTIALS** |
| `google_flood_hub` | Google Flood Hub | https://sites.research.google/floods/ | River flood forecast | `GOOGLE_FLOOD_HUB_URL`, `GOOGLE_FLOOD_HUB_KEY` | Supported basins | 30 min | **REQUIRES EXTERNAL CREDENTIALS** |
| `gtfs_realtime` | State Transport Corp | — | Bus GTFS-Realtime feeds | `GTFS_RT_FEED_URL`, `GTFS_RT_API_KEY` | Partner states | 5 min | **REQUIRES EXTERNAL CREDENTIALS** |
