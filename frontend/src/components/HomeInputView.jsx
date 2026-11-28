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
  Car,
  Ambulance,
  Truck,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Building2,
  Home,
  Navigation,
  PhoneCall,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { CITY_PRESETS, NETWORK_NODES } from '../api/embeddedEngine';
import { api } from '../api/client';

const HAZARDS = [
  { id: 'flood', label: 'Flood', icon: Waves },
  { id: 'urban_waterlogging', label: 'Waterlogging', icon: Droplets },
  { id: 'severe_rainfall', label: 'Severe Rain', icon: CloudRain },
  { id: 'cyclone', label: 'Cyclone', icon: Wind },
  { id: 'landslide', label: 'Landslide', icon: Mountain },
  { id: 'earthquake', label: 'Earthquake', icon: Activity },
];

const TRAVEL_TYPES = [
  { id: 'walking', label: 'Walking', sub: 'On foot', icon: Footprints },
  { id: 'car', label: 'Car', sub: 'Private car', icon: Car },
  { id: 'ambulance', label: 'Ambulance', sub: 'Medical EMS', icon: Ambulance },
  { id: 'ndrf_truck', label: 'Rescue Vehicle', sub: 'Heavy 4x4', icon: Truck },
];

const PRIORITIES = [
  { id: 'normal', label: 'Normal', severity: 2, desc: 'Standard safe travel' },
  { id: 'urgent', label: 'Urgent', severity: 3, desc: 'Priority bypass' },
  { id: 'critical', label: 'Critical', severity: 5, desc: 'Life-safety dispatch' },
];

export default function HomeInputView({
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
  priority = 'normal',
  onSelectPriority = () => {},
  waterDepth,
  onChangeWaterDepth,
  damageLevel,
  onChangeDamageLevel,
  debrisLevel,
  onChangeDebrisLevel,
  hospitals = [],
  onFindSafeRoute,
  onOpenSOS,
}) {
  const [originQuery, setOriginQuery] = useState('');
  const [showOriginDropdown, setShowOriginDropdown] = useState(false);
  const [usingLiveGps, setUsingLiveGps] = useState(false);

  const [destQuery, setDestQuery] = useState('');
  const [destFilter, setDestFilter] = useState('all'); // 'all' | 'Hospital' | 'Relief Shelter' | 'landmark'
  const [showDestDropdown, setShowDestDropdown] = useState(false);
  const [shelters, setShelters] = useState([]);
  const [customDestCoords, setCustomDestCoords] = useState(null);
  const [customDestLabel, setCustomDestLabel] = useState('');

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [formError, setFormError] = useState('');
  const [isRouting, setIsRouting] = useState(false);

  // Load verified city shelters for destination suggestions
  useEffect(() => {
    let active = true;
    api.getShelters(currentCityId).then((list) => {
      if (active) setShelters(Array.isArray(list) ? list : []);
    });
    return () => {
      active = false;
    };
  }, [currentCityId]);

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
      sub: `Verified Shelter • ${s.available_capacity ?? s.capacity ?? 'Open'} beds`,
      category: 'Relief Shelter',
      lat: s.lat,
      lon: s.lon,
      district: selectedDistrict,
      kind: 'Relief Shelter',
    }));

    const hospOpts = (hospitals || [])
      .filter((h) => h.lat && h.lon && !nodeOpts.some((n) => n.name === h.name))
      .map((h) => ({
        key: `HP_${h.id || h.name}`,
        id: null,
        name: h.name,
        sub: `${selectedDistrict} • Emergency Hospital`,
        category: 'Hospital',
        lat: h.lat,
        lon: h.lon,
        district: selectedDistrict,
        kind: 'Hospital',
      }));

    const combined = [...hospOpts, ...shelterOpts, ...nodeOpts];
    const filteredByTab =
      destFilter === 'all' ? combined : combined.filter((item) => item.kind === destFilter);

    const cityFirst = [
      ...filteredByTab.filter((i) => i.district === selectedDistrict),
      ...filteredByTab.filter((i) => i.district !== selectedDistrict),
    ];

    if (!destQuery.trim()) return cityFirst.slice(0, 9);
    const q = destQuery.toLowerCase();
    return combined
      .filter((item) => destFilter === 'all' || item.kind === destFilter)
      .filter((item) => item.name.toLowerCase().includes(q) || item.sub.toLowerCase().includes(q))
      .slice(0, 9);
  }, [shelters, hospitals, destFilter, destQuery, selectedDistrict]);

  const selectedOriginNode = NETWORK_NODES[originNodeId];
  const selectedDestNode = NETWORK_NODES[destNodeId];

  const handleUseMyGps = async () => {
    setFormError('');
    setUsingLiveGps(true);
    await onGeolocate?.();
    setShowOriginDropdown(false);
  };

  const handleFindRouteClick = async (e) => {
    e.preventDefault();
    setFormError('');

    const hasOrigin = (usingLiveGps && userGpsCoords) || selectedOriginNode;
    const hasDest = customDestCoords || selectedDestNode;
    if (!hasOrigin || !hasDest) {
      setFormError('Please select both a starting location and a destination.');
      return;
    }

    setIsRouting(true);
    try {
      await onFindSafeRoute?.({
        originCoords: usingLiveGps && userGpsCoords ? userGpsCoords : null,
        destCoords: customDestCoords,
        destLabel: customDestLabel || selectedDestNode?.name,
        usingLiveGps,
      });
    } finally {
      setIsRouting(false);
    }
  };

  const firstName = currentUser?.display_name?.split(' ')[0];

  return (
    <div className="flex-1 overflow-y-auto bg-[#FFF9F5] pb-24 md:pb-12">
      {/* Soft Peach Hero Greeting Banner (IMAGE 1 Screen 2 Inspiration) */}
      <div className="raksha-peach-banner px-4 sm:px-6 pt-6 pb-8 border-b border-[#F0E5DD]">
        <div className="max-w-2xl mx-auto">
          <div className="flex items-center justify-between gap-3 mb-4">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#F0E5DD] text-xs font-semibold text-[#E87532] shadow-sm">
              <Navigation className="w-3.5 h-3.5" />
              <span>Emergency Safe Navigation</span>
            </span>

            {/* Clean City Selector */}
            <div className="flex items-center gap-2">
              <label htmlFor="city-select-home" className="sr-only">Select City</label>
              <select
                id="city-select-home"
                value={currentCityId}
                onChange={(e) => {
                  setUsingLiveGps(false);
                  setCustomDestCoords(null);
                  setCustomDestLabel('');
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
          </div>

          <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-[#202124] tracking-tight">
            Hello! Welcome to RakshaPath
          </h1>
          <p className="text-sm sm:text-base text-[#737373] mt-1.5">
            Let&apos;s find a safer route for your journey
            {firstName ? `, ${firstName}` : ''}.
          </p>
        </div>
      </div>

      {/* Main Clean Ride-Booking Style Trip Card */}
      <form onSubmit={handleFindRouteClick} className="max-w-2xl mx-auto px-4 sm:px-6 -mt-4 space-y-5">
        {formError && (
          <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {/* Section 1 & 2: Location & Destination Card */}
        <div className="raksha-card p-5 sm:p-6 space-y-5">
          {/* 1. Current Location */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#202124] flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-[#FCE9DD] text-[#E87532] flex items-center justify-center text-xs font-extrabold">
                  1
                </span>
                Current Location
              </h2>
              <button
                type="button"
                onClick={handleUseMyGps}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FCE9DD] hover:bg-[#F6B17A]/35 text-[#E87532] text-xs font-bold transition border border-[#F6B17A]/60"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>Use My GPS</span>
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
                  placeholder="Search your starting road, bridge or landmark..."
                  value={originQuery}
                  onChange={(e) => {
                    setOriginQuery(e.target.value);
                    setShowOriginDropdown(true);
                  }}
                  onFocus={() => setShowOriginDropdown(true)}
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

            {/* Selected Location Pill */}
            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#FCE9DD]/45 border border-[#F0E5DD] text-xs">
              <span className="text-[#737373] font-medium">Selected start:</span>
              <span className="font-bold text-[#202124] truncate max-w-[70%]">
                {usingLiveGps && userGpsCoords
                  ? `Live GPS (${userGpsCoords[1].toFixed(4)}, ${userGpsCoords[0].toFixed(4)})`
                  : selectedOriginNode?.name || 'Choose start location'}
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
                Destination
              </h2>

              <div className="flex items-center gap-1">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'Hospital', label: 'Hospitals', icon: Building2 },
                  { id: 'Relief Shelter', label: 'Shelters', icon: Home },
                  { id: 'landmark', label: 'Landmarks', icon: MapPin },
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

            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#FCE9DD]/45 border border-[#F0E5DD] text-xs">
              <span className="text-[#737373] font-medium">Destination:</span>
              <span className="font-bold text-[#202124] truncate max-w-[70%]">
                {customDestLabel || selectedDestNode?.name || 'Choose destination'}
              </span>
            </div>
          </div>
        </div>

        {/* 3. Hazard Type */}
        <div className="raksha-card p-5 sm:p-6 space-y-3">
          <h2 className="text-sm font-bold text-[#202124] flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-[#FCE9DD] text-[#E87532] flex items-center justify-center text-xs font-extrabold">
              3
            </span>
            Hazard Type
          </h2>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {HAZARDS.map((h) => {
              const Icon = h.icon;
              const active = disasterType === h.id;
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => onSelectDisaster(h.id)}
                  className={`flex items-center gap-2.5 p-3 rounded-2xl border text-left transition ${
                    active
                      ? 'bg-[#FCE9DD] border-[#F28C45] text-[#202124] shadow-sm'
                      : 'bg-[#FFF9F5] border-[#F0E5DD] text-[#737373] hover:text-[#202124] hover:border-[#F6B17A]'
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      active ? 'bg-[#F28C45] text-white' : 'bg-white text-[#E87532] border border-[#F0E5DD]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="text-xs sm:text-sm font-bold">{h.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 4. Travel Type */}
        <div className="raksha-card p-5 sm:p-6 space-y-3">
          <h2 className="text-sm font-bold text-[#202124] flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-[#FCE9DD] text-[#E87532] flex items-center justify-center text-xs font-extrabold">
              4
            </span>
            Travel Type
          </h2>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {TRAVEL_TYPES.map((t) => {
              const Icon = t.icon;
              const active = vehicleType === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectVehicle(t.id)}
                  className={`flex flex-col items-center text-center p-3 rounded-2xl border transition ${
                    active
                      ? 'bg-[#FCE9DD] border-[#F28C45] text-[#202124] shadow-sm'
                      : 'bg-[#FFF9F5] border-[#F0E5DD] text-[#737373] hover:text-[#202124] hover:border-[#F6B17A]'
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center mb-2 ${
                      active ? 'bg-[#F28C45] text-white' : 'bg-white text-[#E87532] border border-[#F0E5DD]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-bold text-[#202124]">{t.label}</span>
                  <span className="text-[11px] text-[#737373]">{t.sub}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 5. Emergency Priority */}
        <div className="raksha-card p-5 sm:p-6 space-y-3">
          <h2 className="text-sm font-bold text-[#202124] flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-[#FCE9DD] text-[#E87532] flex items-center justify-center text-xs font-extrabold">
              5
            </span>
            Emergency Priority
          </h2>

          <div className="grid grid-cols-3 gap-2.5">
            {PRIORITIES.map((p) => {
              const active = priority === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectPriority(p.id, p.severity)}
                  className={`p-3 rounded-2xl border text-center transition ${
                    active
                      ? 'bg-[#FCE9DD] border-[#F28C45] text-[#202124] shadow-sm'
                      : 'bg-[#FFF9F5] border-[#F0E5DD] text-[#737373] hover:text-[#202124]'
                  }`}
                >
                  <div className={`text-xs sm:text-sm font-bold ${active ? 'text-[#E87532]' : 'text-[#202124]'}`}>
                    {p.label}
                  </div>
                  <div className="text-[10px] text-[#737373] mt-0.5 hidden sm:block">{p.desc}</div>
                </button>
              );
            })}
          </div>

          {/* Optional expandable section */}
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

        {/* Primary CTA */}
        <button
          type="submit"
          disabled={isRouting}
          className="w-full py-4 rounded-2xl raksha-btn-primary font-display font-extrabold text-base tracking-wide flex items-center justify-center gap-2.5 disabled:opacity-60"
        >
          <span>{isRouting ? 'CALCULATING SAFE ROUTE...' : 'FIND SAFE ROUTE'}</span>
          <ArrowRight className="w-5 h-5" />
        </button>

        {/* Simple Citizen SOS Bar */}
        <div className="flex items-center justify-between px-4 py-3.5 rounded-2xl bg-white border border-[#F0E5DD]">
          <div>
            <div className="text-xs font-bold text-[#202124]">Trapped or need immediate rescue?</div>
            <div className="text-[11px] text-[#737373]">Send live GPS alert or call 112 / 108</div>
          </div>
          <button
            type="button"
            onClick={onOpenSOS}
            className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 transition shrink-0"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>One-Tap SOS</span>
          </button>
        </div>
      </form>
    </div>
  );
}
