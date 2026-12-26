# RakshaPath — Remaining Owner Actions

1. **Reconnect Railway Staging Workspace Access:** Attach the Railway workspace containing `rakshapath-staging-backend` so `codex/phase7-final-integration` (`a53b249`) can be deployed to Railway staging first, followed immediately by Vercel staging (`prj_zIrFeP8EHvfkzfOVjl9W2Ht4NkFZ`).
2. **Run Hosted Authenticated Acceptance (FLOW A–I & 44-Account Browser Matrix):** Supply or rotate `RAKSHAPATH_FIXTURE_PASSWORD` strictly during the staging test window, verify all flows, then clear fixtures and rotate `RAKSHAPATH_JWT_SECRET`.
3. **Approve Dedicated OSRM Routing Provider (Optional for Road ETAs):** Provision an approved regional VPS (`northern-zone-latest.osm.pbf`) or managed OSRM instance and set `RAKSHAPATH_OSRM_URL` to enable `road_eta_available: true`.
4. **Onboard Official Agency Feeds (As Needed):** Supply approved credentials for IMD, CWC, dedicated NDMA SACHET, INCOIS, BRO/PWD, GSI, Sentinel-1/Bhuvan/Flood Hub, GTFS-Realtime, 112/108 CAD, and Hospital HMIS (see `REMAINING_EXTERNAL_DEPENDENCIES.md`).
5. **Authorize Production Release:** Only after Steps 1–2 pass and any required external integrations are approved, merge into `main` and follow `PRODUCTION_DEPLOYMENT_RUNBOOK.md`.
