# RakshaPath — Production Readiness Report

- **Production Verdict:** **NO-GO** (isolated staging **PASS** for public/deployment/security/code-split checks).
- **Estimated Infrastructure Requirements for Production:**
  - Backend: 1–2 vCPU, 1–2 GB RAM, persistent `/data` SSD volume (SQLite WAL for single-worker; migrate to Postgres for multi-worker/HA scaling).
  - Regional OSRM: 2–4 vCPU, 4–8 GB RAM, 20–40 GB SSD (~$12–$24/mo) for `india` or `northern-zone` road graph.
  - Frontend: Vercel static CDN hosting (existing setup handles code-split assets cleanly).
- **Blockers Before Production Go-Live:**
  1. Owner approval & provisioning of dedicated HTTPS OSRM routing.
  2. Official credentials for any required government feeds (IMD/CWC/112/108/HMIS/GTFS-RT).
  3. Final live-credential authenticated staging acceptance pass & backup/restore drill sign-off.
  4. Owner approval for any external notification provider (SMS/email/WhatsApp/push).
