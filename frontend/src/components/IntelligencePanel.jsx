import { useCallback, useEffect, useState } from 'react';
import MapView from './MapView';
import { realtimeClient as socket } from '../api/realtimeClient';

const base = import.meta.env.VITE_API_BASE_URL;
const btn = 'rounded bg-blue-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50';
const btnMuted = 'rounded border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 hover:bg-slate-50 disabled:opacity-50';
const inputCls = 'rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900';

const SEV_BADGE = {
  critical: 'bg-red-100 text-red-800 border-red-300',
  high: 'bg-orange-100 text-orange-800 border-orange-300',
  moderate: 'bg-amber-100 text-amber-800 border-amber-300',
  low: 'bg-slate-100 text-slate-700 border-slate-300',
  elevated_baseline: 'bg-blue-50 text-blue-800 border-blue-200',
  unknown: 'bg-slate-100 text-slate-600 border-slate-300',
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

export default function IntelligencePanel({ user, token, expire, center = [80.9462, 26.8467] }) {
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

  return (
    <section className="my-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm" aria-label="Phase 5 Intelligence and Analytics">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Intelligence, Analytics & Decision Support</h2>
          <p className="text-xs text-slate-600">
            Explainable heuristics & verified operational records | UTC stored, IST reported | Road ETA unavailable (OSRM deferred)
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Intelligence views">
          {[
            ['analytics', 'Analytics'],
            ['risk', 'Risk'],
            ['recommendations', `Decisions (${recs?.recommendations?.length ?? 0})`],
            ['map', 'Intel Map'],
            ['notifications', `Alerts (${notifs.unread_count})`],
            ['reports', 'Exports'],
          ].map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={tab === key ? btn : btnMuted}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {msg && <p role="status" className="mt-2 rounded bg-blue-50 px-3 py-1.5 text-sm text-blue-900">{msg}</p>}

      {tab === 'analytics' && (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs font-medium text-slate-700">
              Period
              <select className={`block ${inputCls}`} value={range} onChange={e => setRange(e.target.value)}>
                <option value="today">Today (IST)</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
                <option value="custom">Custom range</option>
              </select>
            </label>
            {range === 'custom' && (
              <>
                <label className="text-xs font-medium text-slate-700">
                  Start
                  <input type="date" className={`block ${inputCls}`} value={startDate} onChange={e => setStartDate(e.target.value)} />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  End
                  <input type="date" className={`block ${inputCls}`} value={endDate} onChange={e => setEndDate(e.target.value)} />
                </label>
              </>
            )}
            <label className="text-xs font-medium text-slate-700">
              Category
              <select className={`block ${inputCls}`} value={category} onChange={e => setCategory(e.target.value)}>
                <option value="">All</option>
                {['flood', 'waterlogging', 'road_blockage', 'landslide', 'medical', 'fire', 'cyclone', 'other'].map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-700">
              Status
              <select className={`block ${inputCls}`} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                <option value="">All</option>
                {['reported', 'verified', 'assigned', 'acknowledged', 'resolved', 'closed'].map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-700">
              Resource
              <select className={`block ${inputCls}`} value={resourceType} onChange={e => setResourceType(e.target.value)}>
                <option value="">All</option>
                {['ambulance', 'rescue_team', 'fire_unit', 'hospital_bed_pool', 'shelter_unit', 'transport_unit', 'medical_supply'].map(rt => (
                  <option key={rt} value={rt}>{rt}</option>
                ))}
              </select>
            </label>
            <button className={btnMuted} onClick={() => loadAnalytics()}>Refresh</button>
          </div>

          {!analytics ? <p className="text-sm text-slate-600">Loading analytics...</p> : analytics.error ? (
            <p className="text-sm text-red-700">Unavailable: {analytics.error}</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded border p-2.5">
                  <div className="text-xs text-slate-500">Total Incidents</div>
                  <div className="text-xl font-bold">{analytics.summary.total_incidents}</div>
                  <div className="text-xs text-slate-500">Prev: {analytics.summary.previous_period_incidents}</div>
                </div>
                <div className="rounded border p-2.5">
                  <div className="text-xs text-slate-500">Open / Resolved</div>
                  <div className="text-xl font-bold">{analytics.summary.open_incidents} / {analytics.summary.resolved_incidents}</div>
                  <div className="text-xs text-slate-500">Pending SOS: {analytics.summary.pending_sos}</div>
                </div>
                <div className="rounded border p-2.5">
                  <div className="text-xs text-slate-500">Response Time (min)</div>
                  <div className="text-lg font-bold">
                    {analytics.response_time_minutes.avg ?? 'Insufficient data'}
                  </div>
                  <div className="text-xs text-slate-500">
                    Med: {analytics.response_time_minutes.median ?? '—'} (n={analytics.response_time_minutes.sample_size})
                  </div>
                </div>
                <div className="rounded border p-2.5">
                  <div className="text-xs text-slate-500">Resource Utilization</div>
                  <div className="text-lg font-bold">
                    {analytics.resources.utilization_pct !== null ? `${analytics.resources.utilization_pct}%` : 'Unknown'}
                  </div>
                  <div className="text-xs text-slate-500">Total resources: {analytics.resources.total}</div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded border p-3">
                  <h3 className="text-sm font-semibold">Daily Incident Trend (IST)</h3>
                  {!analytics.trends?.length ? (
                    <p className="mt-2 text-xs text-slate-500">Insufficient historical data for selected period.</p>
                  ) : (
                    <div className="mt-2 flex h-28 items-end gap-1" role="img" aria-label="Daily incident bar chart">
                      {analytics.trends.map(t => (
                        <div key={t.date_ist} className="flex flex-1 flex-col items-center">
                          <div
                            className="w-full rounded-t bg-blue-600"
                            style={{ height: `${Math.max(6, Math.round((t.count / maxTrend) * 80))}px` }}
                            title={`${t.date_ist}: ${t.count} (3d avg ${t.rolling_3d_avg})`}
                          />
                          <span className="mt-1 text-[10px] text-slate-600">{t.date_ist.slice(5)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="rounded border p-3">
                  <h3 className="text-sm font-semibold">Facility Capacity (Operator-Entered)</h3>
                  <p className="mt-1 text-xs text-slate-600">
                    Hospital Beds: {analytics.facilities.beds_available ?? 'Unknown'} / {analytics.facilities.beds_total ?? 'Unknown'}
                  </p>
                  <p className="text-xs text-slate-600">
                    Shelter Occupancy: {analytics.facilities.shelter_occupied ?? 'Unknown'} / {analytics.facilities.shelter_capacity ?? 'Unknown'}
                  </p>
                  <p className="text-xs text-slate-600">
                    Ambulances Reported: {analytics.facilities.ambulances_available_reported ?? 'Unknown'}
                  </p>
                  <p className="mt-2 text-xs font-medium text-amber-800">
                    Forecast: {analytics.forecast_readiness.status}
                  </p>
                </div>
              </div>

              {analytics.dispatcher_workload?.length > 0 && (
                <div className="rounded border p-3">
                  <h3 className="text-sm font-semibold">Dispatcher / Assignee Open Workload</h3>
                  <div className="mt-1 flex flex-wrap gap-2 text-xs">
                    {analytics.dispatcher_workload.map(w => (
                      <span key={w.assignee_id} className="rounded bg-slate-100 px-2 py-1">{w.assignee_id}: {w.open_assigned}</span>
                    ))}
                  </div>
                </div>
              )}

              <details className="rounded border bg-slate-50 p-2 text-xs text-slate-700">
                <summary className="cursor-pointer font-semibold">Metric Definitions & Limitations</summary>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {Object.entries(analytics.definitions || {}).map(([k, v]) => (
                    <li key={k}><strong>{k}:</strong> {v}</li>
                  ))}
                </ul>
              </details>
            </>
          )}
        </div>
      )}

      {tab === 'risk' && (
        <div className="mt-3 space-y-3">
          {!risk ? <p className="text-sm text-slate-600">Loading risk assessment...</p> : risk.error ? (
            <p className="text-sm text-red-700">Risk assessment unavailable: {risk.error}</p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                {[['Environmental Hazard', risk.environmental_hazard], ['Operational Resource Pressure', risk.operational_resource_pressure]].map(([title, sec]) => (
                  <div key={title} className="rounded border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-semibold text-slate-900">{title}</h3>
                      <span className={`rounded border px-2 py-0.5 text-xs font-semibold ${SEV_BADGE[sec.classification] || SEV_BADGE.unknown}`}>
                        {sec.classification} {sec.score !== null ? `(${sec.score}/100)` : ''}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{sec.coverage}</p>
                    <ul className="mt-2 space-y-1 text-xs">
                      {sec.contributing_factors.length === 0 && <li className="text-slate-500">No verified inputs available (treated as unknown).</li>}
                      {sec.contributing_factors.map((f, idx) => (
                        <li key={idx} className="border-t pt-1">
                          <strong>{f.factor}</strong>: {f.value} {f.unit} (rule: {f.threshold}) — <em>{f.source}</em>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <div className="rounded border bg-amber-50 p-3 text-xs text-amber-900">
                <p><strong>Data Completeness:</strong> {Math.round(risk.data_completeness * 100)}% {risk.missing_sources?.length ? `(Missing: ${risk.missing_sources.join(', ')})` : ''}</p>
                <p className="mt-1"><strong>Recommended Human Actions:</strong> {(risk.recommended_actions || []).join(' ')}</p>
                <p className="mt-1 text-slate-700">{(risk.limitations || []).join(' ')}</p>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'recommendations' && (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-slate-600">All recommendations require human confirmation. Road ETA unavailable — straight-line distances only.</p>
          {!recs ? <p className="text-sm text-slate-600">Loading recommendations...</p> : recs.error ? (
            <p className="text-sm text-red-700">Unavailable: {recs.error}</p>
          ) : !recs.recommendations?.length ? (
            <p className="text-sm text-slate-600">No active decision-support recommendations for your scope.</p>
          ) : recs.recommendations.map(r => (
            <div key={r.id} className="rounded border p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>{r.type.replace(/_/g, ' ')}</strong>
                <span className={`rounded border px-2 py-0.5 text-xs font-semibold ${SEV_BADGE[r.priority] || SEV_BADGE.low}`}>
                  {r.priority}
                </span>
              </div>
              <p className="mt-1 text-slate-800">{r.reason}</p>
              <p className="mt-1 text-xs text-slate-600">Suggested action: {r.suggested_action}</p>
              {r.supporting_data?.straight_line_km != null && (
                <p className="text-xs text-blue-800">Nearest compatible: {r.supporting_data.nearest_resource_name} ({r.supporting_data.straight_line_km} km straight-line — no road ETA)</p>
              )}
              <p className="mt-0.5 text-[11px] text-slate-500">{r.limitations}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'map' && (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap gap-2 text-xs">
            {Object.keys(visibleLayers).map(k => (
              <label key={k} className="flex items-center gap-1 rounded border px-2 py-1">
                <input
                  type="checkbox"
                  checked={visibleLayers[k]}
                  onChange={e => setVisibleLayers(prev => ({ ...prev, [k]: e.target.checked }))}
                />
                {k} ({mapLayers?.layers?.[k]?.count ?? (k === 'weather' && mapLayers?.layers?.weather?.available ? 'live' : 0)})
              </label>
            ))}
          </div>
          <p className="text-xs text-slate-600">
            {mapLayers?.privacy_notice || 'Loading authorized layers...'}
            {visibleLayers.weather && mapLayers?.layers?.weather?.data && (
              <> | Weather: {mapLayers.layers.weather.data.temperature_c ?? '—'} °C, rain {mapLayers.layers.weather.data.precipitation_mm ?? '—'} mm</>
            )}
          </p>
          <div className="relative h-80 overflow-hidden rounded border">
            <MapView roadOnly regionCenter={center} incidents={mapIncidents} />
          </div>
          {facilityList.length > 0 && (
            <div className="rounded border bg-slate-50 p-2.5 text-xs">
              <strong>Operator-Entered Facilities ({facilityList.length})</strong> — exact map coordinates not stored on facility records:
              <div className="mt-1 flex flex-wrap gap-2">
                {facilityList.map(f => (
                  <span key={f.facility_key} className="rounded border bg-white px-2 py-0.5">
                    {f.name} ({f.operational_status}, beds: {f.beds_available ?? 'unknown'}/{f.beds_total ?? 'unknown'})
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'notifications' && (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button className={btn} disabled={busy} onClick={syncNotifications}>Sync Alerts</button>
            <select aria-label="Filter notifications by severity" className={inputCls} value={notifSeverity} onChange={e => setNotifSeverity(e.target.value)}>
              <option value="">All severities</option>
              {['critical', 'high', 'moderate', 'low'].map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <span className="text-xs text-slate-600">In-app only. External SMS/email/WhatsApp/push disabled.</span>
          </div>
          <div className="space-y-2">
            {!notifs.notifications?.length ? (
              <p className="text-sm text-slate-500">No notifications recorded.</p>
            ) : notifs.notifications.map(n => (
              <div key={n.id} className={`rounded border p-2.5 text-sm ${n.is_read ? 'bg-slate-50 text-slate-600' : 'bg-white'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong>{n.title}</strong>
                  <div className="flex items-center gap-2">
                    <span className={`rounded border px-2 py-0.5 text-xs ${SEV_BADGE[n.severity] || SEV_BADGE.low}`}>{n.severity}</span>
                    {!n.is_read && <button className={btnMuted} onClick={() => markRead(n.id)}>Mark read</button>}
                  </div>
                </div>
                <p className="mt-1 text-xs">{n.body}</p>
                <p className="mt-0.5 text-[11px] text-slate-400">{n.created_at}</p>
              </div>
            ))}
          </div>
          <form onSubmit={savePrefs} className="flex flex-wrap items-end gap-2 border-t pt-3">
            <label className="text-xs font-medium text-slate-700">
              Minimum Severity
              <select className={`block ${inputCls}`} value={prefs.min_severity} onChange={e => setPrefs(p => ({ ...p, min_severity: e.target.value }))}>
                {['low', 'moderate', 'high', 'critical'].map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <button type="submit" className={btnMuted} disabled={busy}>Save Preferences</button>
          </form>
        </div>
      )}

      {tab === 'reports' && (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-slate-600">
            Branded PDF & formula-injection-safe CSV exports for your authorized scope. Private GPS trails, messages, and credentials are excluded.
          </p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {allowedReports.map(([key, label]) => (
              <div key={key} className="flex items-center justify-between rounded border p-2.5 text-sm">
                <span className="font-medium">{label}</span>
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
