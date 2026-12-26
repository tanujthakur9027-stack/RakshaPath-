import { useEffect, useState } from 'react';
import {
  Activity,
  RefreshCw,
  Search,
  Building2,
  ClipboardList,
  Plus,
  Clock,
  ArrowRightCircle,
} from 'lucide-react';
import { realtimeClient as socket } from '../api/realtimeClient';

const base = import.meta.env.VITE_API_BASE_URL;
const btn = 'raksha-btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer';
const btnMuted = 'inline-flex items-center justify-center gap-1 rounded-xl border border-[#E7D5C8] bg-white px-3 py-1.5 text-xs font-medium text-[#202124] hover:bg-[#FCE9DD]/60 transition-colors cursor-pointer';
const input = 'w-full rounded-xl border border-[#E7D5C8] bg-white px-3 py-2 text-xs text-[#202124] placeholder:text-[#9A8F87] focus:border-[#F28C45] focus:outline-none focus:ring-2 focus:ring-[#F28C45]/20';

const REPORT_ROLES = new Set([
  'citizen', 'field_crew', 'dispatcher', 'district_officer', 'commander', 'gov_admin',
  'ambulance_crew', 'ambulance_dispatcher', 'safety_officer', 'company_admin', 'fleet_manager', 'admin',
]);
const COMMAND_ROLES = new Set(['dispatcher', 'district_officer', 'commander', 'gov_admin', 'admin']);
const ACK_ROLES = new Set(['field_crew', 'ambulance_crew', 'ambulance_dispatcher', 'dispatcher', 'district_officer', 'commander', 'gov_admin', 'admin']);
const RESOLVE_ROLES = new Set(['field_crew', 'ambulance_crew', 'dispatcher', 'district_officer', 'commander', 'gov_admin', 'admin']);
const FACILITY_EDIT_ROLES = new Set([
  'hospital_admin', 'hospital_operator', 'ambulance_dispatcher',
  'depot_manager', 'transport_officer', 'district_officer', 'commander', 'gov_admin', 'admin',
]);
const AUDIT_VIEW_ROLES = new Set(['gov_admin', 'commander', 'district_officer', 'company_admin', 'hospital_admin', 'admin']);

const STATUS_STYLE = {
  reported: 'bg-sky-50 text-sky-700 border-sky-200',
  verified: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  assigned: 'bg-amber-50 text-amber-800 border-amber-200',
  acknowledged: 'bg-orange-50 text-orange-800 border-orange-200',
  resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  closed: 'bg-slate-100 text-slate-600 border-slate-200',
};
const SEV_STYLE = {
  critical: 'bg-red-100 text-red-800 border-red-200',
  high: 'bg-orange-100 text-orange-800 border-orange-200',
  moderate: 'bg-amber-100 text-amber-800 border-amber-200',
  low: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

async function apiReq(path, token, method = 'GET', body = undefined, signal = undefined) {
  if (!base) throw Error('API unavailable');
  const res = await fetch(base + path, {
    method,
    cache: 'no-store',
    signal,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw Object.assign(Error(data.detail || `HTTP ${res.status}`), { status: res.status });
  return data;
}

export default function OpsWorkflowPanel({ user, token, expire, regionCenter = null, onSelectIncident }) {
  const [incidents, setIncidents] = useState(null);
  const [facilities, setFacilities] = useState(null);
  const [audit, setAudit] = useState(null);
  const [rev, setRev] = useState(0);
  const [msg, setMsg] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [searchQ, setSearchQ] = useState('');
  const [openHist, setOpenHist] = useState({});

  const canReport = REPORT_ROLES.has(user.role);
  const isCommand = COMMAND_ROLES.has(user.role);
  const canAck = ACK_ROLES.has(user.role);
  const canResolve = RESOLVE_ROLES.has(user.role);
  const canEditFacility = FACILITY_EDIT_ROLES.has(user.role);
  const canViewAudit = AUDIT_VIEW_ROLES.has(user.role);

  useEffect(() => {
    const off = socket.subscribe((evt) => {
      if (evt.event_type === 'ops.incident' || evt.event_type === 'ops.facility') {
        setRev((n) => n + 1);
      }
    });
    return off;
  }, []);

  useEffect(() => {
    let active = true;
    const ctrl = new AbortController();
    const qs = new URLSearchParams();
    if (filterStatus) qs.set('status', filterStatus);
    if (searchQ.trim()) qs.set('q', searchQ.trim());
    const incPath = '/ops/incidents' + (qs.toString() ? '?' + qs.toString() : '');
    apiReq(incPath, token, 'GET', undefined, ctrl.signal)
      .then((d) => { if (active) setIncidents(d.incidents || []); })
      .catch((e) => {
        if (!active || ctrl.signal.aborted) return;
        if (e.status === 401) expire();
        else setIncidents('Unavailable');
      });
    apiReq('/ops/facilities', token, 'GET', undefined, ctrl.signal)
      .then((d) => { if (active) setFacilities(d.facilities || []); })
      .catch((e) => {
        if (!active || ctrl.signal.aborted) return;
        if (e.status === 401) expire();
        else setFacilities('Unavailable');
      });
    if (canViewAudit) {
      apiReq('/ops/audit?limit=15', token, 'GET', undefined, ctrl.signal)
        .then((d) => { if (active) setAudit(d.entries || []); })
        .catch((e) => {
          if (!active || ctrl.signal.aborted) return;
          if (e.status === 401) expire();
          else setAudit('Unavailable');
        });
    }
    return () => { active = false; ctrl.abort(); };
  }, [token, rev, canViewAudit, expire, filterStatus, searchQ]);

  async function reportIncident(e) {
    e.preventDefault();
    setMsg('');
    const f = new FormData(e.currentTarget);
    try {
      await apiReq('/ops/incidents', token, 'POST', {
        title: String(f.get('title')),
        category: String(f.get('category')),
        severity: String(f.get('severity')),
        lat: Number(f.get('lat')),
        lon: Number(f.get('lon')),
        description: String(f.get('description') || '') || null,
        client_request_id: crypto.randomUUID(),
      });
      e.currentTarget.reset();
      setMsg('Incident recorded (no external dispatch sent).');
      setRev((n) => n + 1);
    } catch (err) {
      if (err.status === 401) expire();
      else setMsg(err.message);
    }
  }

  async function transition(id, action, expectedUpdatedAt) {
    if (action === 'close' && !window.confirm('Close this resolved incident?')) return;
    setMsg('');
    try {
      await apiReq(`/ops/incidents/${id}/transition`, token, 'POST', {
        action,
        assignee_id: action === 'assign' ? `${user.sub}-crew` : undefined,
        note: action === 'progress' ? 'Field progress update' : undefined,
        expected_updated_at: expectedUpdatedAt,
      });
      setMsg(`Incident ${action} succeeded.`);
      setRev((n) => n + 1);
    } catch (err) {
      if (err.status === 401) expire();
      else setMsg(err.message);
    }
  }

  async function toggleHistory(id) {
    if (openHist[id]) {
      setOpenHist((prev) => ({ ...prev, [id]: null }));
      return;
    }
    try {
      const data = await apiReq(`/ops/incidents/${id}/history`, token);
      setOpenHist((prev) => ({ ...prev, [id]: data.history || [] }));
    } catch (err) {
      if (err.status === 401) expire();
      else setMsg(err.message);
    }
  }

  async function saveFacility(e) {
    e.preventDefault();
    setMsg('');
    const f = new FormData(e.currentTarget);
    const num = (k) => (String(f.get(k) || '').trim() === '' ? null : Number(f.get(k)));
    const key = String(f.get('key')).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    try {
      await apiReq(`/ops/facilities/${key}`, token, 'PUT', {
        facility_type: String(f.get('facility_type')),
        name: String(f.get('name')),
        beds_total: num('beds_total'),
        beds_available: num('beds_available'),
        shelter_capacity: num('shelter_capacity'),
        shelter_occupied: num('shelter_occupied'),
        ambulances_available: num('ambulances_available'),
        operational_status: String(f.get('operational_status')),
        lat: num('lat'),
        lon: num('lon'),
      });
      setMsg('Facility operational record saved.');
      setRev((n) => n + 1);
    } catch (err) {
      if (err.status === 401) expire();
      else setMsg(err.message);
    }
  }

  return (
    <section className="raksha-card space-y-5 p-5" aria-label="Operational workflows">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F0E5DD] pb-3.5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FCE9DD] text-[#E87532]">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#202124]">Operational Workflows</h2>
            <p className="text-xs text-[#737373]">Role: <strong className="text-[#202124]">{user.role}</strong> · {user.organization_id} / {user.jurisdiction_id}</p>
          </div>
        </div>
        <button className={btnMuted} onClick={() => setRev((n) => n + 1)}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh ops
        </button>
      </div>

      {msg && (
        <p role="status" className="rounded-xl border border-[#F6B17A]/60 bg-[#FCE9DD]/60 px-3.5 py-2 text-xs font-medium text-[#9A3412]">
          {msg}
        </p>
      )}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#202124]">Incidents Queue</h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#9A8F87]" />
              <input aria-label="Search incidents" placeholder="Search incidents…" className="rounded-xl border border-[#E7D5C8] bg-white pl-8 pr-3 py-1.5 text-xs text-[#202124] focus:border-[#F28C45] focus:outline-none" value={searchQ} onChange={(e) => setSearchQ(e.target.value)} />
            </div>
            <select aria-label="Filter status" className="rounded-xl border border-[#E7D5C8] bg-white px-3 py-1.5 text-xs font-medium text-[#202124]" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
              <option value="">All statuses</option>
              {['reported', 'verified', 'assigned', 'acknowledged', 'resolved', 'closed'].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>

        {canReport && (
          <form onSubmit={reportIncident} className="grid gap-2.5 rounded-2xl border border-[#F0E5DD] bg-[#FFF9F5] p-4 sm:grid-cols-3">
            <input name="title" required minLength={3} placeholder="Incident title (e.g. Waterlogging near Hazratganj)" className={input} />
            <select name="category" className={input} defaultValue="waterlogging">
              {['flood', 'waterlogging', 'road_blockage', 'landslide', 'medical', 'fire', 'cyclone', 'other'].map((c) => <option key={c}>{c}</option>)}
            </select>
            <select name="severity" className={input} defaultValue="moderate">
              {['low', 'moderate', 'high', 'critical'].map((s) => <option key={s}>{s}</option>)}
            </select>
            <input name="lat" type="number" step="any" required defaultValue={regionCenter ? String(regionCenter[1]) : ''} placeholder="Latitude" aria-label="Incident latitude" className={input} />
            <input name="lon" type="number" step="any" required defaultValue={regionCenter ? String(regionCenter[0]) : ''} placeholder="Longitude" aria-label="Incident longitude" className={input} />
            <input name="description" placeholder="Optional details" aria-label="Incident description" className={input} />
            <div className="sm:col-span-3">
              <button className={btn} type="submit"><Plus className="h-3.5 w-3.5" /> Report incident</button>
            </div>
          </form>
        )}

        {!incidents ? <p className="text-xs text-[#737373]">Loading incidents…</p> : typeof incidents === 'string' ? <p className="text-xs text-amber-800">{incidents}</p> : (
          <div className="space-y-2">
            {!incidents.length && (
              <div className="rounded-2xl border border-dashed border-[#E7D5C8] bg-[#FFF9F5] p-6 text-center text-xs text-[#737373]">
                No operator-entered incidents in this scope yet.
              </div>
            )}
            {incidents.map((inc) => (
              <div key={inc.id} className="space-y-2 rounded-2xl border border-[#F0E5DD] bg-white p-3.5 text-xs shadow-sm transition-shadow hover:shadow-md">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <strong className="text-sm text-[#202124]">{inc.title}</strong>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${STATUS_STYLE[inc.status] || STATUS_STYLE.closed}`}>{inc.status}</span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${SEV_STYLE[inc.severity] || SEV_STYLE.low}`}>{inc.severity}</span>
                      <span className="rounded-full bg-[#FCE9DD] px-2 py-0.5 text-[10px] font-medium text-[#9A3412]">{inc.category}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#737373]">
                      <span className="font-mono">{inc.id}</span>
                      <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> {inc.updated_at}</span>
                      {inc.assignee_id && <span className="font-medium text-[#E87532]">Assigned: {inc.assignee_id}</span>}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {onSelectIncident && (
                      <button className={btnMuted} onClick={() => onSelectIncident(inc.id)}>
                        <ArrowRightCircle className="h-3.5 w-3.5 text-[#E87532]" /> Coordinate
                      </button>
                    )}
                    <button className={btnMuted} onClick={() => toggleHistory(inc.id)}>History</button>
                    {isCommand && inc.status === 'reported' && <button className={btnMuted} onClick={() => transition(inc.id, 'verify', inc.updated_at)}>Verify</button>}
                    {isCommand && (inc.status === 'reported' || inc.status === 'verified') && <button className={btnMuted} onClick={() => transition(inc.id, 'assign', inc.updated_at)}>Assign</button>}
                    {canAck && inc.status === 'assigned' && <button className={btnMuted} onClick={() => transition(inc.id, 'acknowledge', inc.updated_at)}>Ack</button>}
                    {canAck && ['assigned', 'acknowledged'].includes(inc.status) && <button className={btnMuted} onClick={() => transition(inc.id, 'progress', inc.updated_at)}>Progress</button>}
                    {canResolve && ['verified', 'assigned', 'acknowledged'].includes(inc.status) && <button className={btnMuted} onClick={() => transition(inc.id, 'resolve', inc.updated_at)}>Resolve</button>}
                    {isCommand && inc.status === 'resolved' && <button className={btnMuted} onClick={() => transition(inc.id, 'close', inc.updated_at)}>Close</button>}
                  </div>
                </div>
                {Array.isArray(openHist[inc.id]) && (
                  <div className="space-y-1 border-t border-[#F0E5DD] pt-2 text-[11px] text-[#5F5550]">
                    {openHist[inc.id].map((h) => (
                      <div key={h.id} className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[#737373]">{h.timestamp_utc}</span>
                        <strong>{h.actor_id}</strong> ({h.actor_role}) · <span className="text-[#E87532] font-semibold">{h.action}</span> → {h.to_status}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-3 border-t border-[#F0E5DD] pt-4">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-[#E87532]" />
          <h3 className="text-sm font-bold text-[#202124]">Facility &amp; Resource Capacity</h3>
          <span className="text-[11px] text-[#737373]">(Operator-entered — distinct from OSM)</span>
        </div>
        {canEditFacility && (
          <form onSubmit={saveFacility} className="grid gap-2.5 rounded-2xl border border-[#F0E5DD] bg-[#FFF9F5] p-4 sm:grid-cols-4">
            <input name="key" required placeholder="Facility key (e.g. main-hosp)" className={input} />
            <input name="name" required placeholder="Facility name" className={input} />
            <select name="facility_type" className={input} defaultValue="hospital">
              {['hospital', 'shelter', 'ambulance_depot', 'resource_hub'].map((t) => <option key={t}>{t}</option>)}
            </select>
            <select name="operational_status" className={input} defaultValue="unknown">
              {['unknown', 'operational', 'limited', 'full', 'closed'].map((s) => <option key={s}>{s}</option>)}
            </select>
            <input name="beds_total" type="number" min={0} placeholder="Beds total" className={input} />
            <input name="beds_available" type="number" min={0} placeholder="Beds available" className={input} />
            <input name="shelter_capacity" type="number" min={0} placeholder="Shelter capacity" className={input} />
            <input name="shelter_occupied" type="number" min={0} placeholder="Shelter occupied" className={input} />
            <input name="ambulances_available" type="number" min={0} placeholder="Ambulances avail." className={input} />
            <input name="lat" type="number" step="any" min={-90} max={90} placeholder="Lat (optional)" aria-label="Facility latitude" className={input} />
            <input name="lon" type="number" step="any" min={-180} max={180} placeholder="Lon (optional)" aria-label="Facility longitude" className={input} />
            <button className={btn} type="submit">Save capacity</button>
          </form>
        )}
        {!facilities ? <p className="text-xs text-[#737373]">Loading facilities…</p> : typeof facilities === 'string' ? <p className="text-xs text-amber-800">{facilities}</p> : (
          <div className="grid gap-2 sm:grid-cols-2">
            {!facilities.length && (
              <p className="sm:col-span-2 rounded-2xl border border-dashed border-[#E7D5C8] bg-[#FFF9F5] p-4 text-center text-xs text-[#737373]">
                No operator-entered facility records (availability remains unknown).
              </p>
            )}
            {facilities.map((f) => (
              <div key={f.facility_key} className="rounded-xl border border-[#F0E5DD] bg-[#FFF9F5] p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-[#202124]">{f.name}</strong>
                  <span className="rounded-full border border-[#E7D5C8] bg-white px-2 py-0.5 text-[10px] font-semibold uppercase text-[#5F5550]">{f.operational_status}</span>
                </div>
                <p className="mt-1 text-[#737373]">
                  {f.facility_type} · Beds: {f.beds_available ?? 'Unknown'}/{f.beds_total ?? 'Unknown'} · Shelter: {f.shelter_occupied ?? 'Unknown'}/{f.shelter_capacity ?? 'Unknown'} · Ambulances: {f.ambulances_available ?? 'Unknown'}
                  {f.lat != null && f.lon != null ? ` · (${f.lat.toFixed(4)}, ${f.lon.toFixed(4)})` : ''}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {canViewAudit && (
        <div className="space-y-2 border-t border-[#F0E5DD] pt-4 text-xs">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-[#E87532]" />
            <h3 className="text-sm font-bold text-[#202124]">Audit Trail (Recent)</h3>
          </div>
          {!audit ? <p className="text-[#737373]">Loading audit log…</p> : typeof audit === 'string' ? <p className="text-amber-800">{audit}</p> : !audit.length ? <p className="text-[#737373]">No audit entries yet.</p> : (
            <div className="space-y-1">
              {audit.slice(0, 5).map((a) => (
                <div key={a.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[#F0E5DD] bg-[#FFF9F5] px-3 py-1.5 text-[11px] text-[#5F5550]">
                  <span className="font-mono text-[#737373]">{a.timestamp_utc}</span>
                  <strong className="text-[#202124]">{a.actor_id}</strong> ({a.actor_role}) · <span className="font-semibold text-[#E87532]">{a.action}</span> · <span className="font-mono">{a.target_id}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
