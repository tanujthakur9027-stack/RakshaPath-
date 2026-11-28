import React, { useState, useEffect, useRef } from 'react';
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
  PhoneCall,
  GitBranch,
  FileText,
  Play,
  Square,
  ShieldAlert,
} from 'lucide-react';
import MapView from './MapView';
import { api } from '../api/client';
import { VEHICLE_PROFILES } from '../api/embeddedEngine';

function getSimpleRiskBadge(safeCorridor) {
  if (!safeCorridor) {
    return { label: 'Checking', bg: 'bg-slate-100', text: 'text-[#737373]', border: 'border-[#F0E5DD]' };
  }
  if (safeCorridor.is_fully_passable === false) {
    return { label: 'Route Blocked', bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200' };
  }
  const mult = Number(safeCorridor.average_risk_multiplier || 1.0);
  if (mult <= 1.35) {
    return { label: 'Safe', bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' };
  }
  if (mult <= 2.4) {
    return { label: 'Caution', bg: 'bg-yellow-50', text: 'text-yellow-800', border: 'border-yellow-200' };
  }
  return { label: 'High Risk', bg: 'bg-orange-50', text: 'text-orange-700', border: 'border-orange-200' };
}

export default function RouteOutputView({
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
  onRecalculate,
  onBackToHome,
  onOpenReport,
  onOpenSOS,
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

  // Turn-by-turn live navigation simulation step progression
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
  const riskBadge = getSimpleRiskBadge(safe);
  const profile = VEHICLE_PROFILES[vehicleType] || VEHICLE_PROFILES.car;

  const isBackendRoute = routeData?.source === 'fastapi_backend_router' || routeData?.source === 'websocket_dispatch_update';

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

  return (
    <div className="flex-1 flex flex-col lg:flex-row bg-[#FFF9F5] overflow-hidden pb-16 md:pb-0">
      {/* Map-First Main Canvas (IMAGE 1 Screen 3 Reference) */}
      <div className="relative w-full lg:flex-1 h-[44vh] min-h-[290px] lg:h-full">
        <MapView
          regionCenter={mapCenter}
          routeData={routeData}
          hospitals={hospitals}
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

        {/* Top-left Back & Trip Pill Overlay */}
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

        {/* Live Turn-by-Turn Banner when navigating */}
        {isNavigating && segments.length > 0 && (
          <div className="absolute bottom-4 left-3 right-3 sm:left-4 sm:right-auto sm:max-w-sm z-20 bg-white/95 backdrop-blur-md border-2 border-[#F28C45] rounded-2xl p-3.5 shadow-xl">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#E87532]">
                Guided Navigation Active
              </span>
              <span className="text-[11px] font-semibold text-[#737373]">
                Step {navStepIdx + 1} / {segments.length}
              </span>
            </div>
            <div className="text-sm font-bold text-[#202124] truncate">
              Follow {segments[navStepIdx]?.road_name || 'Safe Corridor'}
            </div>
            <div className="text-xs text-[#737373] mt-0.5">
              {segments[navStepIdx]?.distance_km} km • ~{segments[navStepIdx]?.transit_time_min} min
            </div>
          </div>
        )}
      </div>

      {/* Right / Bottom Route Summary Card */}
      <div className="w-full lg:w-[430px] xl:w-[460px] flex-1 lg:flex-initial lg:h-full overflow-y-auto bg-white border-t lg:border-t-0 lg:border-l border-[#F0E5DD] rounded-t-3xl lg:rounded-none shadow-2xl lg:shadow-none -mt-3 lg:mt-0 relative z-20 p-5 space-y-4">
        {/* Status & Source Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${riskBadge.bg} ${riskBadge.text} ${riskBadge.border}`}
              >
                {riskBadge.label === 'Safe' ? <CheckCircle2 className="w-3.5 h-3.5" /> : riskBadge.label === 'Route Blocked' ? <XCircle className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                <span>{riskBadge.label}</span>
              </span>

              <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#FFF9F5] border border-[#F0E5DD] text-[#737373]">
                {isBackendRoute ? 'Live Backend Router' : 'Embedded Edge Fallback'}
              </span>
            </div>
            <h1 className="font-display text-lg sm:text-xl font-extrabold text-[#202124] mt-2 leading-snug">
              Recommended Safe Route
            </h1>
            <p className="text-xs text-[#737373] mt-0.5">
              {profile.name} • {disasterType.replace('_', ' ')}
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenSOS}
            className="px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1 shrink-0 transition"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>SOS</span>
          </button>
        </div>

        {/* Key Stats Row */}
        {safe ? (
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD]">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-[#737373]">
                <Clock className="w-3.5 h-3.5 text-[#F28C45]" />
                <span>Est. Arrival</span>
              </div>
              <div className="text-lg font-extrabold text-[#202124] mt-1">
                {safe.estimated_transit_time_min} min
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD]">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-[#737373]">
                <Route className="w-3.5 h-3.5 text-[#F28C45]" />
                <span>Distance</span>
              </div>
              <div className="text-lg font-extrabold text-[#202124] mt-1">
                {safe.total_distance_km} km
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD]">
              <div className="flex items-center gap-1 text-[11px] font-semibold text-[#737373]">
                <Navigation className="w-3.5 h-3.5 text-[#F28C45]" />
                <span>Status</span>
              </div>
              <div className="text-sm font-extrabold text-[#202124] mt-1.5">
                {safe.is_fully_passable !== false ? 'Passable' : 'Blocked'}
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-2xl bg-[#FCE9DD]/50 border border-[#F0E5DD] text-xs text-[#202124]">
            Route metrics unavailable for this pair right now. Tap Recalculate Route to retry.
          </div>
        )}

        {/* Primary & Secondary Action Buttons */}
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => setIsNavigating(!isNavigating)}
            disabled={!safe}
            className="w-full py-3.5 rounded-2xl raksha-btn-primary font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {isNavigating ? <Square className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
            <span>{isNavigating ? 'Stop Navigation' : 'Start Navigation'}</span>
          </button>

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
              onClick={() => setShowAlternativeFocus(!showAlternativeFocus)}
              className={`py-2.5 px-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 transition ${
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
              <span>Recalculate</span>
            </button>
          </div>
        </div>

        {/* Alternative Route Info */}
        {alt && (
          <div
            className={`p-3.5 rounded-2xl border transition ${
              showAlternativeFocus
                ? 'bg-[#FCE9DD]/60 border-[#F28C45]'
                : 'bg-[#FFF9F5] border-[#F0E5DD]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#202124]">Alternative / Direct Shortest Path</div>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  alt.is_fully_passable ? 'bg-yellow-100 text-yellow-800' : 'bg-red-100 text-red-700'
                }`}
              >
                {alt.is_fully_passable ? 'Caution' : 'Higher Hazard'}
              </span>
            </div>
            <div className="text-xs text-[#737373] mt-1">
              {alt.total_distance_km} km • ~{alt.estimated_transit_time_min} min
              {alt.is_fully_passable === false ? ' • May cross flooded or blocked roads' : ''}
            </div>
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
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {segments.map((seg, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-xl bg-white border border-[#F0E5DD] flex items-center justify-between text-xs"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="font-semibold text-[#202124] truncate">
                        {idx + 1}. {seg.road_name || 'Corridor Road'}
                      </div>
                      <div className="text-[11px] text-[#737373]">
                        {seg.distance_km} km • {seg.transit_time_min} min
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        seg.is_passable !== false ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {seg.is_passable !== false ? 'Clear' : 'Blocked'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Road Closure & Corridor Alerts (Honest Status) */}
        <div className="p-3.5 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#202124] flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-[#E87532]" />
              Road Closure &amp; Hazard Alerts
            </span>
            <span className="text-[10px] font-semibold text-[#737373]">
              {routeAlerts?.data_sufficiency === 'sufficient' ? 'Live checked' : 'Advisory'}
            </span>
          </div>

          {activeAlerts.length === 0 && cityIncidents.length === 0 ? (
            <p className="text-xs text-[#737373]">
              No verified road closures reported along this route right now. Stay alert to changing weather.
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
                    {inc.severity} • {inc.verification_status || 'reported'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Nearby Verified Shelters & Hospitals */}
        <div className="space-y-2.5">
          <div className="text-xs font-bold text-[#202124] flex items-center justify-between">
            <span>Nearby Hospitals &amp; Shelters</span>
            <span className="text-[10px] font-normal text-[#737373]">Verified / Seed labelled</span>
          </div>

          <div className="grid grid-cols-1 gap-2">
            {shelters.slice(0, 2).map((s, idx) => (
              <div key={s.id || idx} className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-[#FCE9DD] text-[#E87532] flex items-center justify-center shrink-0">
                    <Home className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-[#202124] truncate">{s.name}</div>
                    <div className="text-[11px] text-[#737373]">
                      Shelter • {s.available_capacity ?? s.capacity ?? 'Open'} capacity
                    </div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold shrink-0">
                  OPEN
                </span>
              </div>
            ))}

            {(hospitals || []).slice(0, 2).map((h, idx) => (
              <div key={h.id || idx} className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-white border border-[#F0E5DD] text-[#E87532] flex items-center justify-center shrink-0">
                    <Building2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-[#202124] truncate">{h.name}</div>
                    <div className="text-[11px] text-[#737373]">
                      ICU: {h.beds_icu_avail ?? '—'} • Trauma: {h.beds_trauma_avail ?? '—'}
                    </div>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-[#FCE9DD] text-[#E87532] text-[10px] font-bold shrink-0">
                  {h.is_live_hmis ? 'LIVE HMIS' : 'SEED REF'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
