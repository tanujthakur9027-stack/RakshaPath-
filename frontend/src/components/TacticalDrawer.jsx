import React, { useState } from 'react';
import {
  Navigation,
  BarChart3,
  Truck,
  Send,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  Shield,
  Layers,
  ChevronDown,
  ChevronUp,
  Users
} from 'lucide-react';
import CollaborativeCommandPanel from './CollaborativeCommandPanel';
import { getDisplayEta, getRouteState } from '../api/reportUtils';

export default function TacticalDrawer({
  routeData,
  fleet = [],
  incidents = [],
  regionId = 'prayagraj',
  onRefreshIncidents = () => {},
  realtimeTick = 0,
  currentUser = null,
  onReportIncident,
  selectedState = 'Uttar Pradesh',
  selectedDistrict = 'Lucknow',
  mapCenter = [80.9462, 26.8467],
}) {
  const [activeTab, setActiveTab] = useState('command'); // 'command' | 'corridor' | 'comparison' | 'fleet' | 'incident'
  const [isExpanded, setIsExpanded] = useState(true);

  // Form State for Ground Incident Transmission (D5: start empty, require explicit input)
  const [incidentTitle, setIncidentTitle] = useState('');
  const [incidentType, setIncidentType] = useState('');
  const [severity, setSeverity] = useState('');
  const [waterDepth, setWaterDepth] = useState('');
  const [damageLevel, setDamageLevel] = useState('');
  const [debrisLevel, setDebrisLevel] = useState('');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);

  const canCreateIncident = Boolean(incidentTitle.trim() && incidentType && severity && description.trim());

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canCreateIncident) return;
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (!window.confirm(`Create incident "${incidentTitle.trim()}" in ${selectedDistrict}?`)) return;
    }
    setIsSubmitting(true);
    try {
      await onReportIncident({
        title: incidentTitle.trim(),
        state: selectedState,
        district: selectedDistrict,
        incident_type: incidentType,
        severity,
        lat: Array.isArray(mapCenter) ? mapCenter[1] : 26.8467,
        lon: Array.isArray(mapCenter) ? mapCenter[0] : 80.9462,
        water_depth_cm: waterDepth !== '' ? Number(waterDepth) : null,
        damage_level: damageLevel !== '' ? Number(damageLevel) : null,
        debris_level: debrisLevel !== '' ? Number(debrisLevel) : null,
        description: description.trim(),
        source: 'Dispatcher',
      });
      setSubmitSuccess(true);
      setIncidentTitle('');
      setDescription('');
      setWaterDepth('');
      setDamageLevel('');
      setDebrisLevel('');
      setTimeout(() => setSubmitSuccess(false), 4000);
    } finally {
      setIsSubmitting(false);
    }
  };

  const safeCorridor = routeData?.safe_corridor;
  const shortestNaive = routeData?.shortest_naive;
  const comparison = routeData?.comparison;
  const routeState = getRouteState(routeData, 'ambulance');
  const displayEta = getDisplayEta(routeData, 'ambulance');
  const altEta = shortestNaive ? getDisplayEta({ ...routeData, safe_corridor: shortestNaive }, 'ambulance') : null;

  return (
    <div className="bg-white border-t border-[#F0E5DD] flex flex-col text-[#202124] transition-all select-none">
      {/* Header bar with drawer toggle & tab strip */}
      <div className="flex items-center justify-between px-4 py-2 bg-[#FFF9F5] border-b border-[#F0E5DD]">
        <div className="flex items-center gap-1 overflow-x-auto">
          <button
            onClick={() => { setActiveTab('command'); setIsExpanded(true); }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              activeTab === 'command'
                ? 'bg-[#FCE9DD] text-[#E87532] border border-[#F6B17A]'
                : 'text-[#737373] hover:text-[#202124] hover:bg-[#FFF9F5]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Collaborative Command ({incidents.length})
          </button>

          <button
            onClick={() => { setActiveTab('corridor'); setIsExpanded(true); }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              activeTab === 'corridor'
                ? 'bg-[#FCE9DD] text-[#E87532] border border-[#F6B17A]'
                : 'text-[#737373] hover:text-[#202124] hover:bg-[#FFF9F5]'
            }`}
          >
            <Navigation className="w-3.5 h-3.5" />
            Turn-by-Turn Route
          </button>

          <button
            onClick={() => { setActiveTab('comparison'); setIsExpanded(true); }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              activeTab === 'comparison'
                ? 'bg-[#FCE9DD] text-[#E87532] border border-[#F6B17A]'
                : 'text-[#737373] hover:text-[#202124] hover:bg-[#FFF9F5]'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Comparative Safety Analytics
          </button>

          <button
            onClick={() => { setActiveTab('fleet'); setIsExpanded(true); }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              activeTab === 'fleet'
                ? 'bg-[#FCE9DD] text-[#E87532] border border-[#F6B17A]'
                : 'text-[#737373] hover:text-[#202124] hover:bg-[#FFF9F5]'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            Regional Fleet & ETAs ({fleet.length})
          </button>

          <button
            onClick={() => { setActiveTab('incident'); setIsExpanded(true); }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              activeTab === 'incident'
                ? 'bg-rose-500/20 text-red-600 border border-rose-500/30'
                : 'text-[#737373] hover:text-[#202124] hover:bg-[#FFF9F5]'
            }`}
          >
            <Send className="w-3.5 h-3.5 text-red-600" />
            Ground Incident Transmission
          </button>
        </div>

        <button
          onClick={() => setIsExpanded(!isExpanded)}
          className="p-1 hover:bg-[#FFF9F5] rounded text-[#737373] hover:text-[#202124]"
          title={isExpanded ? 'Collapse Tactical Drawer' : 'Expand Tactical Drawer'}
        >
          {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
        </button>
      </div>

      {/* Expanded Tab Content */}
      {isExpanded && (
        <div className="p-4 max-h-72 overflow-y-auto">
          {/* TAB 0: Collaborative Emergency Command Centre */}
          {activeTab === 'command' && (
            <CollaborativeCommandPanel
              regionId={regionId}
              incidents={incidents}
              onRefreshIncidents={onRefreshIncidents}
              realtimeTick={realtimeTick}
              currentUser={currentUser}
            />
          )}

          {/* TAB 1: Turn-by-Turn Safe Corridor */}
          {activeTab === 'corridor' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[#737373] pb-1">
                <span>
                  Route waypoints ({safeCorridor?.segments?.length || 0}{' '}
                  {(safeCorridor?.segments?.length || 0) === 1 ? 'segment' : 'segments'})
                </span>
                <span className="font-mono text-[#E87532]">
                  Total: {safeCorridor?.total_distance_km || 0} km {routeState.distanceKind} •{' '}
                  {displayEta != null ? `${displayEta} min` : 'ETA unavailable'}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                {safeCorridor?.segments?.map((seg, idx) => (
                  <div key={idx} className="bg-[#FFF9F5] border border-[#F0E5DD] rounded-lg p-2.5 text-xs space-y-1">
                    <div className="flex items-center justify-between font-bold text-[#202124]">
                      <span className="truncate">Leg {idx + 1}: {seg.road_name}</span>
                      <span className="text-[#E87532] shrink-0 font-mono">{seg.distance_km} km</span>
                    </div>
                    <div className="grid grid-cols-2 text-[11px] text-[#737373] gap-1 pt-1 border-t border-[#F0E5DD]/40">
                      <div>
                        Grade:{' '}
                        <span className="text-amber-800 font-semibold">
                          {routeData?.is_road_verified ? (seg.grade || 'Verified') : 'Unverified'}
                        </span>
                      </div>
                      <div>
                        Risk:{' '}
                        <span className="text-[#202124] font-mono">
                          {seg.risk_multiplier != null ? `x${seg.risk_multiplier}` : '—'}
                        </span>
                      </div>
                      <div>
                        Water:{' '}
                        <span className="text-[#202124] font-mono">
                          {seg.water_depth_cm != null ? `${seg.water_depth_cm} cm` : '—'}
                        </span>
                      </div>
                      <div>
                        Transit:{' '}
                        <span className="text-[#E87532] font-mono">
                          {displayEta != null && seg.transit_time_min != null ? `${seg.transit_time_min} min` : 'ETA unavailable'}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 2: Comparative Safety Analytics */}
          {activeTab === 'comparison' && (
            <div className="space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-[#737373]">
                {routeData?.is_road_verified
                  ? 'Algorithmic Comparison: Risk-Weighted Corridor vs. Baseline Path'
                  : 'Route Comparison: OSRM Road Geometry (Hazards Unverified)'}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Primary Corridor */}
                <div className="bg-emerald-50/30 border border-emerald-500/40 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-700 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />{' '}
                      {routeData?.is_road_verified ? 'RakshaPath Verified Corridor' : 'OSRM Road Route (Primary)'}
                    </span>
                    <span className="text-[10px] bg-amber-100 text-amber-900 font-bold px-2 py-0.5 rounded">
                      {routeData?.is_road_verified ? 'VERIFIED' : routeState.isOutOfCoverage ? 'REFERENCE' : 'UNVERIFIED'}
                    </span>
                  </div>
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between py-0.5 border-b border-emerald-900/40">
                      <span className="text-[#737373]">Total Corridor Distance:</span>
                      <span className="font-mono font-bold text-[#202124]">
                        {safeCorridor?.total_distance_km ?? '—'} km {routeState.distanceKind}
                      </span>
                    </div>
                    <div className="flex justify-between py-0.5 border-b border-emerald-900/40">
                      <span className="text-[#737373]">Average Composite Risk:</span>
                      <span className="font-mono font-bold text-emerald-700">
                        {safeCorridor?.average_risk_multiplier != null ? `x${safeCorridor.average_risk_multiplier}` : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between py-0.5 border-b border-emerald-900/40">
                      <span className="text-[#737373]">Estimated Transit Time:</span>
                      <span className="font-mono font-bold text-[#202124]">
                        {displayEta != null ? `${displayEta} min` : 'ETA unavailable'}
                      </span>
                    </div>
                    <div className="flex justify-between py-0.5">
                      <span className="text-[#737373]">Corridor Passability:</span>
                      <span className="font-bold text-amber-800">
                        {routeData?.is_road_verified ? 'Verified' : 'Unverified (hazards not checked)'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Alternative Path */}
                <div className="bg-red-50 border border-rose-500/40 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-red-700 flex items-center gap-1.5">
                      <XCircle className="w-4 h-4" />{' '}
                      {routeData?.source === 'osrm' ? 'OSRM Alternative' : 'Alternative Direct Route'}
                    </span>
                    <span className="text-[10px] bg-rose-500/20 text-red-700 font-bold px-2 py-0.5 rounded">
                      {shortestNaive ? 'ALTERNATIVE' : 'UNAVAILABLE'}
                    </span>
                  </div>
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between py-0.5 border-b border-rose-900/40">
                      <span className="text-[#737373]">Total Distance:</span>
                      <span className="font-mono font-bold text-[#202124]">
                        {shortestNaive?.total_distance_km != null ? `${shortestNaive.total_distance_km} km ${routeState.distanceKind}` : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between py-0.5 border-b border-rose-900/40">
                      <span className="text-[#737373]">Average Composite Risk:</span>
                      <span className="font-mono font-bold text-red-600">
                        {shortestNaive?.average_risk_multiplier != null ? `x${shortestNaive.average_risk_multiplier}` : '—'}
                      </span>
                    </div>
                    <div className="flex justify-between py-0.5 border-b border-rose-900/40">
                      <span className="text-[#737373]">Estimated Transit Time:</span>
                      <span className="font-mono font-bold text-red-700">
                        {altEta != null ? `${altEta} min` : 'ETA unavailable'}
                      </span>
                    </div>
                    <div className="flex justify-between py-0.5">
                      <span className="text-[#737373]">Corridor Passability:</span>
                      <span className="font-bold text-red-600">
                        {!shortestNaive ? 'No distinct alternative' : routeData?.is_road_verified ? 'Higher Hazard' : 'Unverified'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Regional Fleet & ETAs */}
          {activeTab === 'fleet' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[#737373]">
                <span>Staged Emergency Mobility Units in {selectedDistrict}, {selectedState}</span>
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold border border-amber-300">
                  DEMO / SEED FLEET (108 CAD demonstration)
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                {fleet.map((unit) => {
                  const unitDist = safeCorridor?.total_distance_km ?? null;
                  const unitEta = displayEta != null ? getDisplayEta(routeData, unit.class_id || unit.unit_type || 'ambulance') : null;
                  return (
                    <div key={unit.unit_id || unit.id} className="bg-[#FFF9F5] border border-[#F0E5DD] rounded-lg p-3 text-xs space-y-1.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-[#202124] truncate">{unit.display_name || unit.name}</span>
                        <span className="text-[10px] bg-amber-100 text-amber-900 font-semibold px-1.5 py-0.5 rounded">
                          {unit.crew_status || unit.status} • DEMO
                        </span>
                      </div>
                      <div className="text-[11px] text-[#737373]">
                        Type: <strong className="text-[#202124]">{unit.class_id || unit.unit_type}</strong> • Clearance: <strong className="text-[#E87532]">{unit.safe_wading_depth_m ? `${Math.round(unit.safe_wading_depth_m * 100)}cm` : `${unit.clearance_cm || 30}cm`}</strong>
                      </div>
                      <div className="text-[11px] text-[#737373] flex items-center justify-between">
                        <span>Dist: <b>{unitDist != null ? `${unitDist} km` : '—'}</b> • <b>{unitEta != null ? `${unitEta} min` : 'ETA unavailable'}</b></span>
                        <button
                          type="button"
                          onClick={() => setActiveTab('command')}
                          className="px-2 py-0.5 rounded bg-[#FCE9DD] text-[#9A3412] font-bold text-[10px] border border-[#F6B17A]"
                        >
                          Assign
                        </button>
                      </div>
                      <div className="text-[11px] text-[#737373] font-mono pt-1 border-t border-[#F0E5DD]/40 flex justify-between">
                        <span>Callsign: {unit.callsign || unit.unit_id || unit.id}</span>
                        <span className={unit.live_gps_available ? 'text-emerald-700' : 'text-[#737373]'}>
                          {unit.live_gps_available ? 'LIVE GPS' : 'STATION BASE'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 4: Ground Incident Transmission */}
          {activeTab === 'incident' && (
            <form onSubmit={handleSubmit} className="space-y-3 max-w-3xl">
              <div className="flex items-center justify-between text-xs text-[#737373]">
                <span>Dispatcher Incident Creation (Source: Dispatcher)</span>
                {submitSuccess && (
                  <span className="text-emerald-700 font-bold flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Incident created locally &amp; logged in audit!
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] text-[#737373] block mb-1">Incident Title</label>
                  <input
                    type="text"
                    value={incidentTitle}
                    onChange={(e) => setIncidentTitle(e.target.value)}
                    className="w-full bg-[#FFF9F5] border border-[#F0E5DD] rounded-lg px-2.5 py-1.5 text-xs text-[#202124] focus:outline-none focus:border-cyan-500"
                    required
                  />
                </div>

                <div>
                  <label className="text-[11px] text-[#737373] block mb-1">Hazard Category</label>
                  <select
                    value={incidentType}
                    onChange={(e) => setIncidentType(e.target.value)}
                    className="w-full bg-[#FFF9F5] border border-[#F0E5DD] rounded-lg px-2.5 py-1.5 text-xs text-[#202124] focus:outline-none focus:border-cyan-500"
                    required
                  >
                    <option value="">Select...</option>
                    <option value="flood">Flood Inundation</option>
                    <option value="earthquake">Earthquake Rubble</option>
                    <option value="cyclone">Cyclone / Fallen Grid</option>
                    <option value="landslide">Landslide / Mudflow</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] text-[#737373] block mb-1">Severity Priority *</label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value)}
                    className="w-full bg-[#FFF9F5] border border-[#F0E5DD] rounded-lg px-2.5 py-1.5 text-xs text-[#202124] focus:outline-none focus:border-cyan-500"
                    required
                  >
                    <option value="">Select...</option>
                    <option value="Low">Low - Monitored</option>
                    <option value="Medium">Medium - Elevated</option>
                    <option value="High">High - Impassable for Light Vehicles</option>
                    <option value="Critical">Critical - Complete Washout</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] text-[#737373] block mb-1">Water Depth: {waterDepth} cm</label>
                  <input
                    type="range"
                    min="0"
                    max="150"
                    step="5"
                    value={waterDepth}
                    onChange={(e) => setWaterDepth(Number(e.target.value))}
                    className="w-full accent-cyan-400 bg-slate-700 h-1.5 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#737373] block mb-1">Damage: {damageLevel} / 10</label>
                  <input
                    type="range"
                    min="0"
                    max="10"
                    step="0.5"
                    value={damageLevel}
                    onChange={(e) => setDamageLevel(Number(e.target.value))}
                    className="w-full accent-amber-400 bg-slate-700 h-1.5 rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-[#737373] block mb-1">Debris: {debrisLevel} / 10</label>
                  <input
                    type="range"
                    min="0"
                    max="10"
                    step="0.5"
                    value={debrisLevel}
                    onChange={(e) => setDebrisLevel(Number(e.target.value))}
                    className="w-full accent-rose-400 bg-slate-700 h-1.5 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] text-[#737373] block mb-1">Situation Description</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows="2"
                  className="w-full bg-[#FFF9F5] border border-[#F0E5DD] rounded-lg px-2.5 py-1.5 text-xs text-[#202124] focus:outline-none focus:border-cyan-500"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting || !canCreateIncident}
                title={!canCreateIncident ? 'Fill title, category, severity, and description first' : 'Create incident'}
                className="px-4 py-2 bg-[#E87532] hover:bg-[#C2410C] text-white font-bold text-xs rounded-lg shadow transition disabled:opacity-50"
              >
                {isSubmitting ? 'Creating incident...' : 'Create incident'}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
