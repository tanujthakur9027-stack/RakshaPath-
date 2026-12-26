import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  ShieldCheck,
  RefreshCw,
  LogOut,
  Lock,
  AlertTriangle,
  CloudSun,
  Building2,
  Bus,
  Route,
  Server,
  Layers,
  ShieldAlert,
  Navigation,
  Home as HomeIcon,
  Menu,
  X,
  PhoneCall,
  ClipboardList,
  Users,
  LockKeyhole,
  ArrowLeft,
} from 'lucide-react';
import { realtimeClient as socket } from './api/realtimeClient';
import LocationField from './components/LocationField';
import {
  NAV_GROUPS,
  PAGE_BY_ID,
  canAccessPage,
  getVisiblePages,
  parseHashPage,
} from './portalNav';

const MapView = lazy(() => import('./components/MapView'));
const FamilyShareViewer = lazy(() => import('./components/FamilyShareViewer'));
const OpsWorkflowPanel = lazy(() => import('./components/OpsWorkflowPanel'));
const CoordinationPanel = lazy(() => import('./components/CoordinationPanel'));
const IntelligencePanel = lazy(() => import('./components/IntelligencePanel'));

const PAGE_ICONS = {
  home: HomeIcon,
  sos: PhoneCall,
  report: ClipboardList,
  roads: Route,
  coord: Users,
  capacity: Building2,
  live: CloudSun,
  intel: Layers,
};

function PanelFallback({ label = 'Loading module...' }) {
  return (
    <div role="status" className="raksha-card my-4 flex items-center gap-3 p-5 text-sm text-[#475569]">
      <RefreshCw className="h-4 w-4 animate-spin text-[#1D4ED8]" />
      <span>{label}</span>
    </div>
  );
}

const staging = import.meta.env.VITE_APP_ENV === 'staging';
const base = import.meta.env.VITE_API_BASE_URL;
const button = 'raksha-btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50 cursor-pointer';
const buttonMuted = 'inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#EFF6FF] transition-colors disabled:opacity-50 cursor-pointer';
const field = 'w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 transition-all';
const groups = {
  fleet: ['fleet_manager', 'company_admin', 'safety_officer'],
  incidents: ['dispatcher', 'district_officer', 'commander', 'gov_admin'],
  hospitals: ['hospital_admin', 'hospital_operator', 'ambulance_dispatcher'],
};
const companyRoles = new Set(['company_admin', 'fleet_manager', 'safety_officer', 'admin']);
const transportRoles = new Set(['transport_officer', 'depot_manager', 'district_officer', 'commander', 'gov_admin', 'admin']);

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

async function request(path, token, body, signal) {
  if (!base) throw Error('API unavailable');
  const response = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    signal: signal || AbortSignal.timeout(12000),
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!response.ok) {
    throw Object.assign(Error(data.detail || `HTTP ${response.status}`), { status: response.status });
  }
  return data;
}

function Snapshot({ user, token, expire }) {
  const [group, setGroup] = useState(() => Object.keys(groups).find(k => groups[k].includes(user.role)));
  const [snapshot, setSnapshot] = useState({ state: 'idle' });
  const [wsState, setWsState] = useState('idle');
  const active = useRef(null);

  useEffect(() => {
    const off = socket.subscribe(evt => {
      if (evt.event_type === 'staging.sync') setWsState(`sync ok (${evt.event_id})`);
    });
    return off;
  }, []);

  async function loadSnapshot() {
    if (!group) return;
    active.current?.abort();
    const ctrl = new AbortController();
    active.current = ctrl;
    setSnapshot({ state: 'loading' });
    try {
      const data = await request(`/${group}?organization_id=${user.organization_id}&region_id=${user.jurisdiction_id}`, token, undefined, ctrl.signal);
      if (active.current === ctrl) setSnapshot({ state: 'ready', data });
    } catch (e) {
      if (active.current !== ctrl) return;
      if (e.status === 401) expire();
      else setSnapshot({ state: 'error', message: e.message || 'Unavailable' });
    }
  }

  if (!group) return null;
  const rows = snapshot.data?.[group] || [];
  return (
    <section className="raksha-card p-5 space-y-3" aria-label="Staging snapshot">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-[#1D4ED8]" />
          <h3 className="text-sm font-bold text-[#0F2341]">Staging Snapshot ({group})</h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {Object.keys(groups).filter(k => groups[k].includes(user.role)).map(k => (
            <button key={k} className={group === k ? button : buttonMuted} onClick={() => setGroup(k)}>{k}</button>
          ))}
          <button className={buttonMuted} onClick={loadSnapshot}>
            <RefreshCw className="h-3.5 w-3.5" /> Load snapshot
          </button>
        </div>
      </div>
      {snapshot.state === 'loading' && <p className="text-xs text-[#475569]">Loading snapshot…</p>}
      {snapshot.state === 'error' && <p className="text-xs text-amber-800">{snapshot.message}</p>}
      {snapshot.state === 'ready' && (
        <p className="text-xs text-[#475569]">
          {rows.length} row(s) · origin: <strong>{snapshot.data.data_origin}</strong> · realtime: {wsState}
        </p>
      )}
    </section>
  );
}

function Roads({ token, expire }) {
  const [startLat, setStartLat] = useState('');
  const [startLon, setStartLon] = useState('');
  const [endLat, setEndLat] = useState('');
  const [endLon, setEndLon] = useState('');
  const [routes, show] = useState([]);
  const [selected, select] = useState(0);
  const [status, report] = useState('');
  const current = useRef(null);

  function clear() {
    current.current?.abort();
    current.current = null;
    show([]); select(0); report('');
  }

  async function submit(event) {
    event.preventDefault();
    clear();
    const controller = new AbortController();
    current.current = controller;
    report('Loading roads...');
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const result = await request(
        '/routing/road',
        token,
        {
          start: { lat: Number(startLat), lon: Number(startLon) },
          end: { lat: Number(endLat), lon: Number(endLon) },
        },
        controller.signal,
      );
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
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#DBEAFE] text-[#1D4ED8]">
            <Route className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#0F2341]">Road Routes</h2>
            <p className="text-xs text-[#475569]">Road geometry only · Hazard assessment unavailable · Requires dedicated OSRM server</p>
          </div>
        </div>
      </div>
      <form onSubmit={submit} className="space-y-4 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4">
        <div className="grid gap-4 md:grid-cols-2">
          <LocationField
            idPrefix="road-start"
            latName="startlat"
            lonName="startlon"
            label="Start location"
            lat={startLat}
            lon={startLon}
            onChange={(a, b) => { clear(); setStartLat(a); setStartLon(b); }}
          />
          <LocationField
            idPrefix="road-end"
            latName="endlat"
            lonName="endlon"
            label="Destination location"
            lat={endLat}
            lon={endLon}
            onChange={(a, b) => { clear(); setEndLat(a); setEndLon(b); }}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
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
        <div className="relative h-96 overflow-hidden rounded-2xl border border-[#CBD5E1]">
          <Suspense fallback={<PanelFallback label="Loading map..." />}>
            <MapView roadOnly regionCenter={route.geometry.coordinates[0]} routeData={{ safe_corridor: route.geometry }} />
          </Suspense>
        </div>
      )}
    </section>
  );
}

function LiveFeeds({ token, expire, regionCenter = null, regionLabel = 'Location unavailable' }) {
  const [customLat, setCustomLat] = useState('');
  const [customLon, setCustomLon] = useState('');
  const [overrideCoords, setOverrideCoords] = useState(null);
  const [weather, setWeather] = useState(null);
  const [hazards, setHazards] = useState(null);
  const [facCat, setFacCat] = useState('all');
  const [facilities, setFacilities] = useState(null);
  const [transport, setTransport] = useState(null);
  const [rev, setRev] = useState(0);

  const activeCoords = overrideCoords || regionCenter;
  const activeLabel = overrideCoords
    ? `Custom (${overrideCoords[1].toFixed(3)}, ${overrideCoords[0].toFixed(3)})`
    : regionLabel;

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
    if (!activeCoords) return () => { active = false; controller.abort(); };
    request(`/live/weather?lat=${activeCoords[1]}&lon=${activeCoords[0]}`, token, undefined, sig)
      .then(d => { if (active) setWeather(d); })
      .catch(e => {
        if (!active || sig.aborted) return;
        if (e.status === 401) expire();
        else setWeather('Unavailable');
      });
    request(`/live/transport?lat=${activeCoords[1]}&lon=${activeCoords[0]}`, token, undefined, sig)
      .then(d => { if (active) setTransport(d); })
      .catch(e => {
        if (!active || sig.aborted) return;
        if (e.status === 401) expire();
        else setTransport('Unavailable');
      });
    return () => { active = false; controller.abort(); };
  }, [token, expire, rev, activeCoords]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const sig = controller.signal;
    if (!activeCoords) return () => { active = false; controller.abort(); };
    request(`/live/facilities?lat=${activeCoords[1]}&lon=${activeCoords[0]}&category=${facCat}`, token, undefined, sig)
      .then(d => { if (active) setFacilities(d); })
      .catch(e => {
        if (!active || sig.aborted) return;
        if (e.status === 401) expire();
        else setFacilities('Unavailable');
      });
    return () => { active = false; controller.abort(); };
  }, [facCat, token, expire, rev, activeCoords]);

  const unavailableMsg = !activeCoords ? 'Unavailable: no coordinates defined for this region. Use your location or enter coordinates above.' : null;
  const shownWeather = unavailableMsg ?? weather;
  const shownFacilities = unavailableMsg ?? facilities;
  const shownTransport = unavailableMsg ?? transport;

  function applyCustomCoords(e) {
    e.preventDefault();
    const lat = Number(customLat);
    const lon = Number(customLon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    setWeather(null); setFacilities(null); setTransport(null);
    setOverrideCoords([lon, lat]);
  }

  return (
    <section className="space-y-4" aria-label="Live weather, hazards, facilities and transport">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CloudSun className="h-5 w-5 text-[#1D4ED8]" />
          <h2 className="text-lg font-bold text-[#0F2341]">Live Feeds &amp; Public Infrastructure</h2>
        </div>
        <button className={buttonMuted} onClick={() => {
          setWeather(null); setHazards(null); setFacilities(null); setTransport(null); setRev(n => n + 1);
        }}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh feeds
        </button>
      </div>

      <form onSubmit={applyCustomCoords} className="raksha-card p-4 space-y-3">
        <LocationField
          idPrefix="live-loc"
          label={`Feed location (showing: ${activeLabel})`}
          lat={customLat}
          lon={customLon}
          onChange={(a, b) => { setCustomLat(a); setCustomLon(b); }}
        />
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={button}>Load feeds for location</button>
          {overrideCoords && (
            <button type="button" className={buttonMuted} onClick={() => { setOverrideCoords(null); setWeather(null); setFacilities(null); setTransport(null); }}>
              Reset to region
            </button>
          )}
        </div>
      </form>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="raksha-card min-w-0 overflow-hidden p-4 space-y-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
              <CloudSun className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#0F2341]">Live Weather · {activeLabel}</h3>
              <p className="text-[11px] text-[#475569]">Open-Meteo verified public feed</p>
            </div>
          </div>
          {!shownWeather ? <p className="text-xs text-[#475569]">Loading live weather…</p> : typeof shownWeather === 'string' ? <p className="text-xs text-amber-800">{shownWeather}</p> : (
            <div className="space-y-2 pt-1">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2 text-center">
                  <div className="text-[10px] uppercase text-[#475569]">Temp</div>
                  <div className="text-sm font-bold text-[#0F172A]">{shownWeather.temperature_c ?? '—'}°C</div>
                </div>
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2 text-center">
                  <div className="text-[10px] uppercase text-[#475569]">Rain</div>
                  <div className="text-sm font-bold text-[#0F172A]">{shownWeather.precipitation_mm ?? '—'} mm</div>
                </div>
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2 text-center">
                  <div className="text-[10px] uppercase text-[#475569]">Wind</div>
                  <div className="text-sm font-bold text-[#0F172A]">{shownWeather.wind_speed_kmh ?? '—'} km/h</div>
                </div>
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2 text-center">
                  <div className="text-[10px] uppercase text-[#475569]">Vis</div>
                  <div className="text-sm font-bold text-[#0F172A]">{shownWeather.visibility_m ?? '—'} m</div>
                </div>
              </div>
              <p className="text-[11px] text-[#475569]">Observed {shownWeather.observed_at} · Age {shownWeather.freshness_sec}s</p>
            </div>
          )}
        </div>

        <div className="raksha-card min-w-0 overflow-hidden p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-50 text-red-700">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#0F2341]">Official Alerts · NDMA SACHET</h3>
                <p className="text-[11px] text-[#475569]">Common Alerting Protocol (CAP 1.2)</p>
              </div>
            </div>
            {hazards && typeof hazards !== 'string' && (
              <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-800">
                {hazards.total_active} active
              </span>
            )}
          </div>
          {!hazards ? <p className="text-xs text-[#475569]">Loading official alerts…</p> : typeof hazards === 'string' ? <p className="text-xs text-amber-800">{hazards}</p> : (
            <div className="space-y-1.5 pt-1 text-xs">
              {(hazards.alerts || []).slice(0, 3).map(a => (
                <div key={a.identifier} className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2">
                  <span className="mr-1.5 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-red-800">{a.severity}</span>
                  <span className="font-semibold text-[#0F172A]">{a.event}</span>
                  <span className="text-[#475569]"> — {a.area_desc || 'India'}</span>
                </div>
              ))}
              {!hazards.alerts?.length && <p className="text-[#475569]">No active alerts in sampled feed.</p>}
              <p className="text-[11px] text-[#475569]">Age {hazards.freshness_sec}s</p>
            </div>
          )}
        </div>

        <div className="raksha-card min-w-0 overflow-hidden p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#0F2341]">Emergency Facilities · OSM</h3>
                <p className="text-[11px] text-[#475569]">Static map locations · Availability unknown</p>
              </div>
            </div>
            <label className="sr-only" htmlFor="live-fac-cat">Facility category</label>
            <select id="live-fac-cat" className="rounded-xl border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A]" value={facCat}
              onChange={e => { setFacilities(null); setFacCat(e.target.value); }}>
              {['all', 'hospital', 'police', 'fire_station', 'shelter'].map(c => <option key={c}>{c}</option>)}
            </select>
          </div>
          {!shownFacilities ? <p className="text-xs text-[#475569]">Loading facilities…</p> : typeof shownFacilities === 'string' ? <p className="text-xs text-amber-800">{shownFacilities}</p> : (
            <div className="space-y-1.5 pt-1 text-xs">
              <p className="font-medium text-[#475569]">{shownFacilities.total} mapped · {shownFacilities.attribution}</p>
              {(shownFacilities.facilities || []).slice(0, 3).map(f => (
                <div key={f.id} className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5">
                  <span className="truncate font-medium text-[#0F172A]">{f.name} <span className="text-[#475569]">({f.category})</span></span>
                  <span className="shrink-0 font-semibold text-emerald-700">{f.distance_m} m</span>
                </div>
              ))}
              {!shownFacilities.facilities?.length && <p className="text-[#475569]">No mapped facilities found.</p>}
            </div>
          )}
        </div>

        <div className="raksha-card min-w-0 overflow-hidden p-4 space-y-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
              <Bus className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#0F2341]">Transport Infrastructure · OSM</h3>
              <p className="text-[11px] text-[#475569]">Static stops only — no live tracking</p>
            </div>
          </div>
          {!shownTransport ? <p className="text-xs text-[#475569]">Loading transport stops…</p> : typeof shownTransport === 'string' ? <p className="text-xs text-amber-800">{shownTransport}</p> : (
            <div className="space-y-1.5 pt-1 text-xs">
              <p className="font-medium text-[#475569]">{shownTransport.total} stop(s) · {shownTransport.attribution}</p>
              {(shownTransport.stops || []).slice(0, 3).map(s => (
                <div key={s.id} className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5">
                  <span className="truncate font-medium text-[#0F172A]">{s.name} <span className="text-[#475569]">({s.category})</span></span>
                  <span className="shrink-0 font-semibold text-indigo-700">{s.distance_m} m</span>
                </div>
              ))}
              {!shownTransport.stops?.length && <p className="text-[#475569]">No mapped transport stops found.</p>}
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

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const sig = controller.signal;
    const load = (path, set) => request(path, token, undefined, sig)
      .then(d => { if (active) set(d); })
      .catch(e => {
        if (!active || sig.aborted) return;
        if (e.status === 401) expire();
        else set('Unavailable');
      });
    load('/ops/status', setOps);
    Promise.all([
      request('/vehicles', null, undefined, sig),
      request('/regions', null, undefined, sig),
    ]).then(([v, r]) => {
      if (active) setCatalog({ vehicles: v.vehicles?.length ?? 0, regions: r.regions?.length ?? 0 });
    }).catch(() => {});
    if (companyRoles.has(user.role)) load(`/api/v1/company/dashboard?organization_id=${user.organization_id}`, setCompany);
    if (transportRoles.has(user.role)) load(`/api/v1/transport/dashboard?region_id=${user.jurisdiction_id}`, setTransport);
    return () => { active = false; controller.abort(); };
  }, [user, token, expire]);

  return (
    <section className="grid gap-3 sm:grid-cols-2" aria-label="Read-only operational feeds">
      {companyRoles.has(user.role) && (
        <div className="raksha-card p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-[#475569]">Company Dashboard</div>
          {!company ? <p className="mt-1 text-xs text-[#475569]">Loading…</p> : typeof company === 'string' ? <p className="mt-1 text-xs text-amber-800">{company}</p> : (
            <p className="mt-1 text-xs text-[#0F172A]">Active drivers {company.summary?.active_drivers ?? 0} · Alerts {company.summary?.active_alerts ?? 0}</p>
          )}
        </div>
      )}
      {transportRoles.has(user.role) && (
        <div className="raksha-card p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-[#475569]">Transport Dashboard</div>
          {!transport ? <p className="mt-1 text-xs text-[#475569]">Loading…</p> : typeof transport === 'string' ? <p className="mt-1 text-xs text-amber-800">{transport}</p> : (
            <p className="mt-1 text-xs text-[#0F172A]">Depots {transport.summary?.operating_depots ?? 0} · Active buses {transport.summary?.active_buses ?? 0}</p>
          )}
        </div>
      )}
      <div className="raksha-card p-4">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#475569]">
          <Server className="h-3.5 w-3.5 text-emerald-700" /> Platform Status
        </div>
        {!ops ? <p className="mt-1.5 text-xs text-[#475569]">Loading…</p> : typeof ops === 'string' ? <p className="mt-1.5 text-xs text-amber-800">{ops}</p> : (
          <p className="mt-1.5 text-xs font-medium text-[#0F172A]">
            {ops.environment} · {ops.operating_mode?.mode} · <span className="text-emerald-700">{ops.api_status}</span> · {String(ops.build_sha || '').slice(0, 7)}
          </p>
        )}
      </div>
      <div className="raksha-card p-4">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#475569]">
          <Layers className="h-3.5 w-3.5 text-[#1D4ED8]" /> Reference Catalog
        </div>
        {!catalog ? <p className="mt-1.5 text-xs text-[#475569]">Loading…</p> : (
          <p className="mt-1.5 text-xs font-medium text-[#0F172A]">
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
  const [page, setPage] = useState(() => parseHashPage());
  const [menuOpen, setMenuOpen] = useState(false);
  const share = location.hash.match(/^#\/share\/([^/?]+)/);

  useEffect(() => {
    const onHash = () => setPage(parseHashPage());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    request('/regions', null, undefined, controller.signal)
      .then(d => { if (active && Array.isArray(d.regions)) setRegions(d.regions); })
      .catch(() => {});
    return () => { active = false; controller.abort(); };
  }, []);

  useEffect(() => {
    if (!token) return;
    let active = true, timer;
    const controller = new AbortController();
    request('/auth/me', token, undefined, controller.signal).then(({ user: u }) => {
      if (!active) return;
      timer = setTimeout(expire, Math.max(0, u.exp * 1000 - Date.now()));
      identify(u);
      socket.connect(u.jurisdiction_id, { token, allowLegacyFallback: false });
    }).catch(e => {
      if (!active) return;
      if (e.status === 401) expire();
      else warn('Unable to verify session. Retry when backend is available.');
    });
    return () => { active = false; clearTimeout(timer); controller.abort(); socket.disconnect(); };
  }, [token]);

  async function auth(endpoint, body) {
    warn('');
    try {
      const payload = endpoint === 'logout' ? { refresh_token: refreshToken } : body;
      const result = await request('/auth/' + endpoint, token, payload);
      if (endpoint === 'logout') return expire();
      if (result.access_token) {
        sessionStorage.setItem('rp-session', result.access_token);
        setToken(result.access_token);
      }
      if (result.refresh_token) {
        sessionStorage.setItem('rp-refresh', result.refresh_token);
        setRefreshToken(result.refresh_token);
      }
      identify(null);
      if (!window.location.hash || window.location.hash === '#') {
        window.location.hash = '#/home';
      }
    } catch (e) {
      warn(e.status === 401 ? 'Invalid credentials or session expired.' : e.message || 'Authentication failed.');
    }
  }

  function navigate(nextPage) {
    window.location.hash = `#/${nextPage}`;
    setPage(nextPage);
    setMenuOpen(false);
  }

  if (share) {
    return (
      <div className="min-h-screen bg-[#F1F5F9] p-4 sm:p-6">
        <div className="mx-auto max-w-4xl">
          <Suspense fallback={<PanelFallback label="Loading shared location..." />}>
            <FamilyShareViewer shareId={share[1]} onClose={() => { location.hash = '#/home'; }} />
          </Suspense>
        </div>
      </div>
    );
  }

  const regionInfo = resolveRegionInfo(user?.jurisdiction_id, regions);
  const visiblePages = user ? getVisiblePages(user.role) : [];
  const activePageMeta = PAGE_BY_ID[page];
  const hasPageAccess = user && activePageMeta && canAccessPage(page, user.role);

  return (
    <div className="min-h-screen bg-[#F1F5F9] text-[#0F172A]">
      <header className="sticky top-0 z-30 border-b border-[#1E3A8A] bg-[#0F2341] text-white shadow-sm">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            {user && (
              <button
                type="button"
                aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen(o => !o)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/20 text-white hover:bg-white/10 lg:hidden cursor-pointer"
              >
                {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
            )}
            <a href="#/home" className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1D4ED8] text-white shadow-sm">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-base font-extrabold tracking-tight">RakshaPath</span>
                  <span className="rounded-full bg-[#DBEAFE] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#0F2341]">
                    {staging ? 'Staging' : 'Live'}
                  </span>
                </div>
                <p className="hidden truncate text-[11px] text-slate-300 sm:block">Emergency Coordination &amp; Decision Support</p>
              </div>
            </a>
          </div>

          {user && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="portal-role-select">Active role</label>
              <select
                id="portal-role-select"
                className="rounded-lg border border-white/25 bg-[#17325B] px-2.5 py-1.5 text-xs font-semibold text-white focus:border-[#93C5FD] focus:outline-none"
                value={user.role}
                onChange={e => auth('switch-role', { role: e.target.value })}
              >
                {user.roles.map(role => <option key={role}>{role}</option>)}
              </select>
              {refreshToken && (
                <button
                  type="button"
                  onClick={() => auth('refresh', { refresh_token: refreshToken })}
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-white/25 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Refresh
                </button>
              )}
              <button
                type="button"
                onClick={() => auth('logout', {})}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2563EB] cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" /> Log out
              </button>
            </div>
          )}
        </div>
      </header>

      {!token ? (
        <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
          {error && (
            <div role="alert" className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <div className="grid gap-6 md:grid-cols-5 items-stretch">
            <div className="raksha-navy-banner flex flex-col justify-between rounded-2xl p-7 md:col-span-3">
              <div className="space-y-4">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-blue-100">
                  <Lock className="h-3.5 w-3.5" /> Protected Operations Portal
                </span>
                <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                  Unified Emergency Coordination &amp; Hazard Intelligence
                </h1>
                <p className="text-sm leading-relaxed text-slate-200">
                  Role-isolated command workflows for 22 emergency roles across disaster response, ambulances, hospitals, shelters, and public transport.
                </p>
              </div>
              <div className="mt-6 grid grid-cols-3 gap-3 text-center">
                <div className="rounded-xl bg-white/10 p-3">
                  <div className="text-xl font-extrabold text-white">22</div>
                  <div className="text-[11px] text-blue-100">RBAC Roles</div>
                </div>
                <div className="rounded-xl bg-white/10 p-3">
                  <div className="text-xl font-extrabold text-white">Live</div>
                  <div className="text-[11px] text-blue-100">Weather &amp; CAP</div>
                </div>
                <div className="rounded-xl bg-white/10 p-3">
                  <div className="text-xl font-extrabold text-white">WAL</div>
                  <div className="text-[11px] text-blue-100">Audit Persisted</div>
                </div>
              </div>
            </div>

            <form className="raksha-card flex flex-col justify-center space-y-4 p-6 md:col-span-2" onSubmit={e => {
              e.preventDefault();
              auth(authMode, Object.fromEntries(new FormData(e.currentTarget)));
            }}>
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#E2E8F0] bg-[#F1F5F9] p-1">
                <button type="button" onClick={() => { setAuthMode('login'); warn(''); }}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition-all cursor-pointer ${authMode === 'login' ? 'bg-white text-[#1D4ED8] shadow-sm' : 'text-[#475569] hover:text-[#0F172A]'}`}>
                  Sign in
                </button>
                <button type="button" onClick={() => { setAuthMode('register'); warn(''); }}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition-all cursor-pointer ${authMode === 'register' ? 'bg-white text-[#1D4ED8] shadow-sm' : 'text-[#475569] hover:text-[#0F172A]'}`}>
                  Register
                </button>
              </div>
              <div>
                <h2 className="text-xl font-bold text-[#0F2341]">{authMode === 'login' ? 'Sign in' : 'Create account'}</h2>
                <p className="mt-0.5 text-xs text-[#475569]">
                  {authMode === 'login' ? 'Enter your authorized RakshaPath credentials.' : 'New accounts are created with the Citizen role.'}
                </p>
              </div>
              {authMode === 'register' && (
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-semibold text-[#0F2341]">Full name (optional)</label>
                  <input id="auth-name" className={`mt-1.5 ${field}`} name="display_name" placeholder="e.g. Aarav Sharma" />
                </div>
              )}
              <div>
                <label htmlFor="auth-user" className="block text-xs font-semibold text-[#0F2341]">User ID</label>
                <input id="auth-user" className={`mt-1.5 ${field}`} required name="user_id" autoComplete="username"
                  placeholder={authMode === 'login' ? 'Enter user ID' : '3-40 chars (letters, digits, ., _, -)'} />
              </div>
              {authMode === 'register' && (
                <div>
                  <label htmlFor="auth-region" className="block text-xs font-semibold text-[#0F2341]">Region</label>
                  <select id="auth-region" className={`mt-1.5 ${field}`} name="region" defaultValue="lucknow">
                    <option value="lucknow">Lucknow</option>
                    <option value="north">North (no default map coordinates)</option>
                    <option value="south">South (no default map coordinates)</option>
                  </select>
                </div>
              )}
              <div>
                <label htmlFor="auth-pass" className="block text-xs font-semibold text-[#0F2341]">Password</label>
                <input id="auth-pass" className={`mt-1.5 ${field}`} required name="password" type="password"
                  minLength={authMode === 'register' ? 8 : undefined}
                  autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                  placeholder={authMode === 'login' ? 'Enter password' : 'Minimum 8 characters'} />
              </div>
              <button className={`${button} w-full py-2.5`} type="submit">
                <Lock className="h-4 w-4" /> {authMode === 'login' ? 'Sign in' : 'Create account'}
              </button>
              <p className="text-[11px] text-[#475569]">
                {staging ? 'Staging test environment · Real emergency dispatch is disabled.' : 'Live operational gateway.'}
              </p>
            </form>
          </div>
        </main>
      ) : !user ? (
        <main className="mx-auto max-w-4xl px-4 py-8">
          <PanelFallback label="Checking session..." />
        </main>
      ) : (
        <div className="mx-auto flex max-w-[1600px] min-h-[calc(100vh-61px)]">
          {/* Grouped side menu */}
          <aside
            aria-label="Portal navigation"
            className={`${menuOpen ? 'fixed inset-y-[61px] left-0 z-20 flex' : 'hidden'} lg:static lg:flex w-64 shrink-0 flex-col border-r border-[#CBD5E1] bg-[#0F2341] text-slate-200 p-4 space-y-5`}
          >
            <div className="rounded-xl bg-white/10 p-3 text-xs space-y-1">
              <div className="font-bold text-white truncate">{user.sub}</div>
              <div className="text-blue-200">Role: {user.role}</div>
              <div className="text-slate-300">Org: {user.organization_id} · Region: {regionInfo.label}</div>
            </div>

            <nav className="flex-1 space-y-4 overflow-y-auto" aria-label="Grouped sections">
              {NAV_GROUPS.map(g => {
                const items = visiblePages.filter(p => p.group === g.id);
                if (!items.length) return null;
                return (
                  <div key={g.id} className="space-y-1">
                    <div className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {g.label}
                    </div>
                    {items.map(item => {
                      const Icon = PAGE_ICONS[item.id] || Layers;
                      const isActive = page === item.id;
                      return (
                        <a
                          key={item.id}
                          href={`#/${item.id}`}
                          aria-current={isActive ? 'page' : undefined}
                          onClick={() => setMenuOpen(false)}
                          className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors ${
                            item.danger
                              ? isActive
                                ? 'bg-[#DC2626] text-white'
                                : 'text-red-200 hover:bg-[#DC2626]/20 hover:text-white'
                              : isActive
                                ? 'bg-[#1D4ED8] text-white'
                                : 'text-slate-200 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          <span>{item.label}</span>
                        </a>
                      );
                    })}
                  </div>
                );
              })}
            </nav>
          </aside>

          {/* Main page content */}
          <main className="flex-1 min-w-0 space-y-5 p-4 sm:p-6">
            {error && (
              <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {!activePageMeta ? (
              <section className="raksha-card p-8 text-center space-y-3">
                <h1 className="text-xl font-bold text-[#0F2341]">Page not found</h1>
                <p className="text-sm text-[#475569]">The page &ldquo;{page}&rdquo; does not exist.</p>
                <button className={button} onClick={() => navigate('home')}>
                  <ArrowLeft className="h-4 w-4" /> Back to Home
                </button>
              </section>
            ) : !hasPageAccess ? (
              <section role="alert" className="raksha-card p-8 text-center space-y-3 border-red-200">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-700">
                  <LockKeyhole className="h-6 w-6" />
                </div>
                <h1 className="text-xl font-bold text-[#0F2341]">No access</h1>
                <p className="mx-auto max-w-md text-sm text-[#475569]">
                  Your current role (<strong>{user.role}</strong>) does not have permission to view{' '}
                  <strong>{activePageMeta.label}</strong>.
                </p>
                <button className={button} onClick={() => navigate('home')}>
                  <ArrowLeft className="h-4 w-4" /> Return to Home
                </button>
              </section>
            ) : page === 'home' ? (
              <div className="space-y-5">
                <section className="raksha-navy-banner rounded-2xl p-5 sm:p-6">
                  <h1 className="text-2xl font-extrabold tracking-tight text-white">
                    Welcome, {user.display_name || user.sub}
                  </h1>
                  <p className="mt-1 text-sm text-blue-100">
                    Role: <strong>{user.role}</strong> · Organization: <strong>{user.organization_id}</strong> · Region: <strong>{regionInfo.label}</strong>
                  </p>
                </section>

                <section aria-label="Available tools" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {visiblePages.filter(p => p.id !== 'home').map(item => {
                    const Icon = PAGE_ICONS[item.id] || Layers;
                    return (
                      <a
                        key={item.id}
                        href={`#/${item.id}`}
                        className={`raksha-card group flex flex-col justify-between p-5 transition-all hover:shadow-md ${
                          item.danger ? 'border-red-200 hover:border-red-400' : 'hover:border-[#1D4ED8]'
                        }`}
                      >
                        <div className="space-y-3">
                          <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                            item.danger ? 'bg-red-600 text-white' : 'bg-[#DBEAFE] text-[#1D4ED8]'
                          }`}>
                            <Icon className="h-5 w-5" />
                          </div>
                          <div>
                            <h2 className="text-base font-bold text-[#0F2341]">{item.label}</h2>
                            <p className="mt-1 text-xs leading-relaxed text-[#475569]">{item.description}</p>
                          </div>
                        </div>
                        <span className={`mt-4 text-xs font-semibold ${
                          item.danger ? 'text-red-700' : 'text-[#1D4ED8]'
                        }`}>
                          Open {item.label} →
                        </span>
                      </a>
                    );
                  })}
                </section>

                {staging && <Snapshot key={`snap:${user.sub}:${user.role}`} user={user} token={token} expire={expire} />}
                <ReadOnlyFeeds key={`feeds:${user.sub}:${user.role}`} user={user} token={token} expire={expire} />
              </div>
            ) : page === 'sos' ? (
              <Suspense fallback={<PanelFallback label="Loading SOS & Dispatch..." />}>
                <CoordinationPanel
                  key={`sos:${user.sub}:${user.role}`}
                  user={user}
                  token={token}
                  expire={expire}
                  selectedIncidentId={selectedIncidentId}
                  onSelectIncidentId={setSelectedIncidentId}
                />
              </Suspense>
            ) : page === 'report' ? (
              <Suspense fallback={<PanelFallback label="Loading Report & Incidents..." />}>
                <OpsWorkflowPanel
                  key={`report:${user.sub}:${user.role}`}
                  user={user}
                  token={token}
                  expire={expire}
                  section="report"
                  onSelectIncident={(id) => {
                    setSelectedIncidentId(id);
                    navigate('coord');
                  }}
                />
              </Suspense>
            ) : page === 'capacity' ? (
              <Suspense fallback={<PanelFallback label="Loading Facility Capacity..." />}>
                <OpsWorkflowPanel
                  key={`cap:${user.sub}:${user.role}`}
                  user={user}
                  token={token}
                  expire={expire}
                  section="capacity"
                  onSelectIncident={(id) => {
                    setSelectedIncidentId(id);
                    navigate('coord');
                  }}
                />
              </Suspense>
            ) : page === 'coord' ? (
              <Suspense fallback={<PanelFallback label="Loading Coordination & Resources..." />}>
                <CoordinationPanel
                  key={`coord:${user.sub}:${user.role}`}
                  user={user}
                  token={token}
                  expire={expire}
                  selectedIncidentId={selectedIncidentId}
                  onSelectIncidentId={setSelectedIncidentId}
                />
              </Suspense>
            ) : page === 'intel' ? (
              <Suspense fallback={<PanelFallback label="Loading Intelligence & Map..." />}>
                <IntelligencePanel
                  key={`intel:${user.sub}:${user.role}`}
                  user={user}
                  token={token}
                  expire={expire}
                  center={regionInfo.center}
                />
              </Suspense>
            ) : page === 'live' ? (
              <LiveFeeds
                key={`live:${user.sub}:${user.role}`}
                token={token}
                expire={expire}
                regionCenter={regionInfo.center}
                regionLabel={regionInfo.label}
              />
            ) : page === 'roads' ? (
              <Roads key={`roads:${user.sub}:${user.role}`} token={token} expire={expire} />
            ) : null}
          </main>
        </div>
      )}
    </div>
  );
}
