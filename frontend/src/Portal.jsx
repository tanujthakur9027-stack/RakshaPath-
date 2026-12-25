import { useEffect, useRef, useState } from 'react';
import MapView from './components/MapView';
import FamilyShareViewer from './components/FamilyShareViewer';
import { realtimeClient as socket } from './api/realtimeClient';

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
    update(null);
    request('/' + name, token).then(data => {
      if (!active) return;
      const remaining = data.timestamp * 1000 + 300000 - Date.now();
      if (data.data_origin !== 'staging' || !Array.isArray(data[name])) throw Error();
      if (!(remaining > 0 && remaining <= 300000)) throw Error('Stale snapshot');
      update(data);
      timer = setTimeout(() => update('Stale snapshot'), remaining);
    }).catch(e => {
      if (!active) return;
      if (e.status === 401) expire();
      else update(e.message === 'Stale snapshot' ? e.message : 'Unavailable');
    });
    return () => { active = false; clearTimeout(timer); };
  }, [name, manual, version, token, status, expire]);
  return <section className="my-3 space-y-2">
    <p role="status">Realtime {status} | Sync events {version}</p>
    <button className={button} disabled={status !== 'connected'}
      onClick={() => socket.ws?.send(JSON.stringify({ type: 'sync' }))}>Sync sessions</button>
    <button className={button} onClick={() => reload(n => n + 1)}>Reload snapshot</button>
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
    {route && <div className="relative h-96"><MapView roadOnly regionCenter={center}
      routeData={{ safe_corridor: route.geometry }}/></div>}
  </section>;
}

function expire() {
  sessionStorage.removeItem('rp-session');
  location.reload();
}

export default function Portal() {
  const [token, setToken] = useState(() => sessionStorage.getItem('rp-session'));
  const [user, identify] = useState(null);
  const [error, warn] = useState('');
  const share = location.hash.match(/^#\/share\/([^/?]+)/);
  useEffect(() => {
    if (!token) return;
    let active = true, timer;
    request('/auth/me', token).then(({user}) => {
      if (!active) return;
      timer = setTimeout(expire, user.exp*1000 - Date.now());
      identify(user);
    }).catch(() => { if (active) { sessionStorage.removeItem('rp-session'); setToken(null); warn('Session unavailable'); } });
    return () => { active = false; clearTimeout(timer); };
  }, [token]);
  async function auth(path, body) {
    try {
      const result = await request('/auth/'+path, token, body);
      if (path === 'logout') return expire();
      sessionStorage.setItem('rp-session', result.access_token);
      identify(null); setToken(result.access_token); warn('');
    } catch (e) {
      if (path === 'logout') { sessionStorage.removeItem('rp-session'); identify(null); setToken(null); warn('Local logout only. Server revocation unconfirmed.'); }
      else warn(e.status ? e.message : 'Authentication unavailable');
    }
  }
  if (share) return <FamilyShareViewer token={share[1]} onBackHome={() => location.assign('/')}/>;
  return <main className="h-screen overflow-auto bg-slate-50 text-slate-900 p-5"><div className="max-w-4xl mx-auto space-y-4">
    <h1 className="text-2xl font-bold">RakshaPath | {staging ? 'Staging test environment' : 'Road provider only'}</h1>
    {error && <p role="alert">{error}</p>}
    {!token ? <form className="max-w-sm space-y-3" onSubmit={e => {
      e.preventDefault(); auth('login', Object.fromEntries(new FormData(e.currentTarget)));
    }}>
      <label>User ID<input className={field} required name="user_id"/></label>
      <label>Password<input className={field} required name="password" type="password"/></label>
      <button className={button}>Sign in</button>
    </form> : !user ? 'Checking session...' : <>
      <p>{user.sub} | {user.organization_id} | {user.jurisdiction_id} | {user.facility_id}</p>
      <select aria-label="Role" value={user.role} onChange={e => auth('switch-role',{role:e.target.value})}>
        {user.roles.map(role => <option key={role}>{role}</option>)}
      </select> <button className={button} onClick={() => auth('logout',{})}>Log out</button>
      {staging && <Snapshot user={user} token={token} expire={expire}/>}
      <Roads token={token} expire={expire}/>
    </>}
  </div></main>;
}
