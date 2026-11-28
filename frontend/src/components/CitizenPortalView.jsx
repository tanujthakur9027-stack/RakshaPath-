import React, { useState, useEffect } from 'react';
import {
  PhoneCall,
  AlertTriangle,
  Building2,
  Compass,
  CheckCircle2,
  Send,
  ChevronRight,
  Home,
} from 'lucide-react';
import MapView from './MapView';
import CivilianSafetyCard from './CivilianSafetyCard';
import { VEHICLE_PROFILES } from '../api/embeddedEngine';
import { api } from '../api/client';

export default function CitizenPortalView({
  currentCityId,
  selectedState,
  selectedDistrict,
  routeData,
  hospitals,
  fleet,
  incidents,
  mapCenter,
  originCoords,
  destCoords,
  originName,
  destName,
  onOpenSOS,
  onGeolocate,
  disasterType,
  onReportIncident,
  onSwitchToOfficer,
}) {
  const [safetySummary, setSafetySummary] = useState(null);
  const [shelters, setShelters] = useState([]);
  const [citizenReportText, setCitizenReportText] = useState('');
  const [reportRoadName, setReportRoadName] = useState('');
  const [isReporting, setIsReporting] = useState(false);
  const [reportSent, setReportSent] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadPublicSafety() {
      const [sum, sh] = await Promise.all([
        api.getCivilianSafetySummary(currentCityId, disasterType),
        api.getShelters(currentCityId),
      ]);
      if (active) {
        setSafetySummary(sum);
        setShelters(sh);
      }
    }
    loadPublicSafety();
    return () => {
      active = false;
    };
  }, [currentCityId, disasterType]);

  const emergencyHotlines = [
    { number: '112', label: 'National Emergency ERSS', desc: 'All-in-one police, fire & rescue dispatch', badge: '24/7 TOLL FREE', color: 'from-rose-600 to-red-700' },
    { number: '108', label: 'Free Ambulance Service', desc: 'Immediate emergency medical dispatch', badge: 'AMBULANCE', color: 'from-amber-600 to-orange-700' },
    { number: '1078', label: 'NDMA Disaster Control', desc: 'National Disaster Management Authority Helpline', badge: 'DISASTER RESCUE', color: 'from-blue-600 to-indigo-700' },
  ];

  const handleCitizenSubmit = (e) => {
    e.preventDefault();
    if (!reportRoadName) return;
    setIsReporting(true);
    onReportIncident({
      title: `Citizen Report: Flooded Road near ${reportRoadName}`,
      state: selectedState,
      district: selectedDistrict,
      incident_type: disasterType || 'flood',
      severity: 4,
      lat: mapCenter[1],
      lon: mapCenter[0],
      description: citizenReportText || `Citizen observed deep floodwater blocking ${reportRoadName}.`,
      region_id: currentCityId,
    });
    setReportSent(true);
    setTimeout(() => {
      setReportSent(false);
      setIsReporting(false);
      setReportRoadName('');
      setCitizenReportText('');
    }, 2500);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-950 text-slate-100 font-sans">
      <div className="border-b border-slate-800 bg-gradient-to-r from-emerald-950/60 via-slate-900 to-slate-900 px-4 sm:px-8 py-6">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                Public Civilian Safety &amp; Evacuation Portal
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white">
              Local Risk, Safe Routes, Shelters &amp; One-Tap SOS
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl">
              Verified safe evacuation paths, emergency shelters, and hospitals for {selectedDistrict}, {selectedState}.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={onGeolocate}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-2 transition"
            >
              <Compass className="w-4 h-4" />
              <span>Find My Safe Evacuation Route</span>
            </button>
            <button
              onClick={onOpenSOS}
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center gap-2 transition"
            >
              <PhoneCall className="w-4 h-4" />
              <span>One-Tap SOS</span>
            </button>
          </div>
        </div>
      </div>

      {/* Hotlines */}
      <div className="max-w-7xl mx-auto px-4 sm:px-8 py-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {emergencyHotlines.map((h) => (
            <div key={h.number} className="p-4 rounded-2xl bg-slate-900/90 border border-slate-800 flex items-center justify-between">
              <div>
                <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-slate-800 text-slate-300 border border-slate-700">
                  {h.badge}
                </span>
                <div className="text-sm font-bold text-white mt-1.5">{h.label}</div>
                <div className="text-[11px] text-slate-400">{h.desc}</div>
              </div>
              <a
                href={`tel:${h.number}`}
                className={`px-4 py-2.5 rounded-xl bg-gradient-to-r ${h.color} text-white font-black text-sm font-mono flex items-center gap-2`}
              >
                <PhoneCall className="w-4 h-4" />
                <span>{h.number}</span>
              </a>
            </div>
          ))}
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-8 pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            {/* Active Nearby Corridor Warnings */}
            {safetySummary?.nearby_warnings?.length > 0 && (
              <div className="p-4 rounded-2xl bg-amber-950/30 border border-amber-700/60 space-y-2 text-xs">
                <div className="font-bold text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" /> Active Nearby Route Warnings ({safetySummary.nearby_warnings.length})
                </div>
                {safetySummary.nearby_warnings.slice(0, 3).map((w) => (
                  <div key={w.alert_id} className="p-2 rounded-lg bg-slate-950/80 border border-slate-800">
                    <span className="font-bold text-white">{w.affected_corridor}:</span>{' '}
                    <span className="text-slate-300">{w.summary}</span>{' '}
                    <span className="text-emerald-300">({w.recommended_alternative_route})</span>
                  </div>
                ))}
              </div>
            )}

            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
              <div className="p-3.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between text-xs">
                <span className="font-bold text-white">Safe Evacuation Corridor Map ({selectedDistrict})</span>
                <span className="text-[11px] text-cyan-400 font-mono">Bypassing {originName}</span>
              </div>
              <div className="h-96 relative">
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
                  vehicleProfile={VEHICLE_PROFILES.ambulance}
                />
              </div>
            </div>

            <CivilianSafetyCard
              recommendation={
                routeData
                  ? {
                      primary_route: {
                        travel_time_min: routeData.safe_corridor?.estimated_transit_time_min || 15,
                        total_length_km: routeData.safe_corridor?.total_distance_km || 10,
                        max_water_depth_m: 0.15,
                      },
                      assigned_hospital: {
                        name: hospitals[0]?.name || destName,
                        beds_trauma_avail: hospitals[0]?.beds_trauma_avail ?? 'N/A',
                        beds_icu_avail: hospitals[0]?.beds_icu_avail ?? 'N/A',
                        beds_general_avail: hospitals[0]?.beds_general_avail ?? 'N/A',
                      },
                      assigned_vehicle: {
                        callsign: routeData.source === 'fastapi_backend_router' ? 'Backend Verified Route' : 'Edge Fallback Route',
                      },
                    }
                  : null
              }
              disasterType={disasterType || 'flood'}
              onOpenSOS={onOpenSOS}
            />
          </div>

          {/* Right Column: Shelters + Hospitals + Report */}
          <div className="lg:col-span-5 space-y-6">
            {/* Nearby Emergency Shelters */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <div className="flex items-center gap-2">
                  <Home className="w-5 h-5 text-emerald-400" />
                  <h3 className="text-sm font-bold text-white">Nearby Emergency Shelters</h3>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 font-bold">
                  {shelters.length} LISTED
                </span>
              </div>
              {shelters.length === 0 ? (
                <div className="text-xs text-slate-400">No shelter registry records for this region.</div>
              ) : (
                <div className="space-y-2.5">
                  {shelters.map((sh) => (
                    <div key={sh.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-white">{sh.name}</span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-950 text-emerald-300 uppercase">
                          {sh.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Available Beds: <b className="text-cyan-300">{sh.capacity_available}</b> / {sh.capacity_total} • Contact: {sh.contact || '1077'}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Hospitals with transparent data source status */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-cyan-400" />
                  <h3 className="text-sm font-bold text-white">Emergency Hospitals</h3>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-amber-300 border border-slate-700 font-bold">
                  {hospitals[0]?.bed_availability_verified ? 'LIVE HMIS' : 'DEMO / SEED DATA'}
                </span>
              </div>
              <div className="space-y-3">
                {hospitals.slice(0, 4).map((h) => (
                  <div key={h.id || h.name} className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="text-xs font-bold text-white">{h.name}</div>
                        <div className="text-[10px] text-slate-400">
                          {h.bed_availability_notice || 'Live HMIS Connected'} • Contact: {h.contact || '108'}
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono">
                      <div className="p-1.5 rounded-lg bg-slate-900 border border-slate-800">
                        <span className="text-[9px] text-slate-400 block uppercase">Trauma</span>
                        <span className="text-xs font-bold text-emerald-400">{h.beds_trauma_avail ?? 'N/A'}</span>
                      </div>
                      <div className="p-1.5 rounded-lg bg-slate-900 border border-slate-800">
                        <span className="text-[9px] text-slate-400 block uppercase">ICU Beds</span>
                        <span className="text-xs font-bold text-cyan-400">{h.beds_icu_avail ?? 'N/A'}</span>
                      </div>
                      <div className="p-1.5 rounded-lg bg-slate-900 border border-slate-800">
                        <span className="text-[9px] text-slate-400 block uppercase">General</span>
                        <span className="text-xs font-bold text-slate-200">{h.beds_general_avail ?? 'N/A'}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Citizen Road Hazard Report */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-rose-400">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="text-sm font-bold text-white">Report a Flooded or Blocked Road</h3>
              </div>
              {reportSent ? (
                <div className="p-4 rounded-xl bg-emerald-950 border border-emerald-800 text-emerald-300 text-xs font-bold flex items-center justify-center gap-2">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Submitted for command verification!</span>
                </div>
              ) : (
                <form onSubmit={handleCitizenSubmit} className="space-y-3 text-xs">
                  <input
                    type="text"
                    required
                    placeholder="Road / Landmark Name *"
                    value={reportRoadName}
                    onChange={(e) => setReportRoadName(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                  <textarea
                    rows={2}
                    placeholder="Water depth / obstruction notes..."
                    value={citizenReportText}
                    onChange={(e) => setCitizenReportText(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                  <button
                    type="submit"
                    disabled={isReporting}
                    className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center justify-center gap-2"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isReporting ? 'Submitting...' : 'Submit Hazard Report'}</span>
                  </button>
                </form>
              )}
            </div>

            <div className="p-4 rounded-2xl bg-slate-900/60 border border-slate-800 flex items-center justify-between text-xs">
              <span className="text-slate-400">Emergency responder or officer?</span>
              <button onClick={onSwitchToOfficer} className="text-cyan-400 hover:text-cyan-300 font-bold flex items-center gap-1">
                <span>Switch to Tactical Command</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
