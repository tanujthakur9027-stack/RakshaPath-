import { VEHICLE_PROFILES } from './embeddedEngine.js';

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
 * Auto-suggest Vehicle Accessibility from water depth vs vehicle wading limits,
 * enforcing a configurable safety margin (default 25%: clearance >= depth * 1.25).
 */
export function suggestVehicleAccessibility(waterDepthCm, safetyMargin = 0.25) {
  const depth = Number(waterDepthCm || 0);
  const requiredClearance = depth * (1 + safetyMargin);
  const passable = [];
  const blocked = [];

  const checks = [
    { label: 'Walking', clearance: 20 },
    { label: 'Car', clearance: 22 },
    { label: 'Ambulance', clearance: 30 },
    { label: 'Fire Tender', clearance: 50 },
    { label: 'High-Clearance Rescue Truck', clearance: 60 },
  ];

  for (const c of checks) {
    if (c.clearance >= requiredClearance) {
      passable.push(c.label);
    } else {
      blocked.push(`${c.label} — Not recommended`);
    }
  }

  if (depth >= 20) passable.push('Flood Boat');

  let suggested = 'passable';
  if (requiredClearance > 60) suggested = 'impassable';
  else if (requiredClearance > 30) suggested = 'high_clearance_only';

  return {
    suggested,
    passable,
    blocked,
    safety_margin_pct: Math.round(safetyMargin * 100),
    note: 'Crew-reported depth may be inaccurate; 25% safety margin applied.',
  };
}

/**
 * Single connectivity/status store helper.
 * Allowed header states: 'Live', 'Reconnecting', 'Offline', 'Demo data'.
 */
export function deriveConnectivityStatus({
  isOnline = true,
  wsStatus = 'disconnected',
  operatingMode = 'simulation',
} = {}) {
  if (!isOnline) {
    return { label: 'Offline', tone: 'bg-red-50 text-red-800 border-red-300', dot: 'bg-red-600' };
  }
  if (operatingMode !== 'live_verified') {
    return { label: 'Demo data', tone: 'bg-amber-50 text-amber-900 border-amber-300', dot: 'bg-amber-500' };
  }
  if (wsStatus === 'connected') {
    return { label: 'Live', tone: 'bg-emerald-50 text-emerald-800 border-emerald-300', dot: 'bg-emerald-600' };
  }
  return { label: 'Reconnecting', tone: 'bg-yellow-50 text-yellow-900 border-yellow-300', dot: 'bg-amber-500' };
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

/**
 * Single ETA calculator used across headline, route card, dock, and telemetry.
 * Uses backend/config/vehicle_profiles.yaml base speeds and flood speed penalty.
 */
export function computeConsistentEta(distanceKm, vehicleType = 'car', floodSpeedFactor = 1.0) {
  const dist = Number(distanceKm || 0);
  if (!Number.isFinite(dist) || dist <= 0) return 0;
  const profile = VEHICLE_PROFILES[vehicleType] || VEHICLE_PROFILES.car;
  const maxSpeed = Number(profile?.base_speed_kmh || 40);
  const safeFactor = Math.max(0.2, Math.min(1.0, Number(floodSpeedFactor || 1.0)));
  const effectiveSpeed = maxSpeed * safeFactor;
  return Math.round((dist / effectiveSpeed) * 60 * 10) / 10;
}

/**
 * Single alerts selector so Header badge, Alerts page, Route page, and Dock agree.
 */
export function deriveUnifiedAlerts({ routeAlerts = null, incidents = [], district = '', operatingMode = 'hybrid' } = {}) {
  const rawPred = Array.isArray(routeAlerts?.alerts) ? routeAlerts.alerts : [];
  const pred = operatingMode === 'live'
    ? rawPred.filter((a) => !a.is_synthetic && !a.is_demo)
    : rawPred;
  const normDist = String(district || '').trim().toLowerCase();
  const regionIncidents = (Array.isArray(incidents) ? incidents : []).filter(
    (inc) =>
      inc.status !== 'resolved' &&
      (operatingMode !== 'live' || (!inc.is_synthetic && inc.data_origin !== 'simulation')) &&
      (!normDist || !inc.district || String(inc.district).toLowerCase() === normDist)
  );
  return {
    predictive: pred,
    incidents: regionIncidents,
    totalCount: pred.length + regionIncidents.length,
  };
}

/**
 * Single time formatter:
 * - Naive ISO strings without timezone (e.g. "2026-11-30T08:30") are parsed as UTC.
 * - Handles date-only / dailyOnly (e.g. GloFAS) -> "Daily value for 30 Nov".
 * - Never returns "Invalid Date".
 */
export function formatTimestamp(value, { dailyOnly = false } = {}) {
  if (!value) return { display: 'Never', short: 'Never', relative: 'Never', utcTooltip: 'Never' };
  const raw = String(value).trim();
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw);
  const hasTz = /([zZ]|[+-]\d{2}:?\d{2})$/.test(raw);
  const normalized = !isDateOnly && !hasTz && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw) ? `${raw}Z` : raw;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) {
    return { display: 'Unknown', short: 'Unknown', relative: 'Unknown', utcTooltip: raw };
  }
  if (dailyOnly || isDateOnly) {
    const dayStr = d.toLocaleDateString('en-IN', { timeZone: 'UTC', day: '2-digit', month: 'short' });
    return {
      display: `Daily value for ${dayStr}`,
      short: `Daily (${dayStr})`,
      relative: dayStr,
      utcTooltip: `UTC: ${d.toISOString()}`,
    };
  }
  const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  const rel =
    diffSec < 60
      ? `${diffSec}s ago`
      : diffSec < 3600
      ? `${Math.floor(diffSec / 60)}m ago`
      : diffSec < 86400
      ? `${Math.floor(diffSec / 3600)}h ago`
      : `${Math.floor(diffSec / 86400)}d ago`;
  const ist = d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return {
    display: `${ist} IST (${rel})`,
    short: `${ist} IST`,
    relative: rel,
    utcTooltip: `UTC: ${d.toISOString()}`,
  };
}

export const formatTimestampIST = formatTimestamp;

/**
 * Single ETA display gate:
 * Returns null when route is out of coverage, cross-city, estimated/straight-line,
 * blocked, or fails Haversine sanity check. Otherwise returns consistent ETA in minutes.
 */
export function getDisplayEta(routeData, vehicleId = 'car') {
  if (!routeData?.safe_corridor) return null;
  const status = deriveRouteStatus(routeData);
  if (!status.showEta || status.isBlocked || status.isOutOfCoverage || status.isInvalid) {
    return null;
  }
  const distKm = Number(routeData.safe_corridor.total_distance_km || 0);
  if (!Number.isFinite(distKm) || distKm <= 0) return null;
  if (routeData.safe_corridor.estimated_transit_time_min != null && routeData.is_road_verified) {
    return Math.round(Number(routeData.safe_corridor.estimated_transit_time_min) * 10) / 10;
  }
  const profile = VEHICLE_PROFILES[vehicleId] || VEHICLE_PROFILES.car;
  const floodFactor = Number(profile?.flood_speed_penalty_factor || 0.65);
  return computeConsistentEta(distKm, vehicleId, routeData.source === 'osrm' ? 0.85 : floodFactor);
}

export function getRouteState(routeData, vehicleId = 'car') {
  const status = deriveRouteStatus(routeData);
  const etaMin = getDisplayEta(routeData, vehicleId);
  let title = 'Reference Road Route (not safety-checked)';
  if (status.isBlocked) title = 'Route Blocked — Do Not Proceed';
  else if (status.isOutOfCoverage || status.isInvalid || status.code === 'straight_line_estimate') {
    title = 'Reference Road Route (not safety-checked)';
  } else if (routeData?.is_road_verified && !status.isEstimated) {
    title = 'Recommended Safe Route';
  } else if (status.isEstimated) {
    title = 'Suggested Route (hazards unverified)';
  }
  return {
    ...status,
    title,
    etaMin,
    etaLabel: etaMin != null ? `${etaMin} min` : 'ETA unavailable',
    distanceKind: status.code === 'straight_line_estimate' ? 'straight-line' : 'by road',
  };
}

export function getRouteLegend(routeState) {
  const isOut = Boolean(routeState?.isOutOfCoverage || routeState?.isInvalid || routeState?.code === 'straight_line_estimate');
  const isVerified = Boolean(routeState?.code === 'safe' || routeState?.code === 'caution' || routeState?.code === 'high_risk');
  return {
    primaryLabel: isOut
      ? 'Reference route (dashed)'
      : isVerified
      ? 'Recommended route'
      : 'Suggested route (unverified)',
    primaryColor: isOut ? '#64748b' : '#F28C45',
    isDashed: isOut,
    alternativeLabel: 'Alternative',
    hazardLabel: 'Hazard',
  };
}

export function autoDetectPriority({ hazardType = 'flood', waterDepthCm = 0, severity = 2 } = {}) {
  const depth = Number(waterDepthCm || 0);
  const sev = Number(severity || 2);
  if (depth >= 45 || sev >= 4 || hazardType === 'earthquake' || hazardType === 'landslide') {
    return { id: 'critical', severity: 5, label: 'Critical (Auto-detected)', reason: 'High depth/severity or structural hazard' };
  }
  if (depth >= 20 || sev >= 3 || hazardType === 'cyclone') {
    return { id: 'urgent', severity: 3, label: 'Urgent (Auto-detected)', reason: 'Moderate water/hazard level' };
  }
  return { id: 'normal', severity: 2, label: 'Normal (Auto-detected)', reason: 'Low/baseline hazard level' };
}

export function selectAlerts({ routeAlerts = null, incidents = [], district = '', operatingMode = 'hybrid' } = {}) {
  return deriveUnifiedAlerts({ routeAlerts, incidents, district, operatingMode });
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
  if (routeData == null) {
    return {
      code: 'no_destination',
      label: 'No destination chosen',
      reason: 'Choose a destination to check route availability and hazard warnings.',
      isBlocked: false,
      bothBlocked: false,
      isUnavailable: false,
      showEta: false,
      allowNavigation: false,
      isEstimated: false,
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
    };
  }
  const safe = routeData?.safe_corridor;
  if (!safe) {
    return {
      code: 'unavailable',
      label: 'Routing service unavailable',
      reason: 'Safety cannot be checked because the routing service is unavailable. Retry or call 112 in an emergency.',
      isBlocked: false,
      bothBlocked: false,
      isUnavailable: true,
      showEta: false,
      allowNavigation: false,
      isEstimated: true,
      badgeClass: 'bg-amber-50 text-amber-900 border-amber-300',
    };
  }

  const isEstimated =
    routeData?.data_quality === 'estimated_fallback' ||
    routeData?.data_quality === 'estimated_shifted_graph' ||
    routeData?.source === 'embedded_edge_fallback';
  const isOsrmOnly = routeData?.data_quality === 'osrm_road_geometry_unverified_hazards';

  // Haversine safety guard:
  // 1. A road route can never be shorter than straight-line Haversine distance.
  // 2. If origin & destination are outside supported region radius (>50 km) or cross-city without verified road graph -> Out of coverage.
  // 3. If fallback straight-line estimate (no road graph / no OSRM) -> hide ETA and block guided navigation.
  const straightKm = Number(routeData?.straight_line_km || 0);
  const routeDistKm = Number(safe.total_distance_km || 0);
  const isCrossCity = Boolean(routeData?.is_cross_city);
  const isInvalidDistance = straightKm > 0.5 && routeDistKm > 0 && routeDistKm < straightKm * 0.99;
  const hasDistanceMismatch =
    straightKm > 0 &&
    (Math.abs(routeDistKm - straightKm) > 50 || isInvalidDistance);
  const isOutOfCoverage =
    Boolean(routeData?.out_of_coverage) ||
    straightKm > 50 ||
    (isCrossCity && !routeData?.is_road_verified);

  if (safe.is_fully_passable === false) {
    const bothBlocked =
      routeData?.both_routes_closed === true ||
      routeData?.shortest_naive?.is_fully_passable === false;
    return {
      code: 'blocked',
      label: bothBlocked ? 'Both routes blocked' : 'Route Blocked',
      reason: safe.status_reason || 'One or more road segments exceed vehicle safety limits.',
      isBlocked: true,
      bothBlocked,
      isUnavailable: false,
      showEta: false,
      allowNavigation: false,
      hasDistanceMismatch,
      isCrossCity,
      isEstimated,
      badgeClass: 'bg-red-50 text-red-700 border-red-200',
    };
  }

  if (isOutOfCoverage) {
    return {
      code: 'out_of_coverage',
      label: 'Out of Coverage',
      reason: `Origin and destination are ~${Math.round(straightKm)} km apart (outside the 50 km supported region radius). Select a nearby hospital or shelter.`,
      isBlocked: false,
      isOutOfCoverage: true,
      showEta: false,
      allowNavigation: false,
      hasDistanceMismatch: true,
      isCrossCity,
      isEstimated: true,
      badgeClass: 'bg-red-50 text-red-700 border-red-200',
    };
  }

  if (isInvalidDistance) {
    return {
      code: 'invalid_route',
      label: 'Invalid Route Estimate',
      reason: `Reported distance (${routeDistKm} km) is shorter than straight-line Haversine (${straightKm} km). Route rejected for safety.`,
      isBlocked: false,
      isInvalid: true,
      showEta: false,
      allowNavigation: false,
      hasDistanceMismatch: true,
      isCrossCity,
      isEstimated: true,
      badgeClass: 'bg-red-50 text-red-700 border-red-200',
    };
  }

  if (isEstimated || routeData?.is_direct_fallback) {
    return {
      code: 'straight_line_estimate',
      label: 'Straight-line estimate, not a road route',
      reason:
        routeData?.banner ||
        'Estimated straight-line corridor without verified road graph. ETA hidden and guided navigation disabled.',
      isBlocked: false,
      showEta: false,
      allowNavigation: false,
      hasDistanceMismatch,
      isCrossCity,
      isEstimated: true,
      badgeClass: 'bg-yellow-50 text-yellow-800 border-yellow-200',
    };
  }

  const mult = Number(safe.average_risk_multiplier || 1.0);
  if (isOsrmOnly) {
    return {
      code: 'estimated',
      label: 'Estimated Hazards (OSRM Roads)',
      reason:
        routeData?.banner ||
        safe.status_reason ||
        'Road geometry from OSRM; live flood hazards estimated.',
      isBlocked: false,
      showEta: true,
      allowNavigation: true,
      hasDistanceMismatch,
      isCrossCity,
      isEstimated: true,
      badgeClass: 'bg-yellow-50 text-yellow-800 border-yellow-200',
    };
  }

  if (mult <= 1.35) {
    return {
      code: 'safe',
      label: 'No confirmed blockage in available data',
      reason: safe.status_reason || 'No active hazard reported in available data.',
      isBlocked: false,
      showEta: true,
      allowNavigation: true,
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
      allowNavigation: true,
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
    allowNavigation: true,
    isEstimated: false,
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
  };
}
