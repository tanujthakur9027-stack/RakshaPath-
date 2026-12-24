# RakshaPath — Government Transport & Public Bus Module

- **Backend:** `backend/raksh_path/core/domain_modules.py` (`get_transport_dashboard`, `confirm_transport_disruption`) + `sensors/adapters.py` (`gtfs_realtime`).
- **Frontend:** `frontend/src/components/GovTransportDashboardView.jsx` (accessible only to `transport_officer`, `depot_manager`, `district_officer`, `commander`, `gov_admin`, `admin`).
- **Endpoints:** `GET /api/v1/transport/dashboard`, `POST /api/v1/transport/disruptions/{id}/confirm`.
- **Capabilities:** Depot & active bus tracking, bus-dimension route assessment, official confirmation workflow for diversions/cancellations/restorations, bilingual Hindi & English passenger notices.
