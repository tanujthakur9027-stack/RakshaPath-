import React, { useState, useEffect, useRef } from 'react';
import {
  Camera,
  Mic,
  Square,
  MapPin,
  Crosshair,
  Send,
  CheckCircle2,
  Clock,
  AlertTriangle,
  CloudOff,
  RefreshCw,
} from 'lucide-react';
import { api } from '../api/client';
import { getDevicePosition } from '../api/geolocation';
import { t } from '../api/i18n';

/**
 * Citizen & Field Report Center (#/reports)
 * Fixes Issue 18 (plain object payload so reports actually save & show as pending verification + form reset),
 * Issue 19 (requires explicit GPS / pin or explicit approximate location choice),
 * Issue 32 (honest offline queue per-item statuses, auto-sync on online, manual Sync now).
 */
export default function MyReportsView({
  lang = 'en',
  currentCityId = 'lucknow',
  selectedState = 'Uttar Pradesh',
  selectedDistrict = 'Lucknow',
  disasterType = 'flood',
  incidents = [],
  mapCenter = [80.9462, 26.8467],
  onRefreshIncidents = () => {},
}) {
  const [hazardType, setHazardType] = useState('waterlogging');
  const [waterDepthCm, setWaterDepthCm] = useState('');
  const [roadCondition, setRoadCondition] = useState(''); // 'completely_blocked' | 'partially_blocked' | 'difficult_to_pass' | 'not_sure'
  const [landmarkText, setLandmarkText] = useState('');
  const [notes, setNotes] = useState('');
  const [coords, setCoords] = useState(null);
  const [locationSource, setLocationSource] = useState('unset'); // 'unset' | 'gps' | 'approximate'
  const [gpsMsg, setGpsMsg] = useState('');
  const [photoFile, setPhotoFile] = useState(null);
  const [voiceBlob, setVoiceBlob] = useState(null);
  const [isRecording, setIsRecording] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [reports, setReports] = useState([]);
  const [offlineQueue, setOfflineQueue] = useState(() => api.getOfflineFieldReports());
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const recorderRef = useRef(null);

  const loadReports = async () => {
    try {
      const list = await api.getFieldReports(currentCityId);
      setReports(Array.isArray(list) ? list : []);
    } catch {
      setReports([]);
    }
    setOfflineQueue(api.getOfflineFieldReports());
  };

  useEffect(() => {
    loadReports();
  }, [currentCityId]);

  useEffect(() => {
    const onOnline = async () => {
      setIsOnline(true);
      if (api.getOfflineFieldReports().length > 0) {
        setSyncingQueue(true);
        const res = await api.syncOfflineFieldReports();
        setOfflineQueue(api.getOfflineFieldReports());
        setSyncingQueue(false);
        if (res.synced > 0) {
          setFeedback({ ok: true, text: `Reconnected: auto-synced ${res.synced} queued report(s).` });
          await Promise.all([loadReports(), onRefreshIncidents()]);
        }
      }
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const handleLockGps = async () => {
    setGpsMsg('Acquiring GPS fix...');
    try {
      const { pos, mode } = await getDevicePosition();
      setCoords({ lat: pos.coords.latitude, lon: pos.coords.longitude });
      setLocationSource('gps');
      setGpsMsg(
        `GPS locked (${mode === 'network_fallback' ? 'Wi-Fi/Network' : 'High Accuracy'}): ${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`
      );
    } catch (err) {
      setGpsMsg(err.message || 'GPS unavailable. Tap "Use Approximate Area" or retry outdoors.');
    }
  };

  const handleUseApproximate = () => {
    setCoords({ lat: mapCenter[1], lon: mapCenter[0] });
    setLocationSource('approximate');
    setGpsMsg(`Approximate area center (${mapCenter[1].toFixed(4)}, ${mapCenter[0].toFixed(4)})`);
  };

  const toggleVoice = async () => {
    if (isRecording && recorderRef.current) {
      recorderRef.current.stop();
      setIsRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = () => {
        setVoiceBlob(new Blob(chunks, { type: 'audio/webm' }));
        stream.getTracks().forEach((tTrack) => tTrack.stop());
      };
      recorderRef.current = rec;
      rec.start();
      setIsRecording(true);
    } catch {
      setFeedback({ ok: false, text: 'Microphone permission denied or unavailable.' });
    }
  };

  const isWaterHazard = hazardType === 'flooded_road' || hazardType === 'waterlogging';
  const parsedDepth = !isWaterHazard || waterDepthCm === '' || waterDepthCm === 'unknown' ? null : Number(waterDepthCm);
  const isDepthValid =
    !isWaterHazard ||
    parsedDepth === null ||
    (Number.isFinite(parsedDepth) && parsedDepth >= 0 && parsedDepth <= 300);
  const CONDITION_TO_SEVERITY = {
    completely_blocked: 5,
    partially_blocked: 4,
    difficult_to_pass: 3,
    not_sure: 2,
  };
  const isConditionValid = Boolean(roadCondition && CONDITION_TO_SEVERITY[roadCondition]);
  const hasValidLocation =
    locationSource !== 'unset' &&
    coords &&
    Number.isFinite(Number(coords.lat)) &&
    Number.isFinite(Number(coords.lon));
  const canSubmitReport = hasValidLocation && isDepthValid && isConditionValid;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmitReport) {
      setFeedback({
        ok: false,
        text: !hasValidLocation
          ? 'Location required: tap "Use Current GPS" or "Use Approximate Area".'
          : !isDepthValid
          ? 'Enter a valid water depth (0–300 cm) or leave Unknown.'
          : 'Select a Road Condition before submitting.',
      });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const hazardLabel = (hazardType || 'waterlogging').replace(/_/g, ' ');
      const depthNum = parsedDepth ?? 0;
      const sevNum = CONDITION_TO_SEVERITY[roadCondition] || 3;
      const descParts = [
        landmarkText.trim() ? `Location/Landmark: ${landmarkText.trim()}` : '',
        notes.trim() || `${hazardLabel} (${roadCondition.replace(/_/g, ' ')}) in ${selectedDistrict}, ${selectedState}`,
      ].filter(Boolean);
      const payloadObj = {
        region_id: currentCityId,
        report_type: 'citizen_observation',
        hazard_type: hazardType,
        title: `${hazardLabel.charAt(0).toUpperCase() + hazardLabel.slice(1)}${isWaterHazard && parsedDepth != null ? ` (${depthNum} cm)` : ''}`,
        district: selectedDistrict,
        water_depth_cm: depthNum,
        vehicle_accessibility: sevNum >= 4 ? 'impassable' : 'passable_with_caution',
        severity: sevNum,
        road_condition: roadCondition,
        lat: coords.lat,
        lon: coords.lon,
        location_source: locationSource,
        description: descParts.join(' — '),
        reported_at: new Date().toISOString(),
      };

      const res = await api.submitFieldReport(payloadObj, photoFile, voiceBlob);
      setOfflineQueue(api.getOfflineFieldReports());

      if (res.queued_offline) {
        setFeedback({ ok: true, text: 'Saved to offline queue — will sync automatically when online.' });
      } else {
        const createdRep = res.report || {
          id: `REP-${Date.now()}`,
          ...payloadObj,
          notes: payloadObj.description,
          verification_status: 'pending',
          created_at: payloadObj.reported_at,
        };
        setReports((prev) => [createdRep, ...prev.filter((x) => x.id !== createdRep.id)]);
        setFeedback({
          ok: true,
          text: `Report submitted (${createdRep.id}). Status: pending verification.`,
        });
      }
      // Reset form on success to prevent duplicate submissions
      setNotes('');
      setLandmarkText('');
      setPhotoFile(null);
      setVoiceBlob(null);
      setWaterDepthCm('');
      setRoadCondition('');
      await onRefreshIncidents();
    } catch (err) {
      setFeedback({ ok: false, text: err.message || 'Could not submit report.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncOffline = async () => {
    setSyncingQueue(true);
    const res = await api.syncOfflineFieldReports();
    setOfflineQueue(api.getOfflineFieldReports());
    setSyncingQueue(false);
    if (res.offline) {
      setFeedback({
        ok: false,
        text: `Backend server unreachable — ${res.remaining} report(s) remain safely queued locally and will sync when server is online.`,
      });
    } else {
      setFeedback({
        ok: res.remaining === 0,
        text: `Synced ${res.synced} report(s). Remaining in queue: ${res.remaining}.`,
      });
    }
    await Promise.all([loadReports(), onRefreshIncidents()]);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#FFF9F5] pb-24 md:pb-12">
      <div className="raksha-peach-banner px-4 sm:px-6 py-6 border-b border-[#F0E5DD]">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold text-[#202124]">{t(lang, 'reports_title')}</h1>
            <p className="text-sm text-[#737373] mt-0.5">
              Report flooded roads, blockages or debris in {selectedDistrict}. Verified reports update safe routes.
            </p>
          </div>
          {offlineQueue.filter((q) => q.sync_status !== 'rejected').length > 0 && (
            <button
              type="button"
              disabled={syncingQueue}
              onClick={handleSyncOffline}
              className="px-3.5 py-2 rounded-xl bg-white border border-[#F6B17A] text-[#E87532] text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              {!isOnline ? <CloudOff className="w-4 h-4" /> : <RefreshCw className={`w-4 h-4 ${syncingQueue ? 'animate-spin' : ''}`} />}
              <span>
                {syncingQueue
                  ? 'Syncing...'
                  : `Sync now (${offlineQueue.filter((q) => q.sync_status !== 'rejected').length})`}
              </span>
            </button>
          )}
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form onSubmit={handleSubmit} className="lg:col-span-6 raksha-card p-5 space-y-4">
          <h2 className="font-display text-base font-extrabold text-[#202124]">Submit a New Hazard Report</h2>

          {feedback && (
            <div
              className={`p-3 rounded-2xl text-xs font-semibold flex items-center gap-2 border ${
                feedback.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {feedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
              <span>{feedback.text}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#202124] mb-1.5">Step 1 — What happened?</label>
            <select
              value={hazardType}
              onChange={(e) => setHazardType(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] text-sm text-[#202124] outline-none focus:border-[#F28C45]"
            >
              <option value="waterlogging">Waterlogging</option>
              <option value="flooded_road">Flooded Road</option>
              <option value="road_closed">Road Closed</option>
              <option value="pothole">Pothole / Deep Pit</option>
              <option value="damaged_bridge">Damaged Bridge</option>
              <option value="debris">Fallen Tree / Debris</option>
              <option value="road_accident">Road Accident</option>
              <option value="landslide">Landslide</option>
              <option value="fallen_electric_wire">Fallen Electric Wire</option>
              <option value="fire">Fire</option>
              <option value={disasterType || 'other'}>Other</option>
            </select>
          </div>

          {/* Step 2: Location */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-[#202124]">Step 2 — Location</label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleLockGps}
                  className="text-xs font-bold text-[#E87532] flex items-center gap-1 hover:underline"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>Use Current GPS</span>
                </button>
                <button
                  type="button"
                  onClick={handleUseApproximate}
                  className="text-[11px] font-semibold text-[#737373] hover:text-[#202124] underline"
                >
                  Use Approximate Area
                </button>
              </div>
            </div>
            <input
              type="text"
              value={landmarkText}
              onChange={(e) => setLandmarkText(e.target.value)}
              placeholder="Search road or enter nearby landmark (optional)"
              className="w-full px-3.5 py-2 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] text-xs text-[#202124] outline-none focus:border-[#F28C45]"
            />
            <div
              className={`px-3.5 py-2.5 rounded-2xl border text-xs flex items-center justify-between gap-2 ${
                hasValidLocation
                  ? 'bg-[#FFF9F5] border-[#F0E5DD] text-[#737373]'
                  : 'bg-amber-50/70 border-amber-300 text-amber-900'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <MapPin className="w-4 h-4 text-[#F28C45] shrink-0" />
                <span className="truncate">
                  {gpsMsg || 'No location selected yet — tap Use Current GPS or Use Approximate Area.'}
                </span>
              </span>
              {locationSource !== 'unset' && (
                <span className="px-2 py-0.5 rounded-full bg-[#FCE9DD] text-[#E87532] text-[10px] font-bold uppercase shrink-0">
                  {locationSource}
                </span>
              )}
            </div>
          </div>

          {/* Step 3: Road Condition */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-[#202124]">Step 3 — Road Condition *</label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'completely_blocked', label: 'Completely Blocked' },
                { id: 'partially_blocked', label: 'Partially Blocked' },
                { id: 'difficult_to_pass', label: 'Difficult to Pass' },
                { id: 'not_sure', label: 'Not Sure' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRoadCondition(opt.id)}
                  className={`px-3 py-2.5 rounded-xl border text-xs font-bold text-left transition ${
                    roadCondition === opt.id
                      ? 'bg-[#FCE9DD] border-[#F28C45] text-[#202124]'
                      : 'bg-[#FFF9F5] border-[#F0E5DD] text-[#737373] hover:text-[#202124]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {isWaterHazard && (
            <div>
              <label className="block text-xs font-bold text-[#202124] mb-1.5">
                Water Depth (cm, optional)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min="0"
                  max="300"
                  placeholder="Unknown"
                  value={waterDepthCm === 'unknown' ? '' : waterDepthCm}
                  onChange={(e) => setWaterDepthCm(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] text-sm text-[#202124] outline-none focus:border-[#F28C45]"
                />
                <button
                  type="button"
                  onClick={() => setWaterDepthCm('')}
                  className="px-2.5 py-2 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] text-[11px] font-semibold text-[#737373] hover:text-[#202124] shrink-0"
                >
                  Unknown
                </button>
              </div>
              <p className="text-[10px] text-amber-800 mt-1">
                Estimate from a safe spot — never enter floodwater to measure depth.
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <label className="cursor-pointer flex items-center justify-center gap-2 px-3 py-2.5 rounded-2xl bg-[#FFF9F5] hover:bg-[#FCE9DD]/60 border border-[#F0E5DD] text-xs font-bold text-[#202124] transition">
              <Camera className="w-4 h-4 text-[#F28C45]" />
              <span className="truncate">{photoFile ? photoFile.name : 'Add Photo'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
              />
            </label>

            <button
              type="button"
              onClick={toggleVoice}
              className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-2xl border text-xs font-bold transition ${
                isRecording
                  ? 'bg-red-50 border-red-300 text-red-700'
                  : 'bg-[#FFF9F5] hover:bg-[#FCE9DD]/60 border-[#F0E5DD] text-[#202124]'
              }`}
            >
              {isRecording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4 text-[#F28C45]" />}
              <span>{isRecording ? 'Stop Voice' : voiceBlob ? 'Voice Attached' : 'Voice Note'}</span>
            </button>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#202124] mb-1.5">Notes</label>
            <textarea
              rows={3}
              placeholder="Describe blocked road name, nearby bridge or water level..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] text-sm text-[#202124] outline-none focus:border-[#F28C45]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !canSubmitReport}
            title={!canSubmitReport ? 'Enter water depth, severity, and location first' : 'Submit Hazard Report'}
            className="w-full py-3.5 rounded-2xl raksha-btn-primary font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Send className="w-4 h-4" />
            <span>{submitting ? 'Submitting Report...' : t(lang, 'submit_report')}</span>
          </button>
        </form>

        {/* Submitted Reports & Offline Queue */}
        <div className="lg:col-span-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-extrabold text-[#202124]">
              Recent Community &amp; Field Reports
            </h2>
            <button
              type="button"
              onClick={loadReports}
              className="text-xs font-bold text-[#E87532] flex items-center gap-1 hover:underline"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          {offlineQueue.length > 0 && (
            <div className="space-y-2">
              {offlineQueue.map((q) => {
                const displayTitle =
                  q.title ||
                  `${(q.hazard_type || 'flooded_road').replace(/_/g, ' ')} (${q.water_depth_cm ?? 0} cm)`;
                return (
                  <div key={q.client_report_id} className="raksha-card p-3.5 border-yellow-300 bg-yellow-50/50 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#202124] capitalize">{displayTitle}</span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            q.sync_status === 'rejected'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-yellow-100 text-yellow-900'
                          }`}
                        >
                          {q.sync_status || 'pending'}
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            const r = await api.retryOfflineFieldReport(q.client_report_id);
                            setOfflineQueue(api.getOfflineFieldReports());
                            if (r.synced) {
                              setFeedback({ ok: true, text: 'Queued report synced successfully.' });
                              await Promise.all([loadReports(), onRefreshIncidents()]);
                            } else {
                              setFeedback({ ok: false, text: `Retry failed: ${r.error}` });
                            }
                          }}
                          className="text-[10px] font-bold text-[#E87532] hover:underline"
                        >
                          Retry
                        </button>
                        <button
                          type="button"
                          onClick={() => setOfflineQueue(api.removeOfflineFieldReport(q.client_report_id))}
                          className="text-[10px] font-bold text-red-600 hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-[#737373]">{q.description}</p>
                    {q.lat != null && q.lon != null && (
                      <div className="text-[11px] text-[#737373]">
                        Location ({q.location_source || 'gps'}): {Number(q.lat).toFixed(4)}, {Number(q.lon).toFixed(4)}
                      </div>
                    )}
                    {q.sync_error && (
                      <div className="text-[11px] text-red-700 font-semibold">Retry note: {q.sync_error}</div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {reports.length === 0 && incidents.length === 0 && offlineQueue.length === 0 ? (
            <div className="raksha-card p-6 text-center text-xs text-[#737373]">
              No road hazard reports recorded for {selectedDistrict} yet.
            </div>
          ) : (
            <div className="space-y-3">
              {reports.map((r) => {
                const statusMap = {
                  submitted: 'Submitted',
                  pending: 'Submitted',
                  under_verification: 'Under Verification',
                  community_confirmed: 'Community Confirmed',
                  field_verified: 'Field Verified',
                  authority_verified: 'Authority Verified',
                  verified: 'Authority Verified',
                  assigned_to_department: 'Assigned to Department',
                  action_in_progress: 'Action in Progress',
                  resolved: 'Resolved',
                  reopened: 'Reopened',
                  rejected: 'Rejected',
                  duplicate: 'Duplicate',
                };
                const statusLabel = statusMap[r.verification_status] || 'Submitted';
                return (
                  <div key={r.id || r.client_report_id} className="raksha-card p-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#202124] capitalize">
                        {(r.hazard_type || 'hazard').replace(/_/g, ' ')}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                          r.verification_status === 'verified' || r.verification_status === 'resolved'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : r.verification_status === 'rejected'
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : 'bg-yellow-50 text-yellow-800 border-yellow-200'
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </div>
                    <p className="text-xs text-[#737373]">{r.description || r.notes || 'Observation uploaded'}</p>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#737373] pt-1">
                      <span className="font-mono text-[#202124]">{r.id}</span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {r.created_at ? new Date(r.created_at).toLocaleString() : 'Recent'}
                      </span>
                      {r.lat != null && r.lon != null && (
                        <span>
                          {Number(r.lat).toFixed(4)}, {Number(r.lon).toFixed(4)}
                        </span>
                      )}
                      {r.water_depth_cm > 0 && <span>Water: {r.water_depth_cm} cm</span>}
                    </div>
                  </div>
                );
              })}

              {incidents.slice(0, 5).map((inc) => (
                <div key={inc.id} className="raksha-card p-4 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#202124]">{inc.title}</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#FCE9DD] text-[#E87532] text-[10px] font-bold">
                      {inc.severity}
                    </span>
                  </div>
                  <p className="text-xs text-[#737373]">{inc.description}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
