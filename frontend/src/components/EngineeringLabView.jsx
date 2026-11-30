import React, { useState, useEffect } from 'react';
import {
  Activity,
  Zap,
  Clock,
  Building2,
  ShieldCheck,
  Cpu,
  Layers,
  DollarSign,
  Download,
  ExternalLink,
  ChevronRight,
  TrendingDown,
  Waves,
  FileText,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../api/client';

export default function EngineeringLabView({ onSwitchToOfficer }) {
  const [activeTab, setActiveTab] = useState('simpy'); // 'simpy' | 'wading' | 'bom' | 'iot'
  const [simData, setSimData] = useState(null);
  const [loadingSim, setLoadingSim] = useState(true);

  useEffect(() => {
    let active = true;
    api.getSimulationResults().then((res) => {
      if (active) {
        setSimData(res);
        setLoadingSim(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const metrics = simData?.metrics || null;
  const baseline = metrics?.baseline || null;
  const raksha = metrics?.raksh_path || null;
  const improvement = metrics?.improvement || null;
  const simpyIncidents = simData?.sample_incidents_preview || [];

  const bomList = [
    { item: 'ESP32-S3 Dual-Core Xtensa Microcontroller + Custom PCB', role: 'Edge logging, Kalman filter, sensor power-gating, IN865 stack', qty: 1, inr: '₹ 650', usd: '$ 7.80', vendor: 'Mouser / Robu.in' },
    { item: 'JSN-SR04T Waterproof Ultrasonic Transducer', role: 'Water surface distance (20–600 cm, ±1 cm datasheet accuracy)', qty: 1, inr: '₹ 480', usd: '$ 5.75', vendor: 'Amazon India / Robu.in' },
    { item: 'SX1262 LoRaWAN IN865 (865–867 MHz) Transceiver Module', role: 'India-band telemetry (IN865 fair-use duty cycle <=1%)', qty: 1, inr: '₹ 750', usd: '$ 9.00', vendor: 'Waveshare / Semtech' },
    { item: '10W Monocrystalline Solar Panel + CN3791 LiFePO4 MPPT', role: '3.65V float divider for LiFePO4 solar MPPT charging', qty: 1, inr: '₹ 850', usd: '$ 10.20', vendor: 'Local Solar Suppliers' },
    { item: '6000mAh LiFePO4 Battery Pack + IP67 Weatherproof Box', role: '16–30 day zero-sunlight autonomy (duty-cycle dependent)', qty: 1, inr: '₹ 950', usd: '$ 11.40', vendor: 'Local Enclosure Mfrs' },
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-[#FFF9F5] text-[#202124] font-sans p-4 sm:p-8">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Header */}
        <div className="border-b border-[#F0E5DD] pb-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-pulse" />
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#E87532]">
                Evaluation &amp; Research Dossier
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-[#202124]">
              RakshaPath Simulation, Calculations &amp; BOM Benchmarks
            </h1>
            <p className="text-xs sm:text-sm text-[#737373] mt-1 max-w-2xl">
              Deterministic validation of Risk-Weighted A*, SimPy discrete-event simulations (verified via backend <code className="font-mono">/simulation/results</code>), and sub-₹3,700 IoT hardware.
            </p>
          </div>

          <button
            onClick={onSwitchToOfficer}
            className="px-4 py-2.5 rounded-xl bg-[#F28C45] hover:bg-[#E87532] text-white font-bold text-xs flex items-center gap-2 shadow-lg transition"
          >
            <span>Launch Live Officer Map</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex flex-wrap gap-2 border-b border-[#F0E5DD] pb-2">
          <button
            onClick={() => setActiveTab('simpy')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
              activeTab === 'simpy'
                ? 'bg-[#FCE9DD] text-[#E87532] border border-[#F6B17A]'
                : 'text-[#737373] hover:text-[#202124]'
            }`}
          >
            <Activity className="w-4 h-4" />
            <span>SimPy Verified Benchmark</span>
          </button>

          <button
            onClick={() => setActiveTab('wading')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
              activeTab === 'wading'
                ? 'bg-[#FCE9DD] text-[#E87532] border border-[#F6B17A]'
                : 'text-[#737373] hover:text-[#202124]'
            }`}
          >
            <Waves className="w-4 h-4" />
            <span>Vehicle Wading Physics</span>
          </button>

          <button
            onClick={() => setActiveTab('bom')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
              activeTab === 'bom'
                ? 'bg-[#FCE9DD] text-[#E87532] border border-[#F6B17A]'
                : 'text-[#737373] hover:text-[#202124]'
            }`}
          >
            <DollarSign className="w-4 h-4" />
            <span>Itemized BOM &amp; Cost Realism</span>
          </button>

          <button
            onClick={() => setActiveTab('iot')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
              activeTab === 'iot'
                ? 'bg-[#FCE9DD] text-[#E87532] border border-[#F6B17A]'
                : 'text-[#737373] hover:text-[#202124]'
            }`}
          >
            <Cpu className="w-4 h-4" />
            <span>IoT Station Schematics</span>
          </button>
        </div>

        {/* Tab 1: SimPy Discrete-Event Simulation */}
        {activeTab === 'simpy' && (
          <div className="space-y-6">
            <div className="p-3.5 rounded-2xl bg-[#FCE9DD]/70 border border-[#F6B17A] text-xs text-[#202124] flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[#9A3412]">
                SIMULATED BENCHMARK DATA — Source: backend/data/simulation_results.json ({simData?.scenario_id || 'heavy_monsoon'}, {simData?.total_incidents ?? '—'} incidents)
              </span>
              {simData?.timestamp && (
                <span className="font-mono text-[11px] text-[#737373]">Run: {simData.timestamp}</span>
              )}
            </div>

            {loadingSim ? (
              <div className="p-6 rounded-2xl bg-white border border-[#F0E5DD] text-xs text-[#737373]">
                Loading verified SimPy benchmark results from backend...
              </div>
            ) : !metrics ? (
              <div className="p-6 rounded-2xl bg-yellow-50 border border-yellow-300 text-xs text-yellow-950 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-yellow-700" />
                <span>Backend offline — verified SimPy benchmark results unavailable. Start the FastAPI server to inspect live benchmark metrics.</span>
              </div>
            ) : (
              <>
                {/* KPI Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-5 rounded-2xl bg-white border border-[#F0E5DD] space-y-3">
                    <div className="flex items-center justify-between text-xs text-[#737373]">
                      <span className="font-bold text-[#202124] flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-[#E87532]" />
                        P90 Tail Response Time
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FCE9DD] text-[#E87532] border border-[#F6B17A]">
                        {improvement.p90_response_time_reduction_pct > 0
                          ? `-${improvement.p90_response_time_reduction_pct}% Faster`
                          : `${improvement.p90_response_time_reduction_pct}%`}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between">
                      <div>
                        <span className="text-3xl font-black font-mono text-[#202124]">{raksha.p90_response_time_minutes}</span>
                        <span className="text-xs text-[#737373] font-mono ml-1">min</span>
                        <span className="block text-[11px] text-[#E87532] font-semibold">RakshaPath (Mean: {raksha.mean_response_time_minutes}m)</span>
                      </div>
                      <div className="text-right">
                        <span className="text-xl font-bold font-mono text-[#737373] line-through">{baseline.p90_response_time_minutes}</span>
                        <span className="text-xs text-[#737373] font-mono ml-1">min</span>
                        <span className="block text-[11px] text-[#737373]">Baseline (Mean: {baseline.mean_response_time_minutes}m)</span>
                      </div>
                    </div>
                  </div>

                  <div className="p-5 rounded-2xl bg-white border border-[#F0E5DD] space-y-3">
                    <div className="flex items-center justify-between text-xs text-[#737373]">
                      <span className="font-bold text-[#202124] flex items-center gap-1.5">
                        <Building2 className="w-4 h-4 text-emerald-700" />
                        Hospital Diversions
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {improvement.diversions_prevented} Prevented
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between">
                      <div>
                        <span className="text-3xl font-black font-mono text-emerald-700">{raksha.hospital_capacity_mismatches}</span>
                        <span className="text-xs text-[#737373] font-mono ml-1">mismatches</span>
                        <span className="block text-[11px] text-emerald-700 font-semibold">Capacity-Aware Assignment ({raksha.capacity_mismatch_pct}%)</span>
                      </div>
                      <div className="text-right">
                        <span className="text-xl font-bold font-mono text-red-600">{baseline.capacity_mismatch_pct}%</span>
                        <span className="block text-[11px] text-[#737373]">{baseline.hospital_capacity_mismatches} Baseline Mismatches</span>
                      </div>
                    </div>
                  </div>

                  <div className="p-5 rounded-2xl bg-white border border-[#F0E5DD] space-y-3">
                    <div className="flex items-center justify-between text-xs text-[#737373]">
                      <span className="font-bold text-[#202124] flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-[#E87532]" />
                        Blocked / Completed Incidents
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FFF9F5] text-[#202124] border border-[#F0E5DD]">
                        {raksha.completed_incidents}/{simData.total_incidents} Completed
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between">
                      <div>
                        <span className="text-3xl font-black font-mono text-[#202124]">{raksha.blocked_routes_pct}%</span>
                        <span className="block text-[11px] text-emerald-700 font-semibold">RakshaPath Blocked ({raksha.blocked_routes_count})</span>
                      </div>
                      <div className="text-right">
                        <span className="text-xl font-bold font-mono text-[#737373]">{baseline.blocked_routes_pct}%</span>
                        <span className="block text-[11px] text-[#737373]">Baseline Blocked ({baseline.blocked_routes_count})</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Performance Formulas */}
                <div className="bg-white border border-[#F0E5DD] rounded-2xl p-5 space-y-2 text-xs">
                  <h3 className="font-bold text-[#202124]">Performance &amp; Routing Formulas</h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 font-mono text-[11px] text-[#4A4A4A]">
                    <div className="p-3 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD]">
                      <div className="font-bold text-[#E87532] mb-1">P90 Reduction %</div>
                      <div>((Baseline_P90 - RakshaPath_P90) / Baseline_P90) × 100</div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD]">
                      <div className="font-bold text-[#E87532] mb-1">Risk-Weighted Edge Cost</div>
                      <div>Duration_sec + (-ln(pass_prob) × severity_lambda)</div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD]">
                      <div className="font-bold text-[#E87532] mb-1">Sigmoid Wading Passability</div>
                      <div>1 / (1 + exp(k × (depth_m - safe_wading_depth_m)))</div>
                    </div>
                  </div>
                </div>

                {/* SimPy Call Stream Sample Table */}
                <div className="bg-white border border-[#F0E5DD] rounded-2xl overflow-hidden shadow-xl space-y-2">
                  <div className="p-4 bg-[#FFF9F5] border-b border-[#F0E5DD] flex items-center justify-between text-xs">
                    <span className="font-bold text-[#202124] uppercase tracking-wider">
                      Simulated Incident Stream Sample ({simData.scenario_id})
                    </span>
                    <span className="text-[#E87532] font-mono font-bold">{simData.total_incidents} Simulated Incidents</span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#FFF9F5] text-[#737373] font-mono text-[11px] uppercase border-b border-[#F0E5DD]">
                        <tr>
                          <th className="p-3">Incident ID</th>
                          <th className="p-3">Arrival T+</th>
                          <th className="p-3">Location</th>
                          <th className="p-3">Zone Type</th>
                          <th className="p-3">Specialty</th>
                          <th className="p-3">Severity</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0E5DD] font-mono text-[11px]">
                        {simpyIncidents.map((s) => (
                          <tr key={s.id} className="hover:bg-[#FFF9F5]/40">
                            <td className="p-3 font-bold text-[#E87532]">{s.id}</td>
                            <td className="p-3 text-[#4A4A4A]">{s.arrival_time_min} min</td>
                            <td className="p-3 text-[#202124] font-sans">{s.location_name}</td>
                            <td className="p-3">
                              <span className="px-2 py-0.5 rounded text-[10px] bg-amber-50 text-amber-800 border border-amber-200 uppercase">
                                {s.zone_type}
                              </span>
                            </td>
                            <td className="p-3 text-emerald-700 uppercase">{s.required_specialty}</td>
                            <td className="p-3 text-[#202124] font-bold">S{s.severity}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* Tab 2: Vehicle Wading Dynamics */}
        {activeTab === 'wading' && (
          <div className="bg-white border border-[#F0E5DD] rounded-2xl p-6 shadow-xl space-y-6">
            <h3 className="text-lg font-bold text-[#202124]">Vehicle Class Clearance Limits</h3>
            <p className="text-xs text-[#737373] leading-relaxed">
              Standard commercial navigation systems treat all roads equally. RakshaPath dynamically checks physical water depth against the maximum air intake clearance of the vehicle:
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-[#FFF9F5] border border-rose-900/40 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#202124]">Basic / ALS Ambulance</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-50 text-red-700 border border-red-200">
                    30 cm Limit
                  </span>
                </div>
                <div className="text-2xl font-black font-mono text-red-600">30 cm max</div>
                <p className="text-[11px] text-[#737373]">
                  Water above 30cm reaches the engine air intake filter, which can cause engine hydrolock.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-[#FFF9F5] border border-blue-900/40 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#202124]">SDRF/NDRF High-Clearance Rescue Truck</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-950 text-blue-300 border border-blue-800">
                    60 cm Safe (85 cm Critical)
                  </span>
                </div>
                <div className="text-2xl font-black font-mono text-blue-400">60 cm safe</div>
                <p className="text-[11px] text-[#737373]">
                  From vehicle_profiles.yaml: 60 cm safe wading depth (48 cm practical with 25% safety margin; 85 cm critical limit).
                </p>
              </div>

              <div className="p-4 rounded-xl bg-[#FFF9F5] border border-emerald-900/40 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#202124]">Tactical Inflatable Boat</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Amphibious
                  </span>
                </div>
                <div className="text-2xl font-black font-mono text-emerald-700">Deep-water capable</div>
                <p className="text-[11px] text-[#737373]">
                  Deep-water capable (70+ cm; strong current and submerged debris limits still apply).
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Itemized BOM */}
        {activeTab === 'bom' && (
          <div className="bg-white border border-[#F0E5DD] rounded-2xl overflow-hidden shadow-xl space-y-4">
            <div className="p-4 bg-[#FFF9F5] border-b border-[#F0E5DD] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#202124]">Itemized Bill of Materials (BOM) &amp; Unit Costing</h3>
                <p className="text-xs text-[#737373]">Commercial-Off-The-Shelf (COTS) Components Sourcing</p>
              </div>
              <span className="text-sm font-black text-emerald-700 font-mono">
                Total Station Cost: ₹ 3,680 ex-GST (~₹ 4,342 incl. 18% GST | $ 44.15 @ ₹83.33/USD, Nov 2026)
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#FFF9F5] text-[#737373] font-mono text-[11px] uppercase border-b border-[#F0E5DD]">
                  <tr>
                    <th className="p-3">Component Description</th>
                    <th className="p-3">Functional Role</th>
                    <th className="p-3">Qty</th>
                    <th className="p-3">Cost (INR)</th>
                    <th className="p-3">Cost (USD)</th>
                    <th className="p-3">Sourcing Viability</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                  {bomList.map((b, i) => (
                    <tr key={i} className="hover:bg-[#FFF9F5]/40">
                      <td className="p-3 font-bold text-[#202124] font-sans">{b.item}</td>
                      <td className="p-3 text-[#737373] font-sans">{b.role}</td>
                      <td className="p-3 text-[#E87532]">{b.qty}</td>
                      <td className="p-3 text-emerald-700 font-bold">{b.inr}</td>
                      <td className="p-3 text-emerald-700">{b.usd}</td>
                      <td className="p-3 text-[#4A4A4A]">{b.vendor}</td>
                    </tr>
                  ))}
                  <tr className="bg-emerald-50/30 font-bold">
                    <td colSpan={3} className="p-3 text-[#202124] font-sans">
                      Complete Autonomous Solar IoT River Gauge Station (1 Unit)
                    </td>
                    <td className="p-3 text-emerald-700 text-sm">₹ 3,680</td>
                    <td className="p-3 text-emerald-700 text-sm">$ 44.15</td>
                    <td className="p-3 text-emerald-700 font-sans">100% COTS Viable</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="p-4 bg-[#FFF9F5] border-t border-[#F0E5DD] text-xs text-[#4A4A4A]">
              💡 <b>District Pilot Costing (ex-GST):</b> 12 bridge gauge nodes (₹ 44,160) + 1 central IN865 LoRaWAN gateway w/ antenna &amp; 4G backhaul + 20 crew tablets + field mounting/installation (~₹ 1,69,840) = <b>₹ 2,14,000 (~$ 2,570 USD @ ₹83.33/USD)</b>.
            </div>
          </div>
        )}

        {/* Tab 4: IoT Station Schematics */}
        {activeTab === 'iot' && (
          <div className="bg-white border border-[#F0E5DD] rounded-2xl p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-[#202124]">Autonomous Solar IoT River Gauge Station Blueprint</h3>
            <p className="text-xs text-[#737373] leading-relaxed">
              Engineered for continuous field deployment on river bridge piers. Operates on 10W solar + CN3791 LiFePO4 MPPT (3.6V) with ~16 days autonomy at 50 mW average draw (3s active @ ~150 mA / 27s deep sleep @ 15 µA), or up to ~30 days in 26.5 mW low-duty mode.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div className="p-4 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] space-y-2 text-xs">
                <span className="font-bold text-[#E87532] block uppercase">1. Microcontroller &amp; Sensor</span>
                <p className="text-[#4A4A4A]">
                  ESP32-S3 dual-core processor runs an active cycle of 3 seconds every 30 seconds (~150 mA active), spending 27 seconds in ultra-low power deep sleep (~15 µA).
                </p>
                <p className="text-[#4A4A4A]">
                  The JSN-SR04T waterproof transducer (power-gated via MOSFET during sleep) measures water height with ±1 cm datasheet accuracy from bridge piers.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] space-y-2 text-xs">
                <span className="font-bold text-emerald-700 block uppercase">2. Power Budget &amp; Long-Range Radio</span>
                <p className="text-[#4A4A4A]">
                  6000 mAh LiFePO4 (~19.2 Wh) charged via CN3791 MPPT (3.65V float divider): incl. ESP32-S3 (~150 mA), JSN-SR04T (~30 mA), SX1262 TX (~118 mA burst), and LDO quiescent (~0.1 mA) over 3s/30s duty cycle (~50 mW avg) gives ~16 days autonomy (10W panel recharges in ~3h peak sun).
                </p>
                <p className="text-[#4A4A4A]">
                  Telemetry packets transmit over India IN865 (865–867 MHz, &lt;=1% fair-use duty cycle) LoRaWAN up to 12 km LoS to city gateways, with optional 4G cellular backup.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
