# RakshaPath — Phase 7 Security Review

## Verified Controls (Local Suite: 291/291 Passed)
- **Authentication & Sessions:** JWT `jti`, refresh token rotation, server-side revocation on logout, staging account allowlist, and lockout after 5 failed attempts.
- **RBAC & Multi-Org Isolation:** All 22 roles across `alpha` and `beta` organizations tested. Cross-org incident transitions (`403`), cross-org dispatch, cross-org facility edits, and unauthorized role transitions remain blocked.
- **Least-Privilege `ambulance_crew` Update:** Added `ambulance_crew` to `RESOLVE_ROLES` strictly matching its existing `ACK_ROLES` authority for operational completion; it still cannot verify, assign, or close incidents (`COMMAND_ROLES` only).
- **Input Validation:** Optional `ops_facilities` coordinates strictly validated (`lat` ∈ `[-90, 90]`, `lon` ∈ `[-180, 180]`, returning `422` when out of bounds). `extra="forbid"` preserved on all Pydantic schemas.
- **Privacy & Consent:** Explicit location consent required for SOS and GPS tracking; automatic GPS tracking deletion on incident resolve/close; private incident messages restricted to members/command; hotspot grid cells with `<2` incidents suppressed on shared maps; facilities without stored coordinates are never plotted at fake city-center pins.
- **HTTP Hardening:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: geolocation=(self), camera=(), microphone=()` verified by automated tests.
- **External Side Effects:** Real 112/108 dispatch, SMS, email, WhatsApp, and push broadcasts remain strictly disabled.
- **Demo Isolation:** Legacy `App.jsx` demo fallbacks disabled unless explicitly opted in.
- **Secrets Hygiene:** No secrets, tokens, or staging fixture passwords written or committed.
