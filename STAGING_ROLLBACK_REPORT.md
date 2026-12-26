# RakshaPath Staging Rollback & Restoration Report

- **Date (UTC):** 2026-12-25T15:23:00Z
- **Environment:** Isolated Railway staging backend (`rakshapath-staging-backend` / `a43840b4-2078-42a1-b551-e616a5d60f3e`, volume `/data` `6f6e080d-0851-4f45-97a5-18027508a745`)
- **Result:** **PASS** (full cross-phase backward-compatible rollback & restoration with zero data loss)
- **Production Safety:** `rakshapath-api`, `raksha-path`, and `main` untouched.

## Exact Rollback Sequence & Evidence

| Step | Deployment ID | Code SHA | Observed Result |
|---|---|---|---|
| 1. Pre-rollback baseline | `937dada9-4455-4c95-b02f-3e8a66f334c4` | `4b813eb` (Phase 3) | Healthy; synthetic share created (`lat=26.8467`) |
| 2. Rollback to Phase 2 | `99a0cc70-15db-48a2-8c73-421c92c730ad` (rebuilt from `64f43cff`) | `6e5cb81` (Phase 2) | **SUCCESS**; `staging_smoke.py` **PASS**; pre-rollback share survived (`200`, `lat=26.8467`) |
| 3. Restore to Phase 3 | `a1bac0ec-820a-4d15-9b80-4ec9bf0baee7` (rebuilt from `937dada9`) | `4b813eb` (Phase 3) | **SUCCESS**; `staging_smoke.py` **PASS**; share survived (`200`) → revoked (`DELETE 200`) → confirmed **`410`** |

*Note:* Manual Railway volume snapshots (`create-service-backup`) are a Pro-plan feature; rollback safety relied on additive backward-compatible SQLite migrations (`CREATE TABLE IF NOT EXISTS ops_*`).
