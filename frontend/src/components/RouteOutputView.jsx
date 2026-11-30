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
} from 'lucide-react';
import MapView from './MapView';
import { api } from '../api/client';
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
}) {
  const [showDetails, setShowDetails] = useState(false);
  const [showAlternativeFocus, setShowAlternativeFocus] = useState(false);
  const [isNavigating, setIsNavigating] = useState(false);
  const [navStepIdx, setNavStepIdx] = useState(0);
  const [navPos, setNavPos] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [routeAlerts, setRouteAlerts] = useState(null);
  const [shelters, setShelters] = useState([]);
  const navTimerRef = useRef(null);

  const isCrew = currentUser?.role === 'field_crew';

  useEffect(() => {
    let active = true;
    Promise.all([
      api.getPredictiveRouteAlerts(currentCityId, vehicleType === 'walking' || vehicleType === 'car' ? 'ambulance' : vehicleType, 1.5),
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

  useEffect(() => {
    if (navTimerRef.current) clearInterval(navTimerRef.current);
    if (!isNavigating || !routeData?.safe_corridor?.coordinates?.length) {
      setNavPos(null);
      return;
    }
    const coords = routeData.safe_corridor.coordinates;
    let i = 0;
    setNavStepIdx(0);
    setNavPos(coords[0]);
    navTimerRef.current = setInterval(() => {
      i = (i + 1) % coords.length;
      setNavPos(coords[i]);
      const segLen = Math.max(1, routeData.safe_corridor.segments?.length || 1);
      setNavStepIdx(Math.min(segLen - 1, Math.floor((i / Math.max(1, coords.length)) * segLen)));
    }, 1800);
    return () => {
      if (navTimerRef.current) clearInterval(navTimerRef.current);
    };
  }, [isNavigating, routeData]);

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
              <div className="text-[11px] text-amber-900">Source: OSRM road route (hazards unverified).</div>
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
          {routeStatus.allowNavigation && !routeStatus.isBlocked && (
            <button
              type="button"
              onClick={() => setIsNavigating(!isNavigating)}
              disabled={!safe}
              className="w-full py-3.5 rounded-2xl raksha-btn-primary font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isNavigating ? <Square className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
              <span>{isNavigating ? t(lang, 'stop_navigation') : t(lang, 'start_navigation')}</span>
            </button>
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
              <div className="text-xs font-bold text-[#202124]">Alternative Corridor</div>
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
            No distinct alternative corridor is available for this origin/destination pair.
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
                <div key={h.id || idx} className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-white border border-[#F0E5DD] text-[#E87532] flex items-center justify-center shrink-0">
                        <Building2 className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-[#202124] break-words">{h.name}</div>
                        <div className="text-[11px] text-[#737373]">
                          {h.distance_km != null ? `${h.distance_km} km away • ` : ''}
                          ICU: {h.beds_icu_avail ?? '—'} • Trauma: {h.beds_trauma_avail ?? '—'}
                        </div>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-950 border border-amber-400 text-[11px] font-extrabold shrink-0">
                      {h.bed_availability_verified ? 'LIVE HMIS' : 'DEMO / SEED REF'}
                    </span>
                  </div>
                  {!h.bed_availability_verified && (
                    <div className="text-[11px] font-semibold text-amber-900 pl-10">
                      Reference capacity, not live.
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
