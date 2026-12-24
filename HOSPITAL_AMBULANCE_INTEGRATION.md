# RakshaPath — Hospital & Ambulance Integration

Implemented in `backend/raksh_path/core/verification_and_care.py` and `backend/raksh_path/api/v1_router.py`.

- **Hospital Capacity:** `GET /api/v1/hospital/{facility_id}/capacity` & `POST /api/v1/hospital/{facility_id}/capacity` (restricted to `hospital_operator`, `hospital_admin`, `admin` for their own `facility_id`). Verified capacities expire after 6 hours and revert to `"Availability not verified — call hospital to confirm."`.
- **Contact Separation:** Hospital reception numbers are separated from `112`/`108` emergency helplines (`/places` and `CitizenPortalView.jsx`).
- **Ambulance Dispatch Coordination:** 8-state machine (`Request Created`, `Sent`, `Acknowledged`, `Responder Assigned`, `En Route`, `Arrived`, `Completed`, `Failed`). `"Ambulance dispatched"` is never shown without genuine acknowledgement (`acknowledged == True`).
