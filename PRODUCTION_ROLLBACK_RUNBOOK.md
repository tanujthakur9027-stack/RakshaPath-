# RakshaPath — Production Rollback Runbook

## Trigger Conditions
- `/healthz` or `/readyz` fails for >2 consecutive checks.
- Error rate spike (`5xx` > 2%), broken authentication, CORS regression, or cross-org isolation failure.
- Confirmed schema/data issue after release.

## Safe Rollback Steps
1. **Frontend (Instant via Vercel):** Promote the previous `READY` rollback-candidate deployment in Vercel (`rakshapath-staging-frontend`: `dpl_3PGJFgSYQE1pxkFmvR5SAAeweacC` is marked `isRollbackCandidate: true`).
2. **Backend (Railway):** Redeploy the previous known-good Git commit (`d0a61997091fc2b369d10dc54fca9abb2454a4d6` for staging).
   - **Database Compatibility Note:** Phase 7 only adds *nullable* columns (`lat`, `lon`) to `ops_facilities`. **Do NOT perform a destructive SQLite downgrade** — Phase 6 code runs safely alongside the extra nullable columns, or restore the pre-deploy `/data/raksh_path.db` backup only if data corruption occurred.
3. **Session Security:** If rollback was triggered by a security incident, rotate `RAKSHAPATH_JWT_SECRET` to invalidate active tokens and verify pre-rotation tokens return `401`.
4. **Post-Rollback Verification:**
   - Check `/healthz`, `/readyz`, `/ops/status` (`build_sha`).
   - Run `scripts/staging_smoke.py` and verify CORS + anonymous `401` guards.
   - Document incident timeline, root cause, and remediation before re-attempting release.
