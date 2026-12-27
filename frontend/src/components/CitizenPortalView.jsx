import React, { useState, useEffect } from 'react';
import {
  PhoneCall,
  AlertTriangle,
  Building2,
  Compass,
  FileWarning,
  ArrowRight,
  Home,
} from 'lucide-react';
import MapView from './MapView';
import CivilianSafetyCard from './CivilianSafetyCard';
import { VEHICLE_PROFILES } from '../api/embeddedEngine';
import { api } from '../api/client';
import { deriveUnifiedAlerts, getDisplayEta, getRouteState, haversineKm } from '../api/reportUtils';

export default function CitizenPortalView({
  focusSection = 'alerts',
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
  onFindRouteView,
  onOpenReportsView,
}) {
  const [safetySummary, setSafetySummary] = useState(null);
  const [shelters, setShelters] = useState([]);
  const [searchOtherAreas, setSearchOtherAreas] = useState(false);
  const [showAllAlerts, setShowAllAlerts] = useState(false);

  const unifiedAlerts = React.useMemo(
    () =>
      deriveUnifiedAlerts({
        routeAlerts: { alerts: safetySummary?.nearby_warnings || [] },
        incidents,
        district: selectedDistrict || currentCityId,
      }),
    [safetySummary?.nearby_warnings, incidents, selectedDistrict, currentCityId]
  );
  const visibleWarnings = showAllAlerts
    ? unifiedAlerts.predictive
    : unifiedAlerts.predictive.slice(0, 4);
  const riskLabel =
    unifiedAlerts.predictive.length > 0 && safetySummary?.local_risk_level
      ? String(safetySummary.local_risk_level)
      : 'Unknown';

  const refCoords = React.useMemo(() => {
    if (Array.isArray(originCoords) && originCoords.length >= 2) return originCoords;
    if (Array.isArray(mapCenter) && mapCenter.length >= 2) return mapCenter;
    return null;
  }, [originCoords, mapCenter]);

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
    { number: '108', label: 'Free Ambulance Service', desc: 'Immediate emergency medical dispatch', badge: 'AMBULANCE', btn: 'bg-[#F28C45] hover:bg-[#E87532]' },
    { number: '1078', label: 'NDMA Disaster Control', desc: 'Disaster management helpline', badge: 'RESCUE HELPLINE', btn: 'bg-[#202124] hover:bg-black' },
  ];

  // Strictly filter hospitals & shelters to the active city/district & sort by distance
  const regionHospitals = React.useMemo(() => {
    const list = Array.isArray(hospitals) ? hospitals : [];
    const withDist = list.map((h) => {
      const dist =
        refCoords && h.lat != null && h.lon != null
          ? haversineKm(h.lat, h.lon, refCoords[1], refCoords[0])
          : null;
      return { ...h, distanceKm: dist };
    });
    const filtered = searchOtherAreas
      ? withDist
      : withDist.filter((h) => {
          const districtMatch =
            h.district &&
            selectedDistrict &&
            String(h.district).toLowerCase() === String(selectedDistrict).toLowerCase();
          const withinRange = h.distanceKm != null && h.distanceKm <= 35;
          return districtMatch || withinRange;
        });
    return filtered.sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
  }, [hospitals, selectedDistrict, refCoords, searchOtherAreas]);

  const regionShelters = React.useMemo(() => {
    const list = Array.isArray(shelters) ? shelters : [];
    const withDist = list.map((s) => {
      const dist =
        refCoords && s.lat != null && s.lon != null
          ? haversineKm(s.lat, s.lon, refCoords[1], refCoords[0])
          : null;
      return { ...s, distanceKm: dist };
    });
    const filtered = searchOtherAreas
      ? withDist
      : withDist.filter((s) => {
          const districtMatch =
            s.district &&
            selectedDistrict &&
            String(s.district).toLowerCase() === String(selectedDistrict).toLowerCase();
          const withinRange = s.distanceKm != null && s.distanceKm <= 35;
          return districtMatch || withinRange;
        });
    return filtered.sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
  }, [shelters, selectedDistrict, refCoords, searchOtherAreas]);

  return (
    <div className="flex-1 overflow-y-auto bg-[#FFF9F5] text-[#202124] font-sans pb-24 md:pb-12">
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
              Active hazard advisories, emergency shelters, and reference hospital contacts in {selectedDistrict}, {selectedState}.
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
          </div>
        </div>
      </div>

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

      <div className="max-w-7xl mx-auto px-4 sm:px-8 pb-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className={`${focusSection === 'nearby' ? 'hidden' : focusSection === 'alerts' ? 'lg:col-span-12' : 'lg:col-span-7'} space-y-4`}>
            <div className="raksha-card p-4 space-y-2.5">
              <div className="font-bold text-sm text-[#202124] flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-[#E87532]" />
                  Active Alerts &amp; Warnings ({unifiedAlerts.totalCount})
                </span>
                <span className="text-xs text-[#737373]">
                  Risk level: <b className="text-[#202124] uppercase">{riskLabel}</b>
                </span>
              </div>
              {unifiedAlerts.predictive.length > 0 ? (
                <div className="space-y-2 text-sm">
                  {visibleWarnings.map((w) => (
                    <div key={w.alert_id} className="p-3 rounded-xl bg-orange-50 border border-orange-200">
                      <span className="inline-block mr-2 px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-950 text-xs font-bold">
                        {w.is_live_verified ? 'Official' : 'Estimate / Demo'}
                      </span>
                      <span className="font-bold text-[#202124]">{w.affected_corridor}:</span>{' '}
                      <span className="text-[#737373]">{w.summary}</span>{' '}
                      {w.recommended_alternative_route && (
                        <span className="text-emerald-700 font-semibold">({w.recommended_alternative_route})</span>
                      )}
                    </div>
                  ))}
                  {unifiedAlerts.predictive.length > 4 && (
                    <button
                      type="button"
                      onClick={() => setShowAllAlerts((v) => !v)}
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-[#F0E5DD] bg-white text-xs font-bold text-[#E87532] hover:bg-[#FFF9F5]"
                    >
                      {showAllAlerts ? 'Show less' : `Show all (${unifiedAlerts.predictive.length})`}
                    </button>
                  )}
                </div>
              ) : (
                <p className="text-sm text-[#737373]">
                  No active predictive corridor closure alerts in {selectedDistrict} right now.
                </p>
              )}
              {unifiedAlerts.incidents.length > 0 && (
                <p className="text-xs text-[#737373] pt-1 border-t border-[#F0E5DD]">
                  Active reported incidents in area: <b>{unifiedAlerts.incidents.length}</b>
                </p>
              )}
            </div>

            <div className="raksha-card overflow-hidden">
              <div className="px-4 py-3 bg-[#FFF9F5] border-b border-[#F0E5DD] flex items-center justify-between text-xs">
                <span className="font-bold text-[#202124]">Area map ({selectedDistrict})</span>
                <span className="text-[11px] text-[#E87532] font-semibold">Route: {originName}</span>
              </div>
              <div className="h-80 sm:h-96 relative">
                <MapView
                  regionCenter={mapCenter}
                  routeData={routeData}
                  hospitals={regionHospitals}
                  fleet={fleet}
                  incidents={incidents}
                  originCoords={originCoords}
                  destCoords={destCoords}
                  originName={originName}
                  destName={destName}
                  vehicleProfile={VEHICLE_PROFILES.car}
                  fitToRegionOnly={true}
                />
              </div>
            </div>

            <CivilianSafetyCard
              recommendation={
                routeData
                  ? {
                      primary_route: {
                        travel_time_min: getDisplayEta(routeData, 'car'),
                        total_length_km: routeData.safe_corridor?.total_distance_km ?? null,
                        status_reason: getRouteState(routeData, 'car').reason,
                        segments: routeData.safe_corridor?.segments || [],
                      },
                      assigned_hospital: {
                        name: regionHospitals[0]?.name || destName,
                        beds_trauma_avail: regionHospitals[0]?.beds_trauma_avail ?? 'Unknown',
                        beds_icu_avail: regionHospitals[0]?.beds_icu_avail ?? 'Unknown',
                        beds_general_avail: regionHospitals[0]?.beds_general_avail ?? 'Unknown',
                      },
                    }
                  : null
              }
              disasterType={disasterType || 'flood'}
              onOpenSOS={onOpenSOS}
            />
          </div>

          <div className={`${focusSection === 'alerts' ? 'hidden' : focusSection === 'nearby' ? 'lg:col-span-12' : 'lg:col-span-5'} space-y-5`}>
            <div className="raksha-card p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-[#F0E5DD] pb-2.5 gap-2">
                <div className="flex items-center gap-2">
                  <Home className="w-5 h-5 text-[#F28C45]" />
                  <h3 className="text-sm font-bold text-[#202124]">Nearby Emergency Shelters</h3>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSearchOtherAreas((v) => !v)}
                    className="text-[10px] font-bold text-[#E87532] hover:underline"
                  >
                    {searchOtherAreas ? 'Nearby only' : 'Search other areas'}
                  </button>
                  <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                    {regionShelters.length} LISTED
                  </span>
                </div>
              </div>
              {regionShelters.length === 0 ? (
                <div className="text-xs text-[#737373]">No shelter registry records for {selectedDistrict}.</div>
              ) : (
                <div className="space-y-2.5">
                  {regionShelters.map((sh) => (
                    <div key={sh.id} className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] text-xs space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#202124]">{sh.name}</span>
                        <span className="px-2 py-0.5 rounded-lg text-[10px] font-extrabold bg-amber-100 text-amber-950 border border-amber-400 uppercase shrink-0">
                          {sh.is_live_verified ? sh.status : 'DEMO / SEED DATA'}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#737373]">
                        {sh.address || sh.district || 'Address unknown'}
                        {sh.distanceKm != null && ` • ${sh.distanceKm.toFixed(1)} km`}
                      </div>
                      <div className="text-xs text-[#737373]">
                        Capacity: <b className="text-[#E87532]">{sh.capacity_available ?? 'Unknown'}</b> / {sh.capacity_total ?? 'Unknown'}
                      </div>
                      <div className="text-xs text-amber-900 font-medium">
                        {(() => {
                          const amenities = [
                            sh.drinking_water,
                            sh.food_available,
                            sh.washroom,
                            sh.medical_assistance,
                            sh.wheelchair_accessible,
                          ];
                          const verified = amenities.some((v) => v != null && String(v).toLowerCase() !== 'unknown');
                          if (!verified) return 'Facilities not verified';
                          return `Water: ${sh.drinking_water ?? 'Unknown'} • Food: ${sh.food_available ?? 'Unknown'} • Washroom: ${sh.washroom ?? 'Unknown'}`;
                        })()}
                      </div>
                      <div className="flex items-center justify-between pt-1 text-[11px]">
                        <span className="text-[#737373]">
                          Contact: {sh.contact || '1077'} • Updated: {sh.updated_at ? new Date(sh.updated_at).toLocaleDateString() : 'Unknown'}
                        </span>
                        {onFindRouteView && (
                          <button
                            type="button"
                            onClick={() => onFindRouteView(sh)}
                            className="px-2.5 py-1 rounded-lg bg-[#FCE9DD] text-[#E87532] font-bold hover:bg-[#F6B17A]/40"
                          >
                            Navigate
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Hospitals with prominent DEMO / SEED DATA label & unverified availability notice */}
            <div className="raksha-card p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#F0E5DD] pb-3 gap-2">
                <div className="flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-[#F28C45]" />
                  <h3 className="text-sm font-bold text-[#202124]">Emergency Hospitals</h3>
                </div>
                <span className="text-xs px-3 py-1 rounded-lg bg-amber-100 text-amber-950 border border-amber-400 font-extrabold">
                  {regionHospitals[0]?.bed_availability_verified ? 'LIVE HMIS' : 'DEMO / UNVERIFIED'}
                </span>
              </div>
              {regionHospitals.length === 0 ? (
                <div className="text-xs text-[#737373]">No nearby hospital records found for {selectedDistrict}.</div>
              ) : (
                <div className="space-y-3">
                  {regionHospitals.slice(0, 6).map((h) => (
                    <div key={h.id || h.name} className="p-3.5 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-[#202124]">{h.name}</div>
                          <div className="text-[11px] text-[#737373]">
                            {h.address || h.district || 'Address unavailable'}
                            {h.distanceKm != null && ` • ${h.distanceKm.toFixed(1)} km (~${Math.max(3, Math.round(h.distanceKm * 2.5))} min)`}
                          </div>
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-[#F0E5DD] text-[#737373] shrink-0">
                          {h.bed_availability_verified ? 'Verified' : 'Unverified'}
                        </span>
                      </div>

                      {h.bed_availability_verified ? (
                        <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono">
                          <div className="p-1.5 rounded-xl bg-white border border-[#F0E5DD]">
                            <span className="text-[9px] text-[#737373] block uppercase">Trauma</span>
                            <span className="text-xs font-bold text-emerald-700">{h.beds_trauma_avail ?? 'Unknown'}</span>
                          </div>
                          <div className="p-1.5 rounded-xl bg-white border border-[#F0E5DD]">
                            <span className="text-[9px] text-[#737373] block uppercase">ICU Beds</span>
                            <span className="text-xs font-bold text-[#E87532]">{h.beds_icu_avail ?? 'Unknown'}</span>
                          </div>
                          <div className="p-1.5 rounded-xl bg-white border border-[#F0E5DD]">
                            <span className="text-[9px] text-[#737373] block uppercase">General</span>
                            <span className="text-xs font-bold text-[#202124]">{h.beds_general_avail ?? 'Unknown'}</span>
                          </div>
                        </div>
                      ) : (
                        <div className="text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-xl">
                          Availability not verified — call hospital to confirm.
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
                        <span className="text-[#737373]">
                          Reception: {(h.reception_phone || (h.contact && !['108', '112', '1078'].includes(String(h.contact)) ? h.contact : null)) || 'Not verified'} • Ambulance: {h.ambulance_available ?? 'Unknown'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {(h.reception_phone || (h.contact && !['108', '112', '1078'].includes(String(h.contact)))) ? (
                            <a
                              href={`tel:${h.reception_phone || h.contact}`}
                              className="px-2.5 py-1 rounded-lg bg-white border border-[#F0E5DD] text-[#202124] font-bold hover:border-[#F28C45]"
                            >
                              Call Reception
                            </a>
                          ) : (
                            <a
                              href="tel:108"
                              className="px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-red-700 font-bold hover:bg-red-100"
                            >
                              Call 108
                            </a>
                          )}
                          {onFindRouteView && (
                            <button
                              type="button"
                              onClick={() => onFindRouteView(h)}
                              className="px-2.5 py-1 rounded-lg bg-[#FCE9DD] text-[#E87532] font-bold hover:bg-[#F6B17A]/40"
                            >
                              Navigate
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* De-duplicated Hazard Report Link (Issue 21) */}
            <div className="raksha-card p-5 space-y-3">
              <div className="flex items-center gap-2 text-[#E87532]">
                <FileWarning className="w-5 h-5" />
                <h3 className="text-sm font-bold text-[#202124]">Report a Flooded or Blocked Road</h3>
              </div>
              <p className="text-xs text-[#737373]">
                Submit photos, voice notes, water depth, and GPS coordinates via the unified report center.
              </p>
              <button
                type="button"
                onClick={onOpenReportsView}
                className="w-full py-2.5 rounded-xl raksha-btn-primary text-xs font-bold flex items-center justify-center gap-2"
              >
                <span>Open Hazard Report Form</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
