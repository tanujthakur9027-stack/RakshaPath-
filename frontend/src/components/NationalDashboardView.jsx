import React, { useState, useEffect } from 'react';
import {
  Globe,
  ChevronRight,
  ArrowLeft,
  RefreshCw,
  CheckCircle2,
  HelpCircle,
} from 'lucide-react';
import { api } from '../api/client';

export default function NationalDashboardView({ onDeployRegion = () => {} }) {
  const [dashboard, setDashboard] = useState(null);
  const [selectedBasin, setSelectedBasin] = useState(null);
  const [selectedDistrict, setSelectedDistrict] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadDashboard = async () => {
    setLoading(true);
    let data = await api.getNationalDashboard();
    if (data && data.summary?.actively_monitored_basins === 0) {
      await api.getLiveWeather('prayagraj');
      data = await api.getNationalDashboard();
    }
    setDashboard(data);
    setLoading(false);
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading && !dashboard) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#FFF9F5] text-[#737373] text-sm">
        Loading National River Basin Telemetry...
      </div>
    );
  }

  if (!dashboard) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-[#FFF9F5] text-[#202124] p-8 text-center space-y-3">
        <Globe className="w-10 h-10 text-[#F28C45]" />
        <h2 className="text-lg font-bold">National Basin Backend Unavailable</h2>
        <p className="text-xs text-[#737373] max-w-md">
          Start or reconnect the FastAPI 3.0 backend to inspect river basin aggregations across Ganga, Brahmaputra, Indus, Godavari, Krishna, Mahanadi, Narmada, and Cauvery basins.
        </p>
        <button
          onClick={loadDashboard}
          className="px-4 py-2 rounded-xl raksha-btn-primary text-xs font-bold"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  const summary = dashboard.summary || {};

  return (
    <div className="flex-1 overflow-y-auto bg-[#FFF9F5] text-[#202124] p-4 sm:p-6 pb-24 md:pb-12">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#F0E5DD] pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#E87532]">
              <Globe className="w-4 h-4" />
              <span>National Flood &amp; Basin Monitoring Command (8 Major River Basins)</span>
            </div>
            <h1 className="font-display text-2xl font-extrabold text-[#202124] mt-1">
              National Hydrological &amp; Rescue Readiness Grid
            </h1>
            <p className="text-xs text-[#737373] mt-0.5">
              Mode: <b className="text-[#E87532] uppercase">{dashboard.mode}</b> • Only basins with live sensor/feed telemetry are marked Actively Monitored.
            </p>
          </div>
          <button
            onClick={loadDashboard}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#FCE9DD]/40 border border-[#F0E5DD] text-xs font-bold flex items-center gap-2 shadow-sm"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#F28C45]" />
            <span>Refresh National Grid</span>
          </button>
        </div>

        {/* National KPI Row */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div className="raksha-card p-4">
            <div className="text-[11px] text-[#737373]">Monitored Basins</div>
            <div className="text-2xl font-extrabold font-mono text-[#E87532] mt-1">
              {summary.actively_monitored_basins} / {summary.total_basins}
            </div>
          </div>
          <div className="raksha-card p-4">
            <div className="text-[11px] text-[#737373]">Active Incidents</div>
            <div className="text-2xl font-extrabold font-mono text-red-600 mt-1">{summary.active_incidents}</div>
          </div>
          <div className="raksha-card p-4">
            <div className="text-[11px] text-[#737373]">Active Rescue Ops</div>
            <div className="text-2xl font-extrabold font-mono text-[#F28C45] mt-1">{summary.active_rescue_operations}</div>
          </div>
          <div className="raksha-card p-4">
            <div className="text-[11px] text-[#737373]">Online Stations</div>
            <div className="text-2xl font-extrabold font-mono text-emerald-700 mt-1">
              {summary.online_sensors} / {summary.total_sensors}
            </div>
          </div>
          <div className="raksha-card p-4">
            <div className="text-[11px] text-[#737373]">Shelter Beds Free</div>
            <div className="text-2xl font-extrabold font-mono text-[#202124] mt-1">
              {summary.total_shelter_beds_available > 0 ? summary.total_shelter_beds_available : 'No data'}
            </div>
            <div className="text-[10px] text-[#737373]">
              Avg ETA (active missions): {summary.avg_response_eta_min != null ? `${summary.avg_response_eta_min}m` : 'No active missions'}
            </div>
          </div>
        </div>

        {/* Drilldown Breadcrumb */}
        <div className="flex items-center gap-2 text-xs bg-white border border-[#F0E5DD] rounded-2xl px-4 py-2.5 shadow-sm">
          <button
            onClick={() => {
              setSelectedBasin(null);
              setSelectedDistrict(null);
            }}
            className={`font-bold ${!selectedBasin ? 'text-[#E87532]' : 'text-[#737373] hover:text-[#202124]'}`}
          >
            India (All 8 Basins)
          </button>
          {selectedBasin && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-[#737373]" />
              <button
                onClick={() => setSelectedDistrict(null)}
                className={`font-bold ${!selectedDistrict ? 'text-[#E87532]' : 'text-[#737373] hover:text-[#202124]'}`}
              >
                {selectedBasin.name}
              </button>
            </>
          )}
          {selectedDistrict && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-[#737373]" />
              <span className="font-bold text-[#E87532]">
                {selectedDistrict.state} → {selectedDistrict.district}
              </span>
            </>
          )}
        </div>

        {/* Level 1: 8 Major River Basins Grid */}
        {!selectedBasin && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {(dashboard.basins || []).map((b) => (
              <div
                key={b.basin_id}
                onClick={() => setSelectedBasin(b)}
                className="raksha-card p-4 hover:border-[#F28C45] cursor-pointer transition space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-sm text-[#202124]">{b.name}</h3>
                    <p className="text-[11px] text-[#737373] break-words">{b.states.join(', ')}</p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                      b.risk_level === 'HIGH'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : b.risk_level === 'MODERATE'
                        ? 'bg-yellow-50 text-yellow-800 border-yellow-200'
                        : b.risk_level === 'UNMONITORED' || !b.actively_monitored
                        ? 'bg-slate-100 text-[#737373] border-[#F0E5DD]'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {!b.actively_monitored && b.risk_level === 'LOW' ? 'Baseline risk (no live feed)' : b.risk_level}
                  </span>
                </div>

                <div className="text-[11px] flex items-center gap-1.5">
                  {b.actively_monitored ? (
                    <span className="text-emerald-700 flex items-center gap-1 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Actively Monitored
                    </span>
                  ) : (
                    <span className="text-[#737373] flex items-center gap-1">
                      <HelpCircle className="w-3.5 h-3.5" /> Baseline Only (No Live Feed)
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono bg-[#FFF9F5] p-2.5 rounded-xl border border-[#F0E5DD]">
                  <div>
                    <span className="text-[#737373] block text-[9px]">Incidents</span>
                    <span className="font-bold text-[#202124]">{b.active_incidents}</span>
                  </div>
                  <div>
                    <span className="text-[#737373] block text-[9px]">Stations Online</span>
                    <span className="font-bold text-[#E87532]">
                      {b.online_sensors}/{b.total_sensors}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#737373] block text-[9px]">Rain Intensity</span>
                    <span className="font-bold text-[#202124]">
                      {b.rainfall_intensity_mm_h != null ? `${b.rainfall_intensity_mm_h} mm/h` : 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#737373] block text-[9px]">Shelter Free</span>
                    <span className={`font-bold ${b.shelter_capacity_available > 0 ? 'text-emerald-700' : 'text-[#737373]'}`}>
                      {b.shelter_capacity_available > 0 ? b.shelter_capacity_available : 'No data'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Level 2: Basin -> State / District Drilldown */}
        {selectedBasin && !selectedDistrict && (
          <div className="space-y-4">
            <button
              onClick={() => setSelectedBasin(null)}
              className="text-xs font-bold text-[#E87532] hover:underline flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to All Basins
            </button>

            {selectedBasin.districts.length === 0 ? (
              <div className="raksha-card p-6 text-center text-xs text-[#737373]">
                No district monitoring stations connected in {selectedBasin.name} yet. States covered: {selectedBasin.states.join(', ')}.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {selectedBasin.districts.map((d) => (
                  <div
                    key={d.region_id}
                    className="raksha-card p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="font-bold text-[#202124] text-base">{d.district}</h3>
                        <p className="text-xs text-[#737373]">{d.state}</p>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                          d.actively_monitored
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-[#737373] border-[#F0E5DD]'
                        }`}
                      >
                        {d.actively_monitored ? 'ACTIVELY MONITORED' : 'NO LIVE TELEMETRY'}
                      </span>
                    </div>
                    <div className="text-xs text-[#737373]">
                      Active Incidents: <b className="text-[#202124]">{d.active_incidents}</b> • Monitoring Stations: <b className="text-[#202124]">{d.stations.length}</b>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setSelectedDistrict(d)}
                        className="px-3.5 py-2 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] hover:border-[#F28C45] text-xs font-bold text-[#202124]"
                      >
                        Inspect Stations
                      </button>
                      <button
                        onClick={() => onDeployRegion(d.region_id)}
                        className="px-3.5 py-2 rounded-xl raksha-btn-primary text-xs font-bold"
                      >
                        Open Command Map
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Level 3: District -> Local Monitoring Stations */}
        {selectedDistrict && (
          <div className="space-y-4">
            <button
              onClick={() => setSelectedDistrict(null)}
              className="text-xs font-bold text-[#E87532] hover:underline flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to {selectedBasin.name}
            </button>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {selectedDistrict.stations.length === 0 ? (
                <div className="col-span-2 raksha-card p-6 text-center text-xs text-[#737373]">
                  No local IoT/CWC stations registered for {selectedDistrict.district}.
                </div>
              ) : (
                selectedDistrict.stations.map((st) => (
                  <div key={st.id} className="raksha-card p-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#202124]">{st.name}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                          st.computed_status === 'online'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : st.computed_status === 'delayed'
                            ? 'bg-yellow-50 text-yellow-800 border-yellow-200'
                            : 'bg-slate-100 text-[#737373] border-[#F0E5DD]'
                        }`}
                      >
                        {st.computed_status === 'offline' ? 'OFFLINE (NO HARDWARE)' : st.computed_status}
                      </span>
                    </div>
                    <div className="text-[#737373] font-mono text-[11px]">
                      ID: {st.id} • Type: {st.sensor_type} • Gateway: {st.gateway_id || 'N/A'}
                    </div>
                    <div className="text-[#202124]">
                      Coordinates: {st.lat}, {st.lon} • Last Heartbeat: {st.last_heartbeat_at || 'Never'}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
