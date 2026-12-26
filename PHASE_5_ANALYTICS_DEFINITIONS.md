# RakshaPath — Phase 5 Analytics Definitions

## 1. Timezone Policy
- **Storage timezone:** UTC (ISO-8601, e.g. `2026-12-25T15:30:00+00:00`).
- **Reporting & day-bucketing timezone:** `Asia/Kolkata` (IST, UTC+05:30).
- **Date windows:**
  - `today`: 00:00:00 IST today → current UTC timestamp.
  - `7d`: current UTC timestamp − 7 days → current UTC timestamp.
  - `30d`: current UTC timestamp − 30 days → current UTC timestamp.
  - `custom`: `YYYY-MM-DD` inclusive IST start day (00:00:00 IST) through end of IST end day (+1 day exclusive), max 366 days.

## 2. Core Metrics
| Metric | Formula | Denominator / Exclusions | Missing-data behavior |
|---|---|---|---|
| `total_incidents` | Count of authorized `ops_incidents` in window | Scoped by `organization_id`, `region_id`, role visibility | `0` |
| `open_incidents` | Count where `status NOT IN ('resolved','closed')` | Same as above | `0` |
| `resolved_incidents` | Count where `status IN ('resolved','closed')` | Same as above | `0` |
| `pending_sos` | Count of `coord_sos` where `status='active'` | Command sees org/region; others see own `reporter_id` only | `0` |
| `response_time_minutes` | `first(acknowledge.timestamp_utc) - incident.created_at` (min) | Excludes incidents without `acknowledge` event | `avg=null, median=null, status="Insufficient data"` |
| `resolution_time_minutes` | `first(resolve.timestamp_utc) - incident.created_at` (min) | Excludes unresolved incidents | `avg=null, median=null, status="Insufficient data"` |
| `resource_utilization_pct` | `(reserved + assigned) / (available + reserved + assigned) * 100` | Excludes `maintenance` and `unknown` resources | `null` when denominator is 0 |
| `bed_occupancy_pct` | `(beds_total - beds_available) / beds_total * 100` | Operator-entered non-null records only; excludes OSM | `null` |
| `shelter_occupancy_pct` | `shelter_occupied / shelter_capacity * 100` | Operator-entered non-null records only; excludes OSM | `null` |
| `period_over_period_delta_pct` | `(current - previous) / previous * 100` | Immediate preceding window of equal length | `null` when previous period is 0 |

## 3. Trends, Hotspots & Forecasting Readiness
- **Rolling average:** 3-day trailing average over active IST day buckets.
- **Statistical anomaly indicator:** Daily count `> max(3, 2 * period_daily_avg)` when at least 5 distinct days exist.
- **Aggregated hotspots:** `0.05°` (~5.5 km) rounded grid cells; cells with `< 2` incidents are suppressed for privacy.
- **Forecast readiness:** Disabled (`enabled=false`, status `"Insufficient historical data"`) unless at least 30 distinct historical days and 30 resolved incidents exist and are validated against a baseline using time-separated evaluation.

## 4. Risk Assessment Heuristic (`transparent_rule_based_heuristic_v1`)
- **Environmental hazard score (0–100):** Derived solely from Open-Meteo weather (rain, wind, visibility) and active NDMA SACHET CAP 1.2 alerts.
- **Operational resource pressure score (0–100):** Derived solely from unresolved incidents, known-status resource availability ratio, and operator-entered facility capacity thresholds (`<=15%` beds free, `>=85%` shelter occupancy).
- **Classification:** `unknown` (no inputs), `elevated_baseline` (0–24), `moderate` (25–49), `high` (50–74), `critical` (75–100). Never labeled `"safe"`.
- **Disclaimer:** Heuristic calculations are **not** validated AI predictions or official government forecasts.
