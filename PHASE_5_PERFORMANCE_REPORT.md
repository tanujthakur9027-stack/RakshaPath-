# RakshaPath — Phase 5 Performance Report

Measured during `phase5_flow_perf.py` (isolated staging build, local SQLite + live Open-Meteo/NDMA) and `hosted_public_check.py` (live Railway/Vercel HTTPS).

| Metric | Measurement | Notes |
|---|---|---|
| `GET /intel/analytics?fresh=true` | `59.3 ms` | Uncached SQLite aggregation |
| `GET /intel/analytics` (cached) | `4.7 ms` | Scope-keyed 30s TTL cache (**12.6× faster**) |
| `GET /intel/risk?fresh=true` | `3,263.4 ms` | Cold live Open-Meteo + NDMA SACHET CAP 1.2 XML |
| `GET /intel/recommendations` | `20.6 ms` | Rule evaluation + straight-line haversine |
| `GET /intel/map-layers` | `21.3 ms` | Warm live cache + privacy-suppressed grid |
| `POST /intel/notifications` | `34.8 ms` | SQLite insert + dedup + WS fanout |
| CSV exports (7 report types) | `5.3 – 29.5 ms` | Formula-injection safe |
| PDF exports (7 report types) | `13.3 – 37.5 ms` | `2,679 – 3,115` bytes (`reportlab`) |
| Dashboard authenticated load | `1,034.3 ms` | Login → `IntelligencePanel` visible |
| Live Railway `/ops/status` | `912.2 ms` | HTTPS from local client to `iad` |
| Live Vercel `index.html` | `830.4 ms` | HTTP `200` |
| Live Vercel JS bundle | `2,346.2 ms` | `/assets/index-BZgdKP5y.js` (`1,402,604` B raw / `388.26 kB` gzip) |

- **Note:** Vite warns that `index-*.js` exceeds 500 kB minified; code-splitting is a recommended Phase 6 optimization.
