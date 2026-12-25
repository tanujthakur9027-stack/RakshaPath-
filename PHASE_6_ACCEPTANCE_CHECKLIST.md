# RakshaPath — Phase 6 Acceptance Checklist (Prompt 1 of 2)

| Gate | Requirement | Status | Evidence |
|---|---|---|---|
| P6-01 | Code splitting reduces initial JS bundle | PASS | `1,402.60 kB` → `242.29 kB` (`-82.7%` raw / `-80.4%` gzip) |
| P6-02 | Responsive branded header, section nav & fallbacks | PASS | `Portal.jsx`, `oxlint` 0 warnings/0 errors |
| P6-03 | Security headers (`nosniff`, `DENY`, `Referrer-Policy`, `Permissions-Policy`) | PASS | `test_healthz_and_readyz_and_security_headers` |
| P6-04 | `/healthz` and `/readyz` endpoints | PASS | `test_healthz_and_readyz_and_security_headers` |
| P6-05 | SQLite WAL mode enabled | PASS | `test_sqlite_wal_mode_enabled` |
| P6-06 | Fresh full pytest suite | PASS | **288 passed, 0 failed, 1 warning** (`66.18s`) |
| P6-07 | 8-viewport Chrome verification (`320–1920px`) | PASS | `PHASE6_8_VIEWPORT_PASS` (`overflow=0`) |
| P6-08 | Backup & recovery guide documented | PASS | `BACKUP_AND_RECOVERY_GUIDE.md` |
| P6-09 | Hosted staging deployment of Phase 6 | PASS | Railway `79da3999` (`d0a6199`), Vercel `dpl_3PGJFgSYQE1pxkFmvR5SAAeweacC`, `staging_smoke.py` PASS, `HOSTED_PHASE6_VERIFICATION_PASS` |
| P6-10 | Hosted authenticated live-credential FLOW A–G | UNTESTED | Staging fixture password not printed/rotated |
| P6-11 | Dedicated hosted OSRM routing | BLOCKED (External) | Owner infrastructure/cost approval required |
