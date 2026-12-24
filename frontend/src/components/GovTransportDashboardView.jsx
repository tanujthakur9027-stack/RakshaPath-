import React, { useState, useEffect } from 'react';
import { Bus, AlertTriangle, CheckCircle2, XCircle, RefreshCw, MapPin } from 'lucide-react';
import { api } from '../api/client';

export default function GovTransportDashboardView({ currentCityId, currentUser }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionMsg, setActionMsg] = useState('');

  const [loadError, setLoadError] = useState(false);
  const load = async () => {
    setLoadError(false);
    setData(null);
    setLoading(true);
    try {
      const res = await fetch(`${api.baseUrl}/api/v1/transport/dashboard?region_id=${encodeURIComponent(currentCityId || '')}`, {
        headers: api.getAuthHeaders(),
      });
      if (!res.ok) throw new Error('Dashboard unavailable');
      const result = await res.json();
      if (!result?.summary) throw new Error('Incomplete dashboard');
      setData(result);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [currentCityId]);

  const handleConfirm = async (disruptionId, action) => {
    setActionMsg('');
    try {
      const res = await fetch(`${api.baseUrl}/api/v1/transport/disruptions/${disruptionId}/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...api.getAuthHeaders() },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || 'Action failed');
      setActionMsg(`Updated ${disruptionId}: ${json.disruption?.status}`);
      load();
    } catch (e) {
      setActionMsg(e.message);
    }
  };

  if (loadError) return <div role="alert">Dashboard unavailable. <button onClick={load}>Retry</button></div>;
  if (!data) return <div role="status">Loading dashboard...</div>;
  const s = data.summary;

  return (
    <div className="flex-1 overflow-y-auto bg-[#FFF9F5] p-4 sm:p-6 space-y-5">
      <div className="max-w-6xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-extrabold text-[#202124] flex items-center gap-2">
              <Bus className="w-5 h-5 text-[#F28C45]" />
              <span>Government Transport &amp; Public Bus Operations</span>
            </h1>
            <p className="text-xs text-[#737373]">
              Authorized depot management, bus-dimension route checks, and Hindi/English passenger disruption notices.
            </p>
          </div>
          <button type="button" onClick={load} className="px-3 py-2 rounded-xl bg-white border border-[#F0E5DD] text-xs font-bold flex items-center gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
        </div>

        {actionMsg && (
          <div className="p-3 rounded-xl bg-orange-50 border border-orange-200 text-xs font-semibold text-[#202124]">
            {actionMsg}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Operating Depots', val: s.operating_depots ?? 0 },
            { label: 'Total Buses', val: s.total_buses ?? 0 },
            { label: 'Active Buses', val: s.active_buses ?? 0 },
            { label: 'Affected Routes', val: s.affected_routes ?? 0 },
            { label: 'Confirmed Diversions', val: s.confirmed_diversions ?? 0 },
            { label: 'Cancelled Services', val: s.cancelled_services ?? 0 },
          ].map((k) => (
            <div key={k.label} className="raksha-card p-3.5 text-center">
              <div className="text-[11px] text-[#737373] font-semibold">{k.label}</div>
              <div className="text-xl font-extrabold text-[#202124] mt-1">{k.val}</div>
            </div>
          ))}
        </div>

        <div className="raksha-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#202124]">Route Disruptions &amp; Official Confirmations</h2>
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-bold">
              GTFS-RT: {data?.gtfs_realtime_status || 'not_configured'}
            </span>
          </div>
          {loading ? (
            <div className="text-xs text-[#737373]">Loading transport records...</div>
          ) : (data?.disruptions || []).length === 0 ? (
            <div className="text-xs text-[#737373]">No active bus route disruptions in this region.</div>
          ) : (
            <div className="space-y-3">
              {data.disruptions.map((d) => (
                <div key={d.disruption_id} className="p-4 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-extrabold text-[#202124]">
                      {d.route_code} — {d.route_name}
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#F0E5DD] font-bold uppercase text-[10px] text-[#E87532]">
                      {d.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="text-[#737373]">
                    <AlertTriangle className="w-3.5 h-3.5 inline mr-1 text-orange-600" />
                    {d.hazard_summary} • Affected stops: {(d.affected_stops || []).join(', ')}
                  </div>
                  <div className="text-[#202124] font-semibold">
                    Recommended: {d.recommended_diversion} (+{d.additional_delay_min} min)
                  </div>
                  <div className="p-2.5 rounded-xl bg-white border border-[#F0E5DD] space-y-1 text-[11px]">
                    <div><b>EN:</b> {d.passenger_notice_en}</div>
                    <div><b>HI:</b> {d.passenger_notice_hi}</div>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button type="button" onClick={() => handleConfirm(d.disruption_id, 'confirm_diversion')} className="px-3 py-1.5 rounded-xl bg-[#F28C45] text-white font-bold text-[11px] flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Confirm Diversion
                    </button>
                    <button type="button" onClick={() => handleConfirm(d.disruption_id, 'cancel_service')} className="px-3 py-1.5 rounded-xl bg-red-600 text-white font-bold text-[11px] flex items-center gap-1">
                      <XCircle className="w-3.5 h-3.5" /> Suspend Service
                    </button>
                    <button type="button" onClick={() => handleConfirm(d.disruption_id, 'restore_service')} className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold text-[11px]">
                      Restore After Clearance
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="raksha-card p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#202124]">Authorized Bus Depots</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(data?.depots || []).map((dep) => (
              <div key={dep.depot_id} className="p-3 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-[#202124]">{dep.name}</div>
                  <div className="text-[11px] text-[#737373] flex items-center gap-1">
                    <MapPin className="w-3 h-3" /> {dep.depot_id} • Region: {dep.region_id}
                  </div>
                </div>
                <div className="text-right font-mono">
                  <div className="font-bold text-[#E87532]">{dep.active_buses}/{dep.total_buses}</div>
                  <div className="text-[10px] text-[#737373]">Active/Total</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
