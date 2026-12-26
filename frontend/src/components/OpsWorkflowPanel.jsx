import { useEffect, useState } from 'react';
import { realtimeClient as socket } from '../api/realtimeClient';

const base = import.meta.env.VITE_API_BASE_URL;
const btn = 'rounded bg-blue-700 px-3 py-1.5 text-sm text-white disabled:opacity-50';
const btnMuted = 'rounded border px-3 py-1.5 text-sm hover:bg-slate-100';
const input = 'rounded border bg-white px-2 py-1.5 text-sm text-slate-900 w-full';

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

export default function OpsWorkflowPanel({ user, token, expire, onSelectIncident }) {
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
    <section className="my-4 space-y-4 rounded border bg-white p-4" aria-label="Operational workflows">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">Operational workflows ({user.role})</h2>
        <button className={btnMuted} onClick={() => setRev((n) => n + 1)}>Refresh ops</button>
      </div>
      {msg && <p role="status" className="rounded bg-slate-100 p-2 text-sm">{msg}</p>}

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Incidents (operator-entered | {user.organization_id} / {user.jurisdiction_id})</h3>
          <div className="flex flex-wrap gap-2">
            <input aria-label="Search incidents" placeholder="Search..." className="rounded border px-2 py-1 text-sm" value={searchQ} onChange={(e) => setSearchQ(e.target.value)} />
            <select aria-label="Filter status" className="rounded border px-2 py-1 text-sm" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
              <option value="">All statuses</option>
              {['reported', 'verified', 'assigned', 'acknowledged', 'resolved', 'closed'].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>
        {canReport && (
          <form onSubmit={reportIncident} className="grid gap-2 sm:grid-cols-3 rounded border bg-slate-50 p-3">
            <input name="title" required minLength={3} placeholder="Incident title" className={input} />
            <select name="category" className={input} defaultValue="waterlogging">
              {['flood', 'waterlogging', 'road_blockage', 'landslide', 'medical', 'fire', 'cyclone', 'other'].map((c) => <option key={c}>{c}</option>)}
            </select>
            <select name="severity" className={input} defaultValue="moderate">
              {['low', 'moderate', 'high', 'critical'].map((s) => <option key={s}>{s}</option>)}
            </select>
            <input name="lat" type="number" step="any" required defaultValue="26.8467" aria-label="Incident latitude" className={input} />
            <input name="lon" type="number" step="any" required defaultValue="80.9462" aria-label="Incident longitude" className={input} />
            <input name="description" placeholder="Optional details" aria-label="Incident description" className={input} />
            <button className={`${btn} sm:col-span-3`} type="submit">Report incident</button>
          </form>
        )}
        {!incidents ? <p className="text-sm">Loading...</p> : typeof incidents === 'string' ? <p className="text-sm">{incidents}</p> : (
          <div className="space-y-2">
            {!incidents.length && <p className="text-sm text-slate-600">No operator-entered incidents in this scope.</p>}
            {incidents.map((inc) => (
              <div key={inc.id} className="space-y-1 rounded border p-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong>{inc.title}</strong> [{inc.status}] · {inc.severity} · {inc.category}
                    <div className="text-xs text-slate-600">{inc.id} · {inc.updated_at}{inc.assignee_id ? ` · Assigned: ${inc.assignee_id}` : ''}</div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {onSelectIncident && <button className={btnMuted} onClick={() => onSelectIncident(inc.id)}>Coordinate</button>}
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
                  <div className="border-t pt-1 text-xs text-slate-700 space-y-0.5">
                    {openHist[inc.id].map((h) => <div key={h.id}>{h.timestamp_utc} · {h.actor_id} ({h.actor_role}) · {h.action} → {h.to_status}</div>)}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2 border-t pt-3">
        <h3 className="font-semibold">Facility & resource capacity (operator-entered — distinct from OSM)</h3>
        {canEditFacility && (
          <form onSubmit={saveFacility} className="grid gap-2 sm:grid-cols-4 rounded border bg-slate-50 p-3">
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
        {!facilities ? <p className="text-sm">Loading...</p> : typeof facilities === 'string' ? <p className="text-sm">{facilities}</p> : (
          <div className="space-y-1 text-sm">
            {!facilities.length && <p className="text-slate-600">No operator-entered facility records (availability remains unknown).</p>}
            {facilities.map((f) => (
              <p key={f.facility_key} className="rounded border p-2">
                <strong>{f.name}</strong> ({f.facility_type}) · Status: {f.operational_status} · Beds: {f.beds_available ?? 'Unknown'}/{f.beds_total ?? 'Unknown'} · Shelter: {f.shelter_occupied ?? 'Unknown'}/{f.shelter_capacity ?? 'Unknown'} · Ambulances: {f.ambulances_available ?? 'Unknown'}{f.lat != null && f.lon != null ? ` · (${f.lat.toFixed(4)}, ${f.lon.toFixed(4)})` : ''} · Updated {f.updated_at}
              </p>
            ))}
          </div>
        )}
      </div>

      {canViewAudit && (
        <div className="space-y-1 border-t pt-3 text-sm">
          <h3 className="font-semibold">Audit trail (recent)</h3>
          {!audit ? <p>Loading...</p> : typeof audit === 'string' ? <p>{audit}</p> : !audit.length ? <p className="text-slate-600">No audit entries yet.</p> :
            audit.slice(0, 5).map((a) => <p key={a.id} className="text-xs text-slate-700">{a.timestamp_utc} · {a.actor_id} ({a.actor_role}) · {a.action} · {a.target_id}</p>)}
        </div>
      )}
    </section>
  );
}
