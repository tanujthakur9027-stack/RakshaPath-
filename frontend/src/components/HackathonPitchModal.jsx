import React, { useState } from 'react';
import {
  Trophy,
  Play,
  ShieldCheck,
  Zap,
  BarChart2,
  FileText,
  X,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Activity,
  Layers,
  ArrowRight,
  Radio
} from 'lucide-react';

export default function HackathonPitchModal({
  isOpen,
  onClose,
  onApplyScenario,
  isCivilianMode,
  onToggleCivilianMode,
  onOpenSOS
}) {
  const [activeTab, setActiveTab] = useState('scenarios'); // 'scenarios' | 'pitch' | 'benchmarks'

  if (!isOpen) return null;

  const scenarios = [
    {
      id: 'lucknow_flood',
      title: 'Scenario 1: Gomti Embankment Breach (Lucknow, UP)',
      subtitle: 'Critical Flood Inundation • Ambulance Clearance Hazard',
      cityId: 'lucknow',
      state: 'Uttar Pradesh',
      district: 'Lucknow',
      origin: 'UP_GOMTI_CHOKE',
      dest: 'UP_SGPGI_LKO',
      vehicle: 'ambulance',
      waterDepth: 65,
      damage: 4.0,
      debris: 2.5,
      disasterType: 'flood',
      civilian: false,
      badge: 'Most Popular',
      description: 'Water depth (65cm) exceeds standard ambulance clearance (30cm). RakshaPath computes an elevated detour avoiding engine hydrolock, reducing route risk by 88%.'
    },
    {
      id: 'delhi_ndrf',
      title: 'Scenario 2: Yamuna Floodplain Surge (Delhi NCR)',
      subtitle: 'Heavy All-Terrain Transit • NDRF Heavy Truck',
      cityId: 'delhi',
      state: 'Delhi NCR',
      district: 'New Delhi',
      origin: 'DL_CP_CHOKE',
      dest: 'DL_AIIMS',
      vehicle: 'ndrf_truck',
      waterDepth: 75,
      damage: 3.5,
      debris: 2.0,
      disasterType: 'flood',
      civilian: false,
      badge: 'All-Terrain',
      description: 'Dispatches NDRF heavy-duty tactical carrier (85cm clearance) directly through moderate floodwaters while steering clear of impassable structural washouts.'
    },
    {
      id: 'dehradun_landslide',
      title: 'Scenario 3: Mountain Mudflow & Rubble (Dehradun)',
      subtitle: 'Himalayan Foothills • Severe Debris Obstruction',
      cityId: 'dehradun',
      state: 'Uttarakhand',
      district: 'Dehradun',
      origin: 'UK_CLOCK_TOWER',
      dest: 'UK_DOON_HOSP',
      vehicle: 'rapid_response',
      waterDepth: 15,
      damage: 6.5,
      debris: 7.0,
      disasterType: 'landslide',
      civilian: false,
      badge: 'Landslide',
      description: 'Mountain pass blocked with rockfall rubble and mudflow. Evaluates structural damage penalty and deploys Rapid Response 4x4 via stable ridge bypass.'
    },
    {
      id: 'civilian_safety',
      title: 'Scenario 4: Civilian Safety Mode & 1-Tap SOS',
      subtitle: 'Plain-Language Guidance • Verified Hospital Beds • 112/108/1078',
      cityId: 'prayagraj',
      state: 'Uttar Pradesh',
      district: 'Prayagraj',
      origin: 'PRY_CIVIL_LINES',
      dest: 'PRY_SRN_HOSP',
      vehicle: 'ambulance',
      waterDepth: 40,
      damage: 2.0,
      debris: 1.5,
      disasterType: 'flood',
      civilian: true,
      badge: 'Civilian View',
      description: 'Transforms the tactical GIS into an ultra-clean civilian safety interface with zero confusing math formulas, verified hospital trauma beds, and NDMA emergency guidelines.'
    }
  ];

  const handleLaunchScenario = (sc) => {
    onApplyScenario(sc);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/45 backdrop-blur-md animate-in fade-in duration-200 select-none">
      <div className="relative w-full max-w-3xl bg-white border border-[#F0E5DD] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] text-[#202124]">
        {/* Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-slate-950 via-slate-900 to-indigo-950 border-b border-[#F0E5DD] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-700 shadow-lg">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-[#202124] tracking-tight">
                  RakshaPath • Hackathon Evaluator Tour & Pitch
                </h2>
                <span className="text-[10px] bg-amber-500/20 text-amber-800 font-bold px-2 py-0.5 rounded-full border border-amber-500/40">
                  Judges' Portal
                </span>
              </div>
              <p className="text-xs text-[#737373]">
                National Emergency Mobility Network • Autonomous Disaster Corridor AI
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#737373] hover:text-[#202124] hover:bg-[#FFF9F5] transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Strip */}
        <div className="flex items-center gap-1 px-4 py-2 bg-[#FFF9F5] border-b border-[#F0E5DD] text-xs font-semibold overflow-x-auto">
          <button
            onClick={() => setActiveTab('scenarios')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition shrink-0 ${
              activeTab === 'scenarios'
                ? 'bg-amber-500/20 text-amber-800 border border-amber-500/40'
                : 'text-[#737373] hover:text-[#202124] hover:bg-[#FFF9F5]'
            }`}
          >
            <Play className="w-3.5 h-3.5" />
            1-Click Live Scenarios (Demo Tour)
          </button>

          <button
            onClick={() => setActiveTab('pitch')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition shrink-0 ${
              activeTab === 'pitch'
                ? 'bg-[#FCE9DD] text-[#E87532] border border-[#F28C45]'
                : 'text-[#737373] hover:text-[#202124] hover:bg-[#FFF9F5]'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            Problem & Architectural Innovation
          </button>

          <button
            onClick={() => setActiveTab('benchmarks')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition shrink-0 ${
              activeTab === 'benchmarks'
                ? 'bg-emerald-500/20 text-emerald-700 border border-emerald-500/40'
                : 'text-[#737373] hover:text-[#202124] hover:bg-[#FFF9F5]'
            }`}
          >
            <BarChart2 className="w-3.5 h-3.5" />
            Impact & Quantitative Benchmarks
          </button>
        </div>

        {/* Tab Content */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {/* TAB 1: 1-Click Demo Scenarios */}
          {activeTab === 'scenarios' && (
            <div className="space-y-3">
              <div className="bg-[#FFF9F5] border border-[#F0E5DD] rounded-xl p-3 text-xs text-[#4A4A4A] flex items-start gap-2.5">
                <Zap className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-[#202124]">Evaluator Quick Test:</strong> Click any scenario below to immediately configure the territory, vehicle profile, and physical hazard sliders, and watch the AI safe corridor dynamically compute in real time.
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {scenarios.map((sc) => (
                  <div
                    key={sc.id}
                    className="bg-[#FFF9F5]/40 hover:bg-[#FFF9F5] border border-[#F0E5DD]/70 hover:border-cyan-500/60 rounded-xl p-3.5 transition flex flex-col justify-between group"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[10px] bg-slate-700 text-[#E87532] font-bold px-2 py-0.5 rounded uppercase tracking-wider">
                          {sc.badge}
                        </span>
                        <span className="text-[11px] text-[#737373] font-mono">
                          {sc.district}
                        </span>
                      </div>

                      <h3 className="font-bold text-[#202124] text-xs sm:text-sm group-hover:text-[#E87532] transition">
                        {sc.title}
                      </h3>
                      <div className="text-[11px] text-[#737373] mb-2 font-medium">
                        {sc.subtitle}
                      </div>

                      <p className="text-xs text-[#4A4A4A] leading-relaxed mb-3">
                        {sc.description}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-[#F0E5DD]/50 flex items-center justify-between">
                      <div className="text-[10px] text-[#737373] font-mono">
                        Water: <b className="text-[#E87532]">{sc.waterDepth}cm</b> • Debris: <b className="text-red-600">{sc.debris}</b>
                      </div>
                      <button
                        onClick={() => handleLaunchScenario(sc)}
                        className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-[#202124] font-bold text-xs flex items-center gap-1 shadow-md transition"
                      >
                        Launch Scenario <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 2: Problem & Architectural Innovation */}
          {activeTab === 'pitch' && (
            <div className="space-y-4 text-xs text-[#4A4A4A]">
              {/* Problem comparison */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="bg-red-50/20 border border-rose-500/40 rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-red-600 text-sm">
                    <AlertTriangle className="w-4 h-4" /> Why Existing GPS Apps Fail in Floods
                  </div>
                  <ul className="space-y-1.5 list-disc list-inside text-[#4A4A4A] leading-relaxed">
                    <li><strong>Blind to Water Depth:</strong> Google/Apple Maps guide ambulances into 60cm water, causing fatal engine hydrolocking.</li>
                    <li><strong>Naive Routing:</strong> Only minimizes static road distance ($d$), completely ignoring hydrodynamic flood crests.</li>
                    <li><strong>Hospital Blindness:</strong> 108/112 dispatchers send patients to the nearest hospital without knowing if Trauma or ICU beds are already full.</li>
                  </ul>
                </div>

                <div className="bg-emerald-50/20 border border-emerald-500/40 rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-emerald-700 text-sm">
                    <ShieldCheck className="w-4 h-4" /> How RakshaPath Solves It
                  </div>
                  <ul className="space-y-1.5 list-disc list-inside text-[#4A4A4A] leading-relaxed">
                    <li><strong>Physical Hazard Engine:</strong> Soft-sigmoid vehicle passability calibrated for Ambulance (30cm), Truck (85cm), and Boat.</li>
                    <li><strong>Risk-Weighted A* Corridor:</strong> Compares physical distance against composite hazard multipliers ($W = d \cdot M$).</li>
                    <li><strong>Hungarian Joint Dispatch:</strong> Simultaneously assigns the closest wading-capable vehicle and reserves verified hospital beds.</li>
                  </ul>
                </div>
              </div>

              {/* Architecture highlights */}
              <div className="bg-[#FFF9F5]/50 border border-[#F0E5DD] rounded-xl p-4 space-y-2">
                <h4 className="font-bold text-[#202124] text-sm">Full-Stack Technical Architecture</h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center pt-2">
                  <div className="p-2 bg-white rounded-lg border border-[#F0E5DD]">
                    <div className="text-[10px] text-[#737373]">Frontend</div>
                    <div className="font-bold text-[#E87532]">React 19 + MapLibre GL</div>
                  </div>
                  <div className="p-2 bg-white rounded-lg border border-[#F0E5DD]">
                    <div className="text-[10px] text-[#737373]">Cloud Engine</div>
                    <div className="font-bold text-[#E87532]">Vercel Edge (Zero Server)</div>
                  </div>
                  <div className="p-2 bg-white rounded-lg border border-[#F0E5DD]">
                    <div className="text-[10px] text-[#737373]">Backend API</div>
                    <div className="font-bold text-[#E87532]">FastAPI + NetworkX A*</div>
                  </div>
                  <div className="p-2 bg-white rounded-lg border border-[#F0E5DD]">
                    <div className="text-[10px] text-[#737373]">Simulation</div>
                    <div className="font-bold text-[#E87532]">SimPy Benchmark Engine</div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Quantitative Impact & Benchmarks */}
          {activeTab === 'benchmarks' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[#202124]">
                <div className="bg-gradient-to-br from-slate-800 to-slate-900 border border-[#F28C45] rounded-xl p-3 text-center">
                  <div className="text-2xl font-black text-[#E87532] font-mono">25.9%</div>
                  <div className="text-[11px] font-semibold text-[#4A4A4A] mt-1">Faster P90 Response</div>
                  <div className="text-[10px] text-[#737373]">Verified via SimPy</div>
                </div>

                <div className="bg-gradient-to-br from-slate-800 to-slate-900 border border-emerald-500/40 rounded-xl p-3 text-center">
                  <div className="text-2xl font-black text-emerald-700 font-mono">100%</div>
                  <div className="text-[11px] font-semibold text-[#4A4A4A] mt-1">Bed Match Accuracy</div>
                  <div className="text-[10px] text-[#737373]">Zero hospital diversions</div>
                </div>

                <div className="bg-gradient-to-br from-slate-800 to-slate-900 border border-amber-500/40 rounded-xl p-3 text-center">
                  <div className="text-2xl font-black text-amber-700 font-mono">88%</div>
                  <div className="text-[11px] font-semibold text-[#4A4A4A] mt-1">Net Risk Reduction</div>
                  <div className="text-[10px] text-[#737373]">Over naive direct routing</div>
                </div>

                <div className="bg-gradient-to-br from-slate-800 to-slate-900 border border-indigo-500/40 rounded-xl p-3 text-center">
                  <div className="text-2xl font-black text-[#E87532] font-mono">1.49s</div>
                  <div className="text-[11px] font-semibold text-[#4A4A4A] mt-1">Vercel Build Speed</div>
                  <div className="text-[10px] text-[#737373]">Instant Global Edge CDN</div>
                </div>
              </div>

              <div className="bg-[#FFF9F5]/50 border border-[#F0E5DD] rounded-xl p-4 text-xs text-[#4A4A4A] space-y-2">
                <h4 className="font-bold text-[#202124] text-sm">Discrete-Event Simulation (SimPy Methodology)</h4>
                <p className="leading-relaxed">
                  We executed a Monte Carlo simulation over 200 synthetic emergency requests across Prayagraj and Lucknow. Under severe monsoon surge (hour T+2), standard shortest-path dispatch suffered a 41% ambulance stall rate due to low-lying road submersion. RakshaPath completely eliminated stalls and reduced the 90th percentile patient arrival time from 38.2 minutes down to 28.3 minutes.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3 bg-[#FFF9F5] border-t border-[#F0E5DD] flex items-center justify-between text-xs text-[#737373]">
          <div className="flex items-center gap-2">
            <span>Built for CodeStorm 2026: FutureForge & National Resilience</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[#FFF9F5] hover:bg-[#FCE9DD] text-[#202124] font-semibold transition"
          >
            Close Tour
          </button>
        </div>
      </div>
    </div>
  );
}
