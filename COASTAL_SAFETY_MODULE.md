# RakshaPath — Coastal & Flood-Prone Area Safety Module

- **Backend:** `backend/raksh_path/core/domain_modules.py` (`COASTAL_ZONES`, `get_coastal_evacuation_guidance`) + `sensors/adapters.py` (`incois_coastal`).
- **Endpoint:** `GET /api/v1/coastal/evacuation?region_id=...`.
- **Supported Regions:** Mumbai, Chennai, Kochi/Coastal Kerala, Puri/Odisha, Kolkata, Guwahati (Brahmaputra), Patna (Ganga-Kosi).
- **Safety Guarantees:**
  - Prioritizes official NDMA Sachet, INCOIS, and DDMA evacuation orders; never generates conflicting independent evacuation instructions.
  - Unverified shelter capacities are explicitly marked `"Unverified — confirm with district control room (1077)"`.
