import assert from 'node:assert/strict';
import {
  getDisplayEta,
  getRouteState,
  getRouteLegend,
  selectAlerts,
  formatTimestamp,
  autoDetectPriority,
} from '../src/api/reportUtils.js';

// 1. Out-of-coverage route hides ETA and uses Reference route legend
const oocRoute = {
  out_of_coverage: true,
  straight_line_km: 300.6,
  is_road_verified: false,
  safe_corridor: { total_distance_km: 381, estimated_time_min: 402 },
};
assert.equal(getDisplayEta(oocRoute), null);
const oocState = getRouteState(oocRoute);
assert.equal(oocState.showEta, false);
const oocLegend = getRouteLegend(oocState);
assert.equal(oocLegend.primaryLabel, 'Reference route (dashed)');
assert.equal(oocLegend.isDashed, true);

// 2. Valid in-region route shows ETA
const okRoute = {
  out_of_coverage: false,
  straight_line_km: 8.2,
  is_road_verified: true,
  safe_corridor: { total_distance_km: 10.5, estimated_time_min: 14.2 },
};
assert.ok(getDisplayEta(okRoute) !== null);
assert.equal(getRouteState(okRoute).showEta, true);

// 3. selectAlerts filters simulation incidents in LIVE mode
const liveAlerts = selectAlerts({
  incidents: [
    { id: 'SIM-1', district: 'Agra', is_synthetic: true, data_origin: 'simulation' },
    { id: 'INC-1', district: 'Agra', severity: 3 },
  ],
  district: 'Agra',
  operatingMode: 'live',
});
assert.equal(liveAlerts.totalCount, 1);

// 4. formatTimestamp handles UTC, naive, and date-only
assert.ok(formatTimestamp('2026-11-29T17:15:00Z').display.includes('IST'));
assert.ok(formatTimestamp('2026-11-29T17:15:00').display.includes('IST'));
assert.ok(formatTimestamp('2026-11-29').display.includes('Daily value'));

// 5. autoDetectPriority scales with depth & hazardType
assert.equal(autoDetectPriority({ hazardType: 'flood', waterDepthCm: 10 }).id, 'normal');
assert.equal(autoDetectPriority({ hazardType: 'flood', waterDepthCm: 25 }).id, 'urgent');
assert.equal(autoDetectPriority({ hazardType: 'flood', waterDepthCm: 50 }).id, 'critical');
assert.equal(autoDetectPriority({ hazardType: 'earthquake', waterDepthCm: 0 }).id, 'critical');

console.log('ALL_REPORT_UTILS_TESTS_PASSED');
