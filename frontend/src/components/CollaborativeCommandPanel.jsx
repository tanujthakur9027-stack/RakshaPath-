import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  Lock,
  Unlock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Activity,
  GitBranch,
  Camera,
  Mic,
  RefreshCw,
  ShieldAlert,
  Clock,
  Sparkles,
} from 'lucide-react';
import { api } from '../api/client';

export default function CollaborativeCommandPanel({
  regionId = 'prayagraj',
  incidents = [],
  onRefreshIncidents = () => {},
  realtimeTick = 0,
  currentUser = null,
}) {
  const [subTab, setSubTab] = useState('queue'); // 'queue' | 'reopt' | 'reports' | 'alerts' | 'feed'
  const [cmdState, setCmdState] = useState({
    online_dispatchers: [],
    activity_feed: [],
    assignment_history: [],
    pending_reoptimizations: [],
    pending_route_confirmations: [],
  });
  const [fieldReports, setFieldReports] = useState([]);
  const [routeAlerts, setRouteAlerts] = useState({ data_sufficiency: 'insufficient', alerts: [] });
  const [lastReoptResult, setLastReoptResult] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [toast, setToast] = useState(null);

  const loadAll = useCallback(async () => {
    const [stateRes, reportsRes, alertsRes] = await Promise.all([
      api.getCommandCenterState(regionId),
      api.getFieldReports(regionId),
      api.getPredictiveRouteAlerts(regionId, 'ambulance', 1.5),
    ]);
    setCmdState(stateRes);
    setFieldReports(reportsRes);
    setRouteAlerts(alertsRes);
  }, [regionId]);

  useEffect(() => {
    loadAll();
  }, [loadAll, realtimeTick]);

  const showToast = (msg, ok = true) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 3500);
  };

  const ensureAuth = async () => {
    const sess = api.getSession();
    if (sess?.access_token) return sess;
    return await api.login({
      userId: currentUser?.user_id || 'dispatcher-lead',
      role: currentUser?.role || 'commander',
      displayName: currentUser?.display_name || 'Command Officer',
    });
  };

  const handleClaim = async (incId, force = false) => {
    setBusyId(incId);
    try {
      await ensureAuth();
      const res = await api.claimIncident(incId, force);
      if (res?.reoptimization) setLastReoptResult(res.reoptimization);
      showToast(`Claimed lock on ${incId}${res?.reoptimization?.updated_assignments?.length ? ` • Hungarian assigned ${res.reoptimization.updated_assignments[0].unit_id}` : ''}`);
      await Promise.all([loadAll(), onRefreshIncidents()]);
    } catch (err) {
      showToast(err.message || 'Could not claim incident (may be locked)', false);
    } finally {
      setBusyId(null);
    }
  };

  const handleRelease = async (incId) => {
    setBusyId(incId);
    try {
      await ensureAuth();
      await api.releaseIncident(incId);
      showToast(`Released lock on ${incId}`);
      await Promise.all([loadAll(), onRefreshIncidents()]);
    } catch (err) {
      showToast(err.message || 'Could not release lock', false);
    } finally {
      setBusyId(null);
    }
  };

  const handlePriority = async (incId, severity) => {
    setBusyId(incId);
    try {
      await ensureAuth();
      await api.updateIncidentPriority(incId, severity, 'Command Center priority adjustment');
      showToast(`Updated ${incId} priority to S${severity}`);
      await Promise.all([loadAll(), onRefreshIncidents()]);
    } catch (err) {
      showToast(err.message || 'Priority update failed', false);
    } finally {
      setBusyId(null);
    }
  };

  const handleResolve = async (incId) => {
    setBusyId(incId);
    try {
      await ensureAuth();
      await api.resolveIncident(incId, 'Resolved via Collaborative Command Center');
      showToast(`Incident ${incId} resolved`);
      await Promise.all([loadAll(), onRefreshIncidents()]);
    } catch (err) {
      showToast(err.message || 'Resolve failed', false);
    } finally {
      setBusyId(null);
    }
  };

  const handleRunReopt = async () => {
    setBusyId('reopt');
    try {
      const res = await api.triggerReoptimization(regionId, 'Dispatcher manual Hungarian re-optimization');
      setLastReoptResult(res);
      showToast(`Evaluated ${res.evaluated_incidents || 0} incidents; ${res.updated_assignments?.length || 0} assignment(s), ${res.proposals?.length || 0} proposal(s).`);
      await loadAll();
    } catch (err) {
      showToast(err.message || 'Re-optimization failed', false);
    } finally {
      setBusyId(null);
    }
  };

  const handleDecideProposal = async (propId, decision) => {
    setBusyId(propId);
    try {
      await ensureAuth();
      await api.decideReoptimizationProposal(propId, decision);
      showToast(`Re-optimization ${decision}`);
      await loadAll();
    } catch (err) {
      showToast(err.message || 'Decision failed', false);
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyReport = async (repId, status) => {
    setBusyId(repId);
    try {
      await ensureAuth();
      const res = await api.verifyFieldReport(repId, status, `Reviewed in Command Center`);
      showToast(`Report ${repId} marked ${status}${res.ml_sample_recorded ? ' (+ML feedback logged)' : ''}`);
      await loadAll();
    } catch (err) {
      showToast(err.message || 'Verification failed', false);
    } finally {
      setBusyId(null);
    }
  };

  const pendingReportsCount = fieldReports.filter((r) => r.verification_status === 'pending').length;

  return (
    <div className="space-y-3 text-xs">
      {/* Top Collaborative Presence + Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'queue', label: `Shared Queue (${incidents.length})` },
            { id: 'reopt', label: `Hungarian Re-Opt (${cmdState.pending_reoptimizations?.length || 0})` },
            { id: 'reports', label: `Crew Reports (${pendingReportsCount} pending)` },
            { id: 'alerts', label: `2h Route Warnings (${routeAlerts.alerts?.length || 0})` },
            { id: 'feed', label: `Activity & Audit (${cmdState.activity_feed?.length || 0})` },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id)}
              className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                subTab === t.id
                  ? 'bg-cyan-600/30 text-cyan-300 border border-cyan-500/40'
                  : 'bg-slate-800/60 text-slate-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-emerald-400">
            <Users className="w-3.5 h-3.5" />
            <span>{cmdState.online_dispatchers?.length || 0} Dispatchers Online</span>
          </span>
          <button
            onClick={loadAll}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
            title="Refresh Command State"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {toast && (
        <div
          className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold ${
            toast.ok
              ? 'bg-emerald-950/70 border-emerald-700 text-emerald-300'
              : 'bg-rose-950/70 border-rose-700 text-rose-300'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* 1. Shared Incident Queue with Locking */}
      {subTab === 'queue' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {incidents.length === 0 ? (
            <div className="col-span-2 p-4 text-center text-slate-400 bg-slate-950/50 rounded-xl border border-slate-800">
              No active incidents in this mode/region.
            </div>
          ) : (
            incidents.slice(0, 8).map((inc) => (
              <div
                key={inc.id}
                className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono font-bold text-cyan-300">{inc.id}</span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-200 uppercase">
                        {inc.status}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-950 text-amber-300 border border-amber-800">
                        S{inc.severity || 3}
                      </span>
                      {inc.mode_badge && (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-950 text-indigo-300 border border-indigo-800">
                          {inc.mode_badge}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-300 mt-1 line-clamp-1">{inc.description}</p>
                  </div>

                  {inc.claimed_by ? (
                    <span className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
                      <Lock className="w-3 h-3" /> {inc.claimed_by}
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-400 shrink-0">
                      <Unlock className="w-3 h-3" /> Unclaimed
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-800/80">
                  {!inc.claimed_by ? (
                    <button
                      disabled={busyId === inc.id}
                      onClick={() => handleClaim(inc.id)}
                      className="px-2 py-1 rounded bg-cyan-600/20 hover:bg-cyan-600/40 text-cyan-300 border border-cyan-700/60 text-[11px] font-semibold"
                    >
                      Claim Lock
                    </button>
                  ) : (
                    <button
                      disabled={busyId === inc.id}
                      onClick={() => handleRelease(inc.id)}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px]"
                    >
                      Release
                    </button>
                  )}

                  <select
                    value={inc.severity || 3}
                    onChange={(e) => handlePriority(inc.id, Number(e.target.value))}
                    className="bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] text-white"
                  >
                    {[1, 2, 3, 4, 5].map((s) => (
                      <option key={s} value={s}>
                        Priority S{s}
                      </option>
                    ))}
                  </select>

                  {inc.status !== 'resolved' && (
                    <button
                      disabled={busyId === inc.id}
                      onClick={() => handleResolve(inc.id)}
                      className="ml-auto px-2 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-300 border border-emerald-700/60 text-[11px] font-semibold"
                    >
                      Resolve
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 2. Dynamic Hungarian Re-Optimization (Previous vs Updated Assignments) */}
      {subTab === 'reopt' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">
              Hungarian assignment re-evaluation with stability hysteresis (shows previous vs updated assignments)
            </span>
            <button
              disabled={busyId === 'reopt'}
              onClick={handleRunReopt}
              className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold flex items-center gap-1.5"
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>Run Hungarian Re-Opt</span>
            </button>
          </div>

          {lastReoptResult && (lastReoptResult.previous_assignments?.length > 0 || lastReoptResult.updated_assignments?.length > 0) && (
            <div className="p-3 rounded-xl bg-slate-950 border border-cyan-800/60 space-y-2">
              <div className="font-bold text-cyan-300">
                Latest Hungarian Run ({lastReoptResult.trigger_reason})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
                  <div className="font-bold text-slate-400 uppercase text-[10px] mb-1">Previous Assignments</div>
                  {lastReoptResult.previous_assignments?.length ? (
                    lastReoptResult.previous_assignments.map((a, idx) => (
                      <div key={idx} className="font-mono text-slate-300">
                        {a.incident_id}: {a.unit_id} → {a.hospital_id} ({a.eta_minutes}m)
                      </div>
                    ))
                  ) : (
                    <div className="text-slate-500">None (newly assigned)</div>
                  )}
                </div>
                <div className="p-2 rounded-lg bg-slate-900 border border-emerald-900/50">
                  <div className="font-bold text-emerald-400 uppercase text-[10px] mb-1">Updated Assignments</div>
                  {lastReoptResult.updated_assignments?.map((a, idx) => (
                    <div key={idx} className="font-mono text-emerald-300">
                      {a.incident_id}: {a.unit_id} → {a.hospital_id} ({a.eta_minutes}m) [{a.action}]
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {(cmdState.reoptimization_proposals || cmdState.pending_reoptimizations || []).length === 0 ? (
            <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 text-slate-400 text-center">
              All active dispatches are within stability thresholds. No critical reassignment proposals pending.
            </div>
          ) : (
            (cmdState.reoptimization_proposals || cmdState.pending_reoptimizations).slice(0, 6).map((p) => (
              <div key={p.id} className="p-3 rounded-xl bg-slate-950 border border-amber-800/60 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-amber-300">
                    Proposal {p.id} • Incident {p.incident_id}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 font-mono">
                    -{p.eta_improvement_min} min ETA • {p.confirmation_status}
                  </span>
                </div>
                <div className="text-[11px] text-slate-300">
                  Original: <b>{p.original_unit_id}</b> ({p.original_eta_min}m) → Proposed: <b>{p.proposed_unit_id}</b> ({p.proposed_eta_min}m) • Reason: {p.reason}
                </div>
                {p.confirmation_status === 'pending' && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleDecideProposal(p.id, 'approved')}
                      className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                    >
                      Approve Reassignment
                    </button>
                    <button
                      onClick={() => handleDecideProposal(p.id, 'rejected')}
                      className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                    >
                      Reject (Keep Original)
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* 3. Crew Report Verification Queue */}
      {subTab === 'reports' && (
        <div className="space-y-2">
          {fieldReports.length === 0 ? (
            <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 text-slate-400 text-center">
              No field crew reports submitted yet. Reports stay unverified until approved by a dispatcher.
            </div>
          ) : (
            fieldReports.slice(0, 8).map((rep) => (
              <div key={rep.id} className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-cyan-300">{rep.id}</span>
                    <span className="text-white font-semibold">{rep.reporter_callsign}</span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-800 text-slate-300">
                      {rep.hazard_type} • {rep.vehicle_accessibility}
                    </span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      rep.verification_status === 'verified'
                        ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                        : rep.verification_status === 'rejected' || rep.verification_status === 'duplicate'
                        ? 'bg-slate-800 text-slate-400'
                        : 'bg-amber-950 text-amber-300 border border-amber-800'
                    }`}
                  >
                    {rep.verification_status}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300">
                  {rep.description || 'Field observation'} {rep.water_depth_cm != null ? `• Water Depth: ${rep.water_depth_cm} cm` : ''}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {rep.photo_path && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-cyan-400">
                      <Camera className="w-3 h-3" /> Photo Attached
                    </span>
                  )}
                  {rep.voice_note_path && (
                    <span className="inline-flex items-center gap-1 text-[10px] text-indigo-400">
                      <Mic className="w-3 h-3" /> Voice Note Attached
                    </span>
                  )}
                  {rep.verification_status === 'pending' && (
                    <div className="ml-auto flex gap-1.5">
                      <button
                        onClick={() => handleVerifyReport(rep.id, 'verified')}
                        className="px-2 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/40 text-emerald-300 border border-emerald-700 font-semibold"
                      >
                        Verify &amp; Update Map
                      </button>
                      <button
                        onClick={() => handleVerifyReport(rep.id, 'duplicate')}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                      >
                        Duplicate
                      </button>
                      <button
                        onClick={() => handleVerifyReport(rep.id, 'rejected')}
                        className="px-2 py-1 rounded bg-rose-600/20 hover:bg-rose-600/40 text-rose-300 border border-rose-700"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 4. Predictive Route Failure Early Warnings */}
      {subTab === 'alerts' && (
        <div className="space-y-2">
          {routeAlerts.data_sufficiency === 'insufficient' ? (
            <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-800/60 text-amber-200 text-xs">
              <b>Insufficient Live Telemetry:</b> {routeAlerts.reason}
            </div>
          ) : routeAlerts.alerts?.length === 0 ? (
            <div className="p-4 rounded-xl bg-emerald-950/30 border border-emerald-800/60 text-emerald-300 text-center">
              No high-probability corridor failures predicted in the next 2 hours.
            </div>
          ) : (
            routeAlerts.alerts.map((al) => (
              <div key={al.alert_id} className="p-3 rounded-xl bg-slate-950/80 border border-rose-800/60 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-rose-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {al.affected_corridor}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-800 font-mono text-[10px]">
                    {al.prediction_window} • {al.probability_pct}% prob (±{al.model_uncertainty?.uncertainty_pct}%)
                  </span>
                </div>
                <p className="text-[11px] text-slate-200">{al.summary}</p>
                <div className="text-[11px] text-emerald-300">
                  Recommended Alternative: <b>{al.recommended_alternative_route}</b>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 5. Live Activity Feed & Assignment History */}
      {subTab === 'feed' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <div className="font-bold text-slate-300 uppercase text-[10px]">Live Command Activity Feed</div>
            {(cmdState.activity_feed || []).slice(0, 10).map((ev) => (
              <div key={ev.id} className="p-2 rounded-lg bg-slate-950 border border-slate-800 flex items-start justify-between gap-2">
                <span className="text-slate-200">{ev.summary}</span>
                <span className="text-[10px] text-slate-500 font-mono shrink-0">
                  {new Date(ev.created_at).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
          <div className="space-y-1.5">
            <div className="font-bold text-slate-300 uppercase text-[10px]">Assignment History</div>
            {(cmdState.assignment_history || []).slice(0, 10).map((asn) => (
              <div key={asn.id} className="p-2 rounded-lg bg-slate-950 border border-slate-800">
                <div className="flex justify-between font-mono text-[11px]">
                  <span className="text-cyan-300">{asn.incident_id} → {asn.unit_id}</span>
                  <span className="text-emerald-400">{asn.action}</span>
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">Hospital: {asn.hospital_id} • By {asn.assigned_by}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
