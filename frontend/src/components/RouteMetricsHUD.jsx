import React, { useState } from 'react';
import {
  ShieldCheck,
  Clock,
  Navigation,
  AlertTriangle,
  CheckCircle2,
  ChevronUp,
  ChevronDown,
  Eye,
  EyeOff,
  Sliders,
  Play,
  FileText
} from 'lucide-react';
import MissionSimulationControl from './MissionSimulationControl';
import { deriveRouteStatus, getDisplayEta, getRouteState } from '../api/reportUtils';

export default function RouteMetricsHUD({
  routeData,
  vehicleProfile,
  onOpenReport,
  originName = 'Origin Checkpoint',
  destName = 'Destination Hospital',
  onVehiclePositionUpdate,
  operatingMode = 'hybrid',
}) {
  const [isVisible, setIsVisible] = useState(true);
  const [isSimActive, setIsSimActive] = useState(false);

  if (!routeData || !routeData.safe_corridor) return null;

  const { safe_corridor, shortest_naive, comparison } = routeData;
  const routeStatus = deriveRouteStatus(routeData);
  const routeState = getRouteState(routeData, vehicleProfile?.id || 'ambulance');
  const displayEta = getDisplayEta(routeData, vehicleProfile?.id || 'ambulance');
  const isOptimal = routeStatus.code === 'safe';
  const displayGrade = routeStatus.isBlocked
    ? 'ROUTE BLOCKED'
    : routeStatus.code === 'safe'
    ? 'GRADE A - OPTIMAL'
    : routeStatus.label.toUpperCase();

  return (
    <div className="absolute top-4 left-4 right-4 z-20 pointer-events-none flex flex-col items-center select-none gap-2">
      {/* 1. Collapsed Slider Handle (Visible when HUD is hidden) */}
      {!isVisible && (
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            onClick={() => setIsVisible(true)}
            className="flex items-center gap-2.5 px-4 py-2 bg-white/95 hover:bg-[#FFF9F5] text-[#202124] border border-[#F28C45] rounded-full shadow-2xl backdrop-blur-md transition-all transform hover:scale-105 active:scale-95 text-xs font-bold animate-in fade-in slide-in-from-top-3 duration-200 group"
            title="Click to view route metrics HUD again"
          >
            <Sliders className="w-3.5 h-3.5 text-[#E87532] group-hover:rotate-90 transition-transform" />
            <span>View Route Metrics</span>
            <span className={`text-[11px] font-mono px-2 py-0.5 rounded-full border font-semibold ${routeStatus.badgeClass}`}>
              {routeStatus.isBlocked
                ? 'Blocked'
                : `${safe_corridor.total_distance_km} km • ${displayEta != null ? `${displayEta} min` : 'ETA unavailable'} • x${safe_corridor.average_risk_multiplier}`}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-[#E87532] animate-pulse" />
          </button>

          <button
            onClick={() => { setIsVisible(true); setIsSimActive(true); }}
            className="flex items-center gap-1.5 px-3 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-full text-xs font-bold shadow-xl transition"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>Live Dispatch</span>
          </button>
        </div>
      )}

      {/* 2. Full Floating HUD Card (Visible when expanded) */}
      {isVisible && (
        <div className="w-full max-w-5xl bg-white/95 backdrop-blur-md border border-[#F0E5DD] rounded-2xl p-3.5 shadow-2xl pointer-events-auto text-[#202124] transition-all transform animate-in fade-in slide-in-from-top-4 duration-300 relative group space-y-3">
          {/* Top-Right Dismiss Button */}
          <button
            onClick={() => setIsVisible(false)}
            className="absolute top-2.5 right-2.5 p-1.5 rounded-lg text-[#737373] hover:text-[#202124] hover:bg-[#FFF9F5] transition"
            title="Slide up / Remove metrics banner to view full map"
          >
            <ChevronUp className="w-4 h-4 text-[#4A4A4A]" />
          </button>

          {/* 4 Core Metric Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pr-6 sm:pr-0">
            {/* 1. Safe Distance */}
            <div className="bg-[#FFF9F5] border border-[#F0E5DD] rounded-xl p-2.5 flex items-center gap-3">
              <div className="p-2 rounded-lg bg-emerald-500/20 text-emerald-700 shrink-0">
                <Navigation className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
                  Route Distance
                </div>
                <div className="text-lg font-bold text-[#202124] flex items-baseline gap-1.5">
                  {safe_corridor.total_distance_km}{' '}
                  <span className="text-xs text-[#737373] font-normal">km</span>
                </div>
                {comparison?.distance_diff_km > 0 && (
                  <div className="text-[10px] text-emerald-700 font-medium truncate">
                    +{comparison.distance_diff_km} km safety detour
                  </div>
                )}
              </div>
            </div>

            {/* 2. Transit Time */}
            <div className="bg-[#FFF9F5] border border-[#F0E5DD] rounded-xl p-2.5 flex items-center gap-3">
              <div className="p-2 rounded-lg bg-[#FCE9DD] text-[#E87532] shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
                  Est. Transit Time
                </div>
                <div className="text-lg font-bold text-[#202124] flex items-baseline gap-1.5">
                  {displayEta != null ? `${displayEta} min` : 'ETA unavailable'}
                </div>
                <div className="text-[10px] text-[#737373] font-medium truncate">
                  dry speed {vehicleProfile?.base_speed_kmh || 40} km/h
                </div>
              </div>
            </div>

            {/* 3. Risk Multiplier */}
            <div className="bg-[#FFF9F5] border border-[#F0E5DD] rounded-xl p-2.5 flex items-center gap-3">
              <div
                className={`p-2 rounded-lg shrink-0 ${
                  safe_corridor.average_risk_multiplier <= 1.5
                    ? 'bg-emerald-500/20 text-emerald-700'
                    : 'bg-amber-500/20 text-amber-700'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
                  Risk Multiplier
                </div>
                <div className="text-lg font-bold text-[#202124] flex items-baseline gap-1.5">
                  x{safe_corridor.average_risk_multiplier}
                  <span
                    className={`text-[11px] px-1.5 py-0.5 rounded font-semibold ${
                      safe_corridor.average_risk_multiplier <= 1.3
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-yellow-50 text-amber-700'
                    }`}
                  >
                    {safe_corridor.average_risk_multiplier <= 1.3 ? 'Low Risk' : 'Caution'}
                  </span>
                </div>
                {shortest_naive && (
                  <div className="text-[10px] text-red-700 font-medium truncate">
                    vs x{shortest_naive.average_risk_multiplier ?? '1.0'} naive direct
                  </div>
                )}
              </div>
            </div>

            {/* 4. Safety Grade */}
            <div className="bg-[#FFF9F5] border border-[#F0E5DD] rounded-xl p-2.5 flex items-center gap-3">
              <div
                className={`p-2 rounded-lg shrink-0 ${
                  isOptimal
                    ? 'bg-emerald-500/20 text-emerald-700'
                    : 'bg-amber-500/20 text-amber-700'
                }`}
              >
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#737373]">
                  Safety Grade
                </div>
                <div
                  title={displayGrade}
                  className={`text-xs font-bold break-words leading-tight ${
                    isOptimal ? 'text-emerald-700' : 'text-amber-800'
                  }`}
                >
                  {displayGrade}
                </div>
                <div className="text-[10px] text-[#737373] font-medium break-words">
                  {routeStatus.isEstimated
                    ? 'Hazards Unverified (Estimated)'
                    : safe_corridor.is_fully_passable
                    ? 'Verified Passable'
                    : 'Caution Advised'}
                </div>
              </div>
            </div>
          </div>

          {/* Sub-bar with Actions, Mission Dispatch Button, and Slide-to-hide */}
          <div className="pt-2 border-t border-[#F0E5DD] flex flex-wrap items-center justify-between text-xs text-[#4A4A4A] gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="truncate">
                <strong className="text-[#202124]">
                  {routeData?.is_road_verified ? 'Flood-Adjusted Graph:' : 'Estimated Corridor:'}
                </strong>{' '}
                {comparison?.hazards_avoided_count > 0
                  ? `Bypassed ${comparison.hazards_avoided_count} submerged road ${
                      comparison.hazards_avoided_count === 1 ? 'segment' : 'segments'
                    }.`
                  : 'No verified segment closures avoided.'}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {comparison?.risk_reduction_pct > 0 && (
                <span className="bg-emerald-500/20 border border-emerald-500/40 text-emerald-700 text-[11px] font-bold px-2 py-0.5 rounded-full hidden sm:inline-block">
                  {comparison.risk_reduction_pct}% Net Risk Reduction
                </span>
              )}

              {/* Simulated Mission Dispatch Trigger Button (hidden in LIVE mode) */}
              {operatingMode !== 'live' && (
                <button
                  onClick={() => setIsSimActive(!isSimActive)}
                  disabled={!routeStatus.allowNavigation || originName === destName}
                  title={
                    originName === destName
                      ? 'Origin and destination cannot be identical'
                      : !routeStatus.allowNavigation
                      ? 'Dispatch simulation disabled for invalid or out-of-coverage route'
                      : 'Toggle simulated dispatch preview'
                  }
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition shadow disabled:opacity-45 ${
                    isSimActive
                      ? 'bg-amber-600 hover:bg-amber-500 text-white'
                      : 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white'
                  }`}
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>{isSimActive ? 'Hide Sim Dispatch' : 'Sim Dispatch'}</span>
                </button>
              )}

              {/* Official Mission Brief Button */}
              <button
                onClick={onOpenReport}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFF9F5] hover:bg-[#FCE9DD] text-[#4A4A4A] hover:text-[#202124] border border-[#F0E5DD] text-[11px] font-semibold transition"
                title="View Official Mission Manifest"
              >
                <FileText className="w-3.5 h-3.5 text-[#E87532]" />
                <span className="hidden sm:inline">Mission Brief</span>
              </button>

              {/* Slider / Collapse Action Button */}
              <button
                onClick={() => setIsVisible(false)}
                className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#FFF9F5] hover:bg-[#FCE9DD] text-[#737373] hover:text-[#202124] border border-[#F0E5DD] text-[11px] font-semibold transition"
                title="Slide up to view full map"
              >
                <ChevronUp className="w-3.5 h-3.5 text-[#4A4A4A]" />
                <span className="hidden sm:inline">Slide Up</span>
              </button>
            </div>
          </div>

          {/* Embedded Simulated Mission Tray (hidden in LIVE mode) */}
          {isSimActive && operatingMode !== 'live' && (
            <div className="pt-2 border-t border-[#F0E5DD] animate-in fade-in duration-200">
              <MissionSimulationControl
                routeData={routeData}
                vehicleProfile={vehicleProfile}
                originName={originName}
                destName={destName}
                operatingMode={operatingMode}
                onVehiclePositionUpdate={onVehiclePositionUpdate}
                onOpenReport={onOpenReport}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
