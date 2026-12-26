import { useEffect, useState } from 'react';
import { realtimeClient as socket } from '../api/realtimeClient';

const base = import.meta.env.VITE_API_BASE_URL;
const btn = 'rounded bg-blue-700 px-3 py-1.5 text-sm text-white disabled:opacity-50';
const btnDanger = 'rounded bg-red-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50';
const btnMuted = 'rounded border px-3 py-1.5 text-sm hover:bg-slate-100';
const input = 'rounded border bg-white px-2 py-1.5 text-sm text-slate-900 w-full';

const COMMAND_ROLES = new Set(['dispatcher', 'district_officer', 'commander', 'gov_admin', 'admin']);
const RESOURCE_ROLES = new Set([
  'hospital_admin', 'hospital_operator', 'ambulance_dispatcher',
  'depot_manager', 'transport_officer', 'district_officer',
  'commander', 'gov_admin', 'fleet_manager', 'company_admin', 'admin',
]);
const TRACKING_ROLES = new Set(['field_crew', 'ambulance_crew', 'ambulance_dispatcher', 'dispatcher', 'commander', 'gov_admin', 'admin']);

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

export default function CoordinationPanel({ user, token, expire, selectedIncidentId = '', onSelectIncidentId }) {
  const [sosList, setSosList] = useState(null);
  const [resources, setResources] = useState(null);
  const [responders, setResponders] = useState(null);
  const [rev, setRev] = useState(0);
  const [msg, setMsg] = useState('');
  const [sosLat, setSosLat] = useState('26.8467');
  const [sosLon, setSosLon] = useState('80.9462');
  const [localInc, setLocalInc] = useState('');
  const [recs, setRecs] = useState(null);
  const [messages, setMessages] = useState(null);

  const targetInc = onSelectIncidentId ? selectedIncidentId : localInc;
  const setTargetInc = onSelectIncidentId || setLocalInc;

  const isCommand = COMMAND_ROLES.has(user.role);
  const canManageResources = RESOURCE_ROLES.has(user.role);
  const canTrack = TRACKING_ROLES.has(user.role);

  useEffect(() => {
    const off = socket.subscribe((evt) => {
      if (evt.event_type && evt.event_type.startsWith('coord.')) setRev((n) => n + 1);
    });
    return off;
  }, []);

  useEffect(() => {
    let active = true;
    const ctrl = new AbortController();
    apiReq('/coord/sos', token, 'GET', undefined, ctrl.signal)
      .then((d) => { if (active) setSosList(d.sos || []); })
      .catch((e) => { if (active && !ctrl.signal.aborted) { if (e.status === 401) expire(); else setSosList('Unavailable'); } });
    apiReq('/coord/resources', token, 'GET', undefined, ctrl.signal)
      .then((d) => { if (active) setResources(d.resources || []); })
      .catch((e) => { if (active && !ctrl.signal.aborted) { if (e.status === 401) expire(); else setResources('Unavailable'); } });
    apiReq('/coord/tracking', token, 'GET', undefined, ctrl.signal)
      .then((d) => { if (active) setResponders(d.responders || []); })
      .catch((e) => { if (active && !ctrl.signal.aborted) { if (e.status === 401) expire(); else setResponders('Unavailable'); } });
    return () => { active = false; ctrl.abort(); };
  }, [token, rev, expire]);

  async function submitSos(e) {
    e.preventDefault();
    if (!window.confirm('Submit simulated/staging SOS? Real emergency services will NOT be contacted.')) return;
    setMsg('');
    const f = new FormData(e.currentTarget);
    try {
      const res = await apiReq('/coord/sos', token, 'POST', {
        category: String(f.get('category')),
        description: String(f.get('description') || '') || null,
        lat: Number(sosLat),
        lon: Number(sosLon),
        location_consent: Boolean(f.get('consent')),
        client_request_id: crypto.randomUUID(),
      });
      setMsg(`SOS ${res.sos.id} recorded. Real emergency services were NOT contacted.`);
      e.currentTarget.reset();
      setRev((n) => n + 1);
    } catch (err) {
      if (err.status === 401) expire();
      else setMsg(err.message);
    }
  }

  async function sosAction(id, action) {
    setMsg('');
    try {
      await apiReq(`/coord/sos/${id}/${action}`, token, 'POST');
      setMsg(`SOS ${action} completed.`);
      setRev((n) => n + 1);
    } catch (err) {
      if (err.status === 401) expire();
      else setMsg(err.message);
    }
  }

  async function addResource(e) {
    e.preventDefault();
    setMsg('');
    const f = new FormData(e.currentTarget);
    try {
      await apiReq('/coord/resources', token, 'POST', {
        name: String(f.get('name')),
        resource_type: String(f.get('resource_type')),
        status: String(f.get('status')),
        lat: String(f.get('lat') || '').trim() ? Number(f.get('lat')) : null,
        lon: String(f.get('lon') || '').trim() ? Number(f.get('lon')) : null,
      });
      e.currentTarget.reset();
      setMsg('Resource saved (operator-entered).');
      setRev((n) => n + 1);
    } catch (err) {
      if (err.status === 401) expire();
      else setMsg(err.message);
    }
  }

  async function updateResourceStatus(resourceId, status) {
    setMsg('');
    try {
      await apiReq(`/coord/resources/${resourceId}/status`, token, 'POST', { status });
      setMsg(`Resource ${resourceId} updated to ${status}.`);
      setRev((n) => n + 1);
    } catch (err) {
      if (err.status === 401) expire();
      else setMsg(err.message);
    }
  }

  async function shareGpsOnce() {
    if (!navigator.geolocation) return setMsg('Browser geolocation unavailable.');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await apiReq('/coord/tracking', token, 'POST', {
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            accuracy_m: pos.coords.accuracy,
            consent: true,
          });
          setMsg('Location shared (consent recorded).');
          setRev((n) => n + 1);
        } catch (err) {
          if (err.status === 401) expire();
          else setMsg(err.message);
        }
      },
      () => setMsg('Location permission denied or unavailable.'),
    );
  }

  async function stopTracking() {
    setMsg('');
    try {
      await apiReq('/coord/tracking', token, 'DELETE');
      setMsg('Tracking stopped and location record deleted.');
      setRev((n) => n + 1);
    } catch (err) {
      if (err.status === 401) expire();
      else setMsg(err.message);
    }
  }

  async function loadRecs() {
    if (!targetInc.trim()) return;
    setMsg('');
    try {
      const d = await apiReq(`/coord/dispatch/recommend/${targetInc.trim()}`, token);
      setRecs(d.recommendations || []);
    } catch (err) {
      if (err.status === 401) expire();
      else setMsg(err.message);
    }
  }

  async function confirmAssign(resourceId) {
    if (!window.confirm(`Assign resource ${resourceId} to ${targetInc.trim()}?`)) return;
    setMsg('');
    try {
      await apiReq('/coord/dispatch/confirm', token, 'POST', { incident_id: targetInc.trim(), resource_id: resourceId });
      setMsg(`Assigned ${resourceId} (no external dispatch sent).`);
      setRecs(null);
      setRev((n) => n + 1);
    } catch (err) {
      if (err.status === 401) expire();
      else setMsg(err.message);
    }
  }

  async function loadMessages() {
    if (!targetInc.trim()) return;
    setMsg('');
    try {
      const d = await apiReq(`/coord/incidents/${targetInc.trim()}/messages`, token);
      setMessages(d.messages || []);
    } catch (err) {
      if (err.status === 401) expire();
      else setMsg(err.message);
    }
  }

  async function sendMessage(e) {
    e.preventDefault();
    if (!targetInc.trim()) return;
    const f = new FormData(e.currentTarget);
    try {
      await apiReq(`/coord/incidents/${targetInc.trim()}/messages`, token, 'POST', {
        message_type: String(f.get('message_type')),
        body: String(f.get('body')),
      });
      e.currentTarget.reset();
      loadMessages();
    } catch (err) {
      if (err.status === 401) expire();
      else setMsg(err.message);
    }
  }

  return (
    <section className="my-4 space-y-4 rounded border bg-white p-4" aria-label="Emergency coordination">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">Emergency SOS, Resources &amp; Coordination</h2>
        <button className={btnMuted} onClick={() => setRev((n) => n + 1)}>Refresh coord</button>
      </div>
      <p className="rounded bg-amber-50 p-2 text-xs text-amber-900">
        Simulated/staging coordination only. Real emergency services are NOT contacted or dispatched.
      </p>
      {msg && <p role="status" className="rounded bg-slate-100 p-2 text-sm">{msg}</p>}

      <div className="space-y-2">
        <h3 className="font-semibold">Emergency SOS</h3>
        <form onSubmit={submitSos} className="grid gap-2 sm:grid-cols-3 rounded border bg-red-50/40 p-3">
          <select name="category" className={input} defaultValue="medical">
            {['medical', 'flood_rescue', 'fire', 'road_accident', 'trapped', 'other'].map((c) => <option key={c}>{c}</option>)}
          </select>
          <input value={sosLat} onChange={(e) => setSosLat(e.target.value)} type="number" step="any" required aria-label="SOS latitude" className={input} />
          <input value={sosLon} onChange={(e) => setSosLon(e.target.value)} type="number" step="any" required aria-label="SOS longitude" className={input} />
          <input name="description" placeholder="Optional details" className={`${input} sm:col-span-2`} />
          <label className="flex items-center gap-2 text-xs">
            <input name="consent" type="checkbox" required /> I consent to share my location
          </label>
          <button className={btnDanger} type="submit">Trigger Staging SOS</button>
        </form>
        {!sosList ? <p className="text-sm">Loading...</p> : typeof sosList === 'string' ? <p className="text-sm">{sosList}</p> : (
          <div className="space-y-1 text-sm">
            {!sosList.length && <p className="text-slate-600">No active SOS records in scope.</p>}
            {sosList.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2">
                <span><strong>{s.id}</strong> [{s.status}] · {s.category} · ({s.lat}, {s.lon})</span>
                <div className="flex gap-1">
                  {isCommand && s.status === 'active' && <button className={btnMuted} onClick={() => sosAction(s.id, 'acknowledge')}>Acknowledge</button>}
                  {(isCommand || s.reporter_id === user.sub) && s.status !== 'cancelled' && <button className={btnMuted} onClick={() => sosAction(s.id, 'cancel')}>Cancel</button>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2 border-t pt-3">
        <h3 className="font-semibold">Resources (operator-entered — straight-line dispatch only when OSRM unavailable)</h3>
        {canManageResources && (
          <form onSubmit={addResource} className="grid gap-2 sm:grid-cols-6 rounded border bg-slate-50 p-3">
            <input name="name" required placeholder="Unit name" className={input} />
            <select name="resource_type" className={input} defaultValue="ambulance">
              {['ambulance', 'rescue_team', 'fire_unit', 'hospital_bed_pool', 'shelter_unit', 'transport_unit', 'medical_supply'].map((t) => <option key={t}>{t}</option>)}
            </select>
            <select name="status" className={input} defaultValue="available">
              {['available', 'reserved', 'assigned', 'maintenance', 'unknown'].map((st) => <option key={st}>{st}</option>)}
            </select>
            <input name="lat" type="number" step="any" min={-90} max={90} placeholder="Lat (opt.)" aria-label="Resource latitude" className={input} />
            <input name="lon" type="number" step="any" min={-180} max={180} placeholder="Lon (opt.)" aria-label="Resource longitude" className={input} />
            <button className={btn} type="submit">Add resource</button>
          </form>
        )}
        {!resources ? <p className="text-sm">Loading...</p> : typeof resources === 'string' ? <p className="text-sm">{resources}</p> : (
          <div className="space-y-1 text-sm">
            {!resources.length && <p className="text-slate-600">No operator-entered resources.</p>}
            {resources.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2">
                <span><strong>{r.name}</strong> ({r.resource_type}) · {r.status}{r.assigned_incident_id ? ` → ${r.assigned_incident_id}` : ''}{r.lat != null && r.lon != null ? ` · (${r.lat.toFixed(4)}, ${r.lon.toFixed(4)})` : ''}</span>
                {canManageResources && (
                  <select aria-label={`Status for ${r.name}`} className="rounded border px-2 py-1 text-xs" value={r.status} onChange={(e) => updateResourceStatus(r.id, e.target.value)}>
                    {['available', 'reserved', 'assigned', 'maintenance', 'unknown'].map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2 border-t pt-3 text-sm">
        <h3 className="font-semibold">Dispatch recommendation &amp; incident messaging</h3>
        <div className="flex flex-wrap gap-2">
          <input value={targetInc} onChange={(e) => setTargetInc(e.target.value)} placeholder="Incident ID (INC-...)" aria-label="Target incident ID" className="rounded border px-2 py-1 text-sm" />
          {isCommand && <button className={btnMuted} onClick={loadRecs}>Recommend dispatch</button>}
          <button className={btnMuted} onClick={loadMessages}>Load messages</button>
        </div>
        {Array.isArray(recs) && (
          <div className="space-y-1">
            {!recs.length && <p className="text-slate-600">No available resources.</p>}
            {recs.map((rc) => (
              <div key={rc.resource_id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2">
                <span><strong>{rc.name}</strong> ({rc.resource_type}) · score {rc.score} · {rc.reasons.join('; ')}</span>
                <button className={btn} onClick={() => confirmAssign(rc.resource_id)}>Confirm assign</button>
              </div>
            ))}
          </div>
        )}
        {Array.isArray(messages) && (
          <div className="space-y-2 rounded border bg-slate-50 p-2">
            {!messages.length && <p className="text-slate-600">No messages yet.</p>}
            {messages.map((m) => <p key={m.id} className="text-xs"><strong>{m.sender_id}</strong> [{m.message_type}]: {m.body}</p>)}
            <form onSubmit={sendMessage} className="flex flex-wrap gap-2">
              <select name="message_type" className="rounded border px-2 py-1 text-xs" defaultValue="update">
                {['update', 'instruction', 'acknowledgement', 'chat'].map((t) => <option key={t}>{t}</option>)}
              </select>
              <input name="body" required placeholder="Message..." className="flex-1 rounded border px-2 py-1 text-xs" />
              <button className={btn} type="submit">Send</button>
            </form>
          </div>
        )}
      </div>

      {canTrack && (
        <div className="space-y-2 border-t pt-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Responder location sharing (consent-based)</h3>
            <div className="flex gap-2">
              <button className={btnMuted} onClick={shareGpsOnce}>Share GPS once</button>
              <button className={btnMuted} onClick={stopTracking}>Stop &amp; delete</button>
            </div>
          </div>
          {!responders ? <p>Loading...</p> : typeof responders === 'string' ? <p>{responders}</p> : !responders.length ? <p className="text-slate-600">No active shared responder locations.</p> :
            responders.map((r) => <p key={r.user_id}>{r.user_id} ({r.role}) · ({r.lat.toFixed(4)}, {r.lon.toFixed(4)}) · {r.stale ? 'STALE' : 'Fresh'}</p>)}
        </div>
      )}
    </section>
  );
}
