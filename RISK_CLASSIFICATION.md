# RakshaPath — 5-Colour Risk Classification

Implemented in `backend/raksh_path/core/risk_classifier.py` and `frontend/src/components/MapView.jsx`.

| Risk Category | Colour | Icon (Colour-Blind) | Meaning & Criteria |
|---|---|---|---|
| **RED** | `#DC2626` | `✖` (`octagon-x`) | High Risk / Confirmed Road Closure — official road closure, verified bridge collapse, confirmed landslide, or severe flooding (`depth >= 0.45m`). |
| **ORANGE** | `#EA580C` | `▲` (`alert-triangle`) | Warning / Reported Hazard — community-reported waterlogging, road damage, fallen tree, developing flooding (`depth >= 0.20m`). |
| **YELLOW** | `#CA8A04` | `◆` (`cloud-rain`) | Caution / Elevated Risk — heavy rainfall forecast, historical susceptibility, road construction, reduced visibility. |
| **GREEN** | `#16A34A` | `●` (`check-circle`) | No active hazard reported in recent available data. **Never** means guaranteed safety. |
| **GREY** | `#6B7280` | `?` (`help-circle`) | Unknown / Insufficient Data — missing coverage, offline sensor, expired hazard, or expired official closure (`expired_requires_clearance`). |
