import { useEffect, useState } from 'react';
import {
  ShieldAlert,
  RefreshCw,
  PhoneCall,
  Truck,
  MessageSquare,
  MapPin,
  Send,
  Trash2,
} from 'lucide-react';
import { realtimeClient as socket } from '../api/realtimeClient';
import LocationField from './LocationField';

const base = import.meta.env.VITE_API_BASE_URL;
const btn = 'raksha-btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer';
const btnDanger = 'raksha-btn-danger inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50 cursor-pointer';
const btnMuted = 'inline-flex items-center justify-center gap-1 rounded-xl border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:bg-[#EFF6FF] transition-colors cursor-pointer';
const input = 'w-full rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20';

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
  const [sosLat, setSosLat] = useState('');
  const [sosLon, setSosLon] = useState('');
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
    const form = e.currentTarget;
    const f = new FormData(form);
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
      form.reset();
      setSosLat('');
      setSosLon('');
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
    const form = e.currentTarget;
    const f = new FormData(form);
    try {
      await apiReq('/coord/resources', token, 'POST', {
        name: String(f.get('name')),
        resource_type: String(f.get('resource_type')),
        status: String(f.get('status')),
        lat: String(f.get('lat') || '').trim() ? Number(f.get('lat')) : null,
        lon: String(f.get('lon') || '').trim() ? Number(f.get('lon')) : null,
      });
      form.reset();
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
    const form = e.currentTarget;
    const f = new FormData(form);
    try {
      await apiReq(`/coord/incidents/${targetInc.trim()}/messages`, token, 'POST', {
        message_type: String(f.get('message_type')),
        body: String(f.get('body')),
      });
      form.reset();
      loadMessages();
    } catch (err) {
      if (err.status === 401) expire();
      else setMsg(err.message);
    }
  }

  return (
    <section className="raksha-card space-y-5 p-5" aria-label="Emergency coordination">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3.5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-red-600">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#0F172A]">Emergency SOS, Resources &amp; Coordination</h2>
            <p className="text-xs text-[#475569]">Simulated/staging coordination only · Real emergency services are NOT contacted</p>
          </div>
        </div>
        <button className={btnMuted} onClick={() => setRev((n) => n + 1)}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh coord
        </button>
      </div>

      {msg && (
        <p role="status" className="rounded-xl border border-[#93C5FD]/60 bg-[#DBEAFE]/60 px-3.5 py-2 text-xs font-medium text-[#0F2341]">
          {msg}
        </p>
      )}

      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <PhoneCall className="h-4 w-4 text-red-600" />
          <h3 className="text-sm font-bold text-[#0F172A]">Emergency SOS</h3>
        </div>
        <form onSubmit={submitSos} className="space-y-3 rounded-2xl border border-red-200 bg-red-50/50 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="sos-category" className="block text-[11px] font-semibold text-[#0F2341]">Emergency type</label>
              <select id="sos-category" name="category" className={`mt-1 ${input}`} defaultValue="medical">
                {['medical', 'flood_rescue', 'fire', 'road_accident', 'trapped', 'other'].map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="sos-desc" className="block text-[11px] font-semibold text-[#0F2341]">Details (optional)</label>
              <input id="sos-desc" name="description" placeholder="Landmark, injuries, or people needing help" className={`mt-1 ${input}`} />
            </div>
          </div>
          <LocationField
            idPrefix="sos-loc"
            label="SOS location (required)"
            lat={sosLat}
            lon={sosLon}
            onChange={(a, b) => { setSosLat(a); setSosLon(b); }}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs font-medium text-[#0F172A]">
              <input name="consent" type="checkbox" required className="h-4 w-4 rounded accent-red-600" /> I consent to share my location
            </label>
            <button className={btnDanger} type="submit"><PhoneCall className="h-3.5 w-3.5" /> Trigger Staging SOS</button>
          </div>
        </form>
        {!sosList ? <p className="text-xs text-[#475569]">Loading SOS…</p> : typeof sosList === 'string' ? <p className="text-xs text-amber-800">{sosList}</p> : (
          <div className="space-y-1.5 text-xs">
            {!sosList.length && <p className="text-[#475569]">No active SOS records in scope.</p>}
            {sosList.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-100 bg-white px-3.5 py-2.5 shadow-sm">
                <span>
                  <strong className="font-mono text-[#0F172A]">{s.id}</strong> · <span className="font-semibold uppercase text-red-700">{s.status}</span> · {s.category} · ({s.lat}, {s.lon})
                </span>
                <div className="flex gap-1.5">
                  {isCommand && s.status === 'active' && <button className={btnMuted} onClick={() => sosAction(s.id, 'acknowledge')}>Acknowledge</button>}
                  {(isCommand || s.reporter_id === user.sub) && s.status !== 'cancelled' && <button className={btnMuted} onClick={() => sosAction(s.id, 'cancel')}>Cancel</button>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-3 border-t border-[#E2E8F0] pt-4">
        <div className="flex items-center gap-2">
          <Truck className="h-4 w-4 text-[#1D4ED8]" />
          <h3 className="text-sm font-bold text-[#0F172A]">Resources</h3>
          <span className="text-[11px] text-[#475569]">(Straight-line dispatch only when OSRM unavailable)</span>
        </div>
        {canManageResources && (
          <form onSubmit={addResource} className="grid gap-2 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:grid-cols-6">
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
        {!resources ? <p className="text-xs text-[#475569]">Loading resources…</p> : typeof resources === 'string' ? <p className="text-xs text-amber-800">{resources}</p> : (
          <div className="space-y-1.5 text-xs">
            {!resources.length && <p className="text-[#475569]">No operator-entered resources.</p>}
            {resources.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2">
                <span>
                  <strong className="text-[#0F172A]">{r.name}</strong> ({r.resource_type}) · <span className="font-semibold text-[#1D4ED8]">{r.status}</span>
                  {r.assigned_incident_id ? ` → ${r.assigned_incident_id}` : ''}
                  {r.lat != null && r.lon != null ? ` · (${r.lat.toFixed(4)}, ${r.lon.toFixed(4)})` : ''}
                </span>
                {canManageResources && (
                  <select aria-label={`Status for ${r.name}`} className="rounded-xl border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A]" value={r.status} onChange={(e) => updateResourceStatus(r.id, e.target.value)}>
                    {['available', 'reserved', 'assigned', 'maintenance', 'unknown'].map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-3 border-t border-[#E2E8F0] pt-4 text-xs">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-[#1D4ED8]" />
          <h3 className="text-sm font-bold text-[#0F172A]">Dispatch Recommendation &amp; Incident Messaging</h3>
        </div>
        <div className="flex flex-wrap gap-2">
          <input value={targetInc} onChange={(e) => setTargetInc(e.target.value)} placeholder="Incident ID (INC-...)" aria-label="Target incident ID" className="w-60 rounded-xl border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs text-[#0F172A] focus:border-[#2563EB] focus:outline-none" />
          {isCommand && <button className={btnMuted} onClick={loadRecs}>Recommend dispatch</button>}
          <button className={btnMuted} onClick={loadMessages}>Load messages</button>
        </div>
        {Array.isArray(recs) && (
          <div className="space-y-1.5">
            {!recs.length && <p className="text-[#475569]">No available resources.</p>}
            {recs.map((rc) => (
              <div key={rc.resource_id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                <span><strong>{rc.name}</strong> ({rc.resource_type}) · score <strong>{rc.score}</strong> · {rc.reasons.join('; ')}</span>
                <button className={btn} onClick={() => confirmAssign(rc.resource_id)}>Confirm assign</button>
              </div>
            ))}
          </div>
        )}
        {Array.isArray(messages) && (
          <div className="space-y-2 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
            {!messages.length && <p className="text-[#475569]">No messages yet.</p>}
            {messages.map((m) => (
              <div key={m.id} className="rounded-xl bg-white px-3 py-2 border border-[#E2E8F0]">
                <strong className="text-[#0F172A]">{m.sender_id}</strong> <span className="text-[#1D4ED8]">[{m.message_type}]</span>: {m.body}
              </div>
            ))}
            <form onSubmit={sendMessage} className="flex flex-wrap gap-2 pt-1">
              <select name="message_type" className="rounded-xl border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs" defaultValue="update">
                {['update', 'instruction', 'acknowledgement', 'chat'].map((t) => <option key={t}>{t}</option>)}
              </select>
              <input name="body" required placeholder="Type a scoped incident message…" className="flex-1 rounded-xl border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs focus:border-[#2563EB] focus:outline-none" />
              <button className={btn} type="submit"><Send className="h-3.5 w-3.5" /> Send</button>
            </form>
          </div>
        )}
      </div>

      {canTrack && (
        <div className="space-y-2 border-t border-[#E2E8F0] pt-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-[#1D4ED8]" />
              <h3 className="text-sm font-bold text-[#0F172A]">Responder Location Sharing</h3>
              <span className="text-[11px] text-[#475569]">(Consent-based)</span>
            </div>
            <div className="flex gap-2">
              <button className={btnMuted} onClick={shareGpsOnce}><MapPin className="h-3.5 w-3.5" /> Share GPS once</button>
              <button className={btnMuted} onClick={stopTracking}><Trash2 className="h-3.5 w-3.5 text-red-600" /> Stop &amp; delete</button>
            </div>
          </div>
          {!responders ? <p className="text-[#475569]">Loading tracking…</p> : typeof responders === 'string' ? <p className="text-amber-800">{responders}</p> : !responders.length ? (
            <p className="text-[#475569]">No active shared responder locations.</p>
          ) : responders.map((r) => (
            <div key={r.user_id} className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
              <strong>{r.user_id}</strong> ({r.role}) · ({r.lat.toFixed(4)}, {r.lon.toFixed(4)}) · {r.stale ? 'STALE' : 'Fresh'}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
