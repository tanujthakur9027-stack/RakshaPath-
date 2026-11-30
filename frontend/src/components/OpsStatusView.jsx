import React, { useState, useEffect, useCallback } from 'react';
import {
  Server,
  Radio,
  Cpu,
  RefreshCw,
  Wifi,
  ShieldCheck,
  Database,
  Send,
  Layers,
} from 'lucide-react';
import { api } from '../api/client';
import { formatTimestampIST } from '../api/reportUtils';

export default function OpsStatusView({
  regionId = 'lucknow',
  operatingMode = 'hybrid',
  onModeChanged = () => {},
  wsStatus = 'disconnected',
}) {
  const [ops, setOps] = useState(null);
  const [sensorsData, setSensorsData] = useState({ sensors: [], external_sources: [] });
  const [regionalWeather, setRegionalWeather] = useState(null);
  const [comparison, setComparison] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [syncing, setSyncing] = useState(false);
  const [ingestSensorId, setIngestSensorId] = useState('IOT-LKO-GOMTI-01');
  const [ingestLevel, setIngestLevel] = useState('84.85');
  const [ingestRain, setIngestRain] = useState('28.0');
  const [statusMsg, setStatusMsg] = useState('');

  const loadAll = useCallback(async () => {
    const [o, s, c, w] = await Promise.all([
      api.getOpsStatus(),
      api.getSensors(regionId),
      api.getModeComparison(),
      api.getLiveWeather(regionId),
    ]);
    setOps(o);
    setSensorsData(s);
    if (s?.sensors?.length > 0 && !s.sensors.some((x) => x.id === ingestSensorId)) {
      setIngestSensorId(s.sensors[0].id);
    }
    setComparison(c);
    setRegionalWeather(w);

    try {
      const aud = await api.getAuditLogs(25);
      setAuditLogs(aud.logs || []);
    } catch {
      setAuditLogs([]);
    }
  }, [regionId, ingestSensorId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleModeSwitch = async (mode) => {
    try {
      let confirmPhrase = '';
      if (mode === 'live' && typeof window !== 'undefined' && typeof window.prompt === 'function') {
        const typed = window.prompt(
          'LIVE mode preflight: official feeds/sensors/adapters may not be configured. Type "ENABLE LIVE" to confirm switching to LIVE mode:'
        );
        if (typed !== 'ENABLE LIVE') {
          setStatusMsg('LIVE mode switch cancelled (confirmation "ENABLE LIVE" required).');
          return;
        }
        confirmPhrase = typed;
      }
      const res = await api.setOperatingMode(mode, `Switched from Ops Console`, regionId, {
        enforce_preflight: mode === 'live',
        confirm_phrase: confirmPhrase,
      });
      onModeChanged(mode);
      setOps((prev) => (prev ? { ...prev, operating_mode: { ...(prev.operating_mode || {}), mode } } : prev));
      setStatusMsg(
        `Operating mode switched to ${mode.toUpperCase()}${
          mode === 'live' ? ' — Synthetic scenarios hidden; live Open-Meteo & verified reports active.' : ''
        }`
      );
      await loadAll();
      return res;
    } catch (err) {
      setStatusMsg(`Mode switch failed: ${err.message}`);
    }
  };

  const handleSyncExternal = async () => {
    setSyncing(true);
    try {
      const res = await api.syncExternalSensors(regionId);
      setStatusMsg(`Synced external sources for ${regionId} at ${new Date(res.synced_at).toLocaleTimeString()}`);
      await loadAll();
    } catch (err) {
      setStatusMsg(`Sync failed: ${err.message}`);
    } finally {
      setSyncing(false);
    }
  };

  const activeMode = ops?.operating_mode?.mode || operatingMode;

  const handleTestIngest = async (e) => {
    e.preventDefault();
    if (activeMode !== 'simulation') {
      setStatusMsg('Synthetic telemetry ingestion is allowed only in SIMULATION mode (disabled in HYBRID/LIVE).');
      return;
    }
    try {
      const res = await api.ingestSensorObservation(ingestSensorId, {
        water_level_m: Number(ingestLevel),
        rainfall_mm_h: Number(ingestRain),
        metadata: { source: 'ops_test_ingest', is_synthetic: true },
      });
      setStatusMsg(
        `Ingested ${ingestSensorId}: ${ingestLevel}m${res.abnormal_change ? ' [ABNORMAL RATE-OF-RISE DETECTED]' : ''}`
      );
      await loadAll();
    } catch (err) {
      setStatusMsg(`Ingest error: ${err.message}`);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#FFF9F5] text-[#202124] p-4 sm:p-6 pb-24 md:pb-12">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#F0E5DD] pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#E87532]">
              <Server className="w-4 h-4" />
              <span>Operational Reliability, Sensors &amp; Simulation-to-Live Control</span>
            </div>
            <h1 className="font-display text-2xl font-extrabold text-[#202124] mt-1">
              System Health, Data Adapters &amp; Telemetry Hub
            </h1>
          </div>
          <button
            onClick={handleSyncExternal}
            disabled={syncing}
            className="px-4 py-2.5 rounded-2xl raksha-btn-primary text-xs font-bold flex items-center gap-2"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing Live Feeds...' : 'Sync External Sources'}</span>
          </button>
        </div>

        {statusMsg && (
          <div className="p-3.5 rounded-2xl bg-[#FCE9DD] border border-[#F6B17A] text-xs text-[#202124] font-semibold">
            {statusMsg}
          </div>
        )}

        {/* Operating Mode Switcher */}
        <div className="raksha-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[#202124] flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#F28C45]" />
                Simulation-to-Live Operating Mode
              </h2>
              <p className="text-xs text-[#737373] mt-0.5">
                Synthetic scenarios are strictly isolated from Live Mode predictions and audits.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {['simulation', 'hybrid', 'live'].map((m) => (
                <button
                  key={m}
                  onClick={() => handleModeSwitch(m)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase border transition ${
                    (ops?.operating_mode?.mode || operatingMode) === m
                      ? m === 'live'
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : m === 'hybrid'
                        ? 'bg-[#F28C45] border-[#E87532] text-white'
                        : 'bg-[#202124] border-[#202124] text-white'
                      : 'bg-[#FFF9F5] border-[#F0E5DD] text-[#737373] hover:text-[#202124]'
                  }`}
                >
                  {m} Mode
                </button>
              ))}
            </div>
          </div>

          {comparison && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono pt-3 border-t border-[#F0E5DD]">
              <div className="p-3 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD]">
                <span className="text-[#737373] text-[10px] block">SimPy P90 Latency</span>
                <span className="font-bold text-[#E87532]">
                  {comparison.simulated_benchmark?.raksh_path?.p90_response_time_minutes != null
                    ? `${comparison.simulated_benchmark.raksh_path.p90_response_time_minutes} min`
                    : 'No run this session'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD]">
                <span className="text-[#737373] text-[10px] block">Live Incidents</span>
                <span className="font-bold text-emerald-700">
                  {comparison.live_vs_simulation_counts?.live_incidents_total ?? 0}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD]">
                <span className="text-[#737373] text-[10px] block">Sim Incidents</span>
                <span className="font-bold text-[#202124]">
                  {activeMode === 'live'
                    ? 'Hidden (LIVE mode)'
                    : comparison.live_vs_simulation_counts?.simulation_incidents_total ?? 0}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD]">
                <span className="text-[#737373] text-[10px] block">Observed Avg ETA</span>
                <span className="font-bold text-[#202124]">
                  {comparison.live_vs_simulation_counts?.observed_avg_mission_eta_min != null
                    ? `${comparison.live_vs_simulation_counts.observed_avg_mission_eta_min} min`
                    : 'No data'}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* System Health Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <div className="raksha-card p-4 space-y-1">
            <div className="text-[#737373] flex items-center gap-1.5">
              <Wifi className="w-3.5 h-3.5 text-[#F28C45]" /> Backend &amp; WebSocket
            </div>
            <div className={`font-bold uppercase ${ops?.api_status === 'healthy' ? 'text-emerald-700' : 'text-red-600'}`}>
              {ops?.api_status === 'healthy' ? `API HEALTHY • WS ${wsStatus}` : 'BACKEND UNREACHABLE'}
            </div>
            <div className="text-[11px] text-[#737373]">
              Active Sockets: {ops?.websocket?.active_connections ?? 0}
            </div>
          </div>
          <div className="raksha-card p-4 space-y-1">
            <div className="text-[#737373] flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-[#F28C45]" /> Flood ML Model
            </div>
            <div className="font-bold text-[#202124]">{ops?.model?.version || 'Unavailable'}</div>
            <div className={`text-[11px] ${ops?.model?.loaded ? 'text-emerald-700' : 'text-red-600'}`}>
              {ops?.model?.loaded ? 'Loaded on FastAPI' : 'Backend Not Connected'}
            </div>
          </div>
          <div className="raksha-card p-4 space-y-1">
            <div className="text-[#737373] flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-[#F28C45]" /> IoT Sensors ({regionId})
            </div>
            <div className="font-bold text-[#202124]">
              {(sensorsData.sensors || []).filter((s) => s.computed_status === 'online').length} Online / {(sensorsData.sensors || []).filter((s) => s.computed_status === 'delayed').length} Delayed
            </div>
            <div className="text-[11px] text-[#737373]">
              Regional: {(sensorsData.sensors || []).length} • All regions: {ops?.sensors_summary?.total || 0}
            </div>
          </div>
          <div className="raksha-card p-4 space-y-1">
            <div className="text-[#737373] flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-[#F28C45]" /> Background Worker
            </div>
            <div className="font-bold text-[#202124]">
              {ops?.api_status !== 'healthy' ? 'UNREACHABLE' : ops?.background_worker?.running ? 'RUNNING' : 'STANDBY'}
            </div>
            <div className="text-[11px] text-[#737373] truncate" title={formatTimestampIST(ops?.last_successful_sync).utcTooltip}>
              Last Sync: {ops?.last_successful_sync ? formatTimestampIST(ops.last_successful_sync).display : 'Never'}
            </div>
          </div>
        </div>

        {/* Regional Weather Summary for Selected City */}
        <div className="raksha-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <span className="font-bold text-[#202124] uppercase">Regional Weather ({regionId})</span>
            <p className="text-[11px] text-[#737373]">
              {regionalWeather?.weather?.observations?.[0]
                ? `Rainfall: ${regionalWeather.weather.observations[0].rainfall_mm_h ?? 0} mm/h • Source: ${regionalWeather.weather.source_name || 'Open-Meteo'}`
                : 'Live regional weather feed unavailable or awaiting sync.'}
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-[#FFF9F5] border border-[#F0E5DD] text-[10px] font-bold text-[#737373]">
            {regionalWeather?.weather?.status === 'connected' ? 'LIVE WEATHER' : 'WEATHER ADVISORY'}
          </span>
        </div>

        {/* External Live Data Adapters */}
        <div className="raksha-card overflow-hidden">
          <div className="p-4 bg-[#FFF9F5] border-b border-[#F0E5DD] flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#202124]">External Meteorological, Hydrological &amp; Satellite Adapters</h3>
            <span className="text-[11px] text-[#737373]">Unconfigured official feeds honestly report status without faking data</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#FFF9F5] text-[#737373] uppercase text-[10px] border-b border-[#F0E5DD]">
                <tr>
                  <th className="p-3">Source</th>
                  <th className="p-3">Category</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Source Timestamp</th>
                  <th className="p-3">Last Sync</th>
                  <th className="p-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E5DD]">
                {(sensorsData.external_sources || []).map((src) => (
                  <tr key={src.source_id} className="hover:bg-[#FFF9F5]">
                    <td className="p-3 font-bold text-[#202124]">{src.source_name}</td>
                    <td className="p-3 text-[#737373] uppercase font-mono text-[10px]">{src.category}</td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                          src.status === 'connected'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : src.status === 'not_configured'
                            ? 'bg-slate-100 text-[#737373] border-[#F0E5DD]'
                            : 'bg-yellow-50 text-yellow-800 border-yellow-200'
                        }`}
                      >
                        {src.status}
                      </span>
                    </td>
                    <td className="p-3 font-mono text-[11px] text-[#202124]" title={formatTimestampIST(src.source_timestamp).utcTooltip}>
                      {src.source_timestamp ? formatTimestampIST(src.source_timestamp).display : 'Never'}
                    </td>
                    <td className="p-3 font-mono text-[11px] text-[#737373]" title={formatTimestampIST(src.last_sync_at).utcTooltip}>
                      {src.status === 'not_configured' ? 'Never' : formatTimestampIST(src.last_sync_at).display}
                    </td>
                    <td className="p-3 text-[11px] text-[#737373] max-w-md whitespace-normal break-words">
                      {src.error || (src.status === 'not_configured' ? 'Feed not configured (API key/endpoint required for live ingestion).' : src.is_live_verified ? 'Live verified' : 'Awaiting poll')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* IoT Sensors & Observation Ingestion */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 raksha-card p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#202124] capitalize">IoT Gauges, Roadside Sensors, CCTV &amp; Drone Nodes ({regionId})</h3>
            {(sensorsData.sensors || []).length === 0 ? (
              <div className="p-4 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] text-xs text-[#737373]">
                No sensors deployed in this region ({regionId}).
              </div>
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
              {(sensorsData.sensors || []).map((s) => (
                <div key={s.id} className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#202124] truncate">{s.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                        s.computed_status === 'online'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : s.computed_status === 'delayed'
                          ? 'bg-yellow-50 text-yellow-800 border-yellow-200'
                          : 'bg-slate-100 text-[#737373] border-[#F0E5DD]'
                      }`}
                    >
                      {s.computed_status === 'offline' ? 'OFFLINE (NO HARDWARE)' : s.computed_status}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#737373] font-mono">
                    {s.id} • {s.sensor_type} • ({s.lat}, {s.lon})
                  </div>
                  {s.latest_observation && (
                    <div className="text-[11px] text-[#E87532] flex items-center justify-between pt-1">
                      <span>
                        Level: {s.latest_observation.water_level_m ?? '—'}m • Rain: {s.latest_observation.rainfall_mm_h ?? '—'}mm/h
                      </span>
                      {s.latest_observation.abnormal_change === 1 && (
                        <span className="text-red-600 font-bold">ABNORMAL SURGE</span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
            )}
          </div>

          <form onSubmit={handleTestIngest} className="raksha-card p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#202124]">Ingest Test IoT Telemetry</h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                SIMULATION ONLY
              </span>
            </div>
            {activeMode !== 'simulation' && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-[11px] font-semibold">
                Synthetic telemetry ingestion is disabled in {activeMode.toUpperCase()} mode to prevent test data from polluting live/hybrid operations.
              </div>
            )}
            <div>
              <label className="text-[#737373] font-semibold block mb-1">Sensor Node</label>
              <select
                value={ingestSensorId}
                onChange={(e) => setIngestSensorId(e.target.value)}
                className="w-full bg-[#FFF9F5] border border-[#F0E5DD] rounded-xl px-2.5 py-2 text-[#202124]"
              >
                {(sensorsData.sensors || []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.id} ({s.sensor_type})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[#737373] font-semibold block mb-1">Water Level (m)</label>
              <input
                type="number"
                step="0.01"
                value={ingestLevel}
                onChange={(e) => setIngestLevel(e.target.value)}
                className="w-full bg-[#FFF9F5] border border-[#F0E5DD] rounded-xl px-2.5 py-2 text-[#202124] font-mono"
              />
            </div>
            <div>
              <label className="text-[#737373] font-semibold block mb-1">Rainfall Intensity (mm/h)</label>
              <input
                type="number"
                step="0.5"
                value={ingestRain}
                onChange={(e) => setIngestRain(e.target.value)}
                className="w-full bg-[#FFF9F5] border border-[#F0E5DD] rounded-xl px-2.5 py-2 text-[#202124] font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={activeMode === 'live'}
              className="w-full py-2.5 rounded-xl raksha-btn-primary font-bold flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Send className="w-3.5 h-3.5" /> Push Telemetry Sample
            </button>
          </form>
        </div>

        {/* Emergency Service Adapters & Audit Logs */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="raksha-card p-4 space-y-2 text-xs">
            <h3 className="text-sm font-bold text-[#202124]">112 / 108 / HMIS / NDMA Integration Adapters</h3>
            {(ops?.integrations || []).map((ad) => (
              <div key={ad.adapter_id} className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-[#202124]">{ad.name}</div>
                  <div className="text-[11px] text-[#737373]">{ad.notes}</div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#FCE9DD] text-[#E87532] shrink-0">
                  {ad.integration_mode}
                </span>
              </div>
            ))}
          </div>

          <div className="raksha-card p-4 space-y-2 text-xs">
            <h3 className="text-sm font-bold text-[#202124] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#F28C45]" /> Security &amp; Audit Trail
            </h3>
            {auditLogs.length === 0 ? (
              <div className="p-4 text-[#737373] text-center">
                Sign in with Dispatcher/Commander role to view protected audit logs.
              </div>
            ) : (
              <div className="max-h-56 overflow-y-auto space-y-1.5">
                {auditLogs.slice(0, 12).map((log) => (
                  <div key={log.id} className="p-2.5 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] flex justify-between gap-2">
                    <span>
                      <b className="text-[#E87532]">{log.actor_id}</b> ({log.actor_role}) → <b>{log.action}</b> {log.target_id || ''}
                    </span>
                    <span className="text-[#737373] font-mono text-[10px] shrink-0" title={formatTimestampIST(log.created_at).utcTooltip}>
                      {formatTimestampIST(log.created_at).display}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
