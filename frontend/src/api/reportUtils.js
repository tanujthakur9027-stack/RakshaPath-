import { VEHICLE_PROFILES } from './embeddedEngine';

/**
 * Derive exact vehicle profile from a fleet unit object (fixes AMB-01 showing Car 22cm).
 */
export function deriveUnitVehicleProfile(unit, fallbackType = 'ambulance') {
  const rawClass = (unit?.class_id || unit?.unit_type || fallbackType || 'ambulance').toLowerCase();
  const aliasMap = {
    rescue_truck: 'ndrf_truck',
    fire_tender: 'ndrf_truck',
    boat_truck: 'flood_boat',
  };
  const key = VEHICLE_PROFILES[rawClass] ? rawClass : (aliasMap[rawClass] || 'ambulance');
  return {
    key,
    profile: VEHICLE_PROFILES[key] || VEHICLE_PROFILES.ambulance,
  };
}

/**
 * Auto-suggest Vehicle Accessibility from water depth vs vehicle wading limits.
 */
export function suggestVehicleAccessibility(waterDepthCm) {
  const depth = Number(waterDepthCm || 0);
  const passable = [];
  const blocked = [];

  if (depth <= 20) passable.push('Walking (20cm)');
  else blocked.push('Walking');

  if (depth <= 22) passable.push('Car (22cm)');
  else blocked.push('Car');

  if (depth <= 30) passable.push('Ambulance (30cm)');
  else blocked.push('Ambulance');

  if (depth <= 45) passable.push('4x4 Rapid Response (45cm)');
  else blocked.push('4x4');

  if (depth <= 85) passable.push('NDRF Rescue Truck (85cm)');
  else blocked.push('NDRF Truck');

  if (depth >= 20) passable.push('Flood Boat');

  let suggested = 'passable';
  if (depth > 85) suggested = 'impassable';
  else if (depth > 30) suggested = 'high_clearance_only';

  return { suggested, passable, blocked };
}

/**
 * Format user display names cleanly, avoiding placeholder "abc" or raw lowercase IDs.
 */
export function formatDisplayName(rawName, role = 'citizen') {
  const s = String(rawName || '').trim();
  const roleDefaults = {
    citizen: 'Citizen Traveller',
    field_crew: 'Field Rescue Crew',
    dispatcher: 'EMS Dispatcher',
    commander: 'Command Lead',
    admin: 'System Admin',
  };
  if (!s || s.toLowerCase() === 'abc' || s.toLowerCase() === 'test') {
    return roleDefaults[role] || 'Citizen Traveller';
  }
  const base = s.includes('@') ? s.split('@')[0] : s;
  if (/^[A-Z0-9_-]+$/.test(base)) return base;
  return base
    .split(/[\s._-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

export function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Detect matching city preset from coordinates or district/state.
 */
export function detectCityPreset({ lat, lon, district, state, cityPresets = [] }) {
  if (!Array.isArray(cityPresets) || cityPresets.length === 0) return null;
  const distNorm = String(district || '').trim().toLowerCase();
  if (distNorm) {
    const byDistrict = cityPresets.find(
      (c) =>
        String(c.district || '').toLowerCase() === distNorm ||
        String(c.name || '').toLowerCase() === distNorm ||
        String(c.id || '').toLowerCase() === distNorm
    );
    if (byDistrict) return byDistrict;
  }
  if (lat != null && lon != null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lon))) {
    let best = null;
    let bestKm = Infinity;
    for (const c of cityPresets) {
      if (!Array.isArray(c.coords) || c.coords.length < 2) continue;
      const d = haversineKm(Number(lat), Number(lon), c.coords[1], c.coords[0]);
      if (d < bestKm) {
        bestKm = d;
        best = c;
      }
    }
    if (best && bestKm <= 120) return best;
  }
  const stateNorm = String(state || '').trim().toLowerCase();
  if (stateNorm) {
    const byState = cityPresets.find((c) => String(c.state || '').toLowerCase() === stateNorm);
    if (byState) return byState;
  }
  return null;
}

/**
 * Filter hospitals/shelters so facilities from unrelated distant cities never appear.
 */
export function filterFacilitiesNearRoute(items = [], routeCoords = [], fallbackCenter = null, maxKm = 35) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const anchors = [];
  if (Array.isArray(routeCoords) && routeCoords.length > 0) {
    anchors.push(routeCoords[0]);
    anchors.push(routeCoords[Math.floor(routeCoords.length / 2)]);
    anchors.push(routeCoords[routeCoords.length - 1]);
  } else if (Array.isArray(fallbackCenter) && fallbackCenter.length === 2) {
    anchors.push(fallbackCenter);
  }
  if (anchors.length === 0) return items;

  return items
    .map((item) => {
      if (item.lat == null || item.lon == null) return { item, minDist: 9999 };
      const minDist = Math.min(...anchors.map((a) => haversineKm(item.lat, item.lon, a[1], a[0])));
      return { item, minDist };
    })
    .filter((x) => x.minDist <= maxKm)
    .sort((a, b) => a.minDist - b.minDist)
    .map((x) => ({ ...x.item, distance_km: Math.round(x.minDist * 10) / 10 }));
}

/**
 * Single source of truth for route status badge, ETA visibility, and alerts.
 */
export function deriveRouteStatus(routeData) {
  const safe = routeData?.safe_corridor;
  if (!safe) {
    return {
      code: 'unavailable',
      label: 'Unavailable',
      reason: 'No passable route metrics available for this pair.',
      isBlocked: true,
      showEta: false,
      isEstimated: true,
      badgeClass: 'bg-red-50 text-red-700 border-red-200',
    };
  }

  const isEstimated =
    routeData?.data_quality === 'estimated_fallback' ||
    routeData?.data_quality === 'estimated_shifted_graph' ||
    routeData?.source === 'embedded_edge_fallback';
  const isOsrmOnly = routeData?.data_quality === 'osrm_road_geometry_unverified_hazards';

  // Haversine safety guard: hide ETA if fallback route has >50 km mismatch, >50 km straight-line, or cross-city
  const straightKm = Number(routeData?.straight_line_km || 0);
  const routeDistKm = Number(safe.total_distance_km || 0);
  const isCrossCity = Boolean(routeData?.is_cross_city);
  const hasDistanceMismatch =
    straightKm > 0 &&
    (Math.abs(routeDistKm - straightKm) > 50 || routeDistKm < straightKm * 0.85);
  const isUnsafeFallbackEta =
    (isEstimated || routeData?.is_direct_fallback) &&
    (hasDistanceMismatch || straightKm > 50 || isCrossCity);

  if (safe.is_fully_passable === false) {
    return {
      code: 'blocked',
      label: 'Route Blocked',
      reason: safe.status_reason || 'One or more road segments exceed vehicle safety limits.',
      isBlocked: true,
      showEta: false,
      hasDistanceMismatch,
      isCrossCity,
      isEstimated,
      badgeClass: 'bg-red-50 text-red-700 border-red-200',
    };
  }

  if (isUnsafeFallbackEta) {
    return {
      code: 'mismatch_warning',
      label: 'Unverified Fallback (ETA Hidden)',
      reason: `Cross-city or >50 km distance mismatch detected (straight-line ~${Math.round(straightKm)} km). Live road routing is unavailable — ETA hidden for life-safety.`,
      isBlocked: false,
      showEta: false,
      hasDistanceMismatch: true,
      isCrossCity,
      isEstimated: true,
      badgeClass: 'bg-red-50 text-red-700 border-red-200',
    };
  }

  const mult = Number(safe.average_risk_multiplier || 1.0);
  if (isEstimated || isOsrmOnly) {
    return {
      code: 'estimated',
      label: isOsrmOnly ? 'Estimated Hazards' : 'Estimated (Unverified)',
      reason:
        routeData?.banner ||
        safe.status_reason ||
        'Estimated route, not road-verified against live city closures.',
      isBlocked: false,
      showEta: true,
      hasDistanceMismatch,
      isCrossCity,
      isEstimated: true,
      badgeClass: 'bg-yellow-50 text-yellow-800 border-yellow-200',
    };
  }

  if (mult <= 1.35) {
    return {
      code: 'safe',
      label: 'Safe (Verified)',
      reason: safe.status_reason || 'All segments clear on verified road graph.',
      isBlocked: false,
      showEta: true,
      isEstimated: false,
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  if (mult <= 2.4) {
    return {
      code: 'caution',
      label: 'Caution',
      reason: safe.status_reason || 'Moderate hazard risk along corridor.',
      isBlocked: false,
      showEta: true,
      isEstimated: false,
      badgeClass: 'bg-yellow-50 text-yellow-800 border-yellow-200',
    };
  }
  return {
    code: 'high_risk',
    label: 'High Risk',
    reason: safe.status_reason || 'High hazard severity; proceed only if essential.',
    isBlocked: false,
    showEta: true,
    isEstimated: false,
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
  };
}
