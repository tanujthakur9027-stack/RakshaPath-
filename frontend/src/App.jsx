import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Header from './components/Header';
import SplashScreen from './components/SplashScreen';
import AuthPage from './components/AuthPage';
import HomeInputView from './components/HomeInputView';
import RouteOutputView from './components/RouteOutputView';
import MyReportsView from './components/MyReportsView';
import ProfileView from './components/ProfileView';
import MapView from './components/MapView';
import TacticalSidebar from './components/TacticalSidebar';
import RouteMetricsHUD from './components/RouteMetricsHUD';
import TacticalDrawer from './components/TacticalDrawer';
import CivilianSafetyCard from './components/CivilianSafetyCard';
import CivilianSOSModal from './components/CivilianSOSModal';
import GuideModal from './components/GuideModal';
import AuthModal from './components/AuthModal';
import HackathonPitchModal from './components/HackathonPitchModal';
import NationalAlertTicker from './components/NationalAlertTicker';
import MissionReportModal from './components/MissionReportModal';
import CitizenPortalView from './components/CitizenPortalView';
import FamilyShareViewer from './components/FamilyShareViewer';
import FleetTerminalView from './components/FleetTerminalView';
import EngineeringLabView from './components/EngineeringLabView';
import NationalDashboardView from './components/NationalDashboardView';
import OpsStatusView from './components/OpsStatusView';
import GovTransportDashboardView from './components/GovTransportDashboardView';
import CompanyDashboardView from './components/CompanyDashboardView';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { api } from './api/client';
import { realtimeClient } from './api/realtimeClient';
import { getDevicePosition } from './api/geolocation';
import { CITY_PRESETS, NETWORK_NODES, VEHICLE_PROFILES } from './api/embeddedEngine';
import { deriveUnitVehicleProfile, detectCityPreset, formatDisplayName, selectAlerts } from './api/reportUtils';

const ALL_VIEWS = [
  'splash',
  'login',
  'home',
  'route',
  'reports',
  'alerts',
  'nearby',
  'citizen',
  'profile',
  'crew',
  'officer',
  'national',
  'ops',
  'simulation',
  'transport',
  'company',
];

const OPS_MODULES = [
  {
    id: 'crew',
    label: 'Fleet Terminal',
    desc: 'Vehicle GPS, navigation & crew uploads',
    roles: ['field_crew'],
  },
  {
    id: 'officer',
    label: 'Officer Command',
    desc: 'Incident queue, claims & dynamic dispatch',
    roles: ['dispatcher', 'commander', 'admin'],
  },
  {
    id: 'national',
    label: 'National Basins',
    desc: '8 river basins & monitoring grid',
    roles: ['commander', 'admin'],
  },
  {
    id: 'ops',
    label: 'Ops & Sensors',
    desc: 'Backend health, Live Mode & IoT feeds',
    roles: ['commander', 'admin'],
  },
  {
    id: 'simulation',
    label: 'Simulation Lab',
    desc: 'SimPy benchmarks, physics & BOM',
    roles: ['commander', 'admin'],
  },
  {
    id: 'transport',
    label: 'Gov Transport',
    desc: 'Public bus depots & disruptions',
    roles: ['transport_officer', 'depot_manager', 'district_officer', 'commander', 'gov_admin', 'admin'],
  },
  {
    id: 'company',
    label: 'Company Fleet',
    desc: 'Org-isolated fleet, zones & B2B API',
    roles: ['company_admin', 'fleet_manager', 'safety_officer', 'admin'],
  },
];

function parseHashView() {
  const hash = window.location.hash.replace('#/', '').replace('#', '');
  if (hash.startsWith('share/')) return 'share';
  if (ALL_VIEWS.includes(hash)) return hash;
  return localStorage.getItem('rakshapath_seen_intro') === '1' ? 'home' : 'splash';
}

function getShareTokenFromHash() {
  const hash = window.location.hash.replace('#/', '').replace('#', '');
  if (hash.startsWith('share/')) return hash.slice('share/'.length).trim();
  return null;
}

export default function App() {
  const initialHash = parseHashView();
  const [showSplash, setShowSplash] = useState(
    initialHash === 'splash' && localStorage.getItem('rakshapath_seen_intro') !== '1'
  );
  const [activeView, setActiveView] = useState(initialHash === 'splash' ? 'home' : initialHash);
  const [shareToken, setShareToken] = useState(() => getShareTokenFromHash());
  const [activeTrip, setActiveTrip] = useState({ active: false, startedAt: null, shareId: null });

  // Core Auth & Role State
  const [lang, setLang] = useState(() => localStorage.getItem('rakshapath_lang') || 'en');
  const handleSelectLang = (nextLang) => {
    setLang(nextLang);
    localStorage.setItem('rakshapath_lang', nextLang);
  };
  const [currentUser, setCurrentUser] = useState(() => api.getSession()?.user || null);
  const [currentRole, setCurrentRole] = useState(() =>
    formatDisplayName(api.getSession()?.user?.display_name || 'Citizen', api.getSession()?.user?.role || 'citizen')
  );
  const userRole = currentUser?.role || 'citizen';

  const allowedOpsTabs = useMemo(() => {
    return OPS_MODULES.filter((m) => m.roles.includes(userRole));
  }, [userRole]);

  const handleSelectView = useCallback((view) => {
    setActiveView(view);
    window.location.hash = `#/${view}`;
  }, []);

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace('#/', '').replace('#', '');
      if (hash === 'splash') {
        setShowSplash(true);
        return;
      }
      if (hash.startsWith('share/')) {
        setShowSplash(false);
        setShareToken(hash.slice('share/'.length).trim());
        setActiveView('share');
        return;
      }
      if (ALL_VIEWS.includes(hash)) {
        setShowSplash(false);
        setActiveView(hash);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Core City & Hazard State
  const [currentCityId, setCurrentCityId] = useState('lucknow');
  const [disasterType, setDisasterType] = useState('auto');
  const [isCivilianMode, setIsCivilianMode] = useState(false);
  const [wsStatus, setWsStatus] = useState('disconnected');
  const [operatingMode, setOperatingMode] = useState('hybrid');
  const [realtimeTick, setRealtimeTick] = useState(0);
  const [liveCrewDispatch, setLiveCrewDispatch] = useState(null);

  // Selected Territory & Endpoints (both originNodeId and destNodeId default to null until user selects)
  const [selectedState, setSelectedState] = useState('Uttar Pradesh');
  const [selectedDistrict, setSelectedDistrict] = useState('Lucknow');
  const [originNodeId, setOriginNodeId] = useState(null);
  const [destNodeId, setDestNodeId] = useState(null);
  const [customRouteEndpoints, setCustomRouteEndpoints] = useState(null);

  // Vehicle Profile, Priority & Hazard Physics (role-appropriate default)
  const [vehicleType, setVehicleType] = useState(() => {
    const r = api.getSession()?.user?.role || 'citizen';
    return ['field_crew', 'dispatcher', 'commander', 'admin'].includes(r) ? 'ambulance' : 'car';
  });
  const [priority, setPriority] = useState('normal');
  const [prioritySeverity, setPrioritySeverity] = useState(2);
  const [waterDepth, setWaterDepth] = useState(40);
  const [damageLevel, setDamageLevel] = useState(2.5);
  const [debrisLevel, setDebrisLevel] = useState(1.5);

  // Computed Route & Telemetry
  const [routeData, setRouteData] = useState(null);
  const [hospitals, setHospitals] = useState([]);
  const [fleet, setFleet] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [mapCenter, setMapCenter] = useState([80.9462, 26.8467]);

  // Modals & Telemetry
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isSOSOpen, setIsSOSOpen] = useState(false);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isPitchOpen, setIsPitchOpen] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [vehicleLivePos, setVehicleLivePos] = useState(null);
  const [userGpsCoords, setUserGpsCoords] = useState(null);
  const [gpsBanner, setGpsBanner] = useState(null);
  const [selectedIncident, setSelectedIncident] = useState(null);

  const statesList = useMemo(() => {
    return Array.from(new Set(Object.values(NETWORK_NODES).map((n) => n.state)));
  }, []);

  const districtsList = useMemo(() => {
    return Array.from(
      new Set(
        Object.values(NETWORK_NODES)
          .filter((n) => n.state === selectedState)
          .map((n) => n.district)
      )
    );
  }, [selectedState]);

  const currentNodes = useMemo(() => {
    return Object.entries(NETWORK_NODES)
      .filter(([_, n]) => n.state === selectedState && (n.district === selectedDistrict || districtsList.length <= 1))
      .map(([id, n]) => ({ id, ...n }));
  }, [selectedState, selectedDistrict, districtsList]);

  const handleSelectCity = useCallback((cityId) => {
    const preset = CITY_PRESETS.find((c) => c.id === cityId);
    if (!preset) return;
    setCurrentCityId(cityId);
    setSelectedState(preset.state);
    setSelectedDistrict(preset.district);
    setOriginNodeId(null);
    setDestNodeId(null);
    setDisasterType('auto');
    setCustomRouteEndpoints(null);
    setMapCenter(preset.coords);
  }, []);

  const handleSelectState = (state) => {
    setSelectedState(state);
    const firstDistrict = Object.values(NETWORK_NODES).find((n) => n.state === state)?.district || '';
    setSelectedDistrict(firstDistrict);
    const stateNodes = Object.entries(NETWORK_NODES).filter(([, n]) => n.state === state);
    setOriginNodeId(null);
    setDestNodeId(null);
    if (stateNodes.length > 0) {
      const hosp = stateNodes.find(([, n]) => n.category === 'Hospital') || stateNodes[0];
      setMapCenter([hosp[1].lon, hosp[1].lat]);
    }
  };

  const handleSelectDistrict = (district) => {
    setSelectedDistrict(district);
    const distNodes = Object.entries(NETWORK_NODES).filter(([, n]) => n.district === district);
    setOriginNodeId(null);
    setDestNodeId(null);
    if (distNodes.length > 0) {
      const hosp = distNodes.find(([, n]) => n.category === 'Hospital') || distNodes[0];
      setMapCenter([hosp[1].lon, hosp[1].lat]);
    }
  };

  const syncRegionFromStart = useCallback(
    ({ lat, lon, district, state, selectedOriginId = null }) => {
      const preset = detectCityPreset({ lat, lon, district, state, cityPresets: CITY_PRESETS });
      if (preset) {
        if (preset.id !== currentCityId) {
          setCurrentCityId(preset.id);
        }
        setSelectedState(preset.state);
        setSelectedDistrict(preset.district);
        const currentDest = destNodeId ? NETWORK_NODES[destNodeId] : null;
        if (currentDest && (currentDest.district !== preset.district || (selectedOriginId && destNodeId === selectedOriginId))) {
          setDestNodeId(null);
        }
      } else {
        if (state) setSelectedState(state);
        if (district) setSelectedDistrict(district);
      }
    },
    [currentCityId, destNodeId]
  );

  const handleSelectOriginNode = useCallback(
    (nodeId) => {
      setOriginNodeId(nodeId);
      setCustomRouteEndpoints((prev) => (prev ? { ...prev, originCoords: null, usingLiveGps: false } : null));
      const n = NETWORK_NODES[nodeId];
      if (n) {
        setMapCenter([n.lon, n.lat]);
        syncRegionFromStart({ lat: n.lat, lon: n.lon, district: n.district, state: n.state, selectedOriginId: nodeId });
      }
    },
    [syncRegionFromStart]
  );

  const handleSearchSelect = (nodeId, nodeData) => {
    handleSelectOriginNode(nodeId);
  };

  const handleGeolocate = async () => {
    setGpsBanner({ ok: true, text: 'Acquiring live device GPS location...' });
    try {
      const { pos, mode } = await getDevicePosition();
      const { latitude, longitude, accuracy } = pos.coords;
      setUserGpsCoords([longitude, latitude]);
      setMapCenter([longitude, latitude]);

      let nearest = null;
      let minDist = Infinity;
      Object.entries(NETWORK_NODES).forEach(([id, n]) => {
        const d = Math.hypot(n.lat - latitude, n.lon - longitude);
        if (d < minDist) {
          minDist = d;
          nearest = { id, ...n };
        }
      });
      if (nearest) {
        setOriginNodeId(nearest.id);
        syncRegionFromStart({
          lat: latitude,
          lon: longitude,
          district: nearest.district,
          state: nearest.state,
        });
      } else {
        syncRegionFromStart({ lat: latitude, lon: longitude });
      }
      setGpsBanner({
        ok: true,
        text: `GPS Locked (${mode === 'network_fallback' ? 'Wi-Fi/Network' : 'High Accuracy'}): ${latitude.toFixed(5)}, ${longitude.toFixed(5)}${accuracy ? ` (±${Math.round(accuracy)}m)` : ''}`,
      });
      setTimeout(() => setGpsBanner(null), 6000);
    } catch (err) {
      setGpsBanner({
        ok: false,
        text: err.message || 'Could not determine your GPS location. Check browser/OS Location permissions.',
      });
      setTimeout(() => setGpsBanner(null), 7000);
    }
  };

  const handleApplyScenario = (sc) => {
    setCurrentCityId(sc.cityId);
    setSelectedState(sc.state);
    setSelectedDistrict(sc.district);
    setOriginNodeId(sc.origin);
    setDestNodeId(sc.dest);
    setVehicleType(sc.vehicle);
    setWaterDepth(sc.waterDepth);
    setDamageLevel(sc.damage);
    setDebrisLevel(sc.debris);
    setDisasterType(sc.disasterType);
    if (sc.civilian !== undefined) {
      setIsCivilianMode(sc.civilian);
    }
    const n = NETWORK_NODES[sc.origin];
    if (n) {
      setMapCenter([n.lon, n.lat]);
    }
  };

  // Derive assigned unit & lock vehicle profile for Field Crew (Issues 22 & 23)
  const assignedUnit = useMemo(() => {
    if (userRole !== 'field_crew') return null;
    const targetId = currentUser?.unit_id || 'AMB-01';
    return (fleet || []).find((u) => (u.unit_id || u.id) === targetId) || fleet?.[0] || { unit_id: targetId, class_id: 'ambulance' };
  }, [userRole, currentUser?.unit_id, fleet]);

  const effectiveVehicleType = useMemo(() => {
    if (userRole === 'field_crew' && assignedUnit) {
      return deriveUnitVehicleProfile(assignedUnit, 'ambulance').key;
    }
    return vehicleType;
  }, [userRole, assignedUnit, vehicleType]);

  const vehicleEval = useMemo(() => {
    return api.evaluateHazard(waterDepth, damageLevel, debrisLevel, effectiveVehicleType);
  }, [waterDepth, damageLevel, debrisLevel, effectiveVehicleType]);

  const recalculateRoute = useCallback(
    async (overrideOpts = null) => {
      try {
        const opts = overrideOpts || customRouteEndpoints || {};
        if (!originNodeId && !opts.originCoords) return;
        if (!destNodeId && !opts.destCoords) return;
        const haz = opts.effectiveHazard || (disasterType === 'auto' ? 'flood' : disasterType);
        const res = await api.computeRoute(
          originNodeId,
          destNodeId,
          effectiveVehicleType,
          waterDepth,
          damageLevel,
          debrisLevel,
          incidents,
          currentCityId,
          haz,
          { ...opts, severity: prioritySeverity }
        );
        setRouteData(res);
      } catch (err) {
        console.error('Route calculation error:', err);
        setRouteData(null);
        window.alert('Verified route unavailable. Check your connection and try again.');
      }
    },
    [
      originNodeId,
      destNodeId,
      effectiveVehicleType,
      waterDepth,
      damageLevel,
      debrisLevel,
      incidents,
      currentCityId,
      disasterType,
      customRouteEndpoints,
      prioritySeverity,
    ]
  );

  useEffect(() => {
    recalculateRoute();
  }, [recalculateRoute]);

  const loadCityData = useCallback(async () => {
    const [hospData, fleetData, incData, modeRes] = await Promise.all([
      api.getHospitals(currentCityId),
      api.getFleet(currentCityId),
      api.getIncidents(currentCityId, disasterType),
      api.getOperatingMode(),
    ]);
    setHospitals(hospData);
    setFleet(fleetData);
    setIncidents(incData);
    if (modeRes?.mode) setOperatingMode(modeRes.mode);
  }, [currentCityId, disasterType]);

  useEffect(() => {
    loadCityData();
  }, [loadCityData]);

  const loadCityDataRef = useRef(loadCityData);
  const recalculateRouteRef = useRef(recalculateRoute);
  useEffect(() => {
    loadCityDataRef.current = loadCityData;
    recalculateRouteRef.current = recalculateRoute;
  }, [loadCityData, recalculateRoute]);

  // Real-time WebSocket Connection & Event Listeners
  useEffect(() => {
    const sess = api.getSession();
    realtimeClient.connect({ token: sess?.access_token || null, regionId: currentCityId });

    const unsubStatus = realtimeClient.subscribeStatus((st) => {
      setWsStatus(st.status);
    });

    const unsubEvents = realtimeClient.subscribe((evt) => {
      const { event_type, payload } = evt;
      setRealtimeTick((t) => t + 1);

      if (event_type === 'mode.changed' && payload?.mode) {
        setOperatingMode(payload.mode);
        loadCityDataRef.current();
      } else if (event_type === 'incident.created' && payload?.incident) {
        setIncidents((prev) => {
          if (prev.some((i) => i.id === payload.incident.id)) return prev;
          return [payload.incident, ...prev];
        });
      } else if (
        ['incident.claimed', 'incident.released', 'incident.priority_updated', 'incident.resolved'].includes(event_type) &&
        payload?.incident
      ) {
        setIncidents((prev) => prev.map((i) => (i.id === payload.incident.id ? payload.incident : i)));
      } else if (event_type === 'crew.location_updated' && payload?.unit_id) {
        setFleet((prev) =>
          prev.map((u) =>
            (u.unit_id || u.id) === payload.unit_id
              ? {
                  ...u,
                  lat: payload.lat,
                  lon: payload.lon,
                  crew_status: payload.crew_status,
                  current_eta_minutes: payload.current_eta_minutes,
                  live_gps_available: true,
                }
              : u
          )
        );
      } else if (event_type === 'dispatch.assigned' && payload?.recommendation) {
        setLiveCrewDispatch(payload.recommendation);
        if (payload.recommendation.primary_route?.coordinates?.length > 1) {
          setRouteData((prev) => ({
            ...(prev || {}),
            source: 'websocket_dispatch_update',
            safe_corridor: {
              ...(prev?.safe_corridor || {}),
              coordinates: payload.recommendation.primary_route.coordinates,
              total_distance_km: payload.recommendation.primary_route.distance_km ?? prev?.safe_corridor?.total_distance_km,
              estimated_transit_time_min: payload.recommendation.primary_route.eta_minutes ?? prev?.safe_corridor?.estimated_transit_time_min,
            },
          }));
        }
        loadCityDataRef.current();
      } else if (['report.verified', 'road.closed', 'dispatch.reoptimized'].includes(event_type)) {
        recalculateRouteRef.current();
        loadCityDataRef.current();
      }
    });

    return () => {
      unsubStatus();
      unsubEvents();
      realtimeClient.disconnect();
    };
  }, [currentCityId, currentUser?.user_id]);

  const handleReportIncident = async (newIncidentData) => {
    const created = await api.createIncident(newIncidentData);
    setIncidents((prev) => [created, ...prev]);
    recalculateRoute();
  };

  const handleLogout = () => {
    api.logout();
    setCurrentUser(null);
    setCurrentRole('Citizen');
    setVehicleType('car');
    setDestNodeId(null);
    setCustomRouteEndpoints(null);
    setRouteData(null);
    handleSelectView('login');
  };

  const originCoords = useMemo(() => {
    if (customRouteEndpoints?.originCoords) return customRouteEndpoints.originCoords;
    const n = NETWORK_NODES[originNodeId];
    return n ? [n.lon, n.lat] : null;
  }, [originNodeId, customRouteEndpoints]);

  const destCoords = useMemo(() => {
    if (customRouteEndpoints?.destCoords) return customRouteEndpoints.destCoords;
    const n = NETWORK_NODES[destNodeId];
    return n ? [n.lon, n.lat] : null;
  }, [destNodeId, customRouteEndpoints]);

  const originName =
    customRouteEndpoints?.usingLiveGps && customRouteEndpoints?.originCoords
      ? 'My Live GPS'
      : NETWORK_NODES[originNodeId]?.name || 'Origin';
  const destName = customRouteEndpoints?.destLabel || NETWORK_NODES[destNodeId]?.name || 'Destination';

  // Enforce RBAC for operational views in UI (backend continues strict server-side enforcement)
  const opsRule = OPS_MODULES.find((m) => m.id === activeView);
  const isOpsRestricted = opsRule && !opsRule.roles.includes(userRole);

  const handleEndTrip = useCallback(async () => {
    if (activeTrip?.shareId) {
      try {
        const res = await api.revokeFamilyShare(activeTrip.shareId);
        if (!res?.revoked && !res?.success) {
          setActiveTrip((prev) => ({ ...prev, active: false, revokeError: 'Could not confirm server-side stop. Please retry.' }));
          return { ok: false, error: 'Could not confirm server-side stop.' };
        }
      } catch {
        setActiveTrip((prev) => ({ ...prev, active: false, revokeError: 'Network error stopping share link. Retry when online.' }));
        return { ok: false, error: 'Network error stopping share link.' };
      }
    }
    setActiveTrip({ active: false, startedAt: null, shareId: null, revokeError: null });
    return { ok: true };
  }, [activeTrip?.shareId]);

  // 1. Splash Screen (~3 seconds -> Guest Home Map)
  if (showSplash) {
    return (
      <SplashScreen
        onFinish={() => {
          localStorage.setItem('rakshapath_seen_intro', '1');
          setShowSplash(false);
          handleSelectView('home');
        }}
      />
    );
  }

  // Family Trip Share Public Viewer (#/share/:token)
  if (activeView === 'share' && shareToken) {
    return (
      <FamilyShareViewer
        token={shareToken}
        onBackHome={(sharedCoords) => {
          if (Array.isArray(sharedCoords) && sharedCoords.length >= 2) {
            setMapCenter(sharedCoords);
          }
          handleSelectView('home');
        }}
      />
    );
  }

  // 2. Explicit Staff / User Login Page (Guest map & 112 SOS work without login)
  if (activeView === 'login') {
    return (
      <>
        <AuthPage
          onAuthComplete={(session) => {
            setCurrentUser(session.user || null);
            setCurrentRole(session.user?.display_name || 'Citizen');
            const r = session.user?.role || 'citizen';
            setVehicleType(['field_crew', 'dispatcher', 'commander', 'admin'].includes(r) ? 'ambulance' : 'car');
            handleSelectView('home');
          }}
          onReplaySplash={() => setShowSplash(true)}
          onOpenSOS={() => setIsSOSOpen(true)}
        />
        <CivilianSOSModal
          isOpen={isSOSOpen}
          onClose={() => setIsSOSOpen(false)}
          regionId={currentCityId}
          disasterType={disasterType}
          userGpsCoords={userGpsCoords}
          regionCenter={mapCenter}
          operatingMode={operatingMode}
          onReportSubmitted={loadCityData}
        />
      </>
    );
  }

  return (
    <div className="flex flex-col h-screen w-screen bg-[#FFF9F5] font-sans overflow-hidden text-[#202124]">
      <Header
        lang={lang}
        onSelectLang={handleSelectLang}
        activeView={activeView}
        onSelectView={handleSelectView}
        currentUser={currentUser}
        currentRole={currentRole}
        allowedOpsTabs={allowedOpsTabs}
        onOpenAuth={() => setIsAuthOpen(true)}
        onOpenSOS={() => setIsSOSOpen(true)}
        onLogout={handleLogout}
        onGeolocate={handleGeolocate}
        wsStatus={wsStatus}
        operatingMode={operatingMode}
        incidentsCount={selectAlerts({ incidents, district: selectedDistrict, operatingMode }).totalCount}
      />

      {gpsBanner && activeView !== 'home' && (
        <div
          className={`px-4 py-1.5 text-xs font-semibold flex items-center justify-between border-b ${
            gpsBanner.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{gpsBanner.text}</span>
          <button onClick={() => setGpsBanner(null)} className="text-[11px] underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Role-Restricted Guard for Operational Modules */}
      {isOpsRestricted && (
        <div className="flex-1 flex items-center justify-center p-6 bg-[#FFF9F5]">
          <div className="raksha-card max-w-md w-full p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#FCE9DD] text-[#E87532] flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h2 className="font-display text-lg font-extrabold text-[#202124]">
              Authorized Role Required
            </h2>
            <p className="text-xs text-[#737373]">
              <b>{opsRule.label}</b> is restricted to {opsRule.roles.join(', ')} accounts. Switch role or return to your safe navigation Home page.
            </p>
            <div className="flex gap-2 justify-center">
              <button
                type="button"
                onClick={() => handleSelectView('home')}
                className="px-4 py-2 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] text-xs font-bold text-[#202124] flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Go Home</span>
              </button>
              <button
                type="button"
                onClick={() => setIsAuthOpen(true)}
                className="px-4 py-2 rounded-xl raksha-btn-primary text-xs font-bold"
              >
                Switch Role
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Main Home / Input Page */}
      {!isOpsRestricted && activeView === 'home' && (
        <HomeInputView
          lang={lang}
          currentUser={currentUser}
          currentCityId={currentCityId}
          onSelectCity={handleSelectCity}
          selectedDistrict={selectedDistrict}
          originNodeId={originNodeId}
          onSelectOrigin={handleSelectOriginNode}
          destNodeId={destNodeId}
          onSelectDest={setDestNodeId}
          userGpsCoords={userGpsCoords}
          gpsBanner={gpsBanner}
          onGeolocate={handleGeolocate}
          disasterType={disasterType}
          onSelectDisaster={setDisasterType}
          vehicleType={effectiveVehicleType}
          onSelectVehicle={setVehicleType}
          isVehicleLocked={userRole === 'field_crew'}
          priority={priority}
          onSelectPriority={(pId, sev) => {
            setPriority(pId);
            setPrioritySeverity(sev);
          }}
          waterDepth={waterDepth}
          onChangeWaterDepth={setWaterDepth}
          damageLevel={damageLevel}
          onChangeDamageLevel={setDamageLevel}
          debrisLevel={debrisLevel}
          onChangeDebrisLevel={setDebrisLevel}
          hospitals={hospitals}
          incidents={incidents}
          mapCenter={mapCenter}
          operatingMode={operatingMode}
          activeTrip={activeTrip}
          onResumeTrip={() => handleSelectView('route')}
          onOpenSOS={() => setIsSOSOpen(true)}
          onFindSafeRoute={async (opts) => {
            setCustomRouteEndpoints(opts || null);
            await recalculateRoute(opts || {});
            handleSelectView('route');
          }}
        />
      )}

      {/* 4. Separate Route Output Page */}
      {!isOpsRestricted && activeView === 'route' && (
        <RouteOutputView
          lang={lang}
          currentUser={currentUser}
          assignedUnit={assignedUnit}
          currentCityId={currentCityId}
          disasterType={customRouteEndpoints?.effectiveHazard || (disasterType === 'auto' ? 'flood' : disasterType)}
          routeData={routeData}
          hospitals={hospitals}
          fleet={fleet}
          incidents={incidents}
          mapCenter={mapCenter}
          originCoords={originCoords}
          destCoords={destCoords}
          originName={originName}
          destName={destName}
          userGpsCoords={userGpsCoords}
          vehicleType={effectiveVehicleType}
          priority={priority}
          onRecalculate={() => recalculateRoute()}
          onBackToHome={() => handleSelectView('home')}
          onOpenReport={() => setIsReportOpen(true)}
          activeTrip={activeTrip}
          onStartTrip={(shareId = null) =>
            setActiveTrip({ active: true, startedAt: new Date().toISOString(), shareId })
          }
          onUpdateTripShare={(shareId) =>
            setActiveTrip((prev) => ({ ...prev, shareId }))
          }
          onEndTrip={handleEndTrip}
        />
      )}

      {/* 5. My Reports Page */}
      {!isOpsRestricted && activeView === 'reports' && (
        <MyReportsView
          lang={lang}
          currentCityId={currentCityId}
          selectedState={selectedState}
          selectedDistrict={selectedDistrict}
          disasterType={disasterType}
          incidents={incidents}
          mapCenter={mapCenter}
          onRefreshIncidents={loadCityData}
        />
      )}

      {/* 6. Alerts, Nearby Hospitals & Shelters View */}
      {!isOpsRestricted && (activeView === 'alerts' || activeView === 'nearby' || activeView === 'citizen') && (
        <CitizenPortalView
          focusSection={activeView === 'nearby' ? 'nearby' : 'alerts'}
          currentCityId={currentCityId}
          selectedState={selectedState}
          selectedDistrict={selectedDistrict}
          routeData={routeData}
          hospitals={hospitals}
          fleet={fleet}
          incidents={incidents}
          mapCenter={mapCenter}
          originCoords={originCoords}
          destCoords={destCoords}
          originName={originName}
          destName={destName}
          onOpenSOS={() => setIsSOSOpen(true)}
          onGeolocate={handleGeolocate}
          disasterType={disasterType}
          onReportIncident={handleReportIncident}
          onFindRouteView={() => handleSelectView('home')}
          onOpenReportsView={() => handleSelectView('reports')}
        />
      )}

      {/* 7. Profile Page */}
      {!isOpsRestricted && activeView === 'profile' && (
        <ProfileView
          currentUser={currentUser}
          currentRole={currentRole}
          currentCityId={currentCityId}
          onSelectCity={handleSelectCity}
          onOpenAuth={() => setIsAuthOpen(true)}
          onOpenGuide={() => setIsGuideOpen(true)}
          onOpenHackathonPitch={() => setIsPitchOpen(true)}
          onOpenSOS={() => setIsSOSOpen(true)}
          onLogout={handleLogout}
          onSelectView={handleSelectView}
          allowedOpsTabs={allowedOpsTabs}
        />
      )}

      {/* 8. Fleet Terminal (Field Crew+) */}
      {!isOpsRestricted && activeView === 'crew' && (
        <FleetTerminalView
          currentCityId={currentCityId}
          routeData={routeData}
          hospitals={hospitals}
          fleet={fleet}
          incidents={incidents}
          mapCenter={mapCenter}
          originCoords={originCoords}
          destCoords={destCoords}
          originName={originName}
          destName={destName}
          vehicleType={effectiveVehicleType}
          liveCrewDispatch={liveCrewDispatch}
          onReportIncident={handleReportIncident}
          selectedState={selectedState}
          selectedDistrict={selectedDistrict}
          wsStatus={wsStatus}
        />
      )}

      {/* 9. National Basins (Commander/Admin) */}
      {!isOpsRestricted && activeView === 'national' && (
        <NationalDashboardView
          onDeployRegion={(rid) => {
            handleSelectCity(rid);
            handleSelectView('officer');
          }}
        />
      )}

      {/* 10. Ops & Sensors (Commander/Admin) */}
      {!isOpsRestricted && activeView === 'ops' && (
        <OpsStatusView
          regionId={currentCityId}
          operatingMode={operatingMode}
          onModeChanged={(m) => setOperatingMode(m)}
          wsStatus={wsStatus}
        />
      )}

      {/* 11. Simulation Lab (Commander/Admin) */}
      {!isOpsRestricted && activeView === 'simulation' && (
        <EngineeringLabView onSwitchToOfficer={() => handleSelectView('officer')} />
      )}

      {/* 11b. Gov Transport Dashboard */}
      {!isOpsRestricted && activeView === 'transport' && (
        <GovTransportDashboardView currentCityId={currentCityId} currentUser={currentUser} />
      )}

      {/* 11c. Company Enterprise Dashboard */}
      {!isOpsRestricted && activeView === 'company' && (
        <CompanyDashboardView currentUser={currentUser} />
      )}

      {/* 12. Officer Command Center (Dispatcher+) */}
      {!isOpsRestricted && activeView === 'officer' && (
        <>
          <NationalAlertTicker currentRegion={currentCityId} disasterType={disasterType} />

          <div className="flex flex-1 overflow-hidden relative pb-16 md:pb-0">
            <TacticalSidebar
              statesList={statesList}
              selectedState={selectedState}
              onSelectState={handleSelectState}
              selectedDistrict={selectedDistrict}
              districtsList={districtsList}
              onSelectDistrict={handleSelectDistrict}
              nodes={
                currentNodes.length > 0
                  ? currentNodes
                  : Object.entries(NETWORK_NODES).map(([id, n]) => ({ id, ...n }))
              }
              originNode={originNodeId}
              onSelectOrigin={setOriginNodeId}
              destNode={destNodeId}
              onSelectDest={setDestNodeId}
              vehicleType={vehicleType}
              onSelectVehicle={setVehicleType}
              waterDepth={waterDepth}
              onChangeWaterDepth={setWaterDepth}
              damageLevel={damageLevel}
              onChangeDamageLevel={setDamageLevel}
              debrisLevel={debrisLevel}
              onChangeDebrisLevel={setDebrisLevel}
              vehicleEval={vehicleEval}
              onOpenSOS={() => setIsSOSOpen(true)}
              onOpenAuth={() => setIsAuthOpen(true)}
              currentRole={currentRole}
            />

            <div className="flex-1 flex flex-col relative overflow-hidden">
              <RouteMetricsHUD
                routeData={routeData}
                vehicleProfile={VEHICLE_PROFILES[vehicleType]}
                originName={originName}
                destName={destName}
                onOpenReport={() => setIsReportOpen(true)}
                onVehiclePositionUpdate={setVehicleLivePos}
              />

              <div className="flex-1 relative">
                <MapView
                  regionCenter={mapCenter}
                  routeData={routeData}
                  hospitals={hospitals}
                  fleet={fleet}
                  incidents={incidents}
                  selectedIncident={selectedIncident}
                  onSelectIncident={setSelectedIncident}
                  originCoords={originCoords}
                  destCoords={destCoords}
                  originName={originName}
                  destName={destName}
                  vehicleLivePos={vehicleLivePos}
                  userGpsCoords={userGpsCoords}
                  vehicleProfile={VEHICLE_PROFILES[vehicleType]}
                />

                {isCivilianMode && (
                  <div className="absolute top-20 right-4 z-30 max-w-sm pointer-events-auto">
                    <CivilianSafetyCard
                      recommendation={
                        routeData
                          ? {
                              primary_route: {
                                travel_time_min: routeData.safe_corridor?.estimated_transit_time_min || 15,
                                total_length_km: routeData.safe_corridor?.total_distance_km || 10,
                                max_water_depth_m: (waterDepth * 0.3) / 100,
                              },
                              assigned_hospital: {
                                name: destName,
                                beds_trauma_avail: 16,
                                beds_icu_avail: 18,
                                beds_general_avail: 72,
                              },
                              assigned_vehicle: {
                                callsign: 'Verified Emergency Corridor',
                              },
                            }
                          : null
                      }
                      disasterType={disasterType}
                      onOpenSOS={() => setIsSOSOpen(true)}
                    />
                  </div>
                )}
              </div>

              <TacticalDrawer
                routeData={routeData}
                fleet={fleet}
                incidents={incidents}
                regionId={currentCityId}
                onRefreshIncidents={loadCityData}
                realtimeTick={realtimeTick}
                currentUser={currentUser}
                onReportIncident={handleReportIncident}
                selectedState={selectedState}
                selectedDistrict={selectedDistrict}
              />
            </div>
          </div>
        </>
      )}

      {/* Global Modals */}
      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        currentRole={currentRole}
        onSelectRole={setCurrentRole}
        onAuthSuccess={(sess) => setCurrentUser(sess?.user || null)}
        onSelectView={handleSelectView}
      />

      <CivilianSOSModal
        isOpen={isSOSOpen}
        onClose={() => setIsSOSOpen(false)}
        regionId={currentCityId}
        disasterType={disasterType}
        userGpsCoords={userGpsCoords}
        regionCenter={mapCenter}
        operatingMode={operatingMode}
        onReportSubmitted={loadCityData}
      />

      <GuideModal isOpen={isGuideOpen} onClose={() => setIsGuideOpen(false)} />

      <HackathonPitchModal
        isOpen={isPitchOpen}
        onClose={() => setIsPitchOpen(false)}
        onApplyScenario={handleApplyScenario}
        isCivilianMode={isCivilianMode}
        onToggleCivilianMode={() => setIsCivilianMode(!isCivilianMode)}
        onOpenSOS={() => setIsSOSOpen(true)}
      />

      <MissionReportModal
        isOpen={isReportOpen}
        onClose={() => setIsReportOpen(false)}
        routeData={routeData}
        selectedState={selectedState}
        selectedDistrict={selectedDistrict}
        originName={originName}
        destName={destName}
        vehicleType={vehicleType}
        vehicleProfile={VEHICLE_PROFILES[vehicleType]}
        disasterType={disasterType}
      />
    </div>
  );
}
