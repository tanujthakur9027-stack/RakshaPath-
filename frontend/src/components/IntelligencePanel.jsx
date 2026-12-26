import { useCallback, useEffect, useState } from 'react';
import {
  Layers,
  RefreshCw,
  Download,
  Bell,
  ShieldAlert,
  BarChart3,
  Map as MapIcon,
  Compass,
} from 'lucide-react';
import MapView from './MapView';
import { realtimeClient as socket } from '../api/realtimeClient';

const base = import.meta.env.VITE_API_BASE_URL;
const btn = 'raksha-btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer';
const btnMuted = 'inline-flex items-center justify-center gap-1 rounded-xl border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#EFF6FF] disabled:opacity-50 cursor-pointer transition-colors';
const inputCls = 'rounded-xl border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs text-[#0F172A] focus:border-[#1D4ED8] focus:outline-none';

const SEV_BADGE = {
  critical: 'bg-red-100 text-red-800 border-red-200',
  high: 'bg-orange-100 text-orange-800 border-orange-200',
  moderate: 'bg-amber-100 text-amber-800 border-amber-200',
  low: 'bg-slate-100 text-slate-700 border-slate-200',
  elevated_baseline: 'bg-sky-50 text-sky-800 border-sky-200',
  unknown: 'bg-slate-100 text-slate-600 border-slate-200',
};

const AUDIT_ROLES = new Set(['gov_admin', 'commander', 'district_officer', 'company_admin', 'hospital_admin', 'admin']);
const ALL_REPORTS = [
  ['incident_summary', 'Incidents'],
  ['response_performance', 'Response Perf'],
  ['resource_utilization', 'Resources'],
  ['facility_capacity', 'Facilities'],
  ['regional_summary', 'Regional'],
  ['alert_summary', 'NDMA Alerts'],
  ['audit_summary', 'Audit Log'],
];

async function apiJson(path, token, opts = {}, signal) {
  const res = await fetch(base + path, {
    ...opts,
    cache: 'no-store',
    signal: signal || AbortSignal.timeout(15000),
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(opts.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(Error(data.detail || `HTTP ${res.status}`), { status: res.status });
  }
  return data;
}

export default function IntelligencePanel({ user, token, expire, center = null }) {
  const [tab, setTab] = useState('analytics');
  const [range, setRange] = useState('7d');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [category, setCategory] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [resourceType, setResourceType] = useState('');
  const [risk, setRisk] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [recs, setRecs] = useState(null);
  const [notifs, setNotifs] = useState({ unread_count: 0, notifications: [] });
  const [prefs, setPrefs] = useState({ min_severity: 'low', categories: [] });
  const [mapLayers, setMapLayers] = useState(null);
  const [visibleLayers, setVisibleLayers] = useState({
    incidents: true,
    hotspots: true,
    facilities: true,
    resources: false,
    alerts: true,
    weather: true,
  });
  const [notifSeverity, setNotifSeverity] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const loadAnalytics = useCallback(async (signal) => {
    const params = new URLSearchParams({ range });
    if (range === 'custom' && startDate && endDate) {
      params.set('start', startDate);
      params.set('end', endDate);
    }
    if (category) params.set('category', category);
    if (statusFilter) params.set('status', statusFilter);
    if (resourceType) params.set('resource_type', resourceType);
    try {
      const data = await apiJson(`/intel/analytics?${params.toString()}`, token, {}, signal);
      setAnalytics(data);
    } catch (e) {
      if (e.status === 401) return expire();
      if (!signal?.aborted) setAnalytics({ error: e.message });
    }
  }, [range, startDate, endDate, category, statusFilter, resourceType, token, expire]);

  const loadRisk = useCallback(async (signal) => {
    if (!center) { setRisk(null); return; }
    try {
      const data = await apiJson(`/intel/risk?lat=${center[1]}&lon=${center[0]}`, token, {}, signal);
      setRisk(data);
    } catch (e) {
      if (e.status === 401) return expire();
      if (!signal?.aborted) setRisk({ error: e.message });
    }
  }, [center, token, expire]);

  const loadRecs = useCallback(async (signal) => {
    try {
      const data = await apiJson('/intel/recommendations', token, {}, signal);
      setRecs(data);
    } catch (e) {
      if (e.status === 401) return expire();
      if (!signal?.aborted) setRecs({ error: e.message });
    }
  }, [token, expire]);

  const loadNotifs = useCallback(async (signal) => {
    try {
      const qs = notifSeverity ? `?severity=${encodeURIComponent(notifSeverity)}` : '';
      const [nData, pData] = await Promise.all([
        apiJson(`/intel/notifications${qs}`, token, {}, signal),
        apiJson('/intel/notifications/preferences', token, {}, signal),
      ]);
      setNotifs(nData);
      setPrefs(pData);
    } catch (e) {
      if (e.status === 401) return expire();
    }
  }, [notifSeverity, token, expire]);

  const loadMapLayers = useCallback(async (signal) => {
    if (!center) { setMapLayers(null); return; }
    try {
      const data = await apiJson(`/intel/map-layers?lat=${center[1]}&lon=${center[0]}`, token, {}, signal);
      setMapLayers(data);
    } catch (e) {
      if (e.status === 401) return expire();
      if (!signal?.aborted) setMapLayers({ error: e.message });
    }
  }, [center, token, expire]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve().then(() => {
      if (controller.signal.aborted) return;
      loadAnalytics(controller.signal);
      loadRisk(controller.signal);
      loadRecs(controller.signal);
      loadNotifs(controller.signal);
      loadMapLayers(controller.signal);
    });
    return () => controller.abort();
  }, [loadAnalytics, loadRisk, loadRecs, loadNotifs, loadMapLayers]);

  useEffect(() => {
    const off = socket.subscribe((event) => {
      if (event.event_type === 'intel.notification' || event.event_type === 'ops.incident' || event.event_type === 'coord.sos') {
        loadNotifs();
        loadRecs();
      }
    });
    return off;
  }, [loadNotifs, loadRecs]);

  async function syncNotifications() {
    setBusy(true); setMsg('');
    try {
      const r = await apiJson('/intel/notifications/sync', token, { method: 'POST' });
      setMsg(`Synced ${r.synced_new} new in-app notification(s). External push/SMS disabled.`);
      await loadNotifs();
    } catch (e) {
      if (e.status === 401) return expire();
      setMsg(`Sync failed: ${e.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function markRead(id) {
    try {
      await apiJson(`/intel/notifications/${encodeURIComponent(id)}/read`, token, { method: 'POST' });
      await loadNotifs();
    } catch (e) {
      if (e.status === 401) return expire();
      setMsg(`Failed to mark read: ${e.message}`);
    }
  }

  async function savePrefs(e) {
    e.preventDefault();
    setBusy(true); setMsg('');
    try {
      const updated = await apiJson('/intel/notifications/preferences', token, {
        method: 'PUT',
        body: JSON.stringify({ min_severity: prefs.min_severity, categories: prefs.categories }),
      });
      setPrefs(updated);
      setMsg('Notification preferences saved.');
    } catch (err) {
      if (err.status === 401) return expire();
      setMsg(`Save failed: ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function downloadReport(reportType, fmt) {
    setBusy(true); setMsg('');
    try {
      const params = new URLSearchParams({ format: fmt, range });
      if (range === 'custom' && startDate && endDate) {
        params.set('start', startDate);
        params.set('end', endDate);
      }
      const res = await fetch(`${base}/intel/export/${reportType}?${params.toString()}`, {
        headers: { Authorization: 'Bearer ' + token },
        cache: 'no-store',
      });
      if (res.status === 401) return expire();
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw Error(err.detail || `HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rakshapath_${reportType}_${range}.${fmt}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMsg(`Downloaded ${reportType} (${fmt.toUpperCase()}).`);
    } catch (e) {
      setMsg(`Export failed: ${e.message}`);
    } finally {
      setBusy(false);
    }
  }

  const allowedReports = ALL_REPORTS.filter(([key]) => {
    if (key === 'audit_summary') return AUDIT_ROLES.has(user.role);
    if (user.role === 'citizen') return key === 'incident_summary';
    return true;
  });

  const maxTrend = Math.max(1, ...(analytics?.trends || []).map(t => t.count));

  const mapIncidents = [];
  if (mapLayers?.layers) {
    if (visibleLayers.incidents) {
      for (const i of mapLayers.layers.incidents.items || []) {
        mapIncidents.push({
          id: i.id,
          type: i.category,
          severity: i.severity,
          title: i.title,
          lat: i.lat,
          lon: i.lon,
        });
      }
    }
    if (visibleLayers.hotspots) {
      for (const h of mapLayers.layers.hotspots.items || []) {
        mapIncidents.push({
          id: `hotspot-${h.lat}-${h.lon}`,
          type: 'hotspot',
          severity: 'moderate',
          title: `Aggregated hotspot (${h.count} incidents)`,
          lat: h.lat,
          lon: h.lon,
        });
      }
    }
    if (visibleLayers.resources) {
      for (const r of mapLayers.layers.resources?.items || []) {
        if (r.lat != null && r.lon != null) {
          mapIncidents.push({
            id: r.id,
            type: `resource:${r.resource_type}`,
            severity: 'low',
            title: `${r.name} (${r.status})`,
            lat: r.lat,
            lon: r.lon,
          });
        }
      }
    }
    if (visibleLayers.facilities) {
      for (const f of mapLayers.layers.facilities?.items || []) {
        if (f.lat != null && f.lon != null) {
          mapIncidents.push({
            id: `fac-${f.facility_key}`,
            type: `facility:${f.facility_type}`,
            severity: 'low',
            title: `${f.name} (${f.operational_status})`,
            lat: f.lat,
            lon: f.lon,
          });
        }
      }
    }
  }
  const facilityList = visibleLayers.facilities ? (mapLayers?.layers?.facilities?.items || []).filter(f => f.lat == null || f.lon == null) : [];

  const tabs = [
    ['analytics', 'Analytics', BarChart3],
    ['risk', 'Risk', ShieldAlert],
    ['recommendations', `Decisions (${recs?.recommendations?.length ?? 0})`, Compass],
    ['map', 'Intel Map', MapIcon],
    ['notifications', `Alerts (${notifs.unread_count})`, Bell],
    ['reports', 'Exports', Download],
  ];

  return (
    <section className="raksha-card space-y-4 p-5" aria-label="Phase 5 Intelligence and Analytics">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3.5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#DBEAFE] text-[#1D4ED8]">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#0F172A]">Intelligence, Analytics &amp; Decision Support</h2>
            <p className="text-xs text-[#475569]">Explainable heuristics &amp; verified records · UTC stored, IST reported</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Intelligence views">
          {tabs.map(([key, label, Icon]) => (
            <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={tab === key ? btn : btnMuted}>
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>

      {msg && <p role="status" className="rounded-xl border border-[#93C5FD]/60 bg-[#DBEAFE]/60 px-3.5 py-2 text-xs font-medium text-[#0F2341]">{msg}</p>}

      {tab === 'analytics' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-end gap-2.5 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
            <label className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
              Period
              <select className={`mt-1 block ${inputCls}`} value={range} onChange={e => setRange(e.target.value)}>
                <option value="today">Today (IST)</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
                <option value="custom">Custom range</option>
              </select>
            </label>
            {range === 'custom' && (
              <>
                <label className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
                  Start
                  <input type="date" className={`mt-1 block ${inputCls}`} value={startDate} onChange={e => setStartDate(e.target.value)} />
                </label>
                <label className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
                  End
                  <input type="date" className={`mt-1 block ${inputCls}`} value={endDate} onChange={e => setEndDate(e.target.value)} />
                </label>
              </>
            )}
            <label className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
              Category
              <select className={`mt-1 block ${inputCls}`} value={category} onChange={e => setCategory(e.target.value)}>
                <option value="">All</option>
                {['flood', 'waterlogging', 'road_blockage', 'landslide', 'medical', 'fire', 'cyclone', 'other'].map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
              Status
              <select className={`mt-1 block ${inputCls}`} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                <option value="">All</option>
                {['reported', 'verified', 'assigned', 'acknowledged', 'resolved', 'closed'].map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
              Resource
              <select className={`mt-1 block ${inputCls}`} value={resourceType} onChange={e => setResourceType(e.target.value)}>
                <option value="">All</option>
                {['ambulance', 'rescue_team', 'fire_unit', 'hospital_bed_pool', 'shelter_unit', 'transport_unit', 'medical_supply'].map(rt => (
                  <option key={rt} value={rt}>{rt}</option>
                ))}
              </select>
            </label>
            <button className={btnMuted} onClick={() => loadAnalytics()}><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
          </div>

          {!analytics ? <p className="text-xs text-[#475569]">Loading analytics…</p> : analytics.error ? (
            <p className="text-xs text-red-700">Unavailable: {analytics.error}</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">Total Incidents</div>
                  <div className="mt-1 text-2xl font-extrabold text-[#0F172A]">{analytics.summary.total_incidents}</div>
                  <div className="text-[11px] text-[#475569]">Previous period: {analytics.summary.previous_period_incidents}</div>
                </div>
                <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">Open / Resolved</div>
                  <div className="mt-1 text-2xl font-extrabold text-[#0F172A]">{analytics.summary.open_incidents} / {analytics.summary.resolved_incidents}</div>
                  <div className="text-[11px] text-[#475569]">Pending SOS: {analytics.summary.pending_sos}</div>
                </div>
                <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">Response Time (min)</div>
                  <div className="mt-1 text-lg font-extrabold text-[#1D4ED8]">{analytics.response_time_minutes.avg ?? 'Insufficient data'}</div>
                  <div className="text-[11px] text-[#475569]">Med: {analytics.response_time_minutes.median ?? '—'} (n={analytics.response_time_minutes.sample_size})</div>
                </div>
                <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">Resource Utilization</div>
                  <div className="mt-1 text-lg font-extrabold text-[#0F172A]">
                    {analytics.resources.utilization_pct !== null ? `${analytics.resources.utilization_pct}%` : 'Unknown'}
                  </div>
                  <div className="text-[11px] text-[#475569]">Total resources: {analytics.resources.total}</div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                  <h3 className="text-sm font-bold text-[#0F172A]">Daily Incident Trend (IST)</h3>
                  {!analytics.trends?.length ? (
                    <p className="mt-2 text-xs text-[#475569]">Insufficient historical data for selected period.</p>
                  ) : (
                    <div className="mt-3 flex h-28 items-end gap-1.5" role="img" aria-label="Daily incident bar chart">
                      {analytics.trends.map(t => (
                        <div key={t.date_ist} className="flex flex-1 flex-col items-center">
                          <div
                            className="w-full rounded-t-lg bg-gradient-to-t from-[#1D4ED8] to-[#93C5FD]"
                            style={{ height: `${Math.max(8, Math.round((t.count / maxTrend) * 80))}px` }}
                            title={`${t.date_ist}: ${t.count} (3d avg ${t.rolling_3d_avg})`}
                          />
                          <span className="mt-1 text-[10px] font-medium text-[#475569]">{t.date_ist.slice(5)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 space-y-1.5">
                  <h3 className="text-sm font-bold text-[#0F172A]">Facility Capacity (Operator-Entered)</h3>
                  <p className="text-xs text-[#334155]">Hospital Beds: <strong>{analytics.facilities.beds_available ?? 'Unknown'}</strong> / {analytics.facilities.beds_total ?? 'Unknown'}</p>
                  <p className="text-xs text-[#334155]">Shelter Occupancy: <strong>{analytics.facilities.shelter_occupied ?? 'Unknown'}</strong> / {analytics.facilities.shelter_capacity ?? 'Unknown'}</p>
                  <p className="text-xs text-[#334155]">Ambulances Reported: <strong>{analytics.facilities.ambulances_available_reported ?? 'Unknown'}</strong></p>
                  <p className="pt-1 text-xs font-semibold text-amber-800">Forecast: {analytics.forecast_readiness.status}</p>
                </div>
              </div>

              {analytics.dispatcher_workload?.length > 0 && (
                <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-[#475569]">Open Workload by Assignee</h3>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs">
                    {analytics.dispatcher_workload.map(w => (
                      <span key={w.assignee_id} className="rounded-full border border-[#CBD5E1] bg-white px-3 py-1 font-medium">{w.assignee_id}: <strong>{w.open_assigned}</strong></span>
                    ))}
                  </div>
                </div>
              )}

              <details className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#334155]">
                <summary className="cursor-pointer font-semibold text-[#0F172A]">Metric Definitions &amp; Limitations</summary>
                <ul className="mt-2 list-disc space-y-1 pl-4">
                  {Object.entries(analytics.definitions || {}).map(([k, v]) => (
                    <li key={k}><strong className="text-[#0F172A]">{k}:</strong> {v}</li>
                  ))}
                </ul>
              </details>
            </>
          )}
        </div>
      )}

      {tab === 'risk' && (
        <div className="space-y-3">
          {!risk ? <p className="text-xs text-[#475569]">Loading risk assessment…</p> : risk.error ? (
            <p className="text-xs text-red-700">Risk assessment unavailable: {risk.error}</p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                {[['Environmental Hazard', risk.environmental_hazard], ['Operational Resource Pressure', risk.operational_resource_pressure]].map(([title, sec]) => (
                  <div key={title} className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-sm">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-[#0F172A]">{title}</h3>
                      <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${SEV_BADGE[sec.classification] || SEV_BADGE.unknown}`}>
                        {sec.classification} {sec.score !== null ? `(${sec.score}/100)` : ''}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#475569]">{sec.coverage}</p>
                    <ul className="mt-3 space-y-1.5 text-xs">
                      {sec.contributing_factors.length === 0 && <li className="text-[#475569]">No verified inputs available (treated as unknown).</li>}
                      {sec.contributing_factors.map((f, idx) => (
                        <li key={idx} className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2">
                          <strong className="text-[#0F172A]">{f.factor}</strong>: {f.value} {f.unit} (rule: {f.threshold}) — <em className="text-[#475569]">{f.source}</em>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-1">
                <p><strong>Data Completeness:</strong> {Math.round(risk.data_completeness * 100)}% {risk.missing_sources?.length ? `(Missing: ${risk.missing_sources.join(', ')})` : ''}</p>
                <p><strong>Recommended Human Actions:</strong> {(risk.recommended_actions || []).join(' ')}</p>
                <p className="text-amber-800/80">{(risk.limitations || []).join(' ')}</p>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'recommendations' && (
        <div className="space-y-2.5">
          <p className="text-xs text-[#475569]">All recommendations require human confirmation. Road ETA unavailable — straight-line distances only.</p>
          {!recs ? <p className="text-xs text-[#475569]">Loading recommendations…</p> : recs.error ? (
            <p className="text-xs text-red-700">Unavailable: {recs.error}</p>
          ) : !recs.recommendations?.length ? (
            <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center text-xs text-[#475569]">
              No active decision-support recommendations for your scope.
            </div>
          ) : recs.recommendations.map(r => (
            <div key={r.id} className="rounded-2xl border border-[#E2E8F0] bg-white p-4 text-xs shadow-sm space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-sm capitalize text-[#0F172A]">{r.type.replace(/_/g, ' ')}</strong>
                <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${SEV_BADGE[r.priority] || SEV_BADGE.low}`}>{r.priority}</span>
              </div>
              <p className="text-[#0F172A]">{r.reason}</p>
              <p className="text-[#475569]">Suggested action: {r.suggested_action}</p>
              {r.supporting_data?.straight_line_km != null && (
                <p className="font-semibold text-[#1D4ED8]">Nearest compatible: {r.supporting_data.nearest_resource_name} ({r.supporting_data.straight_line_km} km straight-line — no road ETA)</p>
              )}
              <p className="text-[11px] text-[#64748B]">{r.limitations}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'map' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2 text-xs">
            {Object.keys(visibleLayers).map(k => (
              <label key={k} className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-1 font-medium text-[#0F172A] hover:bg-[#DBEAFE]/60">
                <input type="checkbox" className="accent-[#1D4ED8]" checked={visibleLayers[k]}
                  onChange={e => setVisibleLayers(prev => ({ ...prev, [k]: e.target.checked }))} />
                <span className="capitalize">{k}</span>
                <span className="text-[#475569]">({mapLayers?.layers?.[k]?.count ?? (k === 'weather' && mapLayers?.layers?.weather?.available ? 'live' : 0)})</span>
              </label>
            ))}
          </div>
          <p className="text-xs text-[#475569]">
            {mapLayers?.privacy_notice || 'Loading authorized layers...'}
            {visibleLayers.weather && mapLayers?.layers?.weather?.data && (
              <> · Weather: <strong>{mapLayers.layers.weather.data.temperature_c ?? '—'} °C</strong>, rain {mapLayers.layers.weather.data.precipitation_mm ?? '—'} mm</>
            )}
          </p>
          <div className="relative h-80 overflow-hidden rounded-2xl border border-[#CBD5E1]">
            {center ? (
              <MapView roadOnly regionCenter={center} incidents={mapIncidents} />
            ) : (
              <div className="flex h-full items-center justify-center bg-[#F8FAFC] p-6 text-center text-xs text-[#475569]">
                Map center unavailable: no coordinates defined for your region. Use a configured region or enter coordinates on the Roads/SOS pages.
              </div>
            )}
          </div>
          {facilityList.length > 0 && (
            <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs">
              <strong className="text-[#0F172A]">Operator-Entered Facilities ({facilityList.length})</strong> — exact map coordinates not stored on facility records:
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {facilityList.map(f => (
                  <span key={f.facility_key} className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1">
                    {f.name} ({f.operational_status}, beds: {f.beds_available ?? 'unknown'}/{f.beds_total ?? 'unknown'})
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'notifications' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button className={btn} disabled={busy} onClick={syncNotifications}><RefreshCw className="h-3.5 w-3.5" /> Sync Alerts</button>
            <select aria-label="Filter notifications by severity" className={inputCls} value={notifSeverity} onChange={e => setNotifSeverity(e.target.value)}>
              <option value="">All severities</option>
              {['critical', 'high', 'moderate', 'low'].map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <span className="text-xs text-[#475569]">In-app only · External SMS/email/WhatsApp/push disabled.</span>
          </div>
          <div className="space-y-2">
            {!notifs.notifications?.length ? (
              <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-6 text-center text-xs text-[#475569]">
                No notifications recorded.
              </div>
            ) : notifs.notifications.map(n => (
              <div key={n.id} className={`rounded-2xl border p-3.5 text-xs ${n.is_read ? 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]' : 'border-[#93C5FD]/60 bg-white shadow-sm'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-sm text-[#0F172A]">{n.title}</strong>
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${SEV_BADGE[n.severity] || SEV_BADGE.low}`}>{n.severity}</span>
                    {!n.is_read && <button className={btnMuted} onClick={() => markRead(n.id)}>Mark read</button>}
                  </div>
                </div>
                <p className="mt-1">{n.body}</p>
                <p className="mt-0.5 text-[11px] text-[#64748B]">{n.created_at}</p>
              </div>
            ))}
          </div>
          <form onSubmit={savePrefs} className="flex flex-wrap items-end gap-2 border-t border-[#E2E8F0] pt-3">
            <label className="text-[11px] font-semibold uppercase tracking-wide text-[#475569]">
              Minimum Severity
              <select className={`mt-1 block ${inputCls}`} value={prefs.min_severity} onChange={e => setPrefs(p => ({ ...p, min_severity: e.target.value }))}>
                {['low', 'moderate', 'high', 'critical'].map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <button type="submit" className={btnMuted} disabled={busy}>Save Preferences</button>
          </form>
        </div>
      )}

      {tab === 'reports' && (
        <div className="space-y-3">
          <p className="text-xs text-[#475569]">Branded PDF &amp; formula-injection-safe CSV exports for your authorized scope. Private GPS trails, messages, and credentials are excluded.</p>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {allowedReports.map(([key, label]) => (
              <div key={key} className="flex items-center justify-between rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs">
                <span className="font-bold text-[#0F172A]">{label}</span>
                <div className="flex gap-1.5">
                  <button className={btnMuted} disabled={busy} onClick={() => downloadReport(key, 'csv')}>CSV</button>
                  <button className={btn} disabled={busy} onClick={() => downloadReport(key, 'pdf')}>PDF</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
