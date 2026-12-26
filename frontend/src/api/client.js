/**
 * RakshaPath 3.0 Unified API Client
 * Communicates with FastAPI backend (with Bearer auth & WebSocket sync) and
 * permits Embedded Engine fallbacks only when explicitly enabled for demos.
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
import { haversineKm, computeConsistentEta } from './reportUtils';

const CONFIGURED_API_BASE = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '');
if (import.meta.env.PROD && !CONFIGURED_API_BASE) {
  throw new Error('VITE_API_BASE_URL is required for production builds.');
}
const API_BASE = CONFIGURED_API_BASE || 'http://localhost:8000';
const OSRM_BASE = import.meta.env.VITE_OSRM_BASE_URL || 'https://router.project-osrm.org';
const DEMO_FALLBACKS_ENABLED = import.meta.env.VITE_ENABLE_DEMO_FALLBACKS === 'true';
const AUTH_STORAGE_KEY = 'rakshapath_auth_session';
const OFFLINE_REPORTS_KEY = 'rakshapath_offline_field_reports';
const OSRM_ROUTE_CACHE = new Map();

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
  const data = res.status === 204 ? null : await res.json().catch(error => {
    if (res.ok) throw error;
    return {};
  });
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
  baseUrl: API_BASE,
  getAuthHeaders: authHeaders,
  getSession: () => getStoredSession(),

  login: async ({ password, signup, userId, role, displayName, unitId }) => {
    try {
      if (signup && !DEMO_FALLBACKS_ENABLED) throw new Error('Registration unavailable. Use an existing account.');
      const data = await apiFetch(DEMO_FALLBACKS_ENABLED ? '/auth/token' : '/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: userId,
          password: DEMO_FALLBACKS_ENABLED ? undefined : password,
          role,
          display_name: displayName || userId,
          unit_id: unitId || null,
        }),
      });
      const session = { access_token: data.access_token, user: data.user };
      saveStoredSession(session);
      return session;
    } catch (error) {
      if (!DEMO_FALLBACKS_ENABLED) throw error;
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
    if (getStoredSession()?.access_token) {
      apiFetch('/auth/logout', { method: 'POST' }).catch(() => window.alert('Signed out locally. Server revocation could not be confirmed.'));
    }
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

  setOperatingMode: async (mode, reason = '', regionId = 'prayagraj', options = {}) => {
    const payload = { mode, reason };
    if (options && typeof options === 'object') {
      if (options.enforce_preflight !== undefined) payload.enforce_preflight = Boolean(options.enforce_preflight);
      if (options.confirm_phrase !== undefined) payload.confirm_phrase = options.confirm_phrase;
    }
    return await apiFetch(`/mode?region_id=${encodeURIComponent(regionId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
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
      const preset = CITY_PRESETS.find((p) => p.id === region) || CITY_PRESETS[2];
      return Object.entries(NETWORK_NODES)
        .filter(([_, d]) => d.district === preset.district)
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
      if (!DEMO_FALLBACKS_ENABLED) return [];
      const preset = CITY_PRESETS.find((p) => p.id === region) || CITY_PRESETS[2];
      const SEED_CAPACITIES = {
        UP_AGRA_HOSP: { trauma: 24, icu: 28, general: 128 },
        UP_SGPGI_LKO: { trauma: 26, icu: 39, general: 150 },
        UP_KGMU_LKO: { trauma: 36, icu: 44, general: 175 },
      };
      return Object.entries(NETWORK_NODES)
        .filter(([_, d]) => d.category === 'Hospital' && d.district === preset.district)
        .map(([id, d]) => {
          const cap = SEED_CAPACITIES[id] || { trauma: 18, icu: 20, general: 80 };
          return {
            id,
            name: d.name,
            district: d.district,
            state: d.state,
            lat: d.lat,
            lon: d.lon,
            beds_trauma_avail: cap.trauma,
            beds_icu_avail: cap.icu,
            beds_general_avail: cap.general,
            capacity_as_of: '2026-11-29',
            bed_availability_verified: false,
            bed_availability_source: 'demonstration_seed',
            bed_availability_notice: 'Reference capacity (as of 2026-11-29, not live)',
          };
        });
    }
  },

  getShelters: async (regionId = null) => {
    try {
      const q = regionId ? `?region_id=${regionId}` : '';
      const data = await apiFetch(`/shelters${q}`, {}, 1500);
      return data.shelters || [];
    } catch {
      if (!DEMO_FALLBACKS_ENABLED) return [];
      const preset = CITY_PRESETS.find((p) => p.id === regionId) || null;
      if (!preset) return [];
      return Object.entries(NETWORK_NODES)
        .filter(([_, d]) => d.category === 'Relief Shelter' && d.district === preset.district)
        .map(([id, d]) => ({
          id,
          name: d.name,
          district: d.district,
          state: d.state,
          lat: d.lat,
          lon: d.lon,
          capacity_available: 120,
          capacity_total: 200,
          status: 'OPEN (DEMO)',
          contact: '1077',
        }));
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
      if (!DEMO_FALLBACKS_ENABLED) return [];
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
      if (!DEMO_FALLBACKS_ENABLED) return [];
      const preset = CITY_PRESETS.find((p) => p.id === region);
      if (!preset) return [];
      return dynamicIncidents.filter(
        (inc) => !inc.district || String(inc.district).toLowerCase() === String(preset.district).toLowerCase()
      );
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
      if (!DEMO_FALLBACKS_ENABLED) throw new Error('Incident submission unavailable.');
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
      const raw = JSON.parse(localStorage.getItem(OFFLINE_REPORTS_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter((x) => x && x.client_report_id) : [];
    } catch {
      return [];
    }
  },

  queueOfflineFieldReport: (reportObj) => {
    const list = api.getOfflineFieldReports();
    const cid = reportObj.client_report_id || `OFF-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    if (list.some((x) => x.client_report_id === cid)) {
      return list.find((x) => x.client_report_id === cid);
    }
    const item = {
      ...reportObj,
      client_report_id: cid,
      sync_status: 'queued',
      sync_error: null,
      queued_at: new Date().toISOString(),
    };
    list.push(item);
    localStorage.setItem(OFFLINE_REPORTS_KEY, JSON.stringify(list));
    return item;
  },

  submitFieldReport: async (reportPayload, photoFile = null, voiceBlob = null) => {
    if (
      reportPayload?.lat == null ||
      reportPayload?.lon == null ||
      !Number.isFinite(Number(reportPayload.lat)) ||
      !Number.isFinite(Number(reportPayload.lon))
    ) {
      throw new Error('Report location (GPS or approximate area) is required before submitting.');
    }
    const clientReportId = reportPayload.client_report_id || `REP-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const form = new FormData();
    Object.entries({ ...reportPayload, client_report_id: clientReportId }).forEach(([k, v]) => {
      if (v !== undefined && v !== null) form.append(k, String(v));
    });
    if (photoFile) form.append('photo', photoFile);
    if (voiceBlob) form.append('voice_note', voiceBlob, 'voice_note.webm');

    try {
      const res = await apiFetch('/reports/field', { method: 'POST', body: form }, 6000);
      // Remove from offline queue if it existed
      const remaining = api.getOfflineFieldReports().filter((x) => x.client_report_id !== clientReportId);
      localStorage.setItem(OFFLINE_REPORTS_KEY, JSON.stringify(remaining));
      return res;
    } catch (err) {
      if (err?.status === 403 && reportPayload.report_type === 'citizen_observation') {
        try {
          const inc = await api.createIncident({
            lat: Number(reportPayload.lat),
            lon: Number(reportPayload.lon),
            incident_type: reportPayload.hazard_type || 'flooded_road',
            disaster_type: reportPayload.hazard_type || 'flood',
            severity: Number(reportPayload.severity || 3),
            description: reportPayload.description || reportPayload.title || 'Citizen hazard observation',
            region_id: reportPayload.region_id || 'lucknow',
          });
          const remaining = api.getOfflineFieldReports().filter((x) => x.client_report_id !== clientReportId);
          localStorage.setItem(OFFLINE_REPORTS_KEY, JSON.stringify(remaining));
          return { success: true, report: { ...reportPayload, id: inc.id || clientReportId, verification_status: 'pending' } };
        } catch {
          // fall through to offline queue if incident endpoint also fails
        }
      }
      if ([400, 401, 403, 422].includes(err?.status)) {
        throw err;
      }
      const queued = api.queueOfflineFieldReport({
        ...reportPayload,
        client_report_id: clientReportId,
        sync_error: err.message || 'Network unavailable',
      });
      if (!localFieldReports.some((x) => x.client_report_id === clientReportId)) {
        localFieldReports.unshift({ ...queued, verification_status: 'pending_offline' });
      }
      return { success: true, queued_offline: true, report: queued };
    }
  },

  removeOfflineFieldReport: (clientReportId) => {
    const remaining = api.getOfflineFieldReports().filter((x) => x.client_report_id !== clientReportId);
    localStorage.setItem(OFFLINE_REPORTS_KEY, JSON.stringify(remaining));
    return remaining;
  },

  retryOfflineFieldReport: async (clientReportId) => {
    const list = api.getOfflineFieldReports();
    const target = list.find((x) => x.client_report_id === clientReportId);
    if (!target) return { synced: false, error: 'Report not found in queue' };
    try {
      const form = new FormData();
      Object.entries(target).forEach(([k, v]) => {
        if (
          v !== undefined &&
          v !== null &&
          !['queued_at', 'sync_status', 'sync_error', 'retry_count', 'last_attempt_at'].includes(k)
        ) {
          form.append(k, String(v));
        }
      });
      await apiFetch('/reports/field', { method: 'POST', body: form }, 5000);
      const remaining = list.filter((x) => x.client_report_id !== clientReportId);
      localStorage.setItem(OFFLINE_REPORTS_KEY, JSON.stringify(remaining));
      return { synced: true, remaining: remaining.length };
    } catch (err) {
      const isPermanent = [400, 401, 403, 422].includes(err?.status);
      const updated = list.map((x) =>
        x.client_report_id === clientReportId
          ? {
              ...x,
              sync_status: isPermanent ? 'rejected' : 'retry_pending',
              retry_count: (x.retry_count || 0) + 1,
              last_attempt_at: new Date().toISOString(),
              sync_error: err.message || 'Retry failed',
            }
          : x
      );
      localStorage.setItem(OFFLINE_REPORTS_KEY, JSON.stringify(updated));
      return { synced: false, error: err.message || 'Retry failed' };
    }
  },

  syncOfflineFieldReports: async (onProgress = null) => {
    const pending = api.getOfflineFieldReports();
    if (!pending.length) return { synced: 0, remaining: 0, items: [] };
    const online = await checkBackend();
    if (!online) {
      return { synced: 0, remaining: pending.length, items: pending, offline: true };
    }
    const remaining = [];
    let synced = 0;
    const seen = new Set();

    for (const item of pending) {
      if (seen.has(item.client_report_id)) continue;
      seen.add(item.client_report_id);
      if (item.sync_status === 'rejected') {
        remaining.push(item);
        continue;
      }
      if (onProgress) onProgress(item.client_report_id, 'syncing');

      try {
        const form = new FormData();
        Object.entries(item).forEach(([k, v]) => {
          if (
            v !== undefined &&
            v !== null &&
            !['queued_at', 'sync_status', 'sync_error', 'retry_count', 'last_attempt_at'].includes(k)
          ) {
            form.append(k, String(v));
          }
        });
        await apiFetch('/reports/field', { method: 'POST', body: form }, 5000);
        synced += 1;
      } catch (err) {
        const isPermanent = [400, 401, 403, 422].includes(err?.status);
        remaining.push({
          ...item,
          sync_status: isPermanent ? 'rejected' : 'retry_pending',
          retry_count: (item.retry_count || 0) + 1,
          last_attempt_at: new Date().toISOString(),
          sync_error: err.message || 'Sync failed',
        });
      }
    }
    localStorage.setItem(OFFLINE_REPORTS_KEY, JSON.stringify(remaining));
    return { synced, remaining: remaining.length, items: remaining };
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

  getSimulationResults: async () => {
    try {
      return await apiFetch('/simulation/results', {}, 4000);
    } catch {
      return null;
    }
  },

  evaluateHazard: (waterDepth, damage, debris, vehicleType) => {
    return calculateHazardRisk(waterDepth, damage, debris, vehicleType);
  },

  suggestHazard: async (payload) => {
    try {
      return await apiFetch('/api/hazard/suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }, 6000);
    } catch {
      return {
        success: false,
        suggested_hazard: 'multi-hazard',
        confidence: 0.25,
        is_multi_hazard: true,
        reason: 'Live hazard suggestion unavailable offline; routing conservatively.',
        sources_used: ['Offline Baseline'],
      };
    }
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

    const backendVehicleMap = {
      ndrf_truck: 'rescue_truck',
      flood_boat: 'boat_truck',
    };
    const backendVehicle = backendVehicleMap[vehicle] || vehicle || 'ambulance';

    const straightLineKm =
      originLat != null && originLon != null && destLat != null && destLon != null
        ? Math.round(haversineKm(originLat, originLon, destLat, destLon) * 10) / 10
        : 0;
    const isCrossCity = Boolean(
      (origNode && destNode && origNode.district !== destNode.district) ||
      straightLineKm > 50
    );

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
            travel_mode: options?.travelMode || 'auto',
            disaster_type: disasterType === 'auto' || disasterType === 'multi-hazard' || disasterType === 'not_sure' ? 'flood' : disasterType,
            severity: options?.severity || 3,
            water_depth_cm: waterDepth,
            damage_level: damage,
            debris_level: debris,
          }),
        }, 4500);
        if (res?.safe_corridor && res.is_road_verified) {
          const normalizedSegs = (res.safe_corridor.segments || []).map((s) => {
            const distKm = s.distance_km ?? s.length_km ?? (s.length_m ? Math.round((s.length_m / 1000) * 100) / 100 : 0.2);
            const durMin =
              vehicle === 'walking'
                ? Math.round((Number(distKm) / 4.8) * 60 * 10) / 10
                : (s.transit_time_min ?? s.duration_min ?? s.travel_time_min ?? Math.round((Number(distKm) / 30) * 60 * 10) / 10);
            return {
              ...s,
              distance_km: distKm,
              transit_time_min: durMin,
            };
          });
          const totalWalkMin =
            vehicle === 'walking' && normalizedSegs.length
              ? Math.round(normalizedSegs.reduce((a, b) => a + b.transit_time_min, 0) * 10) / 10
              : res.safe_corridor.estimated_transit_time_min;
          return {
            ...res,
            straight_line_km: straightLineKm,
            is_cross_city: isCrossCity,
            safe_corridor: {
              ...res.safe_corridor,
              estimated_transit_time_min: totalWalkMin,
              segments: normalizedSegs,
            },
          };
        }
        if (!DEMO_FALLBACKS_ENABLED) throw new Error('Verified route unavailable');
      } catch (error) {
        if (!DEMO_FALLBACKS_ENABLED) throw error;
      }

      // 2. OSRM road-snapped routing with retry + backoff + cache
      const osrmProfile = vehicle === 'walking' ? 'foot' : 'driving';
      const cacheKey = `${originLat.toFixed(4)},${originLon.toFixed(4)}->${destLat.toFixed(4)},${destLon.toFixed(4)}:${osrmProfile}`;
      let osrmError = null;
      let osrmData = null;

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const osrmUrl = `${OSRM_BASE}/route/v1/${osrmProfile}/${originLon},${originLat};${destLon},${destLat}?overview=full&geometries=geojson&steps=true&alternatives=true`;
          const r = await fetch(osrmUrl, { signal: AbortSignal.timeout(5000 + attempt * 3000) });
          if (r.status === 429) {
            osrmError = 'rate_limited';
            await new Promise((res) => setTimeout(res, 400 * (attempt + 1)));
            continue;
          }
          if (!r.ok) {
            osrmError = `http_${r.status}`;
            continue;
          }
          const parsed = await r.json();
          if (!parsed?.routes?.[0]?.geometry?.coordinates?.length) {
            osrmError = 'empty_routes';
            break;
          }
          osrmData = parsed;
          OSRM_ROUTE_CACHE.set(cacheKey, parsed);
          break;
        } catch (err) {
          osrmError = err?.name === 'TimeoutError' ? 'timeout' : 'network_error';
          if (attempt === 0) await new Promise((res) => setTimeout(res, 300));
        }
      }

      if (!osrmData && OSRM_ROUTE_CACHE.has(cacheKey)) {
        osrmData = OSRM_ROUTE_CACHE.get(cacheKey);
      }

      if (osrmData?.routes?.[0]?.geometry?.coordinates?.length > 1) {
        const primaryRoute = osrmData.routes[0];
        const steps = (primaryRoute.legs?.[0]?.steps || [])
          .filter((st) => st.distance > 0 || st.maneuver?.type === 'arrive')
          .map((st) => {
            const mType = (st.maneuver?.type || 'continue').replace(/_/g, ' ');
            const mMod = st.maneuver?.modifier ? ` ${st.maneuver.modifier}` : '';
            const road = st.name || st.ref || 'road';
            const label =
              st.maneuver?.type === 'arrive'
                ? 'Arrive at destination'
                : `${mType.charAt(0).toUpperCase() + mType.slice(1)}${mMod} onto ${road}`;
            const stepKm = Math.round((st.distance / 1000) * 100) / 100;
            return {
              road_name: label,
              distance_km: stepKm,
              transit_time_min: computeConsistentEta(stepKm, vehicle, 0.85),
              is_passable: true,
            };
          });
        const totalDist = Math.round((primaryRoute.distance / 1000) * 10) / 10;
        const totalMin = computeConsistentEta(totalDist, vehicle, 0.85);
        const altRoute = osrmData?.routes?.[1];
        const altDist = altRoute ? Math.round((altRoute.distance / 1000) * 10) / 10 : 0;
        return {
          success: true,
          source: 'osrm',
          data_quality: 'osrm_road_geometry_unverified_hazards',
          is_road_verified: false,
          straight_line_km: straightLineKm,
          is_cross_city: isCrossCity,
          has_distinct_backup: Boolean(altRoute?.geometry?.coordinates?.length > 1),
          banner: 'Road geometry from OSRM; live flood hazards estimated.',
          safe_corridor: {
            coordinates: primaryRoute.geometry.coordinates,
            total_distance_km: totalDist,
            estimated_transit_time_min: totalMin,
            average_risk_multiplier: 1.5,
            is_fully_passable: true,
            status_reason: 'Road geometry via OSRM; hazard closures not verified',
            segments: steps,
          },
          shortest_naive: altRoute
            ? {
                coordinates: altRoute.geometry.coordinates,
                total_distance_km: altDist,
                estimated_transit_time_min: computeConsistentEta(altDist, vehicle, 0.85),
                average_risk_multiplier: 1.5,
                is_fully_passable: true,
                status_reason: 'OSRM alternative road corridor (hazards unverified)',
              }
            : null,
        };
      }

      if (!DEMO_FALLBACKS_ENABLED) {
        throw new Error(`Live routing is unavailable (OSRM: ${osrmError || 'unavailable'}).`);
      }

      // Explicit demo-only straight-line fallback when both backend & OSRM fail
      const fallback = computeUnifiedRoute(source, target, vehicle, waterDepth, damage, debris, incidents || dynamicIncidents);
      return {
        ...fallback,
        straight_line_km: straightLineKm || fallback.straight_line_km || 0,
        is_cross_city: isCrossCity || Boolean(fallback.is_cross_city),
        source: 'estimated',
        data_quality: 'estimated_fallback',
        is_road_verified: false,
        osrm_error: osrmError || 'osrm_unavailable',
        banner: 'Road routing unavailable. Straight-line reference only',
      };
    }

    if (!DEMO_FALLBACKS_ENABLED) {
      throw new Error('Live routing requires valid origin and destination coordinates.');
    }

    const fallback = computeUnifiedRoute(source, target, vehicle, waterDepth, damage, debris, incidents || dynamicIncidents);
    return {
      ...fallback,
      straight_line_km: straightLineKm || fallback.straight_line_km || 0,
      is_cross_city: isCrossCity || Boolean(fallback.is_cross_city),
      source: 'estimated',
      data_quality: 'estimated_fallback',
      is_road_verified: false,
      banner: 'Road routing unavailable. Straight-line reference only',
    };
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

  getNearbyPlaces: async (regionId = 'prayagraj', lat = null, lon = null) => {
    try {
      const params = new URLSearchParams({ region_id: regionId });
      if (lat != null) params.set('lat', String(lat));
      if (lon != null) params.set('lon', String(lon));
      return await apiFetch(`/places?${params.toString()}`, {}, 3500);
    } catch {
      return { success: false, offline: true, places: [] };
    }
  },

  getV1Alerts: async (regionId = 'prayagraj', vehicle = 'car') => {
    try {
      return await apiFetch(`/alerts?region_id=${encodeURIComponent(regionId)}&vehicle=${encodeURIComponent(vehicle)}`, {}, 3500);
    } catch {
      return { success: false, offline: true, alerts: [], route_alerts: [], data_sufficiency: 'insufficient' };
    }
  },

  createFamilyShare: async ({ lat, lon, accuracy_m = null, duration_minutes = 60 }) => {
    return await apiFetch('/shares', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lat, lon, accuracy_m, duration_minutes }),
    }, 5000);
  },

  getFamilyShare: async (shareId) => {
    const res = await fetch(`${API_BASE}/shares/${encodeURIComponent(shareId)}`, {
      signal: AbortSignal.timeout(5000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const inferredStatus =
        data.link_status ||
        (res.status === 404 ? 'unavailable' : res.status === 410 ? 'expired' : 'error');
      return {
        success: false,
        status: res.status,
        link_status: inferredStatus,
        coordinates_available: false,
        detail: data.detail || 'Share link unavailable.',
      };
    }
    return data;
  },

  updateFamilyShare: async (shareId, { lat, lon, accuracy_m = null, active = true }) => {
    return await apiFetch(`/shares/${encodeURIComponent(shareId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lat, lon, accuracy_m, active }),
    }, 4000);
  },

  revokeFamilyShare: async (shareId) => {
    return await apiFetch(`/shares/${encodeURIComponent(shareId)}`, {
      method: 'DELETE',
    }, 4000);
  },
};
