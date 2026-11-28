import React, { useState, useEffect } from 'react';
import {
  Globe,
  Waves,
  AlertTriangle,
  Radio,
  Building2,
  Truck,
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
      <div className="flex-1 flex items-center justify-center bg-slate-950 text-slate-400 text-sm">
        Loading National River Basin Telemetry...
      </div>
    );
  }

  if (!dashboard) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-slate-950 text-slate-300 p-8 text-center space-y-3">
        <Globe className="w-10 h-10 text-cyan-400" />
        <h2 className="text-lg font-bold text-white">National Basin Backend Unavailable</h2>
        <p className="text-xs text-slate-400 max-w-md">
          Start the FastAPI 3.0 backend to inspect live CWC/IoT river basin aggregations across Ganga, Brahmaputra, Indus, Godavari, Krishna, Mahanadi, Narmada, and Cauvery basins.
        </p>
        <button
          onClick={loadDashboard}
          className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  const summary = dashboard.summary || {};

  return (
    <div className="flex-1 overflow-y-auto bg-slate-950 text-slate-100 p-4 sm:p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-400">
              <Globe className="w-4 h-4" />
              <span>National Flood &amp; Basin Monitoring Command (8 Major Indian River Basins)</span>
            </div>
            <h1 className="text-2xl font-black text-white mt-1">
              National Hydrological &amp; Rescue Readiness Grid
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Mode: <b className="text-cyan-300 uppercase">{dashboard.mode}</b> • Only basins with live sensor/feed telemetry are marked Actively Monitored.
            </p>
          </div>
          <button
            onClick={loadDashboard}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold flex items-center gap-2"
          >
            <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
            <span>Refresh National Grid</span>
          </button>
        </div>

        {/* National KPI Row */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
            <div className="text-[11px] text-slate-400">Monitored Basins</div>
            <div className="text-2xl font-black font-mono text-cyan-400 mt-1">
              {summary.actively_monitored_basins} / {summary.total_basins}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
            <div className="text-[11px] text-slate-400">Active Incidents</div>
            <div className="text-2xl font-black font-mono text-rose-400 mt-1">{summary.active_incidents}</div>
          </div>
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
            <div className="text-[11px] text-slate-400">Active Rescue Ops</div>
            <div className="text-2xl font-black font-mono text-amber-400 mt-1">{summary.active_rescue_operations}</div>
          </div>
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
            <div className="text-[11px] text-slate-400">Online Stations</div>
            <div className="text-2xl font-black font-mono text-emerald-400 mt-1">
              {summary.online_sensors} / {summary.total_sensors}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800">
            <div className="text-[11px] text-slate-400">Shelter Beds Free</div>
            <div className="text-2xl font-black font-mono text-white mt-1">
              {summary.total_shelter_beds_available}
            </div>
            <div className="text-[10px] text-slate-400">
              Avg ETA: {summary.avg_response_eta_min != null ? `${summary.avg_response_eta_min}m` : 'No active missions'}
            </div>
          </div>
        </div>

        {/* Drilldown Breadcrumb */}
        <div className="flex items-center gap-2 text-xs bg-slate-900/70 border border-slate-800 rounded-xl px-4 py-2.5">
          <button
            onClick={() => {
              setSelectedBasin(null);
              setSelectedDistrict(null);
            }}
            className={`font-bold ${!selectedBasin ? 'text-cyan-400' : 'text-slate-400 hover:text-white'}`}
          >
            India (All 8 Basins)
          </button>
          {selectedBasin && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
              <button
                onClick={() => setSelectedDistrict(null)}
                className={`font-bold ${!selectedDistrict ? 'text-cyan-400' : 'text-slate-400 hover:text-white'}`}
              >
                {selectedBasin.name}
              </button>
            </>
          )}
          {selectedDistrict && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
              <span className="font-bold text-cyan-400">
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
                className="p-4 rounded-2xl bg-slate-900 border border-slate-800 hover:border-cyan-500/60 cursor-pointer transition space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-sm text-white">{b.name}</h3>
                    <p className="text-[11px] text-slate-400 line-clamp-1">{b.states.join(', ')}</p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      b.risk_level === 'HIGH'
                        ? 'bg-rose-950 text-rose-300 border border-rose-800'
                        : b.risk_level === 'MODERATE'
                        ? 'bg-amber-950 text-amber-300 border border-amber-800'
                        : b.risk_level === 'UNMONITORED'
                        ? 'bg-slate-800 text-slate-400 border border-slate-700'
                        : 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                    }`}
                  >
                    {b.risk_level}
                  </span>
                </div>

                <div className="text-[11px] flex items-center gap-1.5">
                  {b.actively_monitored ? (
                    <span className="text-emerald-400 flex items-center gap-1 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Actively Monitored
                    </span>
                  ) : (
                    <span className="text-slate-500 flex items-center gap-1">
                      <HelpCircle className="w-3.5 h-3.5" /> Baseline Only (No Live Feed)
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono bg-slate-950/70 p-2.5 rounded-xl border border-slate-800">
                  <div>
                    <span className="text-slate-500 block text-[9px]">Incidents</span>
                    <span className="font-bold text-white">{b.active_incidents}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[9px]">Stations Online</span>
                    <span className="font-bold text-cyan-300">
                      {b.online_sensors}/{b.total_sensors}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[9px]">Rain Intensity</span>
                    <span className="font-bold text-slate-200">
                      {b.rainfall_intensity_mm_h != null ? `${b.rainfall_intensity_mm_h} mm/h` : 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[9px]">Shelter Free</span>
                    <span className="font-bold text-emerald-300">{b.shelter_capacity_available}</span>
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
              className="text-xs text-cyan-400 hover:underline flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to All Basins
            </button>

            {selectedBasin.districts.length === 0 ? (
              <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 text-center text-xs text-slate-400">
                No district monitoring stations connected in {selectedBasin.name} yet. States covered: {selectedBasin.states.join(', ')}.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {selectedBasin.districts.map((d) => (
                  <div
                    key={d.region_id}
                    className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="font-bold text-white text-base">{d.district}</h3>
                        <p className="text-xs text-slate-400">{d.state}</p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          d.actively_monitored
                            ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {d.actively_monitored ? 'ACTIVELY MONITORED' : 'NO LIVE TELEMETRY'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-300">
                      Active Incidents: <b>{d.active_incidents}</b> • Monitoring Stations: <b>{d.stations.length}</b>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setSelectedDistrict(d)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white"
                      >
                        Inspect Stations
                      </button>
                      <button
                        onClick={() => onDeployRegion(d.region_id)}
                        className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-xs font-bold text-white"
                      >
                        Open Tactical Map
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
              className="text-xs text-cyan-400 hover:underline flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to {selectedBasin.name}
            </button>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {selectedDistrict.stations.length === 0 ? (
                <div className="col-span-2 p-6 rounded-2xl bg-slate-900 border border-slate-800 text-center text-xs text-slate-400">
                  No local IoT/CWC stations registered for {selectedDistrict.district}.
                </div>
              ) : (
                selectedDistrict.stations.map((st) => (
                  <div key={st.id} className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white">{st.name}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          st.computed_status === 'online'
                            ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                            : st.computed_status === 'delayed'
                            ? 'bg-amber-950 text-amber-300 border border-amber-800'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {st.computed_status}
                      </span>
                    </div>
                    <div className="text-slate-400 font-mono text-[11px]">
                      ID: {st.id} • Type: {st.sensor_type} • Gateway: {st.gateway_id || 'N/A'}
                    </div>
                    <div className="text-slate-300">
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
