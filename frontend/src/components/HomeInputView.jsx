import React, { useState, useMemo, useEffect } from 'react';
import {
  MapPin,
  Crosshair,
  Search,
  Waves,
  Droplets,
  CloudRain,
  Wind,
  Mountain,
  Activity,
  Footprints,
  Bike,
  Car,
  Ambulance,
  Truck,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Building2,
  Home,
  Navigation,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  HelpCircle,
  Edit3,
  AlertTriangle,
  Smartphone,
  SlidersHorizontal,
} from 'lucide-react';
import MapView from './MapView';
import { CITY_PRESETS, NETWORK_NODES } from '../api/embeddedEngine';
import { api } from '../api/client';
import { formatDisplayName, haversineKm, autoDetectPriority } from '../api/reportUtils';
import { t } from '../api/i18n';

// Config flag (Issue 14): default false hides Ambulance/Rescue Vehicle/Critical from Citizen role
export const SHOW_EMERGENCY_VEHICLES_TO_CITIZEN = false;

const FLAT_ALLUVIAL_CITIES = new Set(['lucknow', 'prayagraj', 'varanasi', 'agra', 'patna', 'delhi', 'kolkata']);
const INLAND_CITIES = new Set(['lucknow', 'prayagraj', 'varanasi', 'agra', 'patna', 'delhi', 'dehradun', 'guwahati']);

const HAZARDS = [
  { id: 'auto', label: 'Auto-detect (Recommended)', icon: Sparkles },
  { id: 'flood', label: 'Flood', icon: Waves },
  { id: 'urban_waterlogging', label: 'Waterlogging', icon: Droplets },
  { id: 'severe_rainfall', label: 'Severe Rain', icon: CloudRain },
  { id: 'cyclone', label: 'Cyclone', icon: Wind },
  { id: 'landslide', label: 'Landslide', icon: Mountain },
  { id: 'earthquake', label: 'Earthquake', icon: Activity },
  { id: 'not_sure', label: 'Not sure', icon: HelpCircle },
  { id: 'custom', label: 'Custom / Other', icon: Edit3 },
];

const TRAVEL_TYPES = [
  { id: 'walking', label: 'Walking', sub: 'Footpaths & walkways', icon: Footprints, restricted: false },
  { id: 'bike', label: 'Bike / Scooty', sub: 'Avoids deep water & potholes', icon: Bike, restricted: false },
  { id: 'car', label: 'Car', sub: 'Standard passenger car', icon: Car, restricted: false },
  { id: 'auto', label: 'Auto Rickshaw', sub: 'Low clearance; avoids dips', icon: Car, restricted: false },
  { id: 'bus', label: 'Bus', sub: 'Main roads & wide bridges', icon: Truck, restricted: false },
  { id: 'ambulance', label: 'Ambulance', sub: 'Emergency medical unit', icon: Ambulance, restricted: true },
  { id: 'ndrf_truck', label: 'Rescue Vehicle', sub: 'High-clearance rescue unit', icon: Truck, restricted: true },
];

const PRIORITIES = [
  { id: 'auto', label: 'Auto-detect', severity: 2, desc: 'Based on hazard & depth', restricted: false },
  { id: 'normal', label: 'Normal', severity: 2, desc: 'Standard travel', restricted: false },
  { id: 'urgent', label: 'Urgent', severity: 3, desc: 'Priority bypass', restricted: false },
  { id: 'critical', label: 'Critical', severity: 5, desc: 'Life-safety dispatch', restricted: true },
];

function mapCustomHazardText(text) {
  const q = String(text || '').toLowerCase();
  if (q.includes('flood') || q.includes('river') || q.includes('overflow')) return 'flood';
  if (q.includes('waterlog') || q.includes('puddle') || q.includes('drain')) return 'urban_waterlogging';
  if (q.includes('rain') || q.includes('storm')) return 'severe_rainfall';
  if (q.includes('cyclone') || q.includes('wind')) return 'cyclone';
  if (q.includes('landslide') || q.includes('mud') || q.includes('rock')) return 'landslide';
  if (q.includes('quake') || q.includes('tremor') || q.includes('shak')) return 'earthquake';
  return 'multi-hazard';
}

export default function HomeInputView({
  lang = 'en',
  currentUser,
  currentCityId,
  onSelectCity,
  selectedDistrict,
  originNodeId,
  onSelectOrigin,
  destNodeId,
  onSelectDest,
  userGpsCoords,
  gpsBanner,
  onGeolocate,
  disasterType,
  onSelectDisaster,
  vehicleType,
  onSelectVehicle,
  isVehicleLocked = false,
  priority = 'normal',
  onSelectPriority = () => {},
  waterDepth,
  onChangeWaterDepth,
  damageLevel,
  onChangeDamageLevel,
  debrisLevel,
  onChangeDebrisLevel,
  hospitals = [],
  incidents = [],
  mapCenter = [80.9462, 26.8467],
  operatingMode = 'hybrid',
  activeTrip = null,
  onResumeTrip = null,
  onFindSafeRoute,
  onOpenSOS,
}) {
  const userRole = currentUser?.role || 'citizen';
  const canSeeEmergencyVehicles = userRole !== 'citizen' || SHOW_EMERGENCY_VEHICLES_TO_CITIZEN;

  const [originQuery, setOriginQuery] = useState('');
  const [showOriginDropdown, setShowOriginDropdown] = useState(false);
  const [usingLiveGps, setUsingLiveGps] = useState(false);

  const [destQuery, setDestQuery] = useState('');
  const [destFilter, setDestFilter] = useState('all');
  const [showDestDropdown, setShowDestDropdown] = useState(false);
  const [shelters, setShelters] = useState([]);
  const [customDestCoords, setCustomDestCoords] = useState(null);
  const [customDestLabel, setCustomDestLabel] = useState('');

  // Issue 11 & 12: Hazard suggestion + Custom text + Optional DeviceMotion shaking
  const [customHazardText, setCustomHazardText] = useState('');
  const [hazardSuggestion, setHazardSuggestion] = useState(null);
  const [motionOptIn, setMotionOptIn] = useState(false);
  const [motionStatus, setMotionStatus] = useState('');
  const [shakingPrompt, setShakingPrompt] = useState(false);
  const [shakingConfirmed, setShakingConfirmed] = useState(false);

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showAdvancedRouteOptions, setShowAdvancedRouteOptions] = useState(false);
  const [travelMode, setTravelMode] = useState('auto');
  const [formError, setFormError] = useState('');
  const [isRouting, setIsRouting] = useState(false);

  useEffect(() => {
    let active = true;
    api.getShelters(currentCityId).then((list) => {
      if (active) setShelters(Array.isArray(list) ? list : []);
    });
    return () => {
      active = false;
    };
  }, [currentCityId]);

  // Fetch suggested hazard when auto-detect is selected or location changes
  useEffect(() => {
    let active = true;
    const preset = CITY_PRESETS.find((c) => c.id === currentCityId);
    const lat = userGpsCoords ? userGpsCoords[1] : preset?.coords?.[1] || 26.8467;
    const lon = userGpsCoords ? userGpsCoords[0] : preset?.coords?.[0] || 80.9462;
    api
      .suggestHazard({
        region_id: currentCityId,
        lat,
        lon,
        device_shaking_confirmed: shakingConfirmed,
      })
      .then((res) => {
        if (active && res) setHazardSuggestion(res);
      });
    return () => {
      active = false;
    };
  }, [currentCityId, userGpsCoords, shakingConfirmed]);

  // Optional DeviceMotion listener (only after explicit user opt-in)
  useEffect(() => {
    if (!motionOptIn || typeof window === 'undefined' || !('DeviceMotionEvent' in window)) return;
    const handler = (ev) => {
      const acc = ev.accelerationIncludingGravity || ev.acceleration;
      if (!acc) return;
      const mag = Math.hypot(acc.x || 0, acc.y || 0, acc.z || 0);
      // Strong sudden shaking (> 22 m/s^2 total magnitude beyond gravity ~9.8)
      if (mag > 22) {
        setShakingPrompt(true);
      }
    };
    window.addEventListener('devicemotion', handler);
    return () => window.removeEventListener('devicemotion', handler);
  }, [motionOptIn]);

  const handleToggleMotionOptIn = async () => {
    if (motionOptIn) {
      setMotionOptIn(false);
      setMotionStatus('');
      setShakingPrompt(false);
      return;
    }
    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      setMotionStatus('Motion sensor is unavailable on this browser/device.');
      return;
    }
    try {
      if (typeof DeviceMotionEvent.requestPermission === 'function') {
        const perm = await DeviceMotionEvent.requestPermission();
        if (perm !== 'granted') {
          setMotionStatus('Motion sensor permission denied. Continuing without shaking check.');
          return;
        }
      }
      setMotionOptIn(true);
      setMotionStatus('Shaking check active (weak optional signal only).');
    } catch {
      setMotionStatus('Motion sensor permission denied or unsupported.');
    }
  };

  const allOriginOptions = useMemo(() => {
    const entries = Object.entries(NETWORK_NODES).map(([id, n]) => ({ id, ...n }));
    const cityMatches = entries.filter((n) => n.district === selectedDistrict);
    const others = entries.filter((n) => n.district !== selectedDistrict);
    const pool = [...cityMatches, ...others];
    if (!originQuery.trim()) return pool.slice(0, 8);
    const q = originQuery.toLowerCase();
    return entries
      .filter(
        (n) =>
          n.name.toLowerCase().includes(q) ||
          n.district.toLowerCase().includes(q) ||
          n.state.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [originQuery, selectedDistrict]);

  const allDestOptions = useMemo(() => {
    const nodeOpts = Object.entries(NETWORK_NODES).map(([id, n]) => ({
      key: id,
      id,
      name: n.name,
      sub: `${n.district}, ${n.state} • ${n.category}`,
      category: n.category,
      lat: n.lat,
      lon: n.lon,
      district: n.district,
      kind: n.category === 'Hospital' ? 'Hospital' : n.category === 'Relief Shelter' ? 'Relief Shelter' : 'landmark',
    }));

    const shelterOpts = shelters.map((s) => ({
      key: `SH_${s.id || s.shelter_id || s.name}`,
      id: null,
      name: s.name,
      sub: `Verified Shelter • ${s.capacity_available ?? s.available_capacity ?? s.capacity ?? 'Open'} beds`,
      category: 'Relief Shelter',
      lat: s.lat,
      lon: s.lon,
      district: selectedDistrict,
      kind: 'Relief Shelter',
    }));

    const refLat = Array.isArray(userGpsCoords) && userGpsCoords.length >= 2 ? userGpsCoords[1] : null;
    const refLon = Array.isArray(userGpsCoords) && userGpsCoords.length >= 2 ? userGpsCoords[0] : null;
    const distKm = (lat, lon) => {
      if (refLat == null || refLon == null || lat == null || lon == null) return null;
      const toRad = (d) => (d * Math.PI) / 180;
      const dLat = toRad(lat - refLat);
      const dLon = toRad(lon - refLon);
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(refLat)) * Math.cos(toRad(lat)) * Math.sin(dLon / 2) ** 2;
      return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };

    const hospOpts = (hospitals || [])
      .filter((h) => h.lat && h.lon && !nodeOpts.some((n) => n.name === h.name))
      .map((h) => {
        const d = distKm(h.lat, h.lon);
        return {
          key: `HP_${h.id || h.name}`,
          id: null,
          name: h.name,
          sub: `${h.district || selectedDistrict} • ${d != null ? `${d.toFixed(1)} km` : 'Hospital'}`,
          category: 'Hospital',
          lat: h.lat,
          lon: h.lon,
          district: h.district || selectedDistrict,
          kind: 'Hospital',
          distanceKm: d,
        };
      });

    const combined = [...hospOpts, ...shelterOpts, ...nodeOpts].map((item) => ({
      ...item,
      distanceKm: item.distanceKm ?? distKm(item.lat, item.lon),
    }));
    const filteredByTab =
      destFilter === 'all' ? combined : combined.filter((item) => item.kind === destFilter);

    const localOnly = filteredByTab
      .filter((i) => i.district === selectedDistrict || (i.distanceKm != null && i.distanceKm <= 35))
      .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));

    if (!destQuery.trim()) return localOnly.slice(0, 9);
    const q = destQuery.toLowerCase();
    return combined
      .filter((item) => destFilter === 'all' || item.kind === destFilter)
      .filter((item) => item.name.toLowerCase().includes(q) || item.sub.toLowerCase().includes(q) || (item.district || '').toLowerCase().includes(q))
      .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999))
      .slice(0, 9);
  }, [shelters, hospitals, destFilter, destQuery, selectedDistrict, userGpsCoords]);

  const selectedOriginNode = originNodeId ? NETWORK_NODES[originNodeId] : null;
  const selectedDestNode = destNodeId ? NETWORK_NODES[destNodeId] : null;

  const handleUseMyGps = async () => {
    setFormError('');
    setUsingLiveGps(true);
    await onGeolocate?.();
    setShowOriginDropdown(false);
  };

  // Implausible hazard check (Issue 13)
  const effectiveHazard =
    disasterType === 'auto'
      ? hazardSuggestion?.suggested_hazard || ({ mountain: 'landslide', coastal: 'cyclone' }[travelMode] || 'flood')
      : disasterType === 'custom'
      ? mapCustomHazardText(customHazardText)
      : disasterType === 'not_sure'
      ? 'multi-hazard'
      : disasterType;

  const terrainWarning = useMemo(() => {
    if (effectiveHazard === 'landslide' && FLAT_ALLUVIAL_CITIES.has(currentCityId)) {
      return `Unlikely in this area: ${selectedDistrict} is flat terrain. Showing conservative road check instead.`;
    }
    if (effectiveHazard === 'cyclone' && INLAND_CITIES.has(currentCityId)) {
      return `Unlikely in this area: ${selectedDistrict} is inland; severe rain/wind advisory applies.`;
    }
    return null;
  }, [effectiveHazard, currentCityId, selectedDistrict]);

  const hasOriginSelection = Boolean((usingLiveGps && userGpsCoords) || selectedOriginNode);
  const hasDestSelection = Boolean(customDestCoords || selectedDestNode);
  const originToDestKm = useMemo(() => {
    const oCoords = usingLiveGps && userGpsCoords ? userGpsCoords : (selectedOriginNode ? [selectedOriginNode.lon, selectedOriginNode.lat] : null);
    const dCoords = customDestCoords || (selectedDestNode ? [selectedDestNode.lon, selectedDestNode.lat] : null);
    if (!oCoords || !dCoords) return null;
    return Math.round(haversineKm(oCoords[1], oCoords[0], dCoords[1], dCoords[0]) * 10) / 10;
  }, [usingLiveGps, userGpsCoords, selectedOriginNode, customDestCoords, selectedDestNode]);

  const handleFindRouteClick = async (e) => {
    e.preventDefault();
    setFormError('');

    const hasOrigin = (usingLiveGps && userGpsCoords) || selectedOriginNode;
    const hasDest = customDestCoords || selectedDestNode;
    if (!hasOrigin) {
      setFormError('Please tap "Use My GPS" or search your starting location.');
      return;
    }
    if (!hasDest) {
      setFormError('Please select a destination.');
      return;
    }
    if (!usingLiveGps && !customDestCoords && originNodeId && destNodeId && originNodeId === destNodeId) {
      setFormError('Start and destination cannot be the same location. Please choose a different destination.');
      return;
    }

    setIsRouting(true);
    try {
      await onFindSafeRoute?.({
        originCoords: usingLiveGps && userGpsCoords ? userGpsCoords : null,
        destCoords: customDestCoords,
        destLabel: customDestLabel || selectedDestNode?.name,
        usingLiveGps,
        effectiveHazard,
        travelMode,
      });
    } finally {
      setIsRouting(false);
    }
  };

  const displayFirstName = formatDisplayName(currentUser?.display_name, userRole).split(' ')[0];
  const visibleTravelTypes = TRAVEL_TYPES.filter((tr) => !tr.restricted || canSeeEmergencyVehicles);
  const visiblePriorities = PRIORITIES.filter((p) => !p.restricted || canSeeEmergencyVehicles);

  return (
    <div className="flex-1 overflow-y-auto bg-[#FFF9F5] pb-24 md:pb-12">
      {/* Soft Peach Hero Greeting Banner (Issue 15: never cut off, clean capitalization) */}
      <div className="raksha-peach-banner px-4 sm:px-6 pt-5 pb-8 border-b border-[#F0E5DD]">
        <div className="max-w-2xl mx-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#F0E5DD] text-xs font-semibold text-[#E87532] shadow-sm">
              <Navigation className="w-3.5 h-3.5" />
              <span>Emergency Safe Navigation</span>
            </span>

            <select
              id="city-select-home"
              aria-label="Select City"
              value={currentCityId}
              onChange={(e) => {
                setUsingLiveGps(false);
                setCustomDestCoords(null);
                setCustomDestLabel('');
                setCustomHazardText('');
                setShakingConfirmed(false);
                setShakingPrompt(false);
                onSelectDisaster?.('auto');
                onSelectCity(e.target.value);
              }}
              className="bg-white border border-[#F0E5DD] rounded-full px-3.5 py-1.5 text-xs font-bold text-[#202124] outline-none focus:border-[#F28C45] shadow-sm"
            >
              {CITY_PRESETS.map((c) => (
                <option key={c.id} value={c.id}>
                  📍 {c.name}
                </option>
              ))}
            </select>
          </div>

          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#202124] leading-snug break-words">
            {t(lang, 'home_greeting')}
          </h1>
          <p className="text-sm sm:text-base text-[#737373] mt-1.5">
            {t(lang, 'home_subtitle')}
            {displayFirstName ? `, ${displayFirstName}` : ''}.
          </p>
        </div>
      </div>

      {/* Main Trip Card */}
      <form onSubmit={handleFindRouteClick} className="max-w-2xl mx-auto px-4 sm:px-6 -mt-4 space-y-5">
        {activeTrip?.active && onResumeTrip && (
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3 text-xs">
            <div className="font-bold text-emerald-900">
              Journey in progress — live safety monitoring active.
            </div>
            <button
              type="button"
              onClick={onResumeTrip}
              className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold shrink-0"
            >
              Resume Journey
            </button>
          </div>
        )}

        {formError && (
          <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {/* Section 1 & 2: Location & Destination Card */}
        <div className="raksha-card p-5 sm:p-6 space-y-5">
          {/* 1. Current Location (Issue 10: empty by default with Use My GPS prompt) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#202124] flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-[#FCE9DD] text-[#E87532] flex items-center justify-center text-xs font-extrabold">
                  1
                </span>
                {t(lang, 'current_location')}
              </h2>
              <button
                type="button"
                onClick={handleUseMyGps}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FCE9DD] hover:bg-[#F6B17A]/35 text-[#E87532] text-xs font-bold transition border border-[#F6B17A]/60"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>{t(lang, 'use_my_gps')}</span>
              </button>
            </div>

            {gpsBanner && (
              <div
                className={`px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2 ${
                  gpsBanner.ok
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-red-50 text-red-700 border border-red-200'
                }`}
              >
                {gpsBanner.ok ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <AlertCircle className="w-3.5 h-3.5 shrink-0" />}
                <span>{gpsBanner.text}</span>
              </div>
            )}

            <div className="relative">
              <div className="flex items-center gap-2.5 px-3.5 py-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] focus-within:border-[#F28C45] focus-within:bg-white transition">
                <Search className="w-4 h-4 text-[#737373] shrink-0" />
                <input
                  type="text"
                  placeholder="Tap Use My GPS or search starting road/landmark..."
                  value={originQuery}
                  onChange={(e) => {
                    setOriginQuery(e.target.value);
                    setShowOriginDropdown(true);
                  }}
                  onFocus={() => setShowOriginDropdown(true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (allOriginOptions.length > 0) {
                        const first = allOriginOptions[0];
                        onSelectOrigin(first.id);
                        setUsingLiveGps(false);
                        setFormError('');
                        setOriginQuery('');
                        setShowOriginDropdown(false);
                      }
                    }
                  }}
                  className="w-full bg-transparent text-sm text-[#202124] placeholder-[#737373]/75 outline-none"
                />
              </div>

              {showOriginDropdown && allOriginOptions.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-[#F0E5DD] rounded-2xl shadow-xl z-30 max-h-56 overflow-y-auto divide-y divide-[#F0E5DD]">
                  {allOriginOptions.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        onSelectOrigin(n.id);
                        setUsingLiveGps(false);
                        setFormError('');
                        setOriginQuery('');
                        setShowOriginDropdown(false);
                      }}
                      className="w-full text-left px-4 py-2.5 hover:bg-[#FFF9F5] flex items-center justify-between gap-2 transition"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#202124] truncate">{n.name}</div>
                        <div className="text-xs text-[#737373]">{n.district}, {n.state}</div>
                      </div>
                      <MapPin className="w-4 h-4 text-[#F28C45] shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#FCE9DD]/45 border border-[#F0E5DD] text-xs gap-2">
              <span className="text-[#737373] font-medium shrink-0">Selected start:</span>
              <span className="font-bold text-[#202124] text-right break-words">
                {usingLiveGps && userGpsCoords
                  ? `Live GPS (${userGpsCoords[1].toFixed(4)}, ${userGpsCoords[0].toFixed(4)})`
                  : selectedOriginNode?.name || 'Not selected — tap Use My GPS or search above'}
              </span>
            </div>
          </div>

          <div className="border-t border-[#F0E5DD]" />

          {/* 2. Destination */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#202124] flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-[#FCE9DD] text-[#E87532] flex items-center justify-center text-xs font-extrabold">
                  2
                </span>
                {t(lang, 'destination')}
              </h2>

              <div className="flex items-center gap-1">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'Hospital', label: 'Hospitals' },
                  { id: 'Relief Shelter', label: 'Shelters' },
                  { id: 'landmark', label: 'Landmarks' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setDestFilter(f.id);
                      setShowDestDropdown(true);
                    }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition border ${
                      destFilter === f.id
                        ? 'bg-[#FCE9DD] text-[#E87532] border-[#F6B17A]'
                        : 'bg-[#FFF9F5] text-[#737373] border-[#F0E5DD] hover:text-[#202124]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative">
              <div className="flex items-center gap-2.5 px-3.5 py-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] focus-within:border-[#F28C45] focus-within:bg-white transition">
                <MapPin className="w-4 h-4 text-[#F28C45] shrink-0" />
                <input
                  type="text"
                  placeholder="Search hospital, shelter, AIIMS or safe zone..."
                  value={destQuery}
                  onChange={(e) => {
                    setDestQuery(e.target.value);
                    setShowDestDropdown(true);
                  }}
                  onFocus={() => setShowDestDropdown(true)}
                  className="w-full bg-transparent text-sm text-[#202124] placeholder-[#737373]/75 outline-none"
                />
              </div>

              {showDestDropdown && allDestOptions.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-[#F0E5DD] rounded-2xl shadow-xl z-30 max-h-60 overflow-y-auto divide-y divide-[#F0E5DD]">
                  {allDestOptions.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        if (item.id && NETWORK_NODES[item.id]) {
                          onSelectDest(item.id);
                          setCustomDestCoords(null);
                          setCustomDestLabel('');
                        } else if (item.lat && item.lon) {
                          setCustomDestCoords([item.lon, item.lat]);
                          setCustomDestLabel(item.name);
                        }
                        setDestQuery('');
                        setShowDestDropdown(false);
                      }}
                      className="w-full text-left px-4 py-2.5 hover:bg-[#FFF9F5] flex items-center justify-between gap-2 transition"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#202124] truncate">{item.name}</div>
                        <div className="text-xs text-[#737373] truncate">{item.sub}</div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-[#FCE9DD] text-[#E87532] text-[10px] font-bold shrink-0">
                        {item.category}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#FCE9DD]/45 border border-[#F0E5DD] text-xs gap-2">
              <span className="text-[#737373] font-medium shrink-0">Destination:</span>
              <span className="font-bold text-[#202124] text-right break-words">
                {customDestLabel || selectedDestNode?.name || 'Choose destination'}
              </span>
            </div>
          </div>
        </div>

        {/* Live Interactive GPS Map */}
        <div className="raksha-card overflow-hidden">
          <div className="px-4 py-2.5 bg-[#FFF9F5] border-b border-[#F0E5DD] flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[#202124] flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#F28C45]" />
              <span>Live Area &amp; Hazard Map ({selectedDistrict})</span>
            </span>
            <span className="text-[11px] font-semibold text-[#737373]">
              {userGpsCoords
                ? 'Live GPS active'
                : gpsBanner && !gpsBanner.ok
                ? 'GPS denied / unavailable — using manual search'
                : 'Tap Use My GPS for live position'}
            </span>
          </div>
          <div className="h-52 sm:h-64 relative">
            <MapView
              regionCenter={userGpsCoords || mapCenter}
              userGpsCoords={userGpsCoords}
              originCoords={selectedOriginNode ? [selectedOriginNode.lon, selectedOriginNode.lat] : null}
              destCoords={customDestCoords || (selectedDestNode ? [selectedDestNode.lon, selectedDestNode.lat] : null)}
              originName={selectedOriginNode?.name || 'Start'}
              destName={customDestLabel || selectedDestNode?.name || 'Destination'}
              hospitals={hospitals}
              incidents={incidents}
              fitToRegionOnly={true}
            />
          </div>
          {operatingMode !== 'live' && (
            <div className="px-4 py-2 bg-amber-50 border-t border-amber-200 text-[11px] font-semibold text-amber-900">
              Demo / Unverified Data Mode: Some hazard, hospital, and shelter feeds are demonstration or unverified community data.
            </div>
          )}
        </div>

        {/* 3. Travel Type (Issue 14 & 23) */}
        <div className="raksha-card p-5 sm:p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#202124] flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-[#FCE9DD] text-[#E87532] flex items-center justify-center text-xs font-extrabold">
                3
              </span>
              {t(lang, 'travel_type')}
            </h2>
            {isVehicleLocked && (
              <span className="px-2.5 py-0.5 rounded-full bg-[#FCE9DD] text-[#E87532] text-[10px] font-bold">
                Locked to Assigned Unit
              </span>
            )}
          </div>

          <div className={`grid grid-cols-2 ${visibleTravelTypes.length > 2 ? 'sm:grid-cols-4' : 'sm:grid-cols-2'} gap-2.5`}>
            {visibleTravelTypes.map((tr) => {
              const Icon = tr.icon;
              const active = vehicleType === tr.id;
              return (
                <button
                  key={tr.id}
                  type="button"
                  disabled={isVehicleLocked && !active}
                  onClick={() => !isVehicleLocked && onSelectVehicle(tr.id)}
                  className={`flex flex-col items-center text-center p-3 rounded-2xl border transition ${
                    active
                      ? 'bg-[#FCE9DD] border-[#F28C45] text-[#202124] shadow-sm'
                      : 'bg-[#FFF9F5] border-[#F0E5DD] text-[#737373] hover:text-[#202124] hover:border-[#F6B17A]'
                  } ${isVehicleLocked && !active ? 'opacity-45 cursor-not-allowed' : ''}`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center mb-2 ${
                      active ? 'bg-[#F28C45] text-white' : 'bg-white text-[#E87532] border border-[#F0E5DD]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-bold text-[#202124]">{tr.label}</span>
                  <span className="text-[11px] text-[#737373]">{tr.sub}</span>
                  {tr.restricted && (
                    <span className="text-[10px] text-orange-700 font-semibold mt-1 leading-tight">
                      For specially equipped vehicles only. Choose &apos;Car&apos; for a regular car.
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* 5. Emergency Priority & Technical Sliders (Staff / Testing Mode Only) */}
        {userRole !== 'citizen' && (
        <div className="raksha-card p-5 sm:p-6 space-y-3">
          <h2 className="text-sm font-bold text-[#202124] flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-[#FCE9DD] text-[#E87532] flex items-center justify-center text-xs font-extrabold">
              5
            </span>
            {t(lang, 'emergency_priority')}
          </h2>

          <div className={`grid ${visiblePriorities.length >= 4 ? 'grid-cols-2 sm:grid-cols-4' : visiblePriorities.length === 3 ? 'grid-cols-3' : 'grid-cols-2'} gap-2.5`}>
            {visiblePriorities.map((p) => {
              const active = priority === p.id;
              const detected = p.id === 'auto'
                ? autoDetectPriority({ hazardType: disasterType, waterDepthCm: waterDepth, severity: 2 })
                : null;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectPriority(p.id, detected ? detected.severity : p.severity)}
                  className={`p-3 rounded-2xl border text-center transition ${
                    active
                      ? 'bg-[#FCE9DD] border-[#F28C45] text-[#202124] shadow-sm'
                      : 'bg-[#FFF9F5] border-[#F0E5DD] text-[#737373] hover:text-[#202124]'
                  }`}
                >
                  <div className={`text-xs sm:text-sm font-bold ${active ? 'text-[#E87532]' : 'text-[#202124]'}`}>
                    {p.label}
                  </div>
                  <div className="text-[10px] text-[#737373] mt-0.5 hidden sm:block">
                    {detected ? `Detected: ${(detected.id || 'normal').toUpperCase()} (${detected.reason})` : p.desc}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-[#F0E5DD]">
            <button
              type="button"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="flex items-center justify-between w-full text-xs font-semibold text-[#737373] hover:text-[#202124] py-1"
            >
              <span>Optional road condition details</span>
              {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showAdvanced && (
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 text-xs">
                <div>
                  <div className="flex justify-between font-medium text-[#202124] mb-1">
                    <span>Water level</span>
                    <span className="text-[#E87532] font-bold">{waterDepth} cm</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="150"
                    value={waterDepth}
                    onChange={(e) => onChangeWaterDepth(Number(e.target.value))}
                    className="w-full accent-[#F28C45]"
                  />
                </div>
                <div>
                  <div className="flex justify-between font-medium text-[#202124] mb-1">
                    <span>Road damage</span>
                    <span className="text-[#E87532] font-bold">{damageLevel}/10</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="10"
                    step="0.5"
                    value={damageLevel}
                    onChange={(e) => onChangeDamageLevel(Number(e.target.value))}
                    className="w-full accent-[#F28C45]"
                  />
                </div>
                <div>
                  <div className="flex justify-between font-medium text-[#202124] mb-1">
                    <span>Debris on road</span>
                    <span className="text-[#E87532] font-bold">{debrisLevel}/10</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="10"
                    step="0.5"
                    value={debrisLevel}
                    onChange={(e) => onChangeDebrisLevel(Number(e.target.value))}
                    className="w-full accent-[#F28C45]"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
        )}

        {/* Collapsible Advanced Route Options (Manual Hazard Selection & Technical Controls) */}
        <div className="raksha-card p-4 sm:p-5 space-y-3">
          <button
            type="button"
            onClick={() => setShowAdvancedRouteOptions((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-bold text-[#202124]"
          >
            <span className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-[#F28C45]" />
              <span>Advanced Route Options</span>
              <span className="text-[11px] font-medium text-[#737373]">
                (Hazard: {disasterType === 'auto' ? 'Auto-detect' : effectiveHazard.replace(/_/g, ' ')})
              </span>
            </span>
            {showAdvancedRouteOptions ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showAdvancedRouteOptions && (
            <div className="space-y-3 pt-2 border-t border-[#F0E5DD]">
              <div>
                <div className="text-[11px] font-bold text-[#202124] mb-1.5">
                  Contextual Travel Mode <span className="font-normal text-[#737373]">(Automatic by default; does not change account permissions)</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'auto', label: 'Automatic (Default)' },
                    { id: 'mountain', label: 'Mountain Travel' },
                    { id: 'coastal', label: 'Coastal & Flood' },
                    { id: 'urban', label: 'Urban Travel' },
                    { id: 'public_transport', label: 'Public Transport' },
                    { id: 'commercial_fleet', label: 'Commercial Fleet' },
                    ...((currentUser?.role && currentUser.role !== 'citizen') ? [{ id: 'emergency_response', label: 'Emergency Response' }] : []),
                  ].map((tm) => (
                    <button
                      key={tm.id}
                      type="button"
                      onClick={() => setTravelMode(tm.id)}
                      className={`px-2.5 py-1 rounded-xl border text-[11px] font-bold transition ${
                        travelMode === tm.id
                          ? 'bg-[#F28C45] text-white border-[#E87532]'
                          : 'bg-[#FFF9F5] text-[#737373] border-[#F0E5DD] hover:text-[#202124]'
                      }`}
                    >
                      {tm.label}
                    </button>
                  ))}
                </div>
              </div>
              {terrainWarning && (
                <div className="p-3 rounded-2xl bg-yellow-50 border border-yellow-200 text-yellow-900 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-yellow-700" />
                  <span>{terrainWarning}</span>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {HAZARDS.map((h) => {
                  const Icon = h.icon;
                  const active = disasterType === h.id;
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => onSelectDisaster(h.id)}
                      className={`flex items-center gap-2 p-2.5 rounded-2xl border text-left transition ${
                        active
                          ? 'bg-[#FCE9DD] border-[#F28C45] text-[#202124] shadow-sm'
                          : 'bg-[#FFF9F5] border-[#F0E5DD] text-[#737373] hover:text-[#202124] hover:border-[#F6B17A]'
                      }`}
                    >
                      <div
                        className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                          active ? 'bg-[#F28C45] text-white' : 'bg-white text-[#E87532] border border-[#F0E5DD]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-xs font-bold leading-tight">{h.label}</span>
                    </button>
                  );
                })}
              </div>

              {disasterType === 'custom' && (
                <input
                  type="text"
                  placeholder="Describe the hazard briefly (e.g. bridge crack, fallen pole, water)..."
                  value={customHazardText}
                  onChange={(e) => setCustomHazardText(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] text-xs text-[#202124] outline-none focus:border-[#F28C45]"
                />
              )}

              {userRole !== 'citizen' && (
                <div className="pt-2 border-t border-[#F0E5DD] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[#737373]">Technical / Sensor Diagnostics</span>
                    <button
                      type="button"
                      onClick={handleToggleMotionOptIn}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition ${
                        motionOptIn
                          ? 'bg-[#FCE9DD] border-[#F28C45] text-[#E87532]'
                          : 'bg-[#FFF9F5] border-[#F0E5DD] text-[#737373]'
                      }`}
                    >
                      <Smartphone className="w-3 h-3" />
                      <span>{motionOptIn ? 'Motion Check On' : 'Shaking Sensor'}</span>
                    </button>
                  </div>
                  {motionStatus && <div className="text-[11px] text-[#737373]">{motionStatus}</div>}
                  {shakingPrompt && !shakingConfirmed && (
                    <div className="p-2.5 rounded-xl bg-yellow-50 border border-yellow-200 flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-yellow-900">Sudden motion detected. Feel shaking?</span>
                      <div className="flex gap-1.5">
                        <button type="button" onClick={() => { setShakingConfirmed(true); setShakingPrompt(false); }} className="px-2 py-1 rounded-lg bg-[#F28C45] text-white font-bold">Confirm</button>
                        <button type="button" onClick={() => setShakingPrompt(false)} className="px-2 py-1 rounded-lg bg-white border border-[#F0E5DD] text-[#737373]">Ignore</button>
                      </div>
                    </div>
                  )}
                  {disasterType === 'auto' && hazardSuggestion && (
                    <div className="p-2.5 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] text-[11px] text-[#737373]">
                      Model suggestion: <b className="text-[#202124]">{hazardSuggestion.suggested_hazard}</b> ({Math.round((hazardSuggestion.confidence || 0.3) * 100)}%) — {hazardSuggestion.reason}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Far-destination / Out-of-coverage warning before routing */}
        {originToDestKm != null && originToDestKm > 50 && (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-semibold flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              Selected destination is ~{originToDestKm} km from your start location (outside the 50 km local city coverage radius). Consider choosing a closer hospital or shelter.
            </span>
          </div>
        )}

        {/* Primary CTA */}
        <button
          type="submit"
          disabled={isRouting || !hasOriginSelection || !hasDestSelection}
          title={!hasOriginSelection || !hasDestSelection ? 'Select both a starting location and destination first' : 'Find Safe Route'}
          className="w-full py-4 rounded-2xl raksha-btn-primary font-display font-extrabold text-base tracking-wide flex items-center justify-center gap-2.5 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <span>{isRouting ? t(lang, 'calculating') : t(lang, 'find_safe_route')}</span>
          <ArrowRight className="w-5 h-5" />
        </button>
      </form>
    </div>
  );
}
