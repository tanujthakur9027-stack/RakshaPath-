import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import Header from './components/Header';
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
import IntroLandingPage from './components/IntroLandingPage';
import CitizenPortalView from './components/CitizenPortalView';
import FleetTerminalView from './components/FleetTerminalView';
import EngineeringLabView from './components/EngineeringLabView';
import NationalDashboardView from './components/NationalDashboardView';
import OpsStatusView from './components/OpsStatusView';
import { api } from './api/client';
import { realtimeClient } from './api/realtimeClient';
import { getDevicePosition } from './api/geolocation';
import { CITY_PRESETS, NETWORK_NODES, VEHICLE_PROFILES } from './api/embeddedEngine';

export default function App() {
  // Navigation / Page View State (Senior Google SDE Multi-Page Architecture)
  const getInitialView = () => {
    const hash = window.location.hash.replace('#/', '').replace('#', '');
    if (['landing', 'officer', 'citizen', 'crew', 'national', 'ops', 'simulation'].includes(hash)) {
      return hash;
    }
    return 'landing'; // Default to Google-grade Intro & Login Portal
  };

  const [activeView, setActiveView] = useState(getInitialView);

  const handleSelectView = (view) => {
    setActiveView(view);
    window.location.hash = `#/${view}`;
  };

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace('#/', '').replace('#', '');
      if (['landing', 'officer', 'citizen', 'crew', 'national', 'ops', 'simulation'].includes(hash)) {
        setActiveView(hash);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // 1. Core State
  const [currentCityId, setCurrentCityId] = useState('lucknow');
  const [disasterType, setDisasterType] = useState('flood');
  const [isCivilianMode, setIsCivilianMode] = useState(false);
  const [currentRole, setCurrentRole] = useState(() => api.getSession()?.user?.display_name || 'NDRF Tactical Lead');
  const [currentUser, setCurrentUser] = useState(() => api.getSession()?.user || null);
  const [wsStatus, setWsStatus] = useState('disconnected');
  const [operatingMode, setOperatingMode] = useState('hybrid');
  const [realtimeTick, setRealtimeTick] = useState(0);
  const [liveCrewDispatch, setLiveCrewDispatch] = useState(null);

  // Selected Territory & Endpoints
  const [selectedState, setSelectedState] = useState('Uttar Pradesh');
  const [selectedDistrict, setSelectedDistrict] = useState('Lucknow');
  const [originNodeId, setOriginNodeId] = useState('UP_GOMTI_CHOKE');
  const [destNodeId, setDestNodeId] = useState('UP_SGPGI_LKO');

  // Vehicle Profile & Hazard Physics
  const [vehicleType, setVehicleType] = useState('ambulance');
  const [waterDepth, setWaterDepth] = useState(55);
  const [damageLevel, setDamageLevel] = useState(3.5);
  const [debrisLevel, setDebrisLevel] = useState(2.5);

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

  // States & Districts derived from NETWORK_NODES
  const statesList = useMemo(() => {
    return Array.from(new Set(Object.values(NETWORK_NODES).map(n => n.state)));
  }, []);

  const districtsList = useMemo(() => {
    return Array.from(new Set(
      Object.values(NETWORK_NODES)
        .filter(n => n.state === selectedState)
        .map(n => n.district)
    ));
  }, [selectedState]);

  // Available nodes in current state/district
  const currentNodes = useMemo(() => {
    return Object.entries(NETWORK_NODES)
      .filter(([_, n]) => n.state === selectedState && (n.district === selectedDistrict || districtsList.length <= 1))
      .map(([id, n]) => ({ id, ...n }));
  }, [selectedState, selectedDistrict, districtsList]);

  // Handle City Jump from Top Bar
  const handleSelectCity = useCallback((cityId) => {
    const preset = CITY_PRESETS.find(c => c.id === cityId);
    if (!preset) return;
    setCurrentCityId(cityId);
    setSelectedState(preset.state);
    setSelectedDistrict(preset.district);
    setOriginNodeId(preset.defaultOrigin);
    setDestNodeId(preset.defaultDest);
    setMapCenter(preset.coords);
  }, []);

  // Handle State & District change from Sidebar
  const handleSelectState = (state) => {
    setSelectedState(state);
    const firstDistrict = Object.values(NETWORK_NODES).find(n => n.state === state)?.district || '';
    setSelectedDistrict(firstDistrict);
    const stateNodes = Object.entries(NETWORK_NODES).filter(([_, n]) => n.state === state);
    if (stateNodes.length > 1) {
      setOriginNodeId(stateNodes[0][0]);
      setDestNodeId(stateNodes[1][0]);
      setMapCenter([stateNodes[0][1].lon, stateNodes[0][1].lat]);
    }
  };

  const handleSelectDistrict = (district) => {
    setSelectedDistrict(district);
    const distNodes = Object.entries(NETWORK_NODES).filter(([_, n]) => n.district === district);
    if (distNodes.length > 1) {
      setOriginNodeId(distNodes[0][0]);
      setDestNodeId(distNodes[1][0]);
      setMapCenter([distNodes[0][1].lon, distNodes[0][1].lat]);
    }
  };

  // Landmark Search Select
  const handleSearchSelect = (nodeId, nodeData) => {
    setSelectedState(nodeData.state);
    setSelectedDistrict(nodeData.district);
    setOriginNodeId(nodeId);
    setMapCenter([nodeData.lon, nodeData.lat]);
  };

  // GPS Geolocation (Resilient high-accuracy -> network fallback)
  const handleGeolocate = async () => {
    setGpsBanner({ ok: true, text: 'Acquiring live device GPS location...' });
    try {
      const { pos, mode } = await getDevicePosition();
      const { latitude, longitude, accuracy } = pos.coords;
      setUserGpsCoords([longitude, latitude]);
      setMapCenter([longitude, latitude]);

      // Find nearest node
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
        setSelectedState(nearest.state);
        setSelectedDistrict(nearest.district);
        setOriginNodeId(nearest.id);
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

  // Hackathon Scenario Quick Launcher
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

  // Live Vehicle Hazard Evaluation
  const vehicleEval = useMemo(() => {
    return api.evaluateHazard(waterDepth, damageLevel, debrisLevel, vehicleType);
  }, [waterDepth, damageLevel, debrisLevel, vehicleType]);

  // Recalculate Route whenever Origin, Dest, Vehicle, or Hazards change
  const recalculateRoute = useCallback(async () => {
    try {
      const res = await api.computeRoute(
        originNodeId,
        destNodeId,
        vehicleType,
        waterDepth,
        damageLevel,
        debrisLevel,
        incidents,
        currentCityId,
        disasterType
      );
      setRouteData(res);
    } catch (err) {
      console.error('Route calculation error:', err);
    }
  }, [originNodeId, destNodeId, vehicleType, waterDepth, damageLevel, debrisLevel, incidents, currentCityId, disasterType]);

  useEffect(() => {
    recalculateRoute();
  }, [recalculateRoute]);

  // Load Hospitals, Fleet, Incidents & Operating Mode for current city
  const loadCityData = useCallback(async () => {
    const [hospData, fleetData, incData, modeRes] = await Promise.all([
      api.getHospitals(currentCityId),
      api.getFleet(currentCityId),
      api.getIncidents(currentCityId, disasterType),
      api.getOperatingMode()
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

  // Real-time WebSocket Connection & Event Listeners (Module 2)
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

  // Ground Incident Transmission Handler
  const handleReportIncident = async (newIncidentData) => {
    const created = await api.createIncident(newIncidentData);
    setIncidents(prev => [created, ...prev]);
    // Recalculate route with new hazard immediately
    recalculateRoute();
  };

  // Coords for endpoints
  const originCoords = useMemo(() => {
    const n = NETWORK_NODES[originNodeId];
    return n ? [n.lon, n.lat] : null;
  }, [originNodeId]);

  const destCoords = useMemo(() => {
    const n = NETWORK_NODES[destNodeId];
    return n ? [n.lon, n.lat] : null;
  }, [destNodeId]);

  const originName = NETWORK_NODES[originNodeId]?.name || 'Origin';
  const destName = NETWORK_NODES[destNodeId]?.name || 'Destination';

  return (
    <div className="flex flex-col h-screen w-screen bg-slate-950 font-sans overflow-hidden text-slate-100">
      {/* 1. Top Hero Header Bar with Multi-Page Tabs */}
      <Header
        currentRegion={currentCityId}
        onSelectCity={handleSelectCity}
        disasterType={disasterType}
        onSelectDisaster={setDisasterType}
        isCivilianMode={activeView === 'citizen' || isCivilianMode}
        onToggleMode={() => {
          if (activeView === 'citizen') {
            setIsCivilianMode(false);
            handleSelectView('officer');
          } else {
            setIsCivilianMode(true);
            handleSelectView('citizen');
          }
        }}
        onSearchSelect={handleSearchSelect}
        onGeolocate={handleGeolocate}
        currentRole={currentRole}
        onOpenAuth={() => setIsAuthOpen(true)}
        onOpenSOS={() => setIsSOSOpen(true)}
        onOpenGuide={() => setIsGuideOpen(true)}
        onOpenHackathonPitch={() => setIsPitchOpen(true)}
        activeView={activeView}
        onSelectView={handleSelectView}
        wsStatus={wsStatus}
        operatingMode={operatingMode}
      />

      {gpsBanner && (
        <div
          className={`px-4 py-1.5 text-xs font-semibold flex items-center justify-between border-b ${
            gpsBanner.ok
              ? 'bg-emerald-950/80 border-emerald-700 text-emerald-200'
              : 'bg-rose-950/80 border-rose-700 text-rose-200'
          }`}
        >
          <span>{gpsBanner.text}</span>
          <button onClick={() => setGpsBanner(null)} className="text-[11px] underline opacity-80 hover:opacity-100">
            Dismiss
          </button>
        </div>
      )}

      {/* 2. Multi-Page Router View */}
      {activeView === 'landing' && (
        <IntroLandingPage
          onSelectView={handleSelectView}
          onSelectRole={setCurrentRole}
          currentRole={currentRole}
          onSelectCity={handleSelectCity}
          onApplyScenario={handleApplyScenario}
          currentCityId={currentCityId}
        />
      )}

      {activeView === 'citizen' && (
        <CitizenPortalView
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
          onSwitchToOfficer={() => handleSelectView('officer')}
        />
      )}

      {activeView === 'crew' && (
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
          vehicleType={vehicleType}
          liveCrewDispatch={liveCrewDispatch}
          onReportIncident={handleReportIncident}
          selectedState={selectedState}
          selectedDistrict={selectedDistrict}
        />
      )}

      {activeView === 'national' && (
        <NationalDashboardView
          onDeployRegion={(rid) => {
            handleSelectCity(rid);
            handleSelectView('officer');
          }}
        />
      )}

      {activeView === 'ops' && (
        <OpsStatusView
          regionId={currentCityId}
          operatingMode={operatingMode}
          onModeChanged={(m) => setOperatingMode(m)}
          wsStatus={wsStatus}
        />
      )}

      {activeView === 'simulation' && (
        <EngineeringLabView
          onSwitchToOfficer={() => handleSelectView('officer')}
        />
      )}

      {activeView === 'officer' && (
        <>
          {/* Real-Time National CWC/NDMA Telemetry Ticker */}
          <NationalAlertTicker
            currentRegion={currentCityId}
            disasterType={disasterType}
          />

          {/* Main Tactical Command Layout */}
          <div className="flex flex-1 overflow-hidden relative">
            {/* Left Docked Tactical Sidebar */}
            <TacticalSidebar
              statesList={statesList}
              selectedState={selectedState}
              onSelectState={handleSelectState}
              selectedDistrict={selectedDistrict}
              districtsList={districtsList}
              onSelectDistrict={handleSelectDistrict}
              nodes={currentNodes.length > 0 ? currentNodes : Object.entries(NETWORK_NODES).map(([id, n]) => ({ id, ...n }))}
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

            {/* Center/Right Map & Analytics Zone */}
            <div className="flex-1 flex flex-col relative overflow-hidden">
              {/* Floating HUD Metrics directly over map */}
              <RouteMetricsHUD
                routeData={routeData}
                vehicleProfile={VEHICLE_PROFILES[vehicleType]}
                originName={originName}
                destName={destName}
                onOpenReport={() => setIsReportOpen(true)}
                onVehiclePositionUpdate={setVehicleLivePos}
              />

              {/* Interactive OpenStreetMap Map Libre View */}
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

                {/* Civilian Mode Overlay Card if active */}
                {isCivilianMode && (
                  <div className="absolute top-20 right-4 z-30 max-w-sm pointer-events-auto">
                    <CivilianSafetyCard
                      recommendation={routeData ? {
                        primary_route: {
                          travel_time_min: routeData.safe_corridor?.estimated_transit_time_min || 15,
                          total_length_km: routeData.safe_corridor?.total_distance_km || 10,
                          max_water_depth_m: (waterDepth * 0.3) / 100
                        },
                        assigned_hospital: {
                          name: destName,
                          beds_trauma_avail: 16,
                          beds_icu_avail: 18,
                          beds_general_avail: 72
                        },
                        assigned_vehicle: {
                          callsign: 'Verified Emergency Corridor'
                        }
                      } : null}
                      disasterType={disasterType}
                      onOpenSOS={() => setIsSOSOpen(true)}
                    />
                  </div>
                )}
              </div>

              {/* Bottom Contextual Tactical Drawer (Tabs) */}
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

      {/* 3. Modals */}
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
        userLocation={mapCenter}
        onReportSubmitted={loadCityData}
      />

      <GuideModal
        isOpen={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
      />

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
