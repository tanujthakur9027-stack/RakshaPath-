# RakshaPath — Enterprise B2B Safety API (`/api/v1`)

Implemented in `backend/raksh_path/api/v1_router.py` and `backend/raksh_path/core/enterprise.py`.
Authentication: `X-API-Key` (SHA-256 hashed, org-scoped, rotatable) or Bearer JWT.

## Endpoints
- `POST /api/v1/routes/risk` — Route risk counts, normalized hazards, coverage limitations.
- `POST /api/v1/routes/alternatives` — Alternative route guidance.
- `POST /api/v1/vehicles/accessibility` — Vehicle-specific wading & dimension passability.
- `GET /api/v1/hazards/nearby` — Region hazards with provenance & freshness.
- `GET /api/v1/roads/closures` — Confirmed `RED` closures.
- `GET /api/v1/zones/risk` — Dynamic delivery safety zone (`RED`/`ORANGE`/`YELLOW`/`GREEN`/`GREY`).
- `GET /api/v1/facilities/nearby` — Hospitals & shelters.
- `POST /api/v1/incidents/report` & `GET /api/v1/incidents/{id}/status` — Incident submission & tracking.
- `POST /api/v1/transport/route-assessment` — Bus/fleet corridor assessment.
- `GET /api/v1/alerts/region` — Regional alerts.
- `GET /api/v1/company/dashboard`, `POST /api/v1/company/vehicles`, `POST /api/v1/company/delay-evidence`, `POST /api/v1/company/api-keys`.
