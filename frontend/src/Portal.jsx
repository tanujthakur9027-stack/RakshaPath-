import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { realtimeClient as socket } from './api/realtimeClient';

const MapView = lazy(() => import('./components/MapView'));
const FamilyShareViewer = lazy(() => import('./components/FamilyShareViewer'));
const OpsWorkflowPanel = lazy(() => import('./components/OpsWorkflowPanel'));
const CoordinationPanel = lazy(() => import('./components/CoordinationPanel'));
const IntelligencePanel = lazy(() => import('./components/IntelligencePanel'));

function PanelFallback({ label = 'Loading module...' }) {
  return <div role="status" className="my-3 rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600">{label}</div>;
}

const staging = import.meta.env.VITE_APP_ENV === 'staging';
const base = import.meta.env.VITE_API_BASE_URL;
const center = [80.9462, 26.8467];
const button = 'rounded bg-blue-700 px-4 py-2 text-white disabled:opacity-50';
const field = 'rounded border p-2 bg-white text-slate-900 w-full';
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
    method: body ? 'POST' : 'GET', cache: 'no-store',
    signal: signal || AbortSignal.timeout(12000),
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(Error(data.data_origin === 'stale' ? 'Stale snapshot' :
    'Unavailable (HTTP ' + response.status + ')'), { status: response.status });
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
  return <section className="my-3 space-y-2">
    <p role="status">Realtime {status} | Sync events {version}</p>
    <button className={button} disabled={status !== 'connected'}
      onClick={() => socket.ws?.send(JSON.stringify({ type: 'sync' }))}>Sync sessions</button>
    <button className={button} onClick={() => { update(null); reload(n => n + 1); }}>Reload snapshot</button>
    {name ? <><h2>Staging test data | {name}</h2>
      {!snapshot ? 'Loading...' : typeof snapshot === 'string' ? snapshot :
        <><time>{new Date(snapshot.timestamp * 1000).toISOString()}</time>
          {snapshot[name].map((row, i) => <p key={i}>{row.label}</p>)}
          {!snapshot[name].length && 'No records'}</>}
    </> : <p>No dashboard dataset available for this role</p>}
  </section>;
}

function Roads({ token, expire }) {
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
    const point = k => ({ lat: Number(form.get(k+'lat')), lon: Number(form.get(k+'lon')) });
    const controller = new AbortController();
    current.current = controller;
    report('Loading roads...');
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const result = await request('/routing/road', token, { start: point('start'), end: point('end') }, controller.signal);
      if (current.current !== controller) return;
      if (result.data_origin !== 'road_provider' || !result.routes?.length ||
        !result.routes.every(r => r.geometry?.type === 'LineString' && r.geometry.coordinates.length >= 2 &&
          r.geometry.coordinates.every(([x,y]) => Number.isFinite(x) && Number.isFinite(y) &&
            Math.abs(x)<=180 && Math.abs(y)<=90) && Number.isFinite(r.distance_m) && r.distance_m>0 &&
            Number.isFinite(r.duration_s) && r.duration_s>0)) throw Error();
      show(result.routes); report('');
    } catch (e) {
      if (controller !== current.current) return;
      if (e.status === 401) expire();
      else report(controller.signal.aborted ? 'Request timed out' : 'Road routing unavailable');
    } finally { clearTimeout(timeout); }
  }
  const route = routes[selected];
  return <section>
    <h2 className="text-xl font-bold">Road routes</h2>
    <p>Hazard assessment unavailable. Road geometry only.</p>
    <form onSubmit={submit} onChange={clear} className="grid grid-cols-2 gap-2 my-3">
      {['start','end'].flatMap(k => ['lat','lon'].map(coord => {
        const bound = coord === 'lat' ? 90 : 180;
        return <label key={k+coord}>{k} {coord}<input className={field} type="number" step="any"
          required min={-bound} max={bound} name={k+coord}/></label>;
      }))}
      <button className={button} disabled={status.startsWith('Loading')}>{status && !status.startsWith('Loading') ? 'Retry' : 'Find roads'}</button>
      <span role="status">{status}</span>
    </form>
    {routes.map((r,i) => <button className={i === selected ? button : 'border p-2'} key={i}
      aria-pressed={i===selected} onClick={() => select(i)}>OSRM {i+1} | {r.distance_m} m | {r.duration_s} s</button>)}
    {route && <div className="relative h-96"><Suspense fallback={<PanelFallback label="Loading map..." />}><MapView roadOnly regionCenter={center}
      routeData={{ safe_corridor: route.geometry }}/></Suspense></div>}
  </section>;
}

function LiveFeeds({ token, expire }) {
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
    request(`/live/weather?lat=${center[1]}&lon=${center[0]}`, token, undefined, sig)
      .then(d => { if (active) setWeather(d); })
      .catch(e => {
        if (!active || sig.aborted) return;
        if (e.status === 401) expire();
        else setWeather('Unavailable');
      });
    request('/live/hazards', token, undefined, sig)
      .then(d => { if (active) setHazards(d); })
      .catch(e => {
        if (!active || sig.aborted) return;
        if (e.status === 401) expire();
        else setHazards('Unavailable');
      });
    request(`/live/transport?lat=${center[1]}&lon=${center[0]}`, token, undefined, sig)
      .then(d => { if (active) setTransport(d); })
      .catch(e => {
        if (!active || sig.aborted) return;
        if (e.status === 401) expire();
        else setTransport('Unavailable');
      });
    return () => { active = false; controller.abort(); };
  }, [token, expire, rev]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const sig = controller.signal;
    request(`/live/facilities?lat=${center[1]}&lon=${center[0]}&category=${facCat}`, token, undefined, sig)
      .then(d => { if (active) setFacilities(d); })
      .catch(e => {
        if (!active || sig.aborted) return;
        if (e.status === 401) expire();
        else setFacilities('Unavailable');
      });
    return () => { active = false; controller.abort(); };
  }, [facCat, token, expire, rev]);

  return <section className="my-3 space-y-2" aria-label="Live weather, hazards, facilities and transport">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-bold">Live feeds &amp; public infrastructure</h2>
      <button className="rounded border bg-white px-3 py-1 text-sm hover:bg-slate-100" onClick={() => {
        setWeather(null); setHazards(null); setFacilities(null); setTransport(null); setRev(n => n + 1);
      }}>Refresh feeds</button>
    </div>
    <div className="grid gap-2 sm:grid-cols-2">
    <div className="rounded border bg-white p-3">
      <h3 className="font-semibold">Live weather | Open-Meteo (Lucknow)</h3>
      {!weather ? <p>Loading...</p> : typeof weather === 'string' ? <p>{weather}</p> :
        <div className="text-sm space-y-1">
          <p>{weather.temperature_c ?? '—'} °C | Rain {weather.precipitation_mm ?? '—'} mm | Wind {weather.wind_speed_kmh ?? '—'} km/h | Vis {weather.visibility_m ?? '—'} m</p>
          <p className="text-slate-600">Observed {weather.observed_at} | Age {weather.freshness_sec}s | Verified live</p>
        </div>}
    </div>
    <div className="rounded border bg-white p-3">
      <h3 className="font-semibold">Official alerts | NDMA SACHET (CAP)</h3>
      {!hazards ? <p>Loading...</p> : typeof hazards === 'string' ? <p>{hazards}</p> :
        <div className="text-sm space-y-1">
          <p>{hazards.total_active} active sampled alert(s) | Age {hazards.freshness_sec}s</p>
          {(hazards.alerts || []).slice(0, 3).map(a =>
            <p key={a.identifier} className="border-t pt-1">
              <strong>[{a.severity}]</strong> {a.event} — {a.area_desc || 'India'}
            </p>
          )}
          {!hazards.alerts?.length && <p className="text-slate-600">No active alerts in sampled feed.</p>}
        </div>}
    </div>
    <div className="rounded border bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Emergency facilities | OSM</h3>
        <select aria-label="Facility category" className="rounded border px-2 py-1 text-sm" value={facCat}
          onChange={e => { setFacilities(null); setFacCat(e.target.value); }}>
          {['all', 'hospital', 'police', 'fire_station', 'shelter'].map(c => <option key={c}>{c}</option>)}
        </select>
      </div>
      {!facilities ? <p>Loading...</p> : typeof facilities === 'string' ? <p>{facilities}</p> :
        <div className="text-sm space-y-1 mt-1">
          <p className="text-slate-600">{facilities.total} mapped | Availability unknown | {facilities.attribution}</p>
          {(facilities.facilities || []).slice(0, 3).map(f =>
            <p key={f.id} className="border-t pt-1">{f.name} ({f.category}) — {f.distance_m} m</p>
          )}
          {!facilities.facilities?.length && <p>No mapped facilities found.</p>}
        </div>}
    </div>
    <div className="rounded border bg-white p-3">
      <h3 className="font-semibold">Transport infrastructure | OSM</h3>
      {!transport ? <p>Loading...</p> : typeof transport === 'string' ? <p>{transport}</p> :
        <div className="text-sm space-y-1 mt-1">
          <p className="text-slate-600">{transport.total} stop(s) | Static only — no live tracking | {transport.attribution}</p>
          {(transport.stops || []).slice(0, 3).map(s =>
            <p key={s.id} className="border-t pt-1">{s.name} ({s.category}) — {s.distance_m} m</p>
          )}
          {!transport.stops?.length && <p>No mapped transport stops found.</p>}
        </div>}
    </div>
    </div>
  </section>;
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

  return <section className="my-3 grid gap-2 sm:grid-cols-2" aria-label="Read-only operational feeds">
    {hasCompany && <div className="rounded border bg-white p-3">
      <h3 className="font-semibold">Company fleet | {user.organization_id}</h3>
      {!company ? <p>Loading...</p> : typeof company === 'string' ? <p>{company}</p> :
        <p>Vehicles {company.summary?.registered_vehicles ?? 0} | Drivers {company.summary?.registered_drivers ?? 0} | Active {company.summary?.active_vehicles ?? 0}</p>}
    </div>}
    {hasTransport && <div className="rounded border bg-white p-3">
      <h3 className="font-semibold">Gov transport | {user.jurisdiction_id}</h3>
      {!transport ? <p>Loading...</p> : typeof transport === 'string' ? <p>{transport}</p> :
        <p>Depots {transport.summary?.operating_depots ?? 0} | Active buses {transport.summary?.active_buses ?? 0}</p>}
    </div>}
    <div className="rounded border bg-white p-3">
      <h3 className="font-semibold">Platform status</h3>
      {!ops ? <p>Loading...</p> : typeof ops === 'string' ? <p>{ops}</p> :
        <p>{ops.environment} | {ops.operating_mode?.mode} | {ops.api_status} | SHA {String(ops.build_sha || '').slice(0, 7)}</p>}
    </div>
    <div className="rounded border bg-white p-3">
      <h3 className="font-semibold">Reference catalog</h3>
      {!catalog ? <p>Loading...</p> :
        <p>Vehicle profiles {catalog.vehicles} | Regions {catalog.regions}</p>}
    </div>
  </section>;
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
  const [selectedIncidentId, setSelectedIncidentId] = useState('');
  const share = location.hash.match(/^#\/share\/([^/?]+)/);
  useEffect(() => {
    if (!token) return;
    let active = true, timer;
    const controller = new AbortController();
    request('/auth/me', token, undefined, controller.signal).then(({user}) => {
      if (!active) return;
      timer = setTimeout(expire, Math.max(0, user.exp*1000 - Date.now()));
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
      const result = await request('/auth/'+path, path === 'refresh' ? null : token, payload);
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
  if (share) return <Suspense fallback={<PanelFallback label="Loading shared location..." />}><FamilyShareViewer token={share[1]} onBackHome={() => location.assign('/')}/></Suspense>;
  return <main className="min-h-screen overflow-x-hidden bg-slate-50 text-slate-900 p-4 sm:p-6"><div className="max-w-5xl mx-auto space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900">RakshaPath | {staging ? 'Staging test environment' : 'Road provider only'}</h1>
        <p className="text-xs text-slate-600">Emergency Coordination &amp; Disaster Decision-Support Platform</p>
      </div>
      {user && (
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Role" className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm" value={user.role} onChange={e => auth('switch-role',{role:e.target.value})}>
            {user.roles.map(role => <option key={role}>{role}</option>)}
          </select>
          {refreshToken && <button className={button} onClick={() => auth('refresh', { refresh_token: refreshToken })}>Refresh session</button>}
          <button className={button} onClick={() => auth('logout',{})}>Log out</button>
        </div>
      )}
    </header>
    {error && <p role="alert" aria-live="polite" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
    {!token ? <form className="max-w-sm space-y-3 rounded-lg border border-slate-200 bg-white p-5 shadow-sm" onSubmit={e => {
      e.preventDefault(); auth('login', Object.fromEntries(new FormData(e.currentTarget)));
    }}>
      <h2 className="text-lg font-semibold text-slate-900">Sign in</h2>
      <label className="block text-sm font-medium text-slate-700">User ID<input className={field} required name="user_id"/></label>
      <label className="block text-sm font-medium text-slate-700">Password<input className={field} required name="password" type="password"/></label>
      <button className={button}>Sign in</button>
    </form> : !user ? <PanelFallback label="Checking session..." /> : <>
      <nav aria-label="Dashboard sections" className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
        <span className="mr-2 font-medium text-slate-600">{user.sub} | {user.organization_id} | {user.jurisdiction_id}{user.facility_id ? ` | ${user.facility_id}` : ''}</span>
        {[['#rp-ops','Operations'],['#rp-coord','Coordination'],['#rp-intel','Intelligence'],['#rp-live','Live Feeds'],['#rp-roads','Roads']].map(([href,label]) =>
          <a key={href} href={href} className="rounded border border-slate-200 px-2.5 py-1 text-slate-700 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600">{label}</a>
        )}
      </nav>
      {staging && <Snapshot key={`snap:${user.sub}:${user.role}`} user={user} token={token} expire={expire}/>}
      <div id="rp-ops"><Suspense fallback={<PanelFallback label="Loading operations..." />}><OpsWorkflowPanel key={`ops:${user.sub}:${user.role}`} user={user} token={token} expire={expire} onSelectIncident={(id) => {
        setSelectedIncidentId(id);
        document.getElementById('rp-coord')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }}/></Suspense></div>
      <div id="rp-coord"><Suspense fallback={<PanelFallback label="Loading coordination..." />}><CoordinationPanel key={`coord:${user.sub}:${user.role}`} user={user} token={token} expire={expire} selectedIncidentId={selectedIncidentId} onSelectIncidentId={setSelectedIncidentId}/></Suspense></div>
      <div id="rp-intel"><Suspense fallback={<PanelFallback label="Loading intelligence..." />}><IntelligencePanel key={`intel:${user.sub}:${user.role}`} user={user} token={token} expire={expire} center={center}/></Suspense></div>
      <div id="rp-live"><LiveFeeds key={`live:${user.sub}:${user.role}`} token={token} expire={expire}/></div>
      <ReadOnlyFeeds key={`feeds:${user.sub}:${user.role}`} user={user} token={token} expire={expire}/>
      <div id="rp-roads"><Roads key={`roads:${user.sub}:${user.role}`} token={token} expire={expire}/></div>
    </>}
  </div></main>;
}
