import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  Radio,
  RefreshCw,
  LogOut,
  Lock,
  Activity,
  AlertTriangle,
  CloudSun,
  Building2,
  Bus,
  Route,
  Server,
  Layers,
  ShieldAlert,
  Navigation,
} from 'lucide-react';
import { realtimeClient as socket } from './api/realtimeClient';

const MapView = lazy(() => import('./components/MapView'));
const FamilyShareViewer = lazy(() => import('./components/FamilyShareViewer'));
const OpsWorkflowPanel = lazy(() => import('./components/OpsWorkflowPanel'));
const CoordinationPanel = lazy(() => import('./components/CoordinationPanel'));
const IntelligencePanel = lazy(() => import('./components/IntelligencePanel'));

function PanelFallback({ label = 'Loading module...' }) {
  return (
    <div role="status" className="raksha-card my-4 flex items-center gap-3 p-5 text-sm text-[#737373]">
      <RefreshCw className="h-4 w-4 animate-spin text-[#E87532]" />
      <span>{label}</span>
    </div>
  );
}

const staging = import.meta.env.VITE_APP_ENV === 'staging';
const base = import.meta.env.VITE_API_BASE_URL;

function resolveRegionInfo(jurisdictionId, regions) {
  const id = String(jurisdictionId || '').trim().toLowerCase();
  if (!id || !Array.isArray(regions)) {
    return { center: null, label: id || 'Location unavailable', defined: false };
  }
  const match = regions.find(r => String(r.id || '').toLowerCase() === id);
  const lat = Number(match?.center?.lat ?? match?.center_lat);
  const lon = Number(match?.center?.lon ?? match?.center_lon);
  if (match && Number.isFinite(lat) && Number.isFinite(lon)) {
    return { center: [lon, lat], label: match.name || match.id, defined: true };
  }
  return { center: null, label: id, defined: false };
}
const button = 'raksha-btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50 cursor-pointer';
const buttonMuted = 'inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E7D5C8] bg-white px-3.5 py-2 text-sm font-medium text-[#202124] hover:bg-[#FCE9DD]/50 transition-colors disabled:opacity-50 cursor-pointer';
const field = 'w-full rounded-xl border border-[#E7D5C8] bg-white px-3.5 py-2.5 text-sm text-[#202124] placeholder:text-[#9A8F87] focus:border-[#F28C45] focus:outline-none focus:ring-2 focus:ring-[#F28C45]/25 transition-all';
const groups = {
  fleet: ['fleet_manager', 'company_admin', 'safety_officer'],
  incidents: ['dispatcher', 'district_officer', 'commander', 'gov_admin'],
  hospitals: ['hospital_admin', 'hospital_operator', 'ambulance_dispatcher'],
};
const companyRoles = new Set(['company_admin', 'fleet_manager', 'safety_officer', 'admin']);
const transportRoles = new Set(['transport_officer', 'depot_manager', 'district_officer', 'commander', 'gov_admin', 'admin']);

async function request(path, token, body, signal) {
  if (!base) throw Error('API unavailable');
  const response = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    signal: signal || AbortSignal.timeout(12000),
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) {
    const msg = data.data_origin === 'stale'
      ? 'Stale snapshot'
      : path === '/auth/login' && response.status === 401
        ? 'Invalid user ID or password'
        : path === '/auth/register' && typeof data.detail === 'string'
          ? data.detail
          : 'Unavailable (HTTP ' + response.status + ')';
    throw Object.assign(Error(msg), { status: response.status });
  }
  return data;
}

function Snapshot({ user, token, expire }) {
  const [status, setStatus] = useState('disconnected');
  const [manual, reload] = useState(0);
  const [version, refresh] = useState(0);
  const [snapshot, update] = useState(null);
  const name = Object.keys(groups).find(k => groups[k].includes(user.role));
  useEffect(() => {
    if (!user.jurisdiction_id) return;
    const off = socket.subscribe(msg => {
      if (msg.event_type === 'staging.sync' && msg.data_origin === 'staging' &&
          msg.region_id === user.jurisdiction_id) refresh(n => n + 1);
    });
    const stop = socket.subscribeStatus(({ status }) => setStatus(status));
    socket.connect({ token, regionId: user.jurisdiction_id });
    return () => { off(); stop(); socket.disconnect(); };
  }, [token, user]);
  useEffect(() => {
    if (!name) return;
    let active = true, timer;
    const controller = new AbortController();
    request('/' + name, token, undefined, controller.signal).then(data => {
      if (!active) return;
      if (data.data_origin !== 'staging' || !Number.isFinite(data.timestamp) || !Array.isArray(data[name]) ||
          !data[name].every(r => r && typeof r.label === 'string')) throw Error();
      const remaining = data.timestamp * 1000 + 300000 - Date.now();
      if (!(remaining > 0 && remaining <= 300000)) throw Error('Stale snapshot');
      update(data);
      timer = setTimeout(() => update('Stale snapshot'), remaining);
    }).catch(e => {
      if (!active || controller.signal.aborted) return;
      if (e.status === 401) expire();
      else update(e.message === 'Stale snapshot' ? e.message : 'Unavailable');
    });
    return () => { active = false; controller.abort(); clearTimeout(timer); };
  }, [name, manual, version, token, status, expire]);

  const connected = status === 'connected';
  return (
    <section className="raksha-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold border ${
            connected ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'
          }`} role="status">
            <Radio className={`h-3.5 w-3.5 ${connected ? 'animate-pulse' : ''}`} />
            Realtime {status}
          </span>
          <span className="rounded-full bg-[#FCE9DD] px-2.5 py-1 text-xs font-medium text-[#9A3412]">
            Sync events: {version}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={buttonMuted} disabled={!connected}
            onClick={() => socket.ws?.send(JSON.stringify({ type: 'sync' }))}>
            <Radio className="h-3.5 w-3.5" /> Sync sessions
          </button>
          <button className={buttonMuted} onClick={() => { update(null); reload(n => n + 1); }}>
            <RefreshCw className="h-3.5 w-3.5" /> Reload snapshot
          </button>
        </div>
      </div>
      <div className="mt-3 rounded-xl border border-[#F0E5DD] bg-[#FFF9F5] p-3 text-xs text-[#202124]">
        {name ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
              <span className="capitalize">Staging Snapshot · {name}</span>
              {snapshot && typeof snapshot !== 'string' && (
                <time className="font-normal text-[#737373]">{new Date(snapshot.timestamp * 1000).toISOString()}</time>
              )}
            </div>
            {!snapshot ? <p className="mt-1 text-[#737373]">Loading snapshot…</p> : typeof snapshot === 'string' ? (
              <p className="mt-1 text-amber-800">{snapshot}</p>
            ) : (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {snapshot[name].map((row, i) => (
                  <span key={i} className="rounded-lg border border-[#E7D5C8] bg-white px-2.5 py-1 text-[11px] font-medium">
                    {row.label}
                  </span>
                ))}
                {!snapshot[name].length && <span className="text-[#737373]">No records</span>}
              </div>
            )}
          </>
        ) : <p className="text-[#737373]">No snapshot dataset assigned to this role.</p>}
      </div>
    </section>
  );
}

function Roads({ token, expire, regionCenter = null }) {
  const current = useRef();
  const [routes, show] = useState([]);
  const [selected, select] = useState(0);
  const [status, report] = useState('');
  useEffect(() => () => current.current?.abort(), []);
  function clear() {
    current.current?.abort();
    current.current = null;
    show([]); select(0); report('');
  }
  async function submit(event) {
    event.preventDefault();
    clear();
    const form = new FormData(event.currentTarget);
    const point = k => ({ lat: Number(form.get(k + 'lat')), lon: Number(form.get(k + 'lon')) });
    const controller = new AbortController();
    current.current = controller;
    report('Loading roads...');
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const result = await request('/routing/road', token, { start: point('start'), end: point('end') }, controller.signal);
      if (current.current !== controller) return;
      if (result.data_origin !== 'road_provider' || !result.routes?.length ||
        !result.routes.every(r => r.geometry?.type === 'LineString' && r.geometry.coordinates.length >= 2 &&
          r.geometry.coordinates.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y) &&
            Math.abs(x) <= 180 && Math.abs(y) <= 90) && Number.isFinite(r.distance_m) && r.distance_m > 0 &&
            Number.isFinite(r.duration_s) && r.duration_s > 0)) throw Error();
      show(result.routes); report('');
    } catch (e) {
      if (controller !== current.current) return;
      if (e.status === 401) expire();
      else report(controller.signal.aborted ? 'Request timed out' : 'Road routing unavailable (dedicated OSRM server not configured)');
    } finally { clearTimeout(timeout); }
  }
  const route = routes[selected];
  return (
    <section className="raksha-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0E5DD] pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FCE9DD] text-[#E87532]">
            <Route className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#202124]">Road Routes</h2>
            <p className="text-xs text-[#737373]">Road geometry only · Hazard assessment unavailable · Requires dedicated OSRM server</p>
          </div>
        </div>
      </div>
      <form onSubmit={submit} onChange={clear} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 rounded-xl border border-[#F0E5DD] bg-[#FFF9F5] p-4">
        {['start', 'end'].flatMap(k => ['lat', 'lon'].map(coord => {
          const bound = coord === 'lat' ? 90 : 180;
          return (
            <label key={k + coord} className="block text-xs font-semibold uppercase tracking-wide text-[#737373]">
              {k} {coord}
              <input className={`mt-1 ${field}`} type="number" step="any"
                placeholder={regionCenter ? String(coord === 'lat' ? regionCenter[1] : regionCenter[0]) : (coord === 'lat' ? 'Latitude' : 'Longitude')}
                required min={-bound} max={bound} name={k + coord} />
            </label>
          );
        }))}
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
          <button className={button} disabled={status.startsWith('Loading')}>
            <Navigation className="h-4 w-4" />
            {status && !status.startsWith('Loading') ? 'Retry' : 'Find roads'}
          </button>
          {status && <span role="status" className="text-xs font-medium text-amber-800">{status}</span>}
        </div>
      </form>
      {routes.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {routes.map((r, i) => (
            <button className={i === selected ? button : buttonMuted} key={i}
              aria-pressed={i === selected} onClick={() => select(i)}>
              OSRM {i + 1} · {r.distance_m} m · {r.duration_s} s
            </button>
          ))}
        </div>
      )}
      {route && (
        <div className="relative h-96 overflow-hidden rounded-2xl border border-[#F0E5DD]">
          <Suspense fallback={<PanelFallback label="Loading map..." />}>
            <MapView roadOnly regionCenter={regionCenter || route.geometry.coordinates[0]} routeData={{ safe_corridor: route.geometry }} />
          </Suspense>
        </div>
      )}
    </section>
  );
}

function LiveFeeds({ token, expire, regionCenter = null, regionLabel = 'Location unavailable' }) {
  const [weather, setWeather] = useState(null);
  const [hazards, setHazards] = useState(null);
  const [facCat, setFacCat] = useState('all');
  const [facilities, setFacilities] = useState(null);
  const [transport, setTransport] = useState(null);
  const [rev, setRev] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const sig = controller.signal;
    request('/live/hazards', token, undefined, sig)
      .then(d => { if (active) setHazards(d); })
      .catch(e => {
        if (!active || sig.aborted) return;
        if (e.status === 401) expire();
        else setHazards('Unavailable');
      });
    if (!regionCenter) {
      return () => { active = false; controller.abort(); };
    }
    request(`/live/weather?lat=${regionCenter[1]}&lon=${regionCenter[0]}`, token, undefined, sig)
      .then(d => { if (active) setWeather(d); })
      .catch(e => {
        if (!active || sig.aborted) return;
        if (e.status === 401) expire();
        else setWeather('Unavailable');
      });
    request(`/live/transport?lat=${regionCenter[1]}&lon=${regionCenter[0]}`, token, undefined, sig)
      .then(d => { if (active) setTransport(d); })
      .catch(e => {
        if (!active || sig.aborted) return;
        if (e.status === 401) expire();
        else setTransport('Unavailable');
      });
    return () => { active = false; controller.abort(); };
  }, [token, expire, rev, regionCenter]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const sig = controller.signal;
    if (!regionCenter) {
      return () => { active = false; controller.abort(); };
    }
    request(`/live/facilities?lat=${regionCenter[1]}&lon=${regionCenter[0]}&category=${facCat}`, token, undefined, sig)
      .then(d => { if (active) setFacilities(d); })
      .catch(e => {
        if (!active || sig.aborted) return;
        if (e.status === 401) expire();
        else setFacilities('Unavailable');
      });
    return () => { active = false; controller.abort(); };
  }, [facCat, token, expire, rev, regionCenter]);

  const unavailableMsg = !regionCenter ? 'Unavailable (no coordinates defined for this region)' : null;
  const shownWeather = unavailableMsg ?? weather;
  const shownFacilities = unavailableMsg ?? facilities;
  const shownTransport = unavailableMsg ?? transport;

  return (
    <section className="space-y-3" aria-label="Live weather, hazards, facilities and transport">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CloudSun className="h-5 w-5 text-[#E87532]" />
          <h2 className="text-lg font-bold text-[#202124]">Live Feeds &amp; Public Infrastructure</h2>
        </div>
        <button className={buttonMuted} onClick={() => {
          setWeather(null); setHazards(null); setFacilities(null); setTransport(null); setRev(n => n + 1);
        }}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh feeds
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="raksha-card p-4 space-y-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <CloudSun className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#202124]">Live Weather · {regionLabel}</h3>
              <p className="text-[11px] text-[#737373]">Open-Meteo verified public feed</p>
            </div>
          </div>
          {!shownWeather ? <p className="text-xs text-[#737373]">Loading live weather…</p> : typeof shownWeather === 'string' ? <p className="text-xs text-amber-800">{shownWeather}</p> : (
            <div className="space-y-2 pt-1">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-xl bg-[#FFF9F5] p-2 text-center border border-[#F0E5DD]">
                  <div className="text-[10px] uppercase text-[#737373]">Temp</div>
                  <div className="text-sm font-bold text-[#202124]">{shownWeather.temperature_c ?? '—'}°C</div>
                </div>
                <div className="rounded-xl bg-[#FFF9F5] p-2 text-center border border-[#F0E5DD]">
                  <div className="text-[10px] uppercase text-[#737373]">Rain</div>
                  <div className="text-sm font-bold text-[#202124]">{shownWeather.precipitation_mm ?? '—'} mm</div>
                </div>
                <div className="rounded-xl bg-[#FFF9F5] p-2 text-center border border-[#F0E5DD]">
                  <div className="text-[10px] uppercase text-[#737373]">Wind</div>
                  <div className="text-sm font-bold text-[#202124]">{shownWeather.wind_speed_kmh ?? '—'} km/h</div>
                </div>
                <div className="rounded-xl bg-[#FFF9F5] p-2 text-center border border-[#F0E5DD]">
                  <div className="text-[10px] uppercase text-[#737373]">Vis</div>
                  <div className="text-sm font-bold text-[#202124]">{shownWeather.visibility_m ?? '—'} m</div>
                </div>
              </div>
              <p className="text-[11px] text-[#737373]">Observed {shownWeather.observed_at} · Age {shownWeather.freshness_sec}s</p>
            </div>
          )}
        </div>

        <div className="raksha-card p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#202124]">Official Alerts · NDMA SACHET</h3>
                <p className="text-[11px] text-[#737373]">Common Alerting Protocol (CAP 1.2)</p>
              </div>
            </div>
            {hazards && typeof hazards !== 'string' && (
              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                {hazards.total_active} active
              </span>
            )}
          </div>
          {!hazards ? <p className="text-xs text-[#737373]">Loading official alerts…</p> : typeof hazards === 'string' ? <p className="text-xs text-amber-800">{hazards}</p> : (
            <div className="space-y-1.5 pt-1 text-xs">
              {(hazards.alerts || []).slice(0, 3).map(a => (
                <div key={a.identifier} className="rounded-xl border border-[#F0E5DD] bg-[#FFF9F5] p-2">
                  <span className="mr-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-900">{a.severity}</span>
                  <span className="font-semibold text-[#202124]">{a.event}</span>
                  <span className="text-[#737373]"> — {a.area_desc || 'India'}</span>
                </div>
              ))}
              {!hazards.alerts?.length && <p className="text-[#737373]">No active alerts in sampled feed.</p>}
              <p className="text-[11px] text-[#737373]">Age {hazards.freshness_sec}s</p>
            </div>
          )}
        </div>

        <div className="raksha-card p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#202124]">Emergency Facilities · OSM</h3>
                <p className="text-[11px] text-[#737373]">Static map locations · Availability unknown</p>
              </div>
            </div>
            <select aria-label="Facility category" className="rounded-xl border border-[#E7D5C8] bg-white px-2.5 py-1 text-xs font-medium text-[#202124]" value={facCat}
              onChange={e => { setFacilities(null); setFacCat(e.target.value); }}>
              {['all', 'hospital', 'police', 'fire_station', 'shelter'].map(c => <option key={c}>{c}</option>)}
            </select>
          </div>
          {!shownFacilities ? <p className="text-xs text-[#737373]">Loading facilities…</p> : typeof shownFacilities === 'string' ? <p className="text-xs text-amber-800">{shownFacilities}</p> : (
            <div className="space-y-1.5 pt-1 text-xs">
              <p className="font-medium text-[#737373]">{shownFacilities.total} mapped · {shownFacilities.attribution}</p>
              {(shownFacilities.facilities || []).slice(0, 3).map(f => (
                <div key={f.id} className="flex items-center justify-between gap-2 rounded-xl border border-[#F0E5DD] bg-[#FFF9F5] px-2.5 py-1.5">
                  <span className="truncate font-medium text-[#202124]">{f.name} <span className="text-[#737373]">({f.category})</span></span>
                  <span className="shrink-0 font-semibold text-emerald-700">{f.distance_m} m</span>
                </div>
              ))}
              {!shownFacilities.facilities?.length && <p className="text-[#737373]">No mapped facilities found.</p>}
            </div>
          )}
        </div>

        <div className="raksha-card p-4 space-y-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Bus className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#202124]">Transport Infrastructure · OSM</h3>
              <p className="text-[11px] text-[#737373]">Static stops only — no live tracking</p>
            </div>
          </div>
          {!shownTransport ? <p className="text-xs text-[#737373]">Loading transport stops…</p> : typeof shownTransport === 'string' ? <p className="text-xs text-amber-800">{shownTransport}</p> : (
            <div className="space-y-1.5 pt-1 text-xs">
              <p className="font-medium text-[#737373]">{shownTransport.total} stop(s) · {shownTransport.attribution}</p>
              {(shownTransport.stops || []).slice(0, 3).map(s => (
                <div key={s.id} className="flex items-center justify-between gap-2 rounded-xl border border-[#F0E5DD] bg-[#FFF9F5] px-2.5 py-1.5">
                  <span className="truncate font-medium text-[#202124]">{s.name} <span className="text-[#737373]">({s.category})</span></span>
                  <span className="shrink-0 font-semibold text-indigo-700">{s.distance_m} m</span>
                </div>
              ))}
              {!shownTransport.stops?.length && <p className="text-[#737373]">No mapped transport stops found.</p>}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function ReadOnlyFeeds({ user, token, expire }) {
  const [company, setCompany] = useState(null);
  const [transport, setTransport] = useState(null);
  const [ops, setOps] = useState(null);
  const [catalog, setCatalog] = useState(null);
  const hasCompany = companyRoles.has(user.role);
  const hasTransport = transportRoles.has(user.role);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const sig = controller.signal;
    if (hasCompany) {
      const org = encodeURIComponent(user.organization_id || '');
      request(`/api/v1/company/dashboard?organization_id=${org}`, token, undefined, sig)
        .then(d => { if (active) setCompany(d); })
        .catch(e => {
          if (!active || sig.aborted) return;
          if (e.status === 401) expire();
          else setCompany('Unavailable');
        });
    }
    if (hasTransport) {
      const reg = encodeURIComponent(user.jurisdiction_id || '');
      request(`/api/v1/transport/dashboard?region_id=${reg}`, token, undefined, sig)
        .then(d => { if (active) setTransport(d); })
        .catch(e => {
          if (!active || sig.aborted) return;
          if (e.status === 401) expire();
          else setTransport('Unavailable (live transport feed not configured)');
        });
    }
    Promise.all([
      request('/ops/status', token, undefined, sig),
      request('/vehicles', token, undefined, sig),
      request('/regions', token, undefined, sig),
    ]).then(([opsData, vehData, regData]) => {
      if (!active) return;
      setOps(opsData);
      setCatalog({
        vehicles: Array.isArray(vehData?.profiles) ? vehData.profiles.length : 0,
        regions: Array.isArray(regData?.regions) ? regData.regions.length : 0,
      });
    }).catch(() => {
      if (active && !sig.aborted) setOps('Unavailable');
    });
    return () => { active = false; controller.abort(); };
  }, [hasCompany, hasTransport, token, user.jurisdiction_id, user.organization_id, expire]);

  return (
    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Read-only operational feeds">
      {hasCompany && (
        <div className="raksha-card p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-[#737373]">Company Fleet</div>
          <div className="mt-1 text-sm font-bold text-[#202124]">{user.organization_id}</div>
          {!company ? <p className="mt-1 text-xs text-[#737373]">Loading…</p> : typeof company === 'string' ? <p className="mt-1 text-xs text-amber-800">{company}</p> : (
            <p className="mt-1 text-xs text-[#737373]">Vehicles {company.summary?.registered_vehicles ?? 0} · Drivers {company.summary?.registered_drivers ?? 0} · Active {company.summary?.active_vehicles ?? 0}</p>
          )}
        </div>
      )}
      {hasTransport && (
        <div className="raksha-card p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-[#737373]">Gov Transport</div>
          <div className="mt-1 text-sm font-bold text-[#202124]">{user.jurisdiction_id}</div>
          {!transport ? <p className="mt-1 text-xs text-[#737373]">Loading…</p> : typeof transport === 'string' ? <p className="mt-1 text-xs text-amber-800">{transport}</p> : (
            <p className="mt-1 text-xs text-[#737373]">Depots {transport.summary?.operating_depots ?? 0} · Active buses {transport.summary?.active_buses ?? 0}</p>
          )}
        </div>
      )}
      <div className="raksha-card p-4">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#737373]">
          <Server className="h-3.5 w-3.5 text-emerald-600" /> Platform Status
        </div>
        {!ops ? <p className="mt-1.5 text-xs text-[#737373]">Loading…</p> : typeof ops === 'string' ? <p className="mt-1.5 text-xs text-amber-800">{ops}</p> : (
          <p className="mt-1.5 text-xs font-medium text-[#202124]">
            {ops.environment} · {ops.operating_mode?.mode} · <span className="text-emerald-700">{ops.api_status}</span> · {String(ops.build_sha || '').slice(0, 7)}
          </p>
        )}
      </div>
      <div className="raksha-card p-4">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#737373]">
          <Layers className="h-3.5 w-3.5 text-[#E87532]" /> Reference Catalog
        </div>
        {!catalog ? <p className="mt-1.5 text-xs text-[#737373]">Loading…</p> : (
          <p className="mt-1.5 text-xs font-medium text-[#202124]">
            Vehicle profiles: <strong>{catalog.vehicles}</strong> · Regions: <strong>{catalog.regions}</strong>
          </p>
        )}
      </div>
    </section>
  );
}

function expire() {
  sessionStorage.removeItem('rp-session');
  sessionStorage.removeItem('rp-refresh');
  location.reload();
}

export default function Portal() {
  const [token, setToken] = useState(() => sessionStorage.getItem('rp-session'));
  const [refreshToken, setRefreshToken] = useState(() => sessionStorage.getItem('rp-refresh'));
  const [user, identify] = useState(null);
  const [error, warn] = useState('');
  const [authMode, setAuthMode] = useState('login');
  const [selectedIncidentId, setSelectedIncidentId] = useState('');
  const [regions, setRegions] = useState([]);
  const share = location.hash.match(/^#\/share\/([^/?]+)/);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    request('/regions', null, undefined, controller.signal)
      .then(d => { if (active && Array.isArray(d.regions)) setRegions(d.regions); })
      .catch(() => {});
    return () => { active = false; controller.abort(); };
  }, []);

  const regionInfo = resolveRegionInfo(user?.jurisdiction_id, regions);

  useEffect(() => {
    if (!token) return;
    let active = true, timer;
    const controller = new AbortController();
    request('/auth/me', token, undefined, controller.signal).then(({ user }) => {
      if (!active) return;
      timer = setTimeout(expire, Math.max(0, user.exp * 1000 - Date.now()));
      identify(user);
    }).catch(() => {
      if (active && !controller.signal.aborted) {
        sessionStorage.removeItem('rp-session');
        sessionStorage.removeItem('rp-refresh');
        setToken(null); setRefreshToken(null); identify(null);
        warn('Session unavailable');
      }
    });
    return () => { active = false; controller.abort(); clearTimeout(timer); };
  }, [token]);

  async function auth(path, body) {
    try {
      const payload = path === 'logout' && refreshToken ? { ...body, refresh_token: refreshToken } : body;
      const result = await request('/auth/' + path, path === 'refresh' ? null : token, payload);
      if (path === 'logout') return expire();
      sessionStorage.setItem('rp-session', result.access_token);
      if (result.refresh_token) {
        sessionStorage.setItem('rp-refresh', result.refresh_token);
        setRefreshToken(result.refresh_token);
      }
      identify(null); setToken(result.access_token); warn('');
    } catch (e) {
      if (path === 'logout') {
        sessionStorage.removeItem('rp-session'); sessionStorage.removeItem('rp-refresh');
        identify(null); setToken(null); setRefreshToken(null);
        warn('Local logout only. Server revocation unconfirmed.');
      } else if (path === 'refresh' && (e.status === 401 || e.status === 403)) {
        expire();
      } else warn(e.status ? e.message : 'Authentication unavailable');
    }
  }

  if (share) return (
    <Suspense fallback={<PanelFallback label="Loading shared location..." />}>
      <FamilyShareViewer token={share[1]} onBackHome={() => location.assign('/')} />
    </Suspense>
  );

  const navItems = [
    ['#rp-ops', 'Operations', Activity],
    ['#rp-coord', 'Coordination', ShieldAlert],
    ['#rp-intel', 'Intelligence', Layers],
    ['#rp-live', 'Live Feeds', CloudSun],
    ['#rp-roads', 'Roads', Route],
  ];

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#FFF9F5] text-[#202124]">
      <header className="sticky top-0 z-40 border-b border-[#F0E5DD] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#F28C45] to-[#E87532] shadow-sm">
              <ShieldCheck className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight text-[#202124] sm:text-xl">
                  RakshaPath | {staging ? 'Staging test environment' : 'Road provider only'}
                </h1>
                <span className="rounded-full bg-[#FCE9DD] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#C2410C]">
                  {staging ? 'Staging' : 'Live'}
                </span>
              </div>
              <p className="text-xs text-[#737373]">Emergency Coordination &amp; Disaster Decision-Support Platform</p>
            </div>
          </div>

          {user && (
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="Role" className="rounded-xl border border-[#E7D5C8] bg-[#FFF9F5] px-3 py-2 text-xs font-semibold text-[#202124] focus:border-[#F28C45] focus:outline-none focus:ring-2 focus:ring-[#F28C45]/25"
                value={user.role} onChange={e => auth('switch-role', { role: e.target.value })}>
                {user.roles.map(role => <option key={role}>{role}</option>)}
              </select>
              {refreshToken && (
                <button className={buttonMuted} onClick={() => auth('refresh', { refresh_token: refreshToken })}>
                  <RefreshCw className="h-3.5 w-3.5" /> Refresh
                </button>
              )}
              <button className={button} onClick={() => auth('logout', {})}>
                <LogOut className="h-3.5 w-3.5" /> Log out
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
        {error && (
          <div role="alert" aria-live="polite" className="flex items-center gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!token ? (
          <div className="mx-auto mt-6 grid max-w-4xl gap-6 md:grid-cols-5 items-stretch">
            <div className="raksha-peach-banner flex flex-col justify-between rounded-3xl p-7 md:col-span-3">
              <div className="space-y-4">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3 py-1 text-xs font-semibold text-[#C2410C] shadow-sm">
                  <Lock className="h-3.5 w-3.5" /> Protected Operations Portal
                </span>
                <h2 className="text-3xl font-extrabold tracking-tight text-[#202124] sm:text-4xl">
                  Unified Emergency Coordination &amp; Live Hazard Intelligence
                </h2>
                <p className="text-sm leading-relaxed text-[#5F5550]">
                  Role-isolated command workflows for 22 emergency roles across disaster response, ambulances, hospitals, shelters, and public transport. Backed by live Open-Meteo weather, NDMA SACHET CAP alerts, and OpenStreetMap infrastructure.
                </p>
              </div>
              <div className="mt-6 grid grid-cols-3 gap-3 text-center">
                <div className="rounded-2xl bg-white/80 p-3 shadow-sm">
                  <div className="text-xl font-extrabold text-[#E87532]">22</div>
                  <div className="text-[11px] font-medium text-[#737373]">RBAC Roles</div>
                </div>
                <div className="rounded-2xl bg-white/80 p-3 shadow-sm">
                  <div className="text-xl font-extrabold text-[#E87532]">Live</div>
                  <div className="text-[11px] font-medium text-[#737373]">Weather &amp; CAP</div>
                </div>
                <div className="rounded-2xl bg-white/80 p-3 shadow-sm">
                  <div className="text-xl font-extrabold text-[#E87532]">WAL</div>
                  <div className="text-[11px] font-medium text-[#737373]">Audit Persisted</div>
                </div>
              </div>
            </div>

            <form className="raksha-card flex flex-col justify-center space-y-4 p-6 md:col-span-2" onSubmit={e => {
              e.preventDefault();
              auth(authMode, Object.fromEntries(new FormData(e.currentTarget)));
            }}>
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#F0E5DD] bg-[#FFF9F5] p-1">
                <button type="button" onClick={() => { setAuthMode('login'); warn(''); }}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition-all cursor-pointer ${authMode === 'login' ? 'bg-white text-[#E87532] shadow-sm' : 'text-[#737373] hover:text-[#202124]'}`}>
                  Sign in
                </button>
                <button type="button" onClick={() => { setAuthMode('register'); warn(''); }}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition-all cursor-pointer ${authMode === 'register' ? 'bg-white text-[#E87532] shadow-sm' : 'text-[#737373] hover:text-[#202124]'}`}>
                  Register
                </button>
              </div>
              <div>
                <h2 className="text-xl font-bold text-[#202124]">{authMode === 'login' ? 'Sign in' : 'Create account'}</h2>
                <p className="mt-0.5 text-xs text-[#737373]">
                  {authMode === 'login' ? 'Enter your authorized RakshaPath credentials.' : 'New accounts are created with the Citizen role.'}
                </p>
              </div>
              {authMode === 'register' && (
                <label className="block text-xs font-semibold text-[#5F5550]">
                  Full name (optional)
                  <input className={`mt-1.5 ${field}`} name="display_name" placeholder="e.g. Aarav Sharma" />
                </label>
              )}
              <label className="block text-xs font-semibold text-[#5F5550]">
                User ID
                <input className={`mt-1.5 ${field}`} required name="user_id" autoComplete="username"
                  placeholder={authMode === 'login' ? 'e.g. test-alpha-north-one-commander' : 'e.g. aarav_01 (3-40 chars)'} />
              </label>
              {authMode === 'register' && (
                <label className="block text-xs font-semibold text-[#5F5550]">
                  Region
                  <select className={`mt-1.5 ${field}`} name="region" defaultValue="north">
                    <option value="north">North</option>
                    <option value="south">South</option>
                    <option value="lucknow">Lucknow</option>
                  </select>
                </label>
              )}
              <label className="block text-xs font-semibold text-[#5F5550]">
                Password
                <input className={`mt-1.5 ${field}`} required name="password" type="password"
                  minLength={authMode === 'register' ? 8 : undefined}
                  autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                  placeholder={authMode === 'login' ? 'Enter password' : 'Minimum 8 characters'} />
              </label>
              <button className={`${button} w-full py-2.5`} type="submit">
                <Lock className="h-4 w-4" /> {authMode === 'login' ? 'Sign in' : 'Create account'}
              </button>
              <p className="text-[11px] text-[#737373]">
                {staging ? 'Staging test environment · Real emergency dispatch is disabled.' : 'Live operational gateway.'}
              </p>
            </form>
          </div>
        ) : !user ? (
          <PanelFallback label="Checking session..." />
        ) : (
          <>
            <nav aria-label="Dashboard sections" className="raksha-card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-[#FCE9DD] px-3 py-1 font-bold text-[#9A3412]">{user.sub}</span>
                <span className="rounded-full border border-[#F0E5DD] bg-[#FFF9F5] px-2.5 py-1 font-medium text-[#5F5550]">
                  Org: {user.organization_id}
                </span>
                <span className="rounded-full border border-[#F0E5DD] bg-[#FFF9F5] px-2.5 py-1 font-medium text-[#5F5550]">
                  Region: {user.jurisdiction_id}{user.facility_id ? ` · Facility: ${user.facility_id}` : ''}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {navItems.map(([href, label, Icon]) => (
                  <a key={href} href={href}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#F0E5DD] bg-white px-3 py-1.5 text-xs font-semibold text-[#202124] hover:border-[#F6B17A] hover:bg-[#FCE9DD]/60 focus:outline-none focus:ring-2 focus:ring-[#F28C45] transition-colors">
                    <Icon className="h-3.5 w-3.5 text-[#E87532]" />
                    {label}
                  </a>
                ))}
              </div>
            </nav>

            {staging && <Snapshot key={`snap:${user.sub}:${user.role}`} user={user} token={token} expire={expire} />}

            <div id="rp-ops" className="scroll-mt-20">
              <Suspense fallback={<PanelFallback label="Loading operations..." />}>
                <OpsWorkflowPanel key={`ops:${user.sub}:${user.role}`} user={user} token={token} expire={expire}
                  regionCenter={regionInfo.center}
                  onSelectIncident={(id) => {
                    setSelectedIncidentId(id);
                    document.getElementById('rp-coord')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }} />
              </Suspense>
            </div>

            <div id="rp-coord" className="scroll-mt-20">
              <Suspense fallback={<PanelFallback label="Loading coordination..." />}>
                <CoordinationPanel key={`coord:${user.sub}:${user.role}`} user={user} token={token} expire={expire}
                  regionCenter={regionInfo.center}
                  selectedIncidentId={selectedIncidentId} onSelectIncidentId={setSelectedIncidentId} />
              </Suspense>
            </div>

            <div id="rp-intel" className="scroll-mt-20">
              <Suspense fallback={<PanelFallback label="Loading intelligence..." />}>
                <IntelligencePanel key={`intel:${user.sub}:${user.role}`} user={user} token={token} expire={expire} center={regionInfo.center} />
              </Suspense>
            </div>

            <div id="rp-live" className="scroll-mt-20">
              <LiveFeeds key={`live:${user.sub}:${user.role}`} token={token} expire={expire}
                regionCenter={regionInfo.center} regionLabel={regionInfo.label} />
            </div>

            <ReadOnlyFeeds key={`feeds:${user.sub}:${user.role}`} user={user} token={token} expire={expire} />

            <div id="rp-roads" className="scroll-mt-20">
              <Roads key={`roads:${user.sub}:${user.role}`} token={token} expire={expire} regionCenter={regionInfo.center} />
            </div>
          </>
        )}
      </main>
    </div>
  );
}
