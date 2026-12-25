# RakshaPath — Phase 5 Analytics Validation

| Check | Test Dataset / Condition | Expected | Actual | Result |
|---|---|---|---|---|
| Avg response time | 3 acked incidents: 10m, 20m, 60m | `30.0` min | `30.0` min | PASS |
| Median response time | 3 acked incidents: 10m, 20m, 60m | `20.0` min | `20.0` min | PASS |
| Empty dataset | 0 incidents | `"Insufficient data"` | `"Insufficient data"` | PASS |
| Forecast readiness | < 30 days / < 30 resolved | `enabled: false`, `"Insufficient historical data"` | `enabled: false`, `"Insufficient historical data"` | PASS |
| Custom date validation | Missing start/end or `end < start` | HTTP `422` | HTTP `422` | PASS |
| Missing live feeds | Weather & NDMA mocked down | `classification: "unknown"` (never `"safe"`) | `"unknown"` | PASS |
| Active hazard scoring | Rain 25mm, wind 65 km/h, vis 500m, Severe NDMA alert | `score >= 75` (`critical`) | `>= 75` (`critical`) | PASS |
| CSV formula neutralization | Title `=SUM(1,2) Flood Test` | `'=SUM(1,2) Flood Test` | `'=SUM(1,2) Flood Test` | PASS |
| PDF all 7 report types | All 7 types incl. empty rows | Valid `%PDF-` bytes | All 7 returned `200`, `%PDF-` | PASS |
| Cross-org isolation | `alpha` vs `beta` across all 22 roles | `0` leaked records | `0` leaked (`44/44` pass) | PASS |
