# RakshaPath Staging Rollback & JWT Rotation Report

- **Date (UTC):** 2026-12-25T14:20:00Z
- **JWT Rotation (Hosted Staging):** **BLOCKED / UNTESTED** — Railway staging backend could not be provisioned due to free-plan limit (`Free plan resource provision limit exceeded. Please upgrade to provision more resources!`). Never rotated production secrets.
- **Rollback (Hosted Staging):** **BLOCKED / UNTESTED** — No Railway staging deployment exists yet.
- **Vercel Staging Rollback Target:** Project `rakshapath-staging-frontend` (`prj_zIrFeP8EHvfkzfOVjl9W2Ht4NkFZ`), initial deployment `dpl_6Uhm1JRYrJsSCiZJRomuCruYVNUk` (`https://rakshapath-staging-frontend-48zo6t5ml.vercel.app`), built from `codex/phase1-stabilization` commit `95eca84b6dcab74577913079679106dd33e68497`.
- **Prepared Procedure:** Once Railway staging is provisioned, execute the JWT rotation and rollback steps in `STAGING_DEPLOYMENT_GUIDE.md` and `PHASE_1_DEPLOYMENT_HANDOFF.md`, snapshot `/data` before recovery, verify old tokens return `401`, and re-run `scripts/staging_smoke.py`.
