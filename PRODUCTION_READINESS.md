# RakshaPath — Production Readiness Checklist

- [x] `RAKSHAPATH_ENV=production` locks `OperatingModeManager` to `live` mode and excludes synthetic records.
- [x] Uncredentialed `/auth/token` non-citizen issuance disabled in `production` / `live` mode.
- [x] JWT revocation (`POST /auth/logout`) and organization/jurisdiction isolation enforced server-side.
- [x] Expired official closures transition to `GREY` (`expired_requires_clearance`), never `GREEN`.
- [x] Hospital reception separated from `108`/`112`; unverified beds clearly labeled.
- [ ] Configure external official credentials (`IMD_API_KEY`, `CWC_API_KEY`, `NDMA_SACHET_FEED_URL`, `INCOIS_API_KEY`, `BRO_API_KEY`, `GTFS_RT_FEED_URL`).
- [ ] Set strong `RAKSHAPATH_JWT_SECRET` (32+ chars) and self-hosted `VITE_OSRM_BASE_URL` in production.
- [ ] Legal/compliance review for Indian DPDP Act data retention & consent policies.
