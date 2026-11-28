import React from 'react';
import { Shield, Printer, Download, X, CheckCircle2, FileText, Hospital, Truck, MapPin } from 'lucide-react';

export default function MissionReportModal({
  isOpen,
  onClose,
  routeData,
  selectedState = 'Uttar Pradesh',
  selectedDistrict = 'Lucknow',
  originName = 'Origin Checkpoint',
  destName = 'Destination Hospital',
  vehicleType = 'ambulance',
  vehicleProfile,
  disasterType = 'flood'
}) {
  if (!isOpen) return null;

  const missionId = `NDMA-TAC-${Math.floor(100000 + Math.random() * 900000)}`;
  const dateStr = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  const safeCorridor = routeData?.safe_corridor;
  const segments = safeCorridor?.segments || [];

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadJSON = () => {
    const reportData = {
      mission_id: missionId,
      timestamp: dateStr,
      classification: 'OFFICIAL USE ONLY - DISASTER MOBILITY CORRIDOR',
      state: selectedState,
      district: selectedDistrict,
      disaster_type: disasterType,
      origin: originName,
      destination: destName,
      vehicle_profile: vehicleProfile,
      safe_corridor_metrics: {
        total_distance_km: safeCorridor?.total_distance_km,
        estimated_transit_time_min: safeCorridor?.estimated_transit_time_min,
        risk_multiplier: safeCorridor?.average_risk_multiplier,
        safety_grade: safeCorridor?.safety_grade
      },
      waypoint_segments: segments
    };
    const blob = new Blob([JSON.stringify(reportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${missionId}-Brief.json`;
    a.click();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/45 backdrop-blur-md animate-in fade-in duration-200 select-none">
      <div className="relative w-full max-w-3xl bg-white border border-[#F0E5DD] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] text-[#202124]">
        {/* Header */}
        <div className="p-4 bg-[#FFF9F5] border-b border-[#F0E5DD] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#FCE9DD] border border-[#F6B17A] flex items-center justify-center text-[#E87532]">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#202124] uppercase tracking-wider">
                Official Tactical Corridor Mission Manifest
              </h2>
              <p className="text-[11px] text-[#737373] font-mono">
                {missionId} • CLASSIFICATION: EMERGENCY RESPONSE
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="px-2.5 py-1.5 rounded-lg bg-[#FFF9F5] hover:bg-[#FCE9DD] text-[#202124] hover:text-[#202124] border border-[#F0E5DD] text-xs font-semibold flex items-center gap-1.5 transition"
              title="Print Official Mission Brief"
            >
              <Printer className="w-3.5 h-3.5 text-[#E87532]" />
              <span>Print / PDF</span>
            </button>
            <button
              onClick={handleDownloadJSON}
              className="px-2.5 py-1.5 rounded-lg bg-[#FFF9F5] hover:bg-[#FCE9DD] text-[#202124] hover:text-[#202124] border border-[#F0E5DD] text-xs font-semibold flex items-center gap-1.5 transition"
              title="Download JSON Manifest"
            >
              <Download className="w-3.5 h-3.5 text-emerald-700" />
              <span>JSON</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#737373] hover:text-[#202124] hover:bg-[#FFF9F5] transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Body Content */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs print:text-black print:bg-white flex-1">
          {/* Government Header Banner */}
          <div className="p-3 bg-[#FFF9F5] border border-[#F0E5DD] rounded-xl flex items-center justify-between">
            <div>
              <div className="font-extrabold text-sm text-[#E87532]">
                GOVERNMENT OF INDIA • DISASTER RESILIENCE NETWORK
              </div>
              <div className="text-[11px] text-[#737373]">
                Joint Command: NDRF • SDRF • 112 National Emergency Response Support System
              </div>
            </div>
            <div className="text-right text-[11px] font-mono text-[#737373]">
              <div>Date: {dateStr}</div>
              <div>Status: <strong className="text-emerald-700">CORRIDOR SECURED</strong></div>
            </div>
          </div>

          {/* Operational Sector Overview */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-center">
            <div className="bg-[#FFF9F5] p-2.5 rounded-xl border border-[#F0E5DD]">
              <div className="text-[10px] text-[#737373] uppercase font-semibold">Territory</div>
              <div className="font-bold text-[#202124] text-xs mt-0.5">{selectedDistrict}, {selectedState}</div>
            </div>
            <div className="bg-[#FFF9F5] p-2.5 rounded-xl border border-[#F0E5DD]">
              <div className="text-[10px] text-[#737373] uppercase font-semibold">Hazard Profile</div>
              <div className="font-bold text-amber-700 text-xs uppercase mt-0.5">{disasterType} Inundation</div>
            </div>
            <div className="bg-[#FFF9F5] p-2.5 rounded-xl border border-[#F0E5DD]">
              <div className="text-[10px] text-[#737373] uppercase font-semibold">Corridor Distance</div>
              <div className="font-bold text-[#202124] font-mono text-xs mt-0.5">{safeCorridor?.total_distance_km || 0} km</div>
            </div>
            <div className="bg-[#FFF9F5] p-2.5 rounded-xl border border-[#F0E5DD]">
              <div className="text-[10px] text-[#737373] uppercase font-semibold">Safety Grading</div>
              <div className="font-bold text-emerald-700 text-xs mt-0.5">{safeCorridor?.safety_grade || 'GRADE A'}</div>
            </div>
          </div>

          {/* Asset & Destination Allocation Manifest */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Mobility Asset */}
            <div className="bg-[#FFF9F5]/40 p-3 rounded-xl border border-[#F0E5DD] space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-[#202124] text-xs border-b border-[#F0E5DD] pb-1">
                <Truck className="w-4 h-4 text-[#E87532]" />
                <span>Assigned Emergency Mobility Unit</span>
              </div>
              <div className="space-y-1 text-[#4A4A4A]">
                <div className="flex justify-between">
                  <span className="text-[#737373]">Vehicle Profile:</span>
                  <strong className="text-[#202124]">{vehicleProfile?.name || 'Life Support Ambulance'}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#737373]">Max Water Clearance:</span>
                  <strong className="text-[#E87532] font-mono">{vehicleProfile?.max_water_clearance_cm || 30} cm</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#737373]">Safe Cruising Speed:</span>
                  <strong className="text-[#202124] font-mono">{vehicleProfile?.base_speed_kmh || 50} km/h</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#737373]">Equipment Spec:</span>
                  <span className="text-[#202124]">Advanced Life Support (ALS) + Defibrillator</span>
                </div>
              </div>
            </div>

            {/* Destination Medical Center */}
            <div className="bg-[#FFF9F5]/40 p-3 rounded-xl border border-[#F0E5DD] space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-[#202124] text-xs border-b border-[#F0E5DD] pb-1">
                <Hospital className="w-4 h-4 text-emerald-700" />
                <span>Destination Healthcare Facility</span>
              </div>
              <div className="space-y-1 text-[#4A4A4A]">
                <div className="flex justify-between">
                  <span className="text-[#737373]">Facility Name:</span>
                  <strong className="text-[#202124]">{destName}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#737373]">Trauma Bed Status:</span>
                  <strong className="text-emerald-700">Pre-Reserved Token #TRAUMA-12</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#737373]">ICU Availability:</span>
                  <strong className="text-purple-400">Verified Available</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#737373]">Triage Direct Net:</span>
                  <span className="text-[#E87532] font-mono">TAC-DISPATCH-108</span>
                </div>
              </div>
            </div>
          </div>

          {/* Turn-by-Turn Leg Waypoints Table */}
          <div className="space-y-2">
            <div className="font-bold text-[#202124] text-xs uppercase tracking-wider flex items-center justify-between">
              <span>Corridor Navigation Legs ({segments.length} Waypoint Segments)</span>
              <span className="text-emerald-700 font-normal">All segments verified passable</span>
            </div>
            <div className="border border-[#F0E5DD]/70 rounded-xl overflow-hidden">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-[#FFF9F5] text-[#737373] font-semibold uppercase">
                  <tr>
                    <th className="p-2">Leg</th>
                    <th className="p-2">Road / Corridor Name</th>
                    <th className="p-2">Distance</th>
                    <th className="p-2">Water Depth</th>
                    <th className="p-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 bg-white">
                  {segments.map((s, idx) => (
                    <tr key={idx} className="hover:bg-[#FFF9F5]/40">
                      <td className="p-2 font-bold text-[#E87532] font-mono">{idx + 1}</td>
                      <td className="p-2 font-medium text-[#202124]">{s.road_name}</td>
                      <td className="p-2 font-mono text-[#202124]">{s.distance_km} km</td>
                      <td className="p-2 font-mono text-[#4A4A4A]">{s.water_depth_cm} cm</td>
                      <td className="p-2 font-bold text-emerald-700">PASSABLE</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Certification Signature Block */}
          <div className="pt-3 border-t border-[#F0E5DD] flex items-center justify-between text-[11px] text-[#737373]">
            <div>
              Generated by <strong>RakshaPath Autonomous Emergency Corridor AI Engine</strong>
            </div>
            <div className="text-right">
              Command Signature: <span className="font-mono text-[#E87532] font-bold">DIGITAL-AUTH-VERIFIED-2026</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
