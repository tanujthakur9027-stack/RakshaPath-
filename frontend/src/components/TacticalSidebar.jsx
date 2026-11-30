import React from 'react';
import {
  Truck,
  Shield,
  LifeBuoy,
  Gauge,
  Sliders,
  AlertOctagon,
  ChevronRight,
  Flame,
  CheckCircle2,
  XCircle,
  HelpCircle,
  PhoneCall
} from 'lucide-react';
import { VEHICLE_PROFILES } from '../api/embeddedEngine';

export default function TacticalSidebar({
  statesList = [],
  selectedState = 'Uttar Pradesh',
  onSelectState,
  selectedDistrict = 'Lucknow',
  districtsList = [],
  onSelectDistrict,
  nodes = [],
  originNode,
  onSelectOrigin,
  destNode,
  onSelectDest,
  vehicleType = 'ambulance',
  onSelectVehicle,
  waterDepth = 45,
  onChangeWaterDepth,
  damageLevel = 2.5,
  onChangeDamageLevel,
  debrisLevel = 1.5,
  onChangeDebrisLevel,
  vehicleEval,
  onOpenSOS,
  onOpenAuth,
  currentRole = 'NDRF Tactical Lead'
}) {
  const currentProfile = VEHICLE_PROFILES[vehicleType] || VEHICLE_PROFILES.ambulance;

  return (
    <div className="w-80 md:w-96 bg-white border-r border-[#F0E5DD] flex flex-col h-full text-[#202124] overflow-y-auto select-none">
      {/* 1. Header & Badge identification */}
      <div className="p-4 border-b border-[#F0E5DD] bg-[#FFF9F5]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-[#E87532]" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#202124]">
              Tactical Command Dock
            </h2>
          </div>
          <button
            onClick={onOpenAuth}
            className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#FFF9F5] hover:bg-[#FCE9DD] text-[#E87532] border border-[#F0E5DD] transition"
            title="Switch Personnel ID / Evaluator Mode"
          >
            {currentRole}
          </button>
        </div>
        <p className="text-xs text-[#737373] mt-1">
          Dynamic Risk-Weighted Routing & Ground Hazard Engine
        </p>
      </div>

      <div className="p-4 space-y-5 flex-1">
        {/* 2. State & District Location Controls */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs font-semibold text-[#4A4A4A]">
            <span className="flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-[#E87532]" />
              Operational Territory
            </span>
            <span className="text-[11px] text-[#737373]">Multi-State Network</span>
          </div>

          <div className="space-y-2">
            <div>
              <label className="text-[11px] text-[#737373] font-medium block mb-1">State / UT</label>
              <select
                value={selectedState}
                onChange={(e) => onSelectState(e.target.value)}
                className="w-full bg-[#FFF9F5] border border-[#F0E5DD] rounded-lg px-2.5 py-1.5 text-xs text-[#202124] focus:outline-none focus:border-cyan-500 font-medium"
              >
                {statesList.map(s => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] text-[#737373] font-medium block mb-1">District / City Zone</label>
              <select
                value={selectedDistrict}
                onChange={(e) => onSelectDistrict(e.target.value)}
                className="w-full bg-[#FFF9F5] border border-[#F0E5DD] rounded-lg px-2.5 py-1.5 text-xs text-[#202124] focus:outline-none focus:border-cyan-500 font-medium"
              >
                {districtsList.map(d => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* 3. Origin & Destination Checkpoints */}
        <div className="space-y-3 pt-3 border-t border-[#F0E5DD]">
          <div className="text-xs font-semibold text-[#4A4A4A]">
            Corridor Endpoints
          </div>

          <div className="space-y-2">
            <div>
              <label className="text-[11px] text-[#737373] font-medium block mb-1">Origin Checkpoint / Incident</label>
              <select
                value={originNode}
                onChange={(e) => onSelectOrigin(e.target.value)}
                className="w-full bg-[#FFF9F5] border border-[#F0E5DD] rounded-lg px-2.5 py-1.5 text-xs text-[#202124] focus:outline-none focus:border-cyan-500 font-medium"
              >
                {nodes.map(n => (
                  <option key={n.id} value={n.id}>{n.name} ({n.category})</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] text-[#737373] font-medium block mb-1">Destination Hospital / Shelter</label>
              <select
                value={destNode}
                onChange={(e) => onSelectDest(e.target.value)}
                className="w-full bg-[#FFF9F5] border border-[#F0E5DD] rounded-lg px-2.5 py-1.5 text-xs text-[#202124] focus:outline-none focus:border-cyan-500 font-medium"
              >
                {nodes.map(n => (
                  <option key={n.id} value={n.id}>{n.name} ({n.category})</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* 4. Mobility Asset Profile Selector */}
        <div className="space-y-3 pt-3 border-t border-[#F0E5DD]">
          <div className="flex items-center justify-between text-xs font-semibold text-[#4A4A4A]">
            <span className="flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5 text-[#E87532]" />
              Mobility Asset Profile
            </span>
          </div>

          <div className="space-y-1.5">
            {Object.entries(VEHICLE_PROFILES).map(([key, prof]) => {
              const isSelected = vehicleType === key;
              return (
                <button
                  key={key}
                  onClick={() => onSelectVehicle(key)}
                  className={`w-full text-left p-2 rounded-lg border transition flex items-center justify-between ${
                    isSelected
                      ? 'bg-[#FCE9DD] border-cyan-500/70 text-[#202124]'
                      : 'bg-[#FFF9F5]/40 border-[#F0E5DD] hover:border-[#F0E5DD] text-[#4A4A4A]'
                  }`}
                >
                  <div className="min-w-0 pr-2">
                    <div className="text-xs font-bold leading-tight truncate">{prof.name}</div>
                    <div className="text-[10px] text-[#737373]">
                      Clearance: {prof.max_water_clearance_cm}cm • Speed: {prof.base_speed_kmh}km/h
                    </div>
                  </div>
                  {isSelected && <ChevronRight className="w-4 h-4 text-[#E87532] shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* 5. Physical Hazard Calibration Sliders */}
        <div className="space-y-3 pt-3 border-t border-[#F0E5DD]">
          <div className="flex items-center justify-between text-xs font-semibold text-[#4A4A4A]">
            <span className="flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-amber-700" />
              What-if (simulation only)
            </span>
            <span className="text-[10px] text-amber-700 font-mono">Dynamic Sliders</span>
          </div>

          {/* Water Depth Slider */}
          <div className="space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-[#737373] text-[11px]">Water Inundation Depth</span>
              <span className="font-mono font-bold text-[#E87532] text-xs">{waterDepth} cm</span>
            </div>
            <input
              type="range"
              min="0"
              max="150"
              step="5"
              value={waterDepth}
              onChange={(e) => onChangeWaterDepth(Number(e.target.value))}
              className="w-full accent-cyan-400 bg-slate-700 h-1.5 rounded-lg cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-[#737373]">
              <span>Dry (0cm)</span>
              <span>Submerged (150cm)</span>
            </div>
          </div>

          {/* Road Damage Slider */}
          <div className="space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-[#737373] text-[11px]">Structural Damage (0-10)</span>
              <span className="font-mono font-bold text-amber-700 text-xs">{damageLevel.toFixed(1)}</span>
            </div>
            <input
              type="range"
              min="0"
              max="10"
              step="0.5"
              value={damageLevel}
              onChange={(e) => onChangeDamageLevel(Number(e.target.value))}
              className="w-full accent-amber-400 bg-slate-700 h-1.5 rounded-lg cursor-pointer"
            />
          </div>

          {/* Debris Obstruction Slider */}
          <div className="space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-[#737373] text-[11px]">Debris / Rubble (0-10)</span>
              <span className="font-mono font-bold text-red-600 text-xs">{debrisLevel.toFixed(1)}</span>
            </div>
            <input
              type="range"
              min="0"
              max="10"
              step="0.5"
              value={debrisLevel}
              onChange={(e) => onChangeDebrisLevel(Number(e.target.value))}
              className="w-full accent-rose-400 bg-slate-700 h-1.5 rounded-lg cursor-pointer"
            />
          </div>
        </div>

        {/* 6. Active Vehicle Physics Indicator */}
        <div className="pt-3 border-t border-[#F0E5DD]">
          <div className="bg-[#FFF9F5] border border-[#F0E5DD] rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#737373]">Vehicle Passability</span>
              {vehicleEval?.is_passable ? (
                <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200/80">
                  <CheckCircle2 className="w-3.5 h-3.5" /> PASSABLE
                </span>
              ) : (
                <span className="flex items-center gap-1 text-[11px] font-bold text-red-600 bg-red-50/80 px-2 py-0.5 rounded border border-red-200/80">
                  <XCircle className="w-3.5 h-3.5" /> IMPASSABLE
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-[#F0E5DD]/60 font-mono">
              <div>
                <span className="text-[10px] text-[#737373] block">Speed Cap</span>
                <span className="font-bold text-[#202124]">
                  {vehicleEval?.is_passable ? `${vehicleEval?.effective_speed_kmh || 40} km/h` : 'Blocked'}
                </span>
              </div>
              <div title="Formula: water_mult × damage_mult × debris_mult (what-if simulation only)">
                <span className="text-[10px] text-[#737373] block">Hazard Penalty</span>
                <span className="font-bold text-[#E87532]">x{vehicleEval?.risk_multiplier || 1.0}</span>
              </div>
            </div>
          </div>
        </div>

        {/* 7. Emergency Broadcast / SOS Action */}
        <div className="pt-2">
          <button
            onClick={onOpenSOS}
            className="w-full py-2.5 px-3 bg-gradient-to-r from-rose-600 to-red-700 hover:from-rose-500 hover:to-red-600 active:scale-[0.99] text-white font-bold text-xs rounded-xl shadow-lg shadow-rose-900/30 flex items-center justify-center gap-2 transition"
          >
            <PhoneCall className="w-4 h-4" />
            Citizen Emergency SOS & Hotlines
          </button>
        </div>
      </div>
    </div>
  );
}
