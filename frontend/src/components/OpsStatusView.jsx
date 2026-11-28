import React, { useState, useEffect, useCallback } from 'react';
import {
  Server,
  Radio,
  Cpu,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Wifi,
  ShieldCheck,
  Database,
  Send,
  Layers,
} from 'lucide-react';
import { api } from '../api/client';

export default function OpsStatusView({
  regionId = 'prayagraj',
  operatingMode = 'hybrid',
  onModeChanged = () => {},
  wsStatus = 'disconnected',
}) {
  const [ops, setOps] = useState(null);
  const [sensorsData, setSensorsData] = useState({ sensors: [], external_sources: [] });
  const [comparison, setComparison] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [syncing, setSyncing] = useState(false);
  const [ingestSensorId, setIngestSensorId] = useState('IOT-PRYJ-RIV-01');
  const [ingestLevel, setIngestLevel] = useState('84.85');
  const [ingestRain, setIngestRain] = useState('28.0');
  const [statusMsg, setStatusMsg] = useState('');

  const loadAll = useCallback(async () => {
    const [o, s, c] = await Promise.all([
      api.getOpsStatus(),
      api.getSensors(regionId),
      api.getModeComparison(),
    ]);
    setOps(o);
    setSensorsData(s);
    setComparison(c);

    try {
      const aud = await api.getAuditLogs(25);
      setAuditLogs(aud.logs || []);
    } catch {
      setAuditLogs([]);
    }
  }, [regionId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleModeSwitch = async (mode) => {
    try {
      const res = await api.setOperatingMode(mode, `Switched from Ops Console`, regionId);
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

  const handleTestIngest = async (e) => {
    e.preventDefault();
    try {
      const res = await api.ingestSensorObservation(ingestSensorId, {
        water_level_m: Number(ingestLevel),
        rainfall_mm_h: Number(ingestRain),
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
    <div className="flex-1 overflow-y-auto bg-slate-950 text-slate-100 p-4 sm:p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-400">
              <Server className="w-4 h-4" />
              <span>Operational Reliability, Sensors &amp; Simulation-to-Live Control</span>
            </div>
            <h1 className="text-2xl font-black text-white mt-1">
              System Health, Data Adapters &amp; Telemetry Hub
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleSyncExternal}
              disabled={syncing}
              className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center gap-2"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Syncing Live Feeds...' : 'Sync External Sources'}</span>
            </button>
          </div>
        </div>

        {statusMsg && (
          <div className="p-3 rounded-xl bg-cyan-950/60 border border-cyan-700 text-xs text-cyan-200 font-semibold">
            {statusMsg}
          </div>
        )}

        {/* Operating Mode Switcher (Module 12) */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-indigo-400" />
                Simulation-to-Live Operating Mode
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Synthetic scenarios are strictly isolated from Live Mode predictions and audits.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {['simulation', 'hybrid', 'live'].map((m) => (
                <button
                  key={m}
                  onClick={() => handleModeSwitch(m)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase border transition ${
                    (ops?.operating_mode?.mode || operatingMode) === m
                      ? m === 'live'
                        ? 'bg-emerald-600 border-emerald-400 text-white'
                        : m === 'hybrid'
                        ? 'bg-amber-600 border-amber-400 text-white'
                        : 'bg-indigo-600 border-indigo-400 text-white'
                      : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-white'
                  }`}
                >
                  {m} Mode
                </button>
              ))}
            </div>
          </div>

          {comparison && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono pt-2 border-t border-slate-800">
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-slate-500 text-[10px] block">SimPy P90 Latency</span>
                <span className="font-bold text-cyan-300">
                  {comparison.simulated_benchmark?.raksh_path?.p90_response_min ?? 'N/A'} min
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-slate-500 text-[10px] block">Live Incidents</span>
                <span className="font-bold text-emerald-300">
                  {comparison.live_vs_simulation_counts?.live_incidents_total ?? 0}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-slate-500 text-[10px] block">Sim Incidents</span>
                <span className="font-bold text-indigo-300">
                  {comparison.live_vs_simulation_counts?.simulation_incidents_total ?? 0}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-slate-500 text-[10px] block">Observed Avg ETA</span>
                <span className="font-bold text-white">
                  {comparison.live_vs_simulation_counts?.observed_avg_mission_eta_min != null
                    ? `${comparison.live_vs_simulation_counts.observed_avg_mission_eta_min} min`
                    : 'No live missions'}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* System Health Cards (Module 13) */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
            <div className="text-slate-400 flex items-center gap-1.5">
              <Wifi className="w-3.5 h-3.5 text-cyan-400" /> Backend &amp; WebSocket
            </div>
            <div className={`font-bold uppercase ${ops?.api_status === 'healthy' ? 'text-emerald-300' : 'text-rose-400'}`}>
              {ops?.api_status === 'healthy' ? `API HEALTHY • WS ${wsStatus}` : 'BACKEND UNREACHABLE'}
            </div>
            <div className="text-[11px] text-slate-400">
              Active Sockets: {ops?.websocket?.active_connections ?? 0}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
            <div className="text-slate-400 flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-emerald-400" /> Flood ML Model
            </div>
            <div className="font-bold text-white">{ops?.model?.version || 'Unavailable'}</div>
            <div className={`text-[11px] ${ops?.model?.loaded ? 'text-emerald-400' : 'text-rose-400'}`}>
              {ops?.model?.loaded ? 'Loaded on FastAPI' : 'Backend Not Connected'}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
            <div className="text-slate-400 flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-amber-400" /> IoT Sensors
            </div>
            <div className="font-bold text-white">
              {ops?.sensors_summary?.online || 0} Online / {ops?.sensors_summary?.delayed || 0} Delayed
            </div>
            <div className="text-[11px] text-slate-400">
              Offline: {ops?.sensors_summary?.offline || 0} (Total: {ops?.sensors_summary?.total || 0})
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-slate-900 border border-slate-800 space-y-1">
            <div className="text-slate-400 flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-indigo-400" /> Background Worker
            </div>
            <div className="font-bold text-white">
              {ops?.api_status !== 'healthy' ? 'UNREACHABLE' : ops?.background_worker?.running ? 'RUNNING' : 'STANDBY'}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              Last Sync: {ops?.last_successful_sync ? new Date(ops.last_successful_sync).toLocaleTimeString() : 'Never'}
            </div>
          </div>
        </div>

        {/* External Live Data Adapters (Module 1) */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="p-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">External Meteorological, Hydrological &amp; Satellite Adapters</h3>
            <span className="text-[11px] text-slate-400">Unconfigured official feeds honestly report status without faking data</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-950/70 text-slate-400 uppercase text-[10px]">
                <tr>
                  <th className="p-3">Source</th>
                  <th className="p-3">Category</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Source Timestamp</th>
                  <th className="p-3">Last Sync</th>
                  <th className="p-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {(sensorsData.external_sources || []).map((src) => (
                  <tr key={src.source_id} className="hover:bg-slate-800/30">
                    <td className="p-3 font-bold text-white">{src.source_name}</td>
                    <td className="p-3 text-slate-400 uppercase font-mono text-[10px]">{src.category}</td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          src.status === 'connected'
                            ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                            : src.status === 'not_configured'
                            ? 'bg-slate-800 text-slate-300 border border-slate-700'
                            : 'bg-amber-950 text-amber-300 border border-amber-800'
                        }`}
                      >
                        {src.status}
                      </span>
                    </td>
                    <td className="p-3 font-mono text-[11px] text-slate-300">{src.source_timestamp || '—'}</td>
                    <td className="p-3 font-mono text-[11px] text-slate-400">
                      {src.last_sync_at ? new Date(src.last_sync_at).toLocaleTimeString() : '—'}
                    </td>
                    <td className="p-3 text-[11px] text-slate-400 max-w-xs truncate">{src.error || (src.is_live_verified ? 'Live verified' : 'Awaiting poll')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* IoT Sensors & Observation Ingestion */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-white">IoT Gauges, Roadside Sensors, CCTV &amp; Drone Nodes ({regionId})</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
              {(sensorsData.sensors || []).map((s) => (
                <div key={s.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white truncate">{s.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        s.computed_status === 'online'
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                          : s.computed_status === 'delayed'
                          ? 'bg-amber-950 text-amber-300 border border-amber-800'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {s.computed_status}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono">
                    {s.id} • {s.sensor_type} • ({s.lat}, {s.lon})
                  </div>
                  {s.latest_observation && (
                    <div className="text-[11px] text-cyan-300 flex items-center justify-between pt-1">
                      <span>
                        Level: {s.latest_observation.water_level_m ?? '—'}m • Rain: {s.latest_observation.rainfall_mm_h ?? '—'}mm/h
                      </span>
                      {s.latest_observation.abnormal_change === 1 && (
                        <span className="text-rose-400 font-bold">ABNORMAL SURGE</span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <form onSubmit={handleTestIngest} className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-white">Ingest IoT Telemetry Packet</h3>
            <div>
              <label className="text-slate-400 block mb-1">Sensor Node</label>
              <select
                value={ingestSensorId}
                onChange={(e) => setIngestSensorId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
              >
                {(sensorsData.sensors || []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.id} ({s.sensor_type})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-slate-400 block mb-1">Water Level (m)</label>
              <input
                type="number"
                step="0.01"
                value={ingestLevel}
                onChange={(e) => setIngestLevel(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
              />
            </div>
            <div>
              <label className="text-slate-400 block mb-1">Rainfall Intensity (mm/h)</label>
              <input
                type="number"
                step="0.5"
                value={ingestRain}
                onChange={(e) => setIngestRain(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-2"
            >
              <Send className="w-3.5 h-3.5" /> Push Telemetry Sample
            </button>
          </form>
        </div>

        {/* Emergency Service Integration Adapters & Audit Logs */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2 text-xs">
            <h3 className="text-sm font-bold text-white">112 / 108 / HMIS / NDMA Integration Adapters</h3>
            {(ops?.integrations || []).map((ad) => (
              <div key={ad.adapter_id} className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-white">{ad.name}</div>
                  <div className="text-[11px] text-slate-400">{ad.notes}</div>
                </div>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-amber-300 shrink-0">
                  {ad.integration_mode}
                </span>
              </div>
            ))}
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2 text-xs">
            <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-cyan-400" /> Security &amp; Audit Trail
            </h3>
            {auditLogs.length === 0 ? (
              <div className="p-4 text-slate-400 text-center">
                Sign in with Dispatcher/Commander role to view protected audit logs.
              </div>
            ) : (
              <div className="max-h-56 overflow-y-auto space-y-1.5">
                {auditLogs.slice(0, 12).map((log) => (
                  <div key={log.id} className="p-2 rounded-lg bg-slate-950 border border-slate-800 flex justify-between gap-2">
                    <span>
                      <b className="text-cyan-300">{log.actor_id}</b> ({log.actor_role}) → <b>{log.action}</b> {log.target_id || ''}
                    </span>
                    <span className="text-slate-500 font-mono text-[10px] shrink-0">
                      {new Date(log.created_at).toLocaleTimeString()}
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
