import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { deriveRouteStatus, deriveUnifiedAlerts } from './reportUtils.js';

describe('deriveRouteStatus', () => {
  it('returns no_destination when routeData is null/undefined', () => {
    const st = deriveRouteStatus(null);
    assert.equal(st.code, 'no_destination');
    assert.equal(st.isBlocked, false);
    assert.equal(st.bothBlocked, false);
    assert.equal(st.isUnavailable, false);
  });

  it('returns unavailable (NOT blocked) when routing service returns no safe_corridor', () => {
    const st = deriveRouteStatus({ source: 'osrm' });
    assert.equal(st.code, 'unavailable');
    assert.equal(st.isBlocked, false);
    assert.equal(st.bothBlocked, false);
    assert.equal(st.isUnavailable, true);
    assert.match(st.reason, /Safety cannot be checked/i);
  });

  it('only sets bothBlocked=true when both routes are confirmed closed', () => {
    const onlyPrimary = deriveRouteStatus({
      safe_corridor: { is_fully_passable: false, status_reason: 'Flooded' },
      shortest_naive: { is_fully_passable: true },
    });
    assert.equal(onlyPrimary.code, 'blocked');
    assert.equal(onlyPrimary.isBlocked, true);
    assert.equal(onlyPrimary.bothBlocked, false);

    const both = deriveRouteStatus({
      safe_corridor: { is_fully_passable: false },
      shortest_naive: { is_fully_passable: false },
    });
    assert.equal(both.code, 'blocked');
    assert.equal(both.bothBlocked, true);
    assert.equal(both.label, 'Both routes blocked');
  });
});

describe('deriveUnifiedAlerts', () => {
  it('sums active predictive alerts and unresolved matching-district incidents consistently', () => {
    const res = deriveUnifiedAlerts({
      routeAlerts: {
        alerts: [
          { alert_id: 'a1', is_synthetic: false },
          { alert_id: 'a2', is_synthetic: true },
        ],
      },
      incidents: [
        { id: 'i1', status: 'reported', district: 'lucknow', is_synthetic: false },
        { id: 'i2', status: 'resolved', district: 'lucknow', is_synthetic: false },
        { id: 'i3', status: 'reported', district: 'varanasi', is_synthetic: false },
      ],
      district: 'lucknow',
      operatingMode: 'hybrid',
    });
    assert.equal(res.predictive.length, 2);
    assert.equal(res.incidents.length, 1);
    assert.equal(res.totalCount, 3);

    const liveOnly = deriveUnifiedAlerts({
      routeAlerts: { alerts: [{ alert_id: 'a1', is_synthetic: false }, { alert_id: 'a2', is_synthetic: true }] },
      incidents: [{ id: 'i1', status: 'reported', district: 'lucknow', is_synthetic: false }],
      district: 'lucknow',
      operatingMode: 'live',
    });
    assert.equal(liveOnly.predictive.length, 1);
    assert.equal(liveOnly.totalCount, 2);
  });
});
