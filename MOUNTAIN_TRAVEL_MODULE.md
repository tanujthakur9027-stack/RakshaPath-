# RakshaPath — Mountain Travel & Trekking Module

- **Backend:** `backend/raksh_path/core/domain_modules.py` (`MOUNTAIN_CORRIDORS`, `ESTABLISHED_TREKKING_TRAILS`, `record_trek_checkin`) + `travel_modes.py` (`mountain`).
- **Endpoints:** `GET /api/v1/mountain/trails`, `POST /api/v1/mountain/checkin`.
- **Supported Corridors:** Rishikesh–Joshimath (NH-7), Manali–Atal Tunnel–Keylong (NH-3), Leh–Khardung La, Gangtok–Nathula.
- **Safety Guarantees:**
  - Established trekking trails only; never generates cross-country shortcuts.
  - Trail open/closed status defaults to `unknown_check_forest_dept` / `unknown_check_district_admin` until verified.
  - Bus/truck width and hairpin constraints prevent suggesting narrow mountain roads to heavy vehicles.
