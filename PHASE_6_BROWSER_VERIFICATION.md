# RakshaPath — Phase 6 Browser Verification

- **Browser:** Chromium (Chrome channel via Playwright)
- **Workflow Exercised:** Login → Lazy chunks loaded (`IntelligencePanel`, `MapView`, `OpsWorkflowPanel`, `CoordinationPanel`) → WebSocket accepted → Live NDMA/Open-Meteo/Overpass `200` → All 6 Intelligence tabs → 6 Viewports → Logout
- **Page Errors:** `0`

| Viewport | Horizontal Overflow (`scrollWidth - clientWidth`) | Result |
|---|---|---|
| `360x740` | `0` px | PASS |
| `390x844` | `0` px | PASS |
| `768x1024` | `0` px | PASS |
| `1024x768` | `0` px | PASS |
| `1280x800` | `0` px | PASS |
| `1440x900` | `0` px | PASS |
