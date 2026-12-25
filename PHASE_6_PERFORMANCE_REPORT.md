# RakshaPath — Phase 6 Performance Report

## Frontend Bundle Optimization (Before vs After)
Lazy-loaded `MapView`, `OpsWorkflowPanel`, `CoordinationPanel`, `IntelligencePanel`, and `FamilyShareViewer` via `React.lazy` + `Suspense`.

| Asset | Before (`debe726`) | After (Phase 6) | Change |
|---|---|---|---|
| Initial entry JS (`index-*.js`) | `1,402.60 kB` raw / `388.26 kB` gzip | **`242.29 kB` raw / `76.11 kB` gzip** | **-82.7% raw / -80.4% gzip** |
| `OpsWorkflowPanel-*.js` | Bundled eagerly | `10.48 kB` (`3.23 kB` gzip) | Lazy on auth |
| `CoordinationPanel-*.js` | Bundled eagerly | `11.19 kB` (`3.39 kB` gzip) | Lazy on auth |
| `IntelligencePanel-*.js` | Bundled eagerly | `20.08 kB` (`5.92 kB` gzip) | Lazy on auth |
| `FamilyShareViewer-*.js` | Bundled eagerly | `21.31 kB` (`7.22 kB` gzip) | Lazy on share hash |
| `MapView-*.js` (`maplibre-gl`) | Bundled eagerly | `1,101.52 kB` (`300.14 kB` gzip) | Lazy on map render |

## Backend Database Optimization
- Enabled SQLite **`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=15000;`** in `ops_workflows._conn()` for improved read/write concurrency on persistent `/data` storage with zero lock regressions.
- Retained scope-aware 30s TTL cache on `/intel/analytics` (`59.3 ms` cold → `4.7 ms` cached).
- Added lightweight `/healthz` and `/readyz` probes (verified `SELECT 1` DB readiness).
