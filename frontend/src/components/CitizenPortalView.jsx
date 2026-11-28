import React, { useState, useEffect } from 'react';
import {
  PhoneCall,
  AlertTriangle,
  Building2,
  Compass,
  CheckCircle2,
  Send,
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
  onFindRouteView,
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
    { number: '112', label: 'National Emergency ERSS', desc: 'Police, fire & rescue dispatch', badge: '24/7 TOLL FREE', btn: 'bg-red-600 hover:bg-red-700' },
    { number: '108', label: 'Free Ambulance Service', desc: 'Immediate medical dispatch', badge: 'AMBULANCE', btn: 'bg-[#F28C45] hover:bg-[#E87532]' },
    { number: '1078', label: 'NDMA Disaster Control', desc: 'Disaster management helpline', badge: 'RESCUE HELPLINE', btn: 'bg-[#202124] hover:bg-black' },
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
      description: citizenReportText || `Citizen observed hazard blocking ${reportRoadName}.`,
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
    <div className="flex-1 overflow-y-auto bg-[#FFF9F5] text-[#202124] font-sans pb-24 md:pb-12">
      {/* Warm Peach Banner */}
      <div className="raksha-peach-banner border-b border-[#F0E5DD] px-4 sm:px-8 py-6">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#F0E5DD] text-[11px] font-bold uppercase tracking-wider text-[#E87532]">
              <span className="w-2 h-2 rounded-full bg-[#F28C45] animate-pulse" />
              Safety Alerts, Shelters &amp; Emergency Help
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#202124] mt-2">
              {selectedDistrict} Alerts, Hospitals &amp; Shelters
            </h1>
            <p className="text-xs sm:text-sm text-[#737373] mt-1 max-w-2xl">
              Active hazard advisories, verified shelters, emergency hospitals, and one-tap SOS in {selectedDistrict}, {selectedState}.
            </p>
          </div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => (onFindRouteView ? onFindRouteView() : onGeolocate?.())}
              className="px-4 py-2.5 rounded-2xl raksha-btn-primary font-bold text-xs flex items-center gap-2"
            >
              <Compass className="w-4 h-4" />
              <span>Find Safe Route</span>
            </button>
            <button
              type="button"
              onClick={onOpenSOS}
              className="px-4 py-2.5 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs flex items-center gap-2 shadow-sm transition"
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
            <div key={h.number} className="raksha-card p-4 flex items-center justify-between gap-3">
              <div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[#FCE9DD] text-[#E87532]">
                  {h.badge}
                </span>
                <div className="text-sm font-bold text-[#202124] mt-1.5">{h.label}</div>
                <div className="text-[11px] text-[#737373]">{h.desc}</div>
              </div>
              <a
                href={`tel:${h.number}`}
                className={`px-4 py-2.5 rounded-xl text-white font-extrabold text-sm font-mono flex items-center gap-1.5 shrink-0 transition ${h.btn}`}
              >
                <PhoneCall className="w-4 h-4" />
                <span>{h.number}</span>
              </a>
            </div>
          ))}
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-8 pb-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            {/* Active Nearby Corridor Warnings */}
            <div className="raksha-card p-4 space-y-2.5">
              <div className="font-bold text-sm text-[#202124] flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-[#E87532]" />
                  Active Alerts &amp; Warnings ({safetySummary?.nearby_warnings?.length || 0})
                </span>
                <span className="text-[11px] text-[#737373]">
                  Risk level: <b className="text-[#202124] uppercase">{safetySummary?.local_risk_level || 'Advisory'}</b>
                </span>
              </div>
              {safetySummary?.nearby_warnings?.length > 0 ? (
                <div className="space-y-2 text-xs">
                  {safetySummary.nearby_warnings.slice(0, 4).map((w) => (
                    <div key={w.alert_id} className="p-3 rounded-xl bg-orange-50 border border-orange-200">
                      <span className="font-bold text-[#202124]">{w.affected_corridor}:</span>{' '}
                      <span className="text-[#737373]">{w.summary}</span>{' '}
                      <span className="text-emerald-700 font-semibold">({w.recommended_alternative_route})</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#737373]">
                  No active predictive corridor closure alerts in {selectedDistrict} right now.
                </p>
              )}
            </div>

            <div className="raksha-card overflow-hidden">
              <div className="px-4 py-3 bg-[#FFF9F5] border-b border-[#F0E5DD] flex items-center justify-between text-xs">
                <span className="font-bold text-[#202124]">Safe Area Map ({selectedDistrict})</span>
                <span className="text-[11px] text-[#E87532] font-semibold">Route: {originName}</span>
              </div>
              <div className="h-80 sm:h-96 relative">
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

          {/* Right Column: Shelters + Hospitals + Quick Report */}
          <div className="lg:col-span-5 space-y-5">
            {/* Nearby Emergency Shelters */}
            <div className="raksha-card p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-[#F0E5DD] pb-2.5">
                <div className="flex items-center gap-2">
                  <Home className="w-5 h-5 text-[#F28C45]" />
                  <h3 className="text-sm font-bold text-[#202124]">Nearby Emergency Shelters</h3>
                </div>
                <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                  {shelters.length} LISTED
                </span>
              </div>
              {shelters.length === 0 ? (
                <div className="text-xs text-[#737373]">No shelter registry records for this region.</div>
              ) : (
                <div className="space-y-2.5">
                  {shelters.map((sh) => (
                    <div key={sh.id} className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#202124]">{sh.name}</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 uppercase">
                          {sh.status}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#737373]">
                        Available Beds: <b className="text-[#E87532]">{sh.capacity_available}</b> / {sh.capacity_total} • Contact: {sh.contact || '1077'}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Hospitals with transparent data source status */}
            <div className="raksha-card p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#F0E5DD] pb-3">
                <div className="flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-[#F28C45]" />
                  <h3 className="text-sm font-bold text-[#202124]">Emergency Hospitals</h3>
                </div>
                <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-[#FCE9DD] text-[#E87532] font-bold">
                  {hospitals[0]?.bed_availability_verified ? 'LIVE HMIS' : 'DEMO / SEED DATA'}
                </span>
              </div>
              <div className="space-y-3">
                {hospitals.slice(0, 4).map((h) => (
                  <div key={h.id || h.name} className="p-3.5 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] space-y-2">
                    <div>
                      <div className="text-xs font-bold text-[#202124]">{h.name}</div>
                      <div className="text-[11px] text-[#737373]">
                        {h.bed_availability_notice || 'Reference bed count'} • Contact: {h.contact || '108'}
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono">
                      <div className="p-1.5 rounded-xl bg-white border border-[#F0E5DD]">
                        <span className="text-[9px] text-[#737373] block uppercase">Trauma</span>
                        <span className="text-xs font-bold text-emerald-700">{h.beds_trauma_avail ?? 'N/A'}</span>
                      </div>
                      <div className="p-1.5 rounded-xl bg-white border border-[#F0E5DD]">
                        <span className="text-[9px] text-[#737373] block uppercase">ICU Beds</span>
                        <span className="text-xs font-bold text-[#E87532]">{h.beds_icu_avail ?? 'N/A'}</span>
                      </div>
                      <div className="p-1.5 rounded-xl bg-white border border-[#F0E5DD]">
                        <span className="text-[9px] text-[#737373] block uppercase">General</span>
                        <span className="text-xs font-bold text-[#202124]">{h.beds_general_avail ?? 'N/A'}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Citizen Road Hazard Report */}
            <div className="raksha-card p-5 space-y-3">
              <div className="flex items-center gap-2 text-[#E87532]">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="text-sm font-bold text-[#202124]">Quick Hazard Report</h3>
              </div>
              {reportSent ? (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold flex items-center justify-center gap-2">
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
                    className="w-full bg-[#FFF9F5] border border-[#F0E5DD] rounded-xl px-3.5 py-2.5 text-[#202124] outline-none focus:border-[#F28C45]"
                  />
                  <textarea
                    rows={2}
                    placeholder="Water depth / obstruction notes..."
                    value={citizenReportText}
                    onChange={(e) => setCitizenReportText(e.target.value)}
                    className="w-full bg-[#FFF9F5] border border-[#F0E5DD] rounded-xl px-3.5 py-2.5 text-[#202124] outline-none focus:border-[#F28C45]"
                  />
                  <button
                    type="submit"
                    disabled={isReporting}
                    className="w-full py-2.5 rounded-xl raksha-btn-primary font-bold flex items-center justify-center gap-2"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isReporting ? 'Submitting...' : 'Submit Hazard Report'}</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
