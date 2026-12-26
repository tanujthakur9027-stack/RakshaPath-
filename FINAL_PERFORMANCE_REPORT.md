# RakshaPath — Final Performance Report

## 1. Frontend Bundle Size (Local Staging Build `a53b249`)
| Asset | Raw Size | Gzip Size |
|---|---|---|
| `dist/index.html` | `1.23 kB` | `0.72 kB` |
| `dist/assets/index-8e2vXcrv.js` (entry) | `242.97 kB` | `76.28 kB` |
| `dist/assets/index-BAVdvjjt.css` | `148.58 kB` | `22.14 kB` |
| `dist/assets/OpsWorkflowPanel-DJ4Xcbop.js` (lazy) | `11.50 kB` | `3.49 kB` |
| `dist/assets/CoordinationPanel-BHJsn8Xi.js` (lazy) | `12.08 kB` | `3.58 kB` |
| `dist/assets/IntelligencePanel-DyUi3NBi.js` (lazy) | `20.60 kB` | `6.02 kB` |
| `dist/assets/FamilyShareViewer-BTvrgc0c.js` (lazy) | `21.35 kB` | `7.24 kB` |
| `dist/assets/MapView-CIPryMQj.js` (lazy, `maplibre-gl`) | `1,101.52 kB` | `300.14 kB` |

Build time: `925ms` (`vite v8.4.6`).

## 2. Live Hosted Staging Latency Measurements (`d0a6199`)
- `GET /healthz`: `200` in **`702.2 ms`**
- `GET /readyz`: `200` in **`882.3 ms`**
- `GET /ops/status`: `200` in **`1,200.6 ms`**
- Anonymous `401` endpoints: **`614.7 ms – 1,933.4 ms`**
- `GET https://rakshapath-staging-frontend.vercel.app/`: `200` in **`406.6 ms`** (`1,235` B)
- `GET /assets/index-uzelJxi9.js`: `200` in **`1,345.3 ms`** (`242,374` B)
- Hosted Chromium `networkidle`: `1,356.8 ms – 1,907.4 ms` warm (`5,487.8 ms` cold first navigation at `360×740`).
- Note: Heavy load testing was intentionally avoided on shared staging infrastructure.
