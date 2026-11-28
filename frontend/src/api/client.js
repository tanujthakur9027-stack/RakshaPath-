/**
 * RakshaPath 3.0 Unified API Client
 * Communicates with FastAPI backend (with Bearer auth & WebSocket sync) and
 * provides transparent Embedded Engine fallback for standalone Vercel Edge demos.
 */
import {
  NETWORK_NODES,
  CITY_PRESETS,
  INITIAL_RESCUE_FLEET,
  INITIAL_INCIDENTS,
  computeUnifiedRoute,
  calculateHazardRisk,
} from './embeddedEngine';
import { realtimeClient } from './realtimeClient';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';
const AUTH_STORAGE_KEY = 'rakshapath_auth_session';
const OFFLINE_REPORTS_KEY = 'rakshapath_offline_field_reports';

let isBackendAvailable = null;

async function checkBackend() {
  try {
    const res = await fetch(`${API_BASE}/`, { method: 'GET', signal: AbortSignal.timeout(2500) });
    isBackendAvailable = res.ok;
  } catch {
    isBackendAvailable = false;
  }
  return isBackendAvailable;
}

function getStoredSession() {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveStoredSession(session) {
  try {
    if (session) localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // ignore storage limits
  }
}

function authHeaders(extra = {}) {
  const session = getStoredSession();
  const headers = { ...extra };
  if (session?.access_token) {
    headers.Authorization = `Bearer ${session.access_token}`;
  }
  return headers;
}

async function apiFetch(path, options = {}, timeoutMs = 5000) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: authHeaders(options.headers || {}),
    signal: options.signal || AbortSignal.timeout(timeoutMs),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.detail || `HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  isBackendAvailable = true;
  return data;
}

// Local fallback stores for standalone edge mode
const dynamicIncidents = [...INITIAL_INCIDENTS];
const localFieldReports = [];
const localActivityFeed = [];

export const api = {
  getSession: () => getStoredSession(),

  login: async ({ userId, role, displayName, unitId }) => {
    try {
      const data = await apiFetch('/auth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: userId,
          role,
          display_name: displayName || userId,
          unit_id: unitId || null,
        }),
      });
      const session = { access_token: data.access_token, user: data.user };
      saveStoredSession(session);
      return session;
    } catch {
      const fallbackSession = {
        access_token: null,
        user: {
          user_id: userId,
          role,
          display_name: displayName || userId,
          unit_id: unitId || null,
          permissions: [],
        },
        offline_mode: true,
      };
      saveStoredSession(fallbackSession);
      return fallbackSession;
    }
  },

  logout: () => {
    saveStoredSession(null);
  },

  checkStatus: async (force = false) => {
    const online = await checkBackend(force);
    return {
      online,
      mode: online ? 'ONLINE (FastAPI 3.0 Gateway)' : 'EMBEDDED EDGE FALLBACK (Backend Offline)',
    };
  },

  getOperatingMode: async () => {
    try {
      return await apiFetch('/mode', {}, 1500);
    } catch {
      return {
        success: true,
        mode: 'simulation',
        description: 'Embedded frontend simulation fallback (FastAPI backend unreachable).',
        allows_synthetic: true,
        live_only: false,
      };
    }
  },

  setOperatingMode: async (mode, reason = '', regionId = 'prayagraj') => {
    return await apiFetch(`/mode?region_id=${encodeURIComponent(regionId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, reason }),
    }, 8000);
  },

  getModeComparison: async () => {
    try {
      return await apiFetch('/mode/comparison');
    } catch {
      return null;
    }
  },

  getOpsStatus: async () => {
    try {
      return await apiFetch('/ops/status', {}, 2500);
    } catch {
      return {
        success: false,
        api_status: 'unreachable',
        version: '3.0.0-edge-fallback',
        operating_mode: { mode: 'simulation', description: 'Backend offline' },
        websocket: { active_connections: 0, online_dispatchers: [] },
        external_adapters: [],
        sensors_summary: { total: 0, online: 0, delayed: 0, offline: 0 },
        background_worker: { running: false },
      };
    }
  },

  getAuditLogs: async (limit = 100) => {
    return await apiFetch(`/audit/logs?limit=${limit}`);
  },

  // ----------------- REGIONS, NODES, HOSPITALS, FLEET -----------------

  getRegions: async () => {
    try {
      const data = await apiFetch('/regions', {}, 1200);
      return Array.isArray(data) ? data : (data.regions || []);
    } catch {
      return CITY_PRESETS.map((c) => ({
        id: c.id,
        name: c.name,
        state: c.state,
        district: c.district,
        center: c.coords,
        defaultOrigin: c.defaultOrigin,
        defaultDest: c.defaultDest,
      }));
    }
  },

  getNodes: async (region = 'lucknow') => {
    try {
      const data = await apiFetch(`/nodes?region_id=${region}`, {}, 1200);
      return Array.isArray(data) ? data : (data.features || data.nodes || []);
    } catch {
      const preset = CITY_PRESETS.find((p) => p.id === region) || CITY_PRESETS[1];
      return Object.entries(NETWORK_NODES)
        .filter(([_, d]) => d.state === preset.state || d.district === preset.district)
        .map(([id, d]) => ({ id, ...d }));
    }
  },

  getHospitals: async (region = 'lucknow') => {
    try {
      const data = await apiFetch(`/hospitals?region_id=${region}`, {}, 1200);
      const list = Array.isArray(data) ? data : (data.hospitals || []);
      return list.map((h) => ({
        ...h,
        beds_trauma_avail: h.trauma_beds_available ?? h.beds_trauma_avail ?? 12,
        beds_icu_avail: h.icu_beds_available ?? h.beds_icu_avail ?? 15,
        beds_general_avail: h.general_beds_available ?? h.beds_general_avail ?? 60,
      }));
    } catch {
      const preset = CITY_PRESETS.find((p) => p.id === region) || CITY_PRESETS[1];
      return Object.entries(NETWORK_NODES)
        .filter(([_, d]) => d.category === 'Hospital' && (d.state === preset.state || d.district === preset.district))
        .map(([id, d]) => ({
          id,
          name: d.name,
          lat: d.lat,
          lon: d.lon,
          beds_trauma_avail: 16,
          beds_icu_avail: 18,
          beds_general_avail: 72,
          bed_availability_verified: false,
          bed_availability_source: 'demonstration_seed',
          bed_availability_notice: 'Reference capacity (Live HMIS not integrated)',
        }));
    }
  },

  getShelters: async (regionId = null) => {
    try {
      const q = regionId ? `?region_id=${regionId}` : '';
      const data = await apiFetch(`/shelters${q}`, {}, 1500);
      return data.shelters || [];
    } catch {
      return [];
    }
  },

  updateShelter: async (shelterId, capacityUsed, status = null) => {
    return await apiFetch(`/shelters/${shelterId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ capacity_used: capacityUsed, status }),
    });
  },

  getFleet: async (region = 'lucknow') => {
    try {
      const data = await apiFetch(`/fleet?region_id=${region}`, {}, 1200);
      return Array.isArray(data) ? data : (data.fleet || []);
    } catch {
      const preset = CITY_PRESETS.find((p) => p.id === region) || CITY_PRESETS[1];
      return INITIAL_RESCUE_FLEET.filter((u) => u.state === preset.state || u.district === preset.district).map((u) => ({
        ...u,
        unit_id: u.id,
        gps_source: 'station_base',
        live_gps_available: false,
      }));
    }
  },

  // ----------------- INCIDENTS & COLLABORATION -----------------

  getIncidents: async (region = 'lucknow', disasterType = 'flood') => {
    try {
      const data = await apiFetch(`/incidents?region_id=${region}&disaster_type=${disasterType}`, {}, 1500);
      return Array.isArray(data) ? data : (data.incidents || []);
    } catch {
      return dynamicIncidents;
    }
  },

  createIncident: async (incidentData) => {
    try {
      const data = await apiFetch('/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lat: incidentData.lat,
          lon: incidentData.lon,
          incident_type: incidentData.incident_type || 'medical_emergency',
          disaster_type: incidentData.disaster_type || 'flood',
          severity: typeof incidentData.severity === 'number' ? incidentData.severity : 4,
          description: incidentData.description || incidentData.title || 'Emergency Incident',
          region_id: incidentData.region_id || 'prayagraj',
        }),
      });
      return data.incident || data;
    } catch {
      const newInc = {
        id: `LOC-${dynamicIncidents.length + 1}`,
        ...incidentData,
        status: 'pending',
      };
      dynamicIncidents.unshift(newInc);
      realtimeClient.publishLocalFallback('incident.created', { incident: newInc });
      return newInc;
    }
  },

  claimIncident: async (incidentId, forceOverride = false) => {
    return await apiFetch(`/incidents/${incidentId}/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl_minutes: 15, force_override: forceOverride }),
    });
  },

  releaseIncident: async (incidentId) => {
    return await apiFetch(`/incidents/${incidentId}/release`, { method: 'POST' });
  },

  updateIncidentPriority: async (incidentId, severity, reason = '') => {
    return await apiFetch(`/incidents/${incidentId}/priority`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ severity, reason }),
    });
  },

  resolveIncident: async (incidentId, resolutionNotes = 'Resolved by command') => {
    return await apiFetch(`/incidents/${incidentId}/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resolution_notes: resolutionNotes }),
    });
  },

  getCommandCenterState: async (regionId = 'prayagraj') => {
    try {
      return await apiFetch(`/command-center/state?region_id=${regionId}`, {}, 2000);
    } catch {
      return {
        success: false,
        online_dispatchers: [],
        activity_feed: localActivityFeed,
        assignment_history: [],
        pending_reoptimizations: [],
        pending_route_confirmations: [],
      };
    }
  },

  triggerReoptimization: async (regionId = 'prayagraj', reason = 'Manual optimization') => {
    return await apiFetch(`/dispatch/reoptimize?region_id=${regionId}&reason=${encodeURIComponent(reason)}`, {
      method: 'POST',
    });
  },

  decideReoptimizationProposal: async (proposalId, decision, notes = '') => {
    return await apiFetch(`/dispatch/proposals/${proposalId}/decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, notes }),
    });
  },

  // ----------------- GPS TRACKING & FIELD REPORTING -----------------

  sendCrewGPS: async (payload) => {
    try {
      return await apiFetch('/telemetry/gps', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      if (err.status === 403 || err.status === 404 || err.status === 401) {
        return { success: false, error: err.message, status: err.status };
      }
      realtimeClient.publishLocalFallback('crew.location_updated', payload, payload.region_id);
      return { success: true, fallback: true, telemetry: payload };
    }
  },

  confirmRouteChange: async (payload) => {
    return await apiFetch('/telemetry/route-confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  getOfflineFieldReports: () => {
    try {
      return JSON.parse(localStorage.getItem(OFFLINE_REPORTS_KEY) || '[]');
    } catch {
      return [];
    }
  },

  queueOfflineFieldReport: (reportObj) => {
    const list = api.getOfflineFieldReports();
    const item = {
      ...reportObj,
      client_report_id: reportObj.client_report_id || `OFF-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      queued_at: new Date().toISOString(),
    };
    list.push(item);
    localStorage.setItem(OFFLINE_REPORTS_KEY, JSON.stringify(list));
    return item;
  },

  submitFieldReport: async (reportPayload, photoFile = null, voiceBlob = null) => {
    const clientReportId = reportPayload.client_report_id || `REP-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const form = new FormData();
    Object.entries({ ...reportPayload, client_report_id: clientReportId }).forEach(([k, v]) => {
      if (v !== undefined && v !== null) form.append(k, String(v));
    });
    if (photoFile) form.append('photo', photoFile);
    if (voiceBlob) form.append('voice_note', voiceBlob, 'voice_note.webm');

    try {
      return await apiFetch('/reports/field', { method: 'POST', body: form }, 5000);
    } catch {
      const queued = api.queueOfflineFieldReport({ ...reportPayload, client_report_id: clientReportId });
      localFieldReports.unshift({ ...queued, verification_status: 'pending_offline' });
      return { success: true, queued_offline: true, report: queued };
    }
  },

  syncOfflineFieldReports: async () => {
    const pending = api.getOfflineFieldReports();
    if (!pending.length) return { synced: 0, remaining: 0 };
    const remaining = [];
    let synced = 0;
    for (const item of pending) {
      try {
        const form = new FormData();
        Object.entries(item).forEach(([k, v]) => {
          if (v !== undefined && v !== null && k !== 'queued_at') form.append(k, String(v));
        });
        await apiFetch('/reports/field', { method: 'POST', body: form }, 4000);
        synced += 1;
      } catch {
        remaining.push(item);
      }
    }
    localStorage.setItem(OFFLINE_REPORTS_KEY, JSON.stringify(remaining));
    return { synced, remaining: remaining.length };
  },

  getFieldReports: async (regionId = null, status = null) => {
    try {
      const params = new URLSearchParams();
      if (regionId) params.set('region_id', regionId);
      if (status) params.set('status', status);
      const data = await apiFetch(`/reports/field?${params.toString()}`);
      return data.reports || [];
    } catch {
      return localFieldReports;
    }
  },

  verifyFieldReport: async (reportId, status, notes = '') => {
    return await apiFetch(`/reports/field/${reportId}/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, notes }),
    });
  },

  // ----------------- SENSORS, ALERTS, NATIONAL & SOS -----------------

  getSensors: async (regionId = null) => {
    try {
      const q = regionId ? `?region_id=${regionId}` : '';
      return await apiFetch(`/sensors${q}`);
    } catch {
      return { success: false, sensors: [], external_sources: [] };
    }
  },

  syncExternalSensors: async (regionId = 'prayagraj') => {
    return await apiFetch(`/sensors/sync?region_id=${regionId}`, { method: 'POST' }, 8000);
  },

  ingestSensorObservation: async (sensorId, payload) => {
    return await apiFetch(`/sensors/${sensorId}/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },

  getPredictiveRouteAlerts: async (regionId = 'prayagraj', vehicle = 'ambulance', hour = 1.0) => {
    try {
      return await apiFetch(`/predictions/route-alerts?region_id=${regionId}&vehicle=${vehicle}&hour=${hour}`);
    } catch {
      return { success: false, data_sufficiency: 'insufficient', alerts: [], reason: 'Backend offline' };
    }
  },

  getCivilianSafetySummary: async (regionId = 'prayagraj', disasterType = 'flood') => {
    try {
      return await apiFetch(`/civilian/safety-summary?region_id=${regionId}&disaster_type=${disasterType}`);
    } catch {
      return null;
    }
  },

  getLiveWeather: async (regionId = 'prayagraj') => {
    try {
      return await apiFetch(`/weather/live?region_id=${regionId}`, {}, 7000);
    } catch {
      return null;
    }
  },

  getNationalDashboard: async () => {
    try {
      return await apiFetch('/national/dashboard', {}, 5000);
    } catch {
      return null;
    }
  },

  evaluateHazard: (waterDepth, damage, debris, vehicleType) => {
    return calculateHazardRisk(waterDepth, damage, debris, vehicleType);
  },

  computeRoute: async (
    source,
    target,
    vehicle,
    waterDepth,
    damage,
    debris,
    incidents,
    regionId = 'prayagraj',
    disasterType = 'flood',
    options = {}
  ) => {
    const origNode = NETWORK_NODES[source];
    const destNode = NETWORK_NODES[target];
    const customOrigin = options?.originCoords; // [lon, lat]
    const customDest = options?.destCoords; // [lon, lat]
    const originLat = customOrigin ? customOrigin[1] : origNode?.lat;
    const originLon = customOrigin ? customOrigin[0] : origNode?.lon;
    const destLat = customDest ? customDest[1] : destNode?.lat;
    const destLon = customDest ? customDest[0] : destNode?.lon;

    // Map citizen modes ('walking', 'car') onto supported backend road-clearance class while tuning speed accurately
    const backendVehicle =
      vehicle === 'walking' || vehicle === 'car' ? 'ambulance' : vehicle;

    if (originLat != null && originLon != null && destLat != null && destLon != null) {
      try {
        const res = await apiFetch('/api/route', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            region_id: regionId,
            origin_lat: originLat,
            origin_lon: originLon,
            dest_lat: destLat,
            dest_lon: destLon,
            vehicle_type: backendVehicle,
            disaster_type: disasterType,
            severity: options?.severity || 3,
            water_depth_cm: waterDepth,
            damage_level: damage,
            debris_level: debris,
          }),
        }, 4500);
        if (res?.safe_corridor) {
          if (vehicle === 'walking' && res.safe_corridor.total_distance_km) {
            const walkMins = Math.max(2, Math.round((res.safe_corridor.total_distance_km / 4.8) * 60));
            return {
              ...res,
              safe_corridor: {
                ...res.safe_corridor,
                estimated_transit_time_min: walkMins,
              },
            };
          }
          return res;
        }
      } catch {
        // fall through to embedded edge fallback when backend is offline or origin is outside road graph
      }
    }
    const fallback = computeUnifiedRoute(source, target, vehicle, waterDepth, damage, debris, incidents || dynamicIncidents);
    return { ...fallback, source: 'embedded_edge_fallback' };
  },

  sendCivilianSOS: async (data) => {
    try {
      return await apiFetch('/civilian/sos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_confirmed: true, ...data }),
      });
    } catch {
      return {
        success: true,
        status: 'OFFLINE_FALLBACK',
        sos_id: 'SOS-' + Math.floor(100000 + Math.random() * 900000),
        delivery_status: 'queued_local_offline_dial_112_108',
        message: 'Backend unreachable. Use offline 112 / 108 dialer or SMS fallback below.',
        offline_fallback: {
          dial_112: 'tel:112',
          dial_108: 'tel:108',
          sms_payload: `SOS | Lat:${data.lat?.toFixed(5)} Lon:${data.lon?.toFixed(5)} | ${data.hazard_type}`,
          instructions: [
            'Dial 112 or 108 immediately via cellular voice.',
            'Send your coordinates via SMS to your emergency contacts.',
          ],
        },
      };
    }
  },
};
