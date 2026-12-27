import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  ArrowLeft,
  Navigation,
  Clock,
  Route,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Building2,
  Home,
  GitBranch,
  FileText,
  Play,
  Square,
  ShieldAlert,
  Truck,
  Volume2,
  VolumeX,
  Share2,
  PhoneCall,
} from 'lucide-react';
import MapView from './MapView';
import { api } from '../api/client';
import { watchDevicePosition } from '../api/geolocation';
import { checkVoiceAvailability, SAMPLE_CLOSURE_ALERTS, speakVoiceAlert, repeatLastVoiceAlert, stopVoiceAlert } from '../api/voiceAlerts';
import { VEHICLE_PROFILES } from '../api/embeddedEngine';
import { deriveRouteStatus, filterFacilitiesNearRoute, getDisplayEta, getRouteState, selectAlerts } from '../api/reportUtils';
import { t } from '../api/i18n';

export default function RouteOutputView({
  lang = 'en',
  currentUser = null,
  assignedUnit = null,
  currentCityId,
  disasterType,
  routeData,
  hospitals = [],
  fleet = [],
  incidents = [],
  mapCenter,
  originCoords,
  destCoords,
  originName,
  destName,
  userGpsCoords,
  vehicleType,
  priority = 'normal',
  onRecalculate,
  onBackToHome,
  onOpenReport,
  activeTrip = { active: false, shareId: null },
  onStartTrip = () => {},
  onUpdateTripShare = () => {},
  onEndTrip = () => {},
}) {
  const [showDetails, setShowDetails] = useState(false);
  const [showAlternativeFocus, setShowAlternativeFocus] = useState(false);
  const [isNavigating, setIsNavigating] = useState(false);
  const [navStepIdx, setNavStepIdx] = useState(0);
  const [navPos, setNavPos] = useState(null);
  const [gpsMeta, setGpsMeta] = useState({ accuracy_m: null, updated_at: null, error: null });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [routeAlerts, setRouteAlerts] = useState(null);
  const [shelters, setShelters] = useState([]);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState('');
  const [shareDurationMin, setShareDurationMin] = useState(60);
  const [shareStatusMsg, setShareStatusMsg] = useState('');
  const stopWatchRef = useRef(null);
  const spokenAlertKeysRef = useRef(new Set());

  const isCrew = currentUser?.role === 'field_crew';

  useEffect(() => {
    let active = true;
    Promise.all([
      api.getPredictiveRouteAlerts(currentCityId, vehicleType === 'walking' || vehicleType === 'car' || vehicleType === 'bus' ? 'ambulance' : vehicleType, 1.5),
      api.getShelters(currentCityId),
    ]).then(([alertsRes, shList]) => {
      if (!active) return;
      setRouteAlerts(alertsRes);
      setShelters(Array.isArray(shList) ? shList : []);
    });
    return () => {
      active = false;
    };
  }, [currentCityId, vehicleType]);

  // Real HTTPS watchPosition tracking on Start Journey (no timer-driven simulated marker)
  useEffect(() => {
    if (stopWatchRef.current) {
      stopWatchRef.current();
      stopWatchRef.current = null;
    }
    if (!isNavigating) {
      setNavPos(null);
      return;
    }
    const avail = checkVoiceAvailability(lang);
    setVoiceNotice(avail.available ? '' : avail.reason);

    stopWatchRef.current = watchDevicePosition(
      (pos) => {
        const nextLonLat = [pos.coords.longitude, pos.coords.latitude];
        setNavPos(nextLonLat);
        setGpsMeta({
          accuracy_m: pos.coords.accuracy ? Math.round(pos.coords.accuracy) : null,
          updated_at: new Date().toISOString(),
          error: null,
        });
        if (activeTrip?.shareId) {
          api.updateFamilyShare(activeTrip.shareId, {
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            accuracy_m: pos.coords.accuracy || null,
            active: true,
          }).catch(() => {});
        }
      },
      (err) => {
        setGpsMeta((prev) => ({
          ...prev,
          error: err?.message || 'GPS weak/unavailable — showing last known position.',
        }));
      }
    );

    return () => {
      if (stopWatchRef.current) {
        stopWatchRef.current();
        stopWatchRef.current = null;
      }
    };
  }, [isNavigating, lang, activeTrip?.shareId]);

  // Deduplicated voice alert on new route-relevant alerts (alert_id + version)
  useEffect(() => {
    if (!isNavigating || voiceMuted) return;
    const list = routeAlerts?.alerts || [];
    if (!list.length) return;
    const first = list[0];
    const key = `${first.alert_id || first.affected_corridor}:${first.version || 1}`;
    if (spokenAlertKeysRef.current.has(key)) return;
    spokenAlertKeysRef.current.add(key);
    const text = lang === 'hi' ? SAMPLE_CLOSURE_ALERTS.hi : `${first.affected_corridor}: ${first.summary || SAMPLE_CLOSURE_ALERTS.en}`;
    const res = speakVoiceAlert(text, lang, voiceMuted);
    if (!res.spoken && res.reason) setVoiceNotice(res.reason);
  }, [isNavigating, voiceMuted, routeAlerts, lang]);

  const safe = routeData?.safe_corridor;
  const alt = routeData?.shortest_naive;
  const segments = safe?.segments || [];
  const routeStatus = useMemo(() => deriveRouteStatus(routeData), [routeData]);
  const routeState = useMemo(() => getRouteState(routeData, vehicleType), [routeData, vehicleType]);
  const displayEtaMin = routeState.etaMin;
  const altEtaMin = useMemo(
    () => (alt ? getDisplayEta({ ...routeData, safe_corridor: alt }, vehicleType) : null),
    [alt, routeData, vehicleType]
  );
  const unifiedAlerts = useMemo(
    () => selectAlerts({ routeAlerts, incidents, district: currentCityId }),
    [routeAlerts, incidents, currentCityId]
  );
  const profile = VEHICLE_PROFILES[vehicleType] || VEHICLE_PROFILES.car;

  // Filter facilities strictly near the USER'S current location (<= 50 km region radius; fallback to nearest in-region)
  const userLocationAnchor = userGpsCoords || originCoords || mapCenter;
  const nearbyShelters = useMemo(() => {
    const within50 = filterFacilitiesNearRoute(shelters, null, userLocationAnchor, 50);
    const list = within50.length > 0 ? within50 : filterFacilitiesNearRoute(shelters, null, userLocationAnchor, 250);
    return list.slice(0, 3);
  }, [shelters, userLocationAnchor]);
  const nearbyHospitals = useMemo(() => {
    const within50 = filterFacilitiesNearRoute(hospitals, null, userLocationAnchor, 50);
    const list = within50.length > 0 ? within50 : filterFacilitiesNearRoute(hospitals, null, userLocationAnchor, 250);
    return list.slice(0, 3);
  }, [hospitals, userLocationAnchor]);

  const handleRecalc = async () => {
    setIsRefreshing(true);
    try {
      await onRecalculate?.();
      const alertsRes = await api.getPredictiveRouteAlerts(
        currentCityId,
        vehicleType === 'walking' || vehicleType === 'car' ? 'ambulance' : vehicleType,
        1.5
      );
      setRouteAlerts(alertsRes);
    } finally {
      setIsRefreshing(false);
    }
  };

  const activeAlerts = routeAlerts?.alerts || [];
  const cityIncidents = (incidents || []).slice(0, 3);
  const assignedIncident = incidents?.[0] || null;

  return (
    <div className="flex-1 flex flex-col lg:flex-row bg-[#FFF9F5] overflow-hidden pb-16 md:pb-0">
      {/* Map-First Main Canvas */}
      <div className="relative w-full lg:flex-1 h-[44vh] min-h-[290px] lg:h-full">
        <MapView
          regionCenter={mapCenter}
          routeData={routeData}
          hospitals={nearbyHospitals}
          fleet={fleet}
          incidents={incidents}
          originCoords={originCoords}
          destCoords={destCoords}
          originName={originName}
          destName={destName}
          vehicleLivePos={navPos}
          userGpsCoords={userGpsCoords}
          vehicleProfile={profile}
          highlightAlternative={showAlternativeFocus}
        />

        <div className="absolute top-3 left-3 right-16 z-20 flex flex-wrap items-center gap-2 pointer-events-none">
          <button
            type="button"
            onClick={onBackToHome}
            className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/95 hover:bg-white text-[#202124] border border-[#F0E5DD] shadow-md text-xs font-bold transition"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#E87532]" />
            <span>Change Route</span>
          </button>

          <div className="pointer-events-auto hidden sm:inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white/95 border border-[#F0E5DD] shadow-md text-xs font-semibold text-[#202124] max-w-md truncate">
            <span className="truncate">{originName}</span>
            <span className="text-[#F28C45] font-bold">→</span>
            <span className="truncate">{destName}</span>
          </div>
        </div>

        {/* Live Turn-by-Turn Banner (only when real road navigation is allowed) */}
        {isNavigating && segments.length > 0 && routeStatus.allowNavigation && !routeStatus.isBlocked && (
          <div className="absolute bottom-4 left-3 right-3 sm:left-4 sm:right-auto sm:max-w-sm z-20 bg-white/95 backdrop-blur-md border-2 border-[#F28C45] rounded-2xl p-3.5 shadow-xl">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#E87532]">
                Guided Navigation Active
              </span>
              <span className="text-[11px] font-semibold text-[#737373]">
                Step {navStepIdx + 1} / {segments.length}
              </span>
            </div>
            <div className="text-sm font-bold text-[#202124] break-words">
              Follow {segments[navStepIdx]?.road_name || segments[navStepIdx]?.name || 'Road Segment'}
            </div>
            <div className="text-xs text-[#737373] mt-0.5">
              {segments[navStepIdx]?.distance_km} km • ~{segments[navStepIdx]?.transit_time_min} min
            </div>
          </div>
        )}
      </div>

      {/* Right / Bottom Route Summary Card (Single SOS in Header only — Issue 16) */}
      <div className="w-full lg:w-[440px] xl:w-[470px] flex-1 lg:flex-initial lg:h-full overflow-y-auto bg-white border-t lg:border-t-0 lg:border-l border-[#F0E5DD] rounded-t-3xl lg:rounded-none shadow-2xl lg:shadow-none -mt-3 lg:mt-0 relative z-20 p-5 space-y-4">
        {/* Crew Context Banner (Issues 23 & 24) */}
        {isCrew && (
          <div className="p-3.5 rounded-2xl bg-[#FCE9DD]/75 border border-[#F6B17A] space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-extrabold text-[#E87532] flex items-center gap-1.5">
                <Truck className="w-4 h-4" />
                Unit {assignedUnit?.unit_id || currentUser?.unit_id || 'AMB-01'} ({profile.name})
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white border border-[#F0E5DD] text-[10px] font-extrabold uppercase text-emerald-700">
                {(assignedUnit?.crew_status || assignedUnit?.status || 'EN_ROUTE').replace('_', ' ')}
              </span>
            </div>
            <div className="text-[#202124]">
              Destination: <b>{destName}</b> • Priority: <b className="uppercase">{priority}</b>
            </div>
            {assignedIncident && (
              <div className="text-[11px] text-[#737373]">
                Active Incident: {assignedIncident.title} ({assignedIncident.severity})
              </div>
            )}
          </div>
        )}

        {/* Single Consolidated Out-of-Coverage / Reference Warning + Actionable Destination (A4) */}
        {routeState.isOutOfCoverage ? (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-2.5">
            <div className="flex items-start gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                This destination is {Math.round(Number(routeData?.straight_line_km || 0))} km away (straight-line). RakshaPath safety checks cover 50 km around your region, so ETA and hazard safety are unavailable. The road line shown is for reference only.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onBackToHome}
                className="px-3 py-1.5 rounded-xl bg-white border border-amber-400 text-amber-950 font-bold text-[11px] hover:bg-amber-100"
              >
                {t(lang, 'change_destination')}
              </button>
              {nearbyHospitals.length > 0 ? (
                nearbyHospitals.slice(0, 3).map((h, i) => (
                  <button
                    key={h.id || i}
                    type="button"
                    onClick={() => onBackToHome?.({ suggestedHospital: h })}
                    className="px-3 py-1.5 rounded-xl bg-[#FCE9DD] border border-[#F28C45] text-[#9A3412] font-bold text-[11px] hover:bg-[#F6B17A]/40"
                  >
                    {h.name} ({h.distance_km ?? '?'} km • DEMO)
                  </button>
                ))
              ) : (
                <span className="text-[11px] text-amber-900">{t(lang, 'no_hospitals_in_region')}</span>
              )}
            </div>
            {routeData?.source === 'osrm' && (
              <div className="text-[11px] text-amber-900">Hazard Information Unavailable (road path only — proceed with caution).</div>
            )}
          </div>
        ) : routeStatus.isEstimated ? (
          <div className="p-3 rounded-2xl bg-yellow-50 border border-yellow-300 text-yellow-950 text-xs font-semibold flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-yellow-700 shrink-0 mt-0.5" />
            <span>
              {routeData?.banner || 'Road geometry from OSRM; live flood hazards estimated.'}
            </span>
          </div>
        ) : null}

        {/* Single Source of Truth Status Header (A3) */}
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${routeStatus.badgeClass}`}
            >
              {routeStatus.code === 'safe' ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : routeStatus.isBlocked ? (
                <XCircle className="w-3.5 h-3.5" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5" />
              )}
              <span>{routeStatus.label}</span>
            </span>

            <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#FFF9F5] border border-[#F0E5DD] text-[#737373]">
              {routeData?.is_road_verified
                ? 'Verified Road Network'
                : routeData?.source === 'osrm'
                ? 'OSRM road route'
                : 'Straight-line estimate'}
            </span>
          </div>

          <h1 className="font-display text-lg sm:text-xl font-extrabold text-[#202124] mt-2 leading-snug">
            {routeState.title}
          </h1>
          <p className="text-xs text-[#737373] mt-0.5 break-words">
            {profile.name} ({profile.max_water_clearance_cm}cm clearance) • {routeStatus.reason}
          </p>
        </div>

        {/* Always 3 Key Stats Cards: Distance, ETA (or Unavailable), Status (A1 & A2) */}
        {safe ? (
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD]">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-[#737373]">
                <Route className="w-3.5 h-3.5 text-[#F28C45]" />
                <span>Distance</span>
              </div>
              <div className="text-base sm:text-lg font-extrabold text-[#202124] mt-1">
                {safe.total_distance_km} km
              </div>
              <div className="text-[10px] text-[#737373]">{routeState.distanceKind}</div>
            </div>

            <div className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD]" title={displayEtaMin == null ? routeStatus.reason : undefined}>
              <div className="flex items-center gap-1 text-[11px] font-semibold text-[#737373]">
                <Clock className="w-3.5 h-3.5 text-[#F28C45]" />
                <span>Est. Arrival</span>
              </div>
              <div className="text-sm sm:text-base font-extrabold text-[#202124] mt-1">
                {displayEtaMin != null ? `${displayEtaMin} min` : t(lang, 'eta_unavailable')}
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD]">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-[#737373]">
                <Navigation className="w-3.5 h-3.5 text-[#F28C45]" />
                <span>Status</span>
              </div>
              <div className="text-sm font-extrabold text-[#202124] mt-1.5">
                {routeState.isOutOfCoverage
                  ? 'Out of coverage'
                  : routeState.isBlocked
                  ? 'Blocked'
                  : routeStatus.isEstimated
                  ? 'Estimated'
                  : 'Verified'}
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-900 space-y-1">
            <div className="font-bold">Route unavailable.</div>
            <div>{routeStatus.reason}</div>
          </div>
        )}

        {/* Primary & Secondary Action Buttons */}
        <div className="space-y-2.5">
          {!destCoords && !routeData ? (
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-800 space-y-2">
              <div className="font-bold">No destination chosen</div>
              <p className="text-xs text-slate-600">Select a destination to check route options and available hazard data.</p>
              <button
                type="button"
                onClick={onBackToHome}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-800 font-bold text-xs"
              >
                Choose destination
              </button>
            </div>
          ) : isRefreshing ? (
            <div role="status" className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200 text-sm text-blue-900 font-semibold flex items-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>Checking routes and available hazard data...</span>
            </div>
          ) : routeStatus.isBlocked ? (
            <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-sm text-red-900 space-y-2">
              <div className="font-bold">
                {routeStatus.bothBlocked
                  ? 'Both primary and backup routes are confirmed blocked — turn guidance stopped.'
                  : 'Primary route is confirmed blocked — review alternatives or choose another destination.'}
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href="tel:112"
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 text-white font-bold text-xs"
                >
                  <PhoneCall className="w-4 h-4" />
                  <span>Call 112</span>
                </a>
                <button
                  type="button"
                  onClick={handleRecalc}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-red-300 text-red-900 font-bold text-xs"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Retry</span>
                </button>
              </div>
            </div>
          ) : routeStatus.allowNavigation && !routeData?.both_routes_closed ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  if (isNavigating) {
                    setIsNavigating(false);
                    stopVoiceAlert();
                    onEndTrip();
                  } else {
                    setIsNavigating(true);
                    onStartTrip(activeTrip?.shareId || null);
                  }
                }}
                disabled={!safe}
                className="flex-1 min-h-[44px] py-3 rounded-2xl raksha-btn-primary font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isNavigating ? <Square className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
                <span>{isNavigating ? 'End Trip' : 'Start Journey'}</span>
              </button>
              <a
                href="tel:112"
                className="min-h-[44px] px-4 py-3 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shrink-0"
              >
                <PhoneCall className="w-4 h-4" />
                <span>Call 112</span>
              </a>
            </div>
          ) : (
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-sm text-amber-950 space-y-2">
              <div className="font-bold">Safety cannot be checked for this route right now.</div>
              <p className="text-xs text-amber-900">{routeStatus.reason}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleRecalc}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-amber-400 text-amber-950 font-bold text-xs"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Retry</span>
                </button>
                <a
                  href="tel:112"
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 text-white font-bold text-xs"
                >
                  <PhoneCall className="w-4 h-4" />
                  <span>Call 112</span>
                </a>
              </div>
            </div>
          )}

          {gpsMeta.error && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
              {gpsMeta.error} {gpsMeta.updated_at ? `Last updated: ${new Date(gpsMeta.updated_at).toLocaleTimeString()}` : ''}
            </div>
          )}

          {routeData?.shares_critical_crossing && routeData?.shared_crossings?.length > 0 && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-[11px] text-amber-950 font-semibold">
              Shared Crossing Warning: Primary &amp; backup routes share {routeData.shared_crossings.join(', ')}.
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setShowDetails(!showDetails)}
              className={`py-2.5 px-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 transition ${
                showDetails
                  ? 'bg-[#FCE9DD] border-[#F28C45] text-[#E87532]'
                  : 'bg-[#FFF9F5] border-[#F0E5DD] text-[#202124] hover:border-[#F6B17A]'
              }`}
            >
              <span>Route Details</span>
              {showDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              disabled={!alt}
              onClick={() => setShowAlternativeFocus(!showAlternativeFocus)}
              className={`py-2.5 px-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 transition disabled:opacity-45 ${
                showAlternativeFocus
                  ? 'bg-[#FCE9DD] border-[#F28C45] text-[#E87532]'
                  : 'bg-[#FFF9F5] border-[#F0E5DD] text-[#202124] hover:border-[#F6B17A]'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>Alt Route</span>
            </button>

            <button
              type="button"
              onClick={handleRecalc}
              disabled={isRefreshing}
              className="py-2.5 px-2 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] hover:border-[#F6B17A] text-[#202124] text-xs font-bold flex items-center justify-center gap-1 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{t(lang, 'recalculate')}</span>
            </button>
          </div>
        </div>

        {/* Alternative Route Info (Issues 6 & 7: only shown if distinct, full wrapping text) */}
        {alt ? (
          <div
            className={`p-3.5 rounded-2xl border transition ${
              showAlternativeFocus
                ? 'bg-[#FCE9DD]/60 border-[#F28C45]'
                : 'bg-[#FFF9F5] border-[#F0E5DD]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#202124]">Alternative Route</div>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  alt.is_fully_passable ? 'bg-yellow-100 text-yellow-800' : 'bg-red-100 text-red-700'
                }`}
              >
                {alt.is_fully_passable ? 'Caution' : 'Higher Hazard'}
              </span>
            </div>
            <div className="text-xs text-[#737373] mt-1 break-words leading-relaxed">
              {alt.total_distance_km} km {routeState.distanceKind} • {altEtaMin != null ? `~${altEtaMin} min` : t(lang, 'eta_unavailable')}
              {alt.status_reason ? ` • ${alt.status_reason}` : ''}
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] text-xs text-[#737373]">
            No distinct alternative route is available for this origin/destination pair.
          </div>
        )}

        {/* Expanded Turn-by-Turn Segments */}
        {showDetails && (
          <div className="p-3.5 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#202124]">Turn-by-Turn Steps ({segments.length})</span>
              {onOpenReport && (
                <button
                  type="button"
                  onClick={onOpenReport}
                  className="text-[11px] font-bold text-[#E87532] flex items-center gap-1 hover:underline"
                >
                  <FileText className="w-3 h-3" />
                  <span>Brief</span>
                </button>
              )}
            </div>
            {segments.length === 0 ? (
              <p className="text-xs text-[#737373]">Segment breakdown unavailable for direct link.</p>
            ) : (
              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {segments.map((seg, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-xl bg-white border border-[#F0E5DD] flex items-center justify-between text-xs gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#202124] break-words">
                        {idx + 1}. {seg.road_name || seg.name || 'Road Segment'}
                      </div>
                      <div className="text-[11px] text-[#737373]">
                        {seg.distance_km} km • {displayEtaMin != null ? `${seg.transit_time_min} min` : t(lang, 'eta_unavailable')}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        !routeData?.is_road_verified
                          ? 'bg-amber-50 text-amber-800'
                          : seg.is_passable !== false
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {!routeData?.is_road_verified
                        ? 'Unverified'
                        : seg.is_passable !== false
                        ? 'Clear'
                        : 'Blocked'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Road Closure & Corridor Alerts (Derived from single source of truth) */}
        <div className="p-3.5 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#202124] flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-[#E87532]" />
              Road Closure &amp; Hazard Alerts
            </span>
            <span className="text-[10px] font-semibold text-[#737373]">
              {routeStatus.isEstimated
                ? 'Estimated / Unverified'
                : routeAlerts?.data_sufficiency === 'sufficient'
                ? 'Live checked'
                : 'Advisory'}
            </span>
          </div>

          {routeStatus.isBlocked ? (
            <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900">
              {routeStatus.reason}
            </div>
          ) : activeAlerts.length === 0 && cityIncidents.length === 0 ? (
            <p className="text-xs text-[#737373]">
              {routeStatus.isEstimated
                ? 'Live road-closure feed could not be verified for this estimated path.'
                : 'No verified road closures reported along this route right now.'}
            </p>
          ) : (
            <div className="space-y-1.5">
              {activeAlerts.slice(0, 2).map((a) => (
                <div key={a.alert_id} className="p-2 rounded-xl bg-orange-50 border border-orange-200 text-xs text-orange-900">
                  <div className="font-bold">{a.affected_corridor}</div>
                  <div className="text-[11px]">{a.summary}</div>
                </div>
              ))}
              {cityIncidents.map((inc) => (
                <div key={inc.id} className="p-2 rounded-xl bg-white border border-[#F0E5DD] text-xs">
                  <div className="font-semibold text-[#202124]">{inc.title}</div>
                  <div className="text-[11px] text-[#737373]">
                    Severity {inc.severity} • {inc.verification_status || 'Unverified'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Nearby Facilities filtered by distance from route (Issues 8 & 17) */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#202124]">Nearby Hospitals &amp; Shelters (&le;35 km)</span>
          </div>

          {nearbyShelters.length === 0 && nearbyHospitals.length === 0 ? (
            <div className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] text-xs text-[#737373]">
              No local data for your area within 35 km of your current location.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2">
              {nearbyShelters.map((s, idx) => (
                <div key={s.id || idx} className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-[#FCE9DD] text-[#E87532] flex items-center justify-center shrink-0">
                      <Home className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-[#202124] break-words">{s.name}</div>
                      <div className="text-[11px] text-[#737373]">
                        Shelter • {s.distance_km != null ? `${s.distance_km} km away • ` : ''}
                        {s.capacity_available ?? s.available_capacity ?? 'Ref'} beds
                      </div>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-950 border border-amber-400 text-[10px] font-extrabold shrink-0">
                    {s.is_live_verified ? 'LIVE' : 'DEMO / SEED DATA'}
                  </span>
                </div>
              ))}

              {nearbyHospitals.map((h, idx) => (
                <div key={h.id || idx} className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-white border border-[#F0E5DD] text-[#E87532] flex items-center justify-center shrink-0">
                        <Building2 className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-[#202124] break-words">{h.name}</div>
                        <div className="text-[11px] text-[#737373]">
                          {h.distance_km != null ? `${h.distance_km} km (straight-line) • ` : ''}
                          Live Beds: {h.bed_availability_verified ? `ICU ${h.beds_icu_avail} / Trauma ${h.beds_trauma_avail}` : 'Unknown'}
                        </div>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-950 border border-amber-400 text-[11px] font-extrabold shrink-0">
                      {h.bed_availability_verified ? 'LIVE HMIS' : 'DEMO / SEED REF'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 pl-10">
                    <a
                      href={`tel:${h.phone || '108'}`}
                      className="px-2.5 py-1 rounded-lg bg-white border border-[#F0E5DD] text-[#202124] font-bold text-[11px] inline-flex items-center gap-1"
                    >
                      <PhoneCall className="w-3 h-3 text-[#E87532]" /> Call
                    </a>
                    {h.lat != null && h.lon != null && (
                      <a
                        href={`https://www.openstreetmap.org/directions?to=${h.lat},${h.lon}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-[#FCE9DD] text-[#9A3412] font-bold text-[11px]"
                      >
                        Directions
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Family Location Sharing & Voice Alerts (Hindi / English) */}
        <div className="p-3.5 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[#202124] flex items-center gap-1.5">
              <Share2 className="w-4 h-4 text-[#E87532]" /> Family Location Sharing
            </span>
            <select
              value={shareDurationMin}
              onChange={(e) => setShareDurationMin(Number(e.target.value))}
              className="bg-white border border-[#F0E5DD] rounded-lg px-2 py-0.5 text-[11px] font-semibold"
            >
              <option value={30}>30 min</option>
              <option value={60}>1 hour</option>
              <option value={120}>2 hours</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={async () => {
                const pos = navPos || userGpsCoords || originCoords;
                if (!pos) {
                  setShareStatusMsg('Acquire GPS or select origin first.');
                  return;
                }
                const text = `RakshaPath Location (${new Date().toLocaleTimeString()}): ${pos[1].toFixed(5)}, ${pos[0].toFixed(5)}`;
                if (navigator.share) {
                  try {
                    await navigator.share({ title: 'RakshaPath Location', text });
                    setShareStatusMsg('Shared one-time coordinates.');
                    return;
                  } catch {
                    // fallback to clipboard
                  }
                }
                await navigator.clipboard?.writeText(text).catch(() => {});
                setShareStatusMsg('Copied one-time coordinates to clipboard.');
              }}
              className="px-3 py-1.5 rounded-xl bg-white border border-[#F0E5DD] font-bold text-[11px]"
            >
              Share Once
            </button>
            {!activeTrip?.shareId ? (
              <button
                type="button"
                onClick={async () => {
                  const pos = navPos || userGpsCoords;
                  if (!pos) {
                    setShareStatusMsg('Enable device GPS first — manually entered origin cannot be shared as live GPS.');
                    return;
                  }
                  try {
                    const res = await api.createFamilyShare({
                      lat: pos[1],
                      lon: pos[0],
                      accuracy_m: gpsMeta.accuracy_m,
                      duration_minutes: shareDurationMin,
                    });
                    onUpdateTripShare(res.share_id);
                    const url = `${window.location.origin}/#/share/${res.share_id}`;
                    await navigator.clipboard?.writeText(url).catch(() => {});
                    setShareStatusMsg(`Live link copied (expires in ${shareDurationMin}m). Anyone with this link can view your live location.`);
                  } catch {
                    setShareStatusMsg('Could not create live share link while offline.');
                  }
                }}
                className="px-3 py-1.5 rounded-xl raksha-btn-primary font-bold text-[11px]"
              >
                Share Live Trip
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  const res = await onEndTrip();
                  if (res && res.ok === false) {
                    setShareStatusMsg(res.error || 'Failed to stop sharing on server. Please retry.');
                  } else {
                    setShareStatusMsg('Live trip share stopped and link invalidated.');
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-red-600 text-white font-bold text-[11px]"
              >
                Stop Sharing
              </button>
            )}
          </div>
          {shareStatusMsg && <div className="text-[11px] text-[#737373]">{shareStatusMsg}</div>}

          <div className="pt-2 border-t border-[#F0E5DD] flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[#202124]">Voice Alerts ({lang === 'hi' ? 'Hindi' : 'English'})</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const next = !voiceMuted;
                  setVoiceMuted(next);
                  if (next) stopVoiceAlert();
                }}
                className="px-2.5 py-1 rounded-lg bg-white border border-[#F0E5DD] font-bold text-[11px] inline-flex items-center gap-1"
              >
                {voiceMuted ? <VolumeX className="w-3.5 h-3.5 text-red-600" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-700" />}
                <span>{voiceMuted ? 'Muted' : 'Audio On'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const res = repeatLastVoiceAlert(voiceMuted);
                  if (!res.spoken) {
                    const msg = lang === 'hi' ? SAMPLE_CLOSURE_ALERTS.hi : SAMPLE_CLOSURE_ALERTS.en;
                    const fb = speakVoiceAlert(msg, lang, false, { force: true });
                    if (!fb.spoken && fb.reason) setVoiceNotice(fb.reason);
                  }
                }}
                className="px-2.5 py-1 rounded-lg bg-[#FCE9DD] text-[#9A3412] font-bold text-[11px]"
              >
                Repeat
              </button>
            </div>
          </div>
          {voiceNotice && <div className="text-[11px] text-amber-800">{voiceNotice}</div>}
        </div>
      </div>
    </div>
  );
}
