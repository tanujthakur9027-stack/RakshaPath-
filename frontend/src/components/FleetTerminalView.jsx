import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Truck,
  AlertTriangle,
  Navigation,
  Compass,
  CheckCircle,
  ShieldAlert,
  Send,
  Volume2,
  VolumeX,
  Clock,
  Gauge,
  Wifi,
  BatteryCharging,
  Camera,
  Mic,
  Square,
  CloudOff,
  RefreshCw,
  MapPin,
} from 'lucide-react';
import MapView from './MapView';
import { api } from '../api/client';
import { getDevicePosition, watchDevicePosition, getGeolocationPermissionState } from '../api/geolocation';
import { deriveUnitVehicleProfile, deriveRouteStatus, getDisplayEta, getRouteState, suggestVehicleAccessibility } from '../api/reportUtils';

export default function FleetTerminalView({
  currentCityId = 'lucknow',
  routeData,
  hospitals,
  fleet,
  incidents,
  mapCenter,
  originCoords,
  destCoords,
  originName,
  destName,
  vehicleType = 'ambulance',
  liveCrewDispatch = null,
  selectedState,
  selectedDistrict,
  wsStatus = 'disconnected',
}) {
  const [isAudioRadarOn, setIsAudioRadarOn] = useState(true);

  // Unit Selection & Backend-Synced Status (Issues 22 & 33)
  const [selectedUnitId, setSelectedUnitId] = useState('AMB-01');
  const selectedUnit = useMemo(
    () => (fleet || []).find((u) => (u.unit_id || u.id) === selectedUnitId) || null,
    [fleet, selectedUnitId]
  );
  const { profile: vehicleProfile } = useMemo(
    () => deriveUnitVehicleProfile(selectedUnit, vehicleType),
    [selectedUnit, vehicleType]
  );

  const [crewStatus, setCrewStatus] = useState('standby');
  const [manualNoGpsMode, setManualNoGpsMode] = useState(false);
  const [gpsBlockingPrompt, setGpsBlockingPrompt] = useState(false);
  const [liveCoords, setLiveCoords] = useState(null);

  useEffect(() => {
    if (selectedUnit?.crew_status || selectedUnit?.status) {
      const incoming = String(selectedUnit.crew_status || selectedUnit.status).toLowerCase();
      if (incoming === 'en_route' && !liveCoords && !manualNoGpsMode) {
        setCrewStatus('standby');
      } else {
        setCrewStatus(incoming);
      }
    }
  }, [selectedUnit?.crew_status, selectedUnit?.status, liveCoords, manualNoGpsMode]);

  const routeStatus = useMemo(() => deriveRouteStatus(routeData), [routeData]);
  const routeState = useMemo(() => getRouteState(routeData, vehicleProfile?.id || 'ambulance'), [routeData, vehicleProfile]);
  const displayEta = routeState.etaMin;

  // GPS State Machine (Issues 25 & 27)
  const [gpsEnabled, setGpsEnabled] = useState(false);
  const [gpsState, setGpsState] = useState('idle'); // 'idle' | 'requesting' | 'acquiring' | 'locked' | 'fix_lost' | 'denied'
  const [gpsPermissionState, setGpsPermissionState] = useState('prompt');
  const [gpsNotice, setGpsNotice] = useState(null);
  const [liveSpeedKph, setLiveSpeedKph] = useState(null);
  const [lastSentAt, setLastSentAt] = useState(null);
  const [batteryPct, setBatteryPct] = useState(null);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [routeSafetyAlert, setRouteSafetyAlert] = useState(null);
  const stopWatchRef = useRef(null);
  const lastPostMsRef = useRef(0);

  // Crew Hazard Report State (start empty, require depth & severity)
  const [hazardType, setHazardType] = useState('flooded_road');
  const [waterDepthCm, setWaterDepthCm] = useState('');
  const [manualAccessOverride, setManualAccessOverride] = useState(null);
  const [severityRating, setSeverityRating] = useState('');
  const [notes, setNotes] = useState(''); // Empty by default (Issue 29)
  const [useApproximateLocation, setUseApproximateLocation] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);
  const [voiceBlob, setVoiceBlob] = useState(null);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const mediaRecorderRef = useRef(null);
  const [isTransmitting, setIsTransmitting] = useState(false);
  const [reportFeedback, setReportFeedback] = useState(null);
  const [crewReports, setCrewReports] = useState([]);
  const [offlineQueue, setOfflineQueue] = useState(() => api.getOfflineFieldReports());
  const [syncingQueue, setSyncingQueue] = useState(false);

  const parsedDepth = waterDepthCm === '' ? null : Number(waterDepthCm);
  const accessibilityInfo = useMemo(() => suggestVehicleAccessibility(parsedDepth ?? 0), [parsedDepth]);
  const vehicleAccess = manualAccessOverride || accessibilityInfo.suggested;
  const clearanceLimit = vehicleProfile.max_water_clearance_cm || 30;
  const suggestedNote =
    parsedDepth == null
      ? ''
      : parsedDepth > clearanceLimit
      ? `At ${parsedDepth} cm depth the ${vehicleProfile.name} (${clearanceLimit} cm clearance) cannot pass.`
      : `At ${parsedDepth} cm depth the corridor is within nominal ${vehicleProfile.name} (${clearanceLimit} cm) limits (25% margin recommended).`;

  useEffect(() => {
    if (fleet?.length > 0 && !fleet.some((u) => (u.unit_id || u.id) === selectedUnitId)) {
      setSelectedUnitId(fleet[0].unit_id || fleet[0].id);
    }
  }, [fleet, selectedUnitId]);

  const loadCrewReports = async () => {
    const list = await api.getFieldReports(currentCityId);
    setCrewReports(Array.isArray(list) ? list : []);
    setOfflineQueue(api.getOfflineFieldReports());
  };

  useEffect(() => {
    loadCrewReports();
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
          setReportFeedback({ ok: true, text: `Reconnected: auto-synced ${res.synced} queued report(s).` });
          await loadCrewReports();
        }
      }
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    if (navigator.getBattery) {
      navigator.getBattery().then((bat) => {
        setBatteryPct(Math.round(bat.level * 100));
        bat.onlevelchange = () => setBatteryPct(Math.round(bat.level * 100));
      }).catch(() => {});
    }

    getGeolocationPermissionState().then((st) => setGpsPermissionState(st));

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      if (stopWatchRef.current) {
        stopWatchRef.current();
        stopWatchRef.current = null;
      }
    };
  }, []);

  // Pause continuous GPS on critical low battery (< 15%) (Issue 27)
  useEffect(() => {
    if (gpsEnabled && batteryPct !== null && batteryPct < 15) {
      if (stopWatchRef.current) {
        stopWatchRef.current();
        stopWatchRef.current = null;
      }
      setGpsEnabled(false);
      setGpsState('idle');
      setGpsNotice({ ok: false, text: `Continuous GPS paused to save battery (${batteryPct}%). Use GET GPS FIX manually.` });
    }
  }, [batteryPct, gpsEnabled]);

  const transmitGPS = async (lat, lon, speedMps, accuracy, heading, mode = 'high_accuracy', forceSend = false) => {
    const nowMs = Date.now();
    const kph = speedMps != null && !Number.isNaN(speedMps) ? Math.round(speedMps * 3.6 * 10) / 10 : 0.0;
    const fixedAt = new Date().toISOString();
    setLiveCoords({ lat, lon, accuracy, fixedAt, mode });
    setLiveSpeedKph(kph);
    setGpsState('locked');

    if (!forceSend && nowMs - lastPostMsRef.current < 5000) {
      return;
    }
    lastPostMsRef.current = nowMs;

    const res = await api.sendCrewGPS({
      unit_id: selectedUnitId,
      region_id: currentCityId,
      lat,
      lon,
      speed_kph: kph,
      heading: heading || 0.0,
      accuracy_m: accuracy || null,
      battery_pct: batteryPct,
      connectivity: isOnline ? '4G/Online' : 'Offline',
      crew_status: crewStatus,
    });

    if (res?.success === false && res?.error) {
      setGpsNotice({ ok: false, text: `Telemetry rejected (${res.status}): ${res.error}` });
    } else {
      setLastSentAt(new Date().toISOString());
      setGpsNotice({
        ok: true,
        text: `GPS locked (${mode === 'network_fallback' ? 'Wi-Fi/Network' : 'High Accuracy'}): ${lat.toFixed(5)}, ${lon.toFixed(5)}`,
      });
    }
    if (res?.route_safety_alert) {
      setRouteSafetyAlert(res.route_safety_alert);
    }
  };

  const requestSingleGPSFix = async () => {
    setGpsState('requesting');
    setGpsNotice({ ok: true, text: 'Requesting device GPS fix...' });
    try {
      setGpsState('acquiring');
      const { pos, mode } = await getDevicePosition();
      setGpsPermissionState('granted');
      await transmitGPS(
        pos.coords.latitude,
        pos.coords.longitude,
        pos.coords.speed,
        pos.coords.accuracy,
        pos.coords.heading,
        mode,
        true
      );
    } catch (err) {
      const nextState = err.state === 'denied' ? 'denied' : 'fix_lost';
      setGpsState(nextState);
      setGpsPermissionState(err.state || 'unavailable');
      setGpsNotice({
        ok: false,
        text: `${err.message || 'Could not acquire GPS fix.'} Move outdoors or enable Location Services and retry.`,
      });
    }
  };

  const toggleLiveGPS = () => {
    if (gpsEnabled) {
      if (stopWatchRef.current) {
        stopWatchRef.current();
        stopWatchRef.current = null;
      }
      setGpsEnabled(false);
      setGpsState(liveCoords ? 'locked' : 'idle');
      setGpsNotice({ ok: true, text: 'Live GPS streaming stopped.' });
      return;
    }

    if (batteryPct !== null && batteryPct < 15) {
      setGpsNotice({ ok: false, text: `Battery too low (${batteryPct}%) for continuous GPS.` });
      return;
    }

    setGpsEnabled(true);
    setGpsState('acquiring');
    setGpsNotice({ ok: true, text: 'Acquiring continuous device GPS watch...' });
    stopWatchRef.current = watchDevicePosition(
      (pos, mode) => {
        setGpsPermissionState('granted');
        transmitGPS(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.speed,
          pos.coords.accuracy,
          pos.coords.heading,
          mode,
          false
        );
      },
      (err) => {
        setGpsState(err.state === 'denied' ? 'denied' : 'fix_lost');
        setGpsPermissionState(err.state || 'unavailable');
        setGpsEnabled(false);
        setGpsNotice({
          ok: false,
          text: `${err.message || 'Live GPS tracking lost.'} Check Location Services and retry.`,
        });
      }
    );
  };

  const toggleVoiceRecording = async () => {
    if (isRecordingVoice && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecordingVoice(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
      rec.onstop = () => {
        const blob = new Blob(chunks, { type: 'audio/webm' });
        setVoiceBlob(blob);
        stream.getTracks().forEach((tTrack) => tTrack.stop());
      };
      mediaRecorderRef.current = rec;
      rec.start();
      setIsRecordingVoice(true);
    } catch {
      setIsRecordingVoice(false);
    }
  };

  const handleCrewStatusChange = async (nextStatus) => {
    if (nextStatus === 'en_route' && !liveCoords && !manualNoGpsMode) {
      setGpsBlockingPrompt(true);
      setGpsNotice({ ok: false, text: 'No GPS fix. Enable GPS to start navigation, or explicitly confirm Manual / No GPS mode.' });
      return;
    }
    setGpsBlockingPrompt(false);
    setCrewStatus(nextStatus);
    const lat = liveCoords?.lat ?? selectedUnit?.lat;
    const lon = liveCoords?.lon ?? selectedUnit?.lon;
    if (lat == null || lon == null) return;
    const res = await api.sendCrewGPS({
      unit_id: selectedUnitId,
      region_id: currentCityId,
      lat,
      lon,
      speed_kph: liveSpeedKph || 0.0,
      heading: 0.0,
      accuracy_m: liveCoords?.accuracy || null,
      battery_pct: batteryPct,
      connectivity: isOnline ? '4G/Online' : 'Offline',
      crew_status: nextStatus,
    });
    if (res?.success === false && res?.error) {
      setGpsNotice({ ok: false, text: `Unit status sync failed (${res.status || 'err'}): ${res.error}` });
    } else {
      setLastSentAt(new Date().toISOString());
    }
  };

  const handleCrewReportSubmit = async (e) => {
    e.preventDefault();
    if (!hazardType) {
      setReportFeedback({ ok: false, text: 'Please select a hazard type.' });
      return;
    }
    if (parsedDepth == null || parsedDepth < 0 || parsedDepth > 300 || severityRating === '' || Number(severityRating) < 1 || Number(severityRating) > 5) {
      setReportFeedback({ ok: false, text: 'Enter water depth (0–300 cm) and select severity (1–5) before submitting.' });
      return;
    }
    if (!liveCoords && !useApproximateLocation) {
      setReportFeedback({
        ok: false,
        text: 'Live GPS fix required. Tap GET GPS FIX or check "Use approximate map center" to continue.',
      });
      return;
    }

    setIsTransmitting(true);
    setReportFeedback(null);
    try {
      const lat = Number(liveCoords ? liveCoords.lat : mapCenter?.[1]);
      const lon = Number(liveCoords ? liveCoords.lon : mapCenter?.[0]);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
        setReportFeedback({ ok: false, text: 'Invalid report coordinates. Acquire a valid GPS fix or select a valid city.' });
        setIsTransmitting(false);
        return;
      }
      const locationSource = liveCoords ? 'gps' : 'approximate';
      const reportedAt = new Date().toISOString();

      const res = await api.submitFieldReport(
        {
          region_id: currentCityId,
          reporter_callsign: selectedUnitId,
          report_type: 'field_crew_observation',
          hazard_type: hazardType,
          lat,
          lon,
          location_source: locationSource,
          water_depth_cm: waterDepthCm,
          vehicle_accessibility: vehicleAccess,
          severity: severityRating,
          system_note: suggestedNote,
          observation_notes: notes.trim(),
          description: notes.trim() || `Water depth ${waterDepthCm} cm reported by ${selectedUnitId}`,
          reported_at: reportedAt,
        },
        photoFile,
        voiceBlob
      );

      setOfflineQueue(api.getOfflineFieldReports());
      if (res.queued_offline) {
        setReportFeedback({
          ok: true,
          text: 'Queued offline — will auto-sync when connectivity returns.',
        });
      } else {
        const created = res.report || {
          id: `REP-${Date.now()}`,
          hazard_type: hazardType,
          water_depth_cm: waterDepthCm,
          severity: severityRating,
          system_note: suggestedNote,
          observation_notes: notes.trim(),
          notes: notes.trim(),
          verification_status: 'unverified',
          created_at: reportedAt,
        };
        setCrewReports((prev) => [created, ...prev.filter((x) => x.id !== created.id)]);
        setReportFeedback({
          ok: true,
          text: `Report ${created.id} submitted (pending dispatcher verification).`,
        });
      }
      // Reset form fields on success (Issue 30)
      setNotes('');
      setPhotoFile(null);
      setVoiceBlob(null);
      setManualAccessOverride(null);
    } finally {
      setIsTransmitting(false);
    }
  };

  const handleSyncOffline = async () => {
    setSyncingQueue(true);
    const res = await api.syncOfflineFieldReports();
    setOfflineQueue(api.getOfflineFieldReports());
    setSyncingQueue(false);
    setReportFeedback({
      ok: res.remaining === 0,
      text: `Synced ${res.synced} report(s). Remaining: ${res.remaining}.`,
    });
    await loadCrewReports();
  };

  const handleRouteConfirm = async (confirmed) => {
    if (!routeSafetyAlert) return;
    try {
      await api.confirmRouteChange({
        unit_id: selectedUnitId,
        mission_id: routeSafetyAlert.mission_id,
        confirmed,
        notes: confirmed ? 'Crew accepted diversion' : 'Crew kept primary route',
      });
      setRouteSafetyAlert(null);
    } catch {
      setRouteSafetyAlert(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#FFF9F5] text-[#202124] font-sans p-4 sm:p-6 pb-24 md:pb-12">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* WebSocket Drop Warning (Issue 33) */}
        {wsStatus !== 'connected' && (
          <div className="px-4 py-2.5 rounded-2xl bg-yellow-50 border border-yellow-300 text-yellow-950 text-xs font-semibold flex items-center justify-between gap-2">
            <span>Live Command WebSocket is {wsStatus} — telemetry &amp; dispatch updates will sync when reconnected.</span>
          </div>
        )}

        {/* 1. In-Cab Telemetry Status Header */}
        <div className="raksha-card p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center space-x-4">
            <div className="w-12 h-12 rounded-2xl bg-[#FCE9DD] border border-[#F6B17A] flex items-center justify-center text-[#E87532]">
              <Truck className="w-7 h-7" />
            </div>
            <div>
              <div className="flex items-center space-x-2 flex-wrap">
                <select
                  value={selectedUnitId}
                  onChange={(e) => setSelectedUnitId(e.target.value)}
                  className="bg-[#FFF9F5] border border-[#F0E5DD] rounded-xl px-2.5 py-1 font-mono font-extrabold text-base text-[#202124]"
                >
                  {(fleet?.length
                    ? fleet
                    : [
                        { unit_id: 'AMB-01', class_id: 'ambulance' },
                        { unit_id: 'FT-01', class_id: 'fire_tender' },
                        { unit_id: 'NDRF-01', class_id: 'rescue_truck' },
                        { unit_id: 'BOAT-01', class_id: 'boat_truck' },
                        { unit_id: 'CAR-01', class_id: 'car' },
                      ]
                  ).map((u) => {
                    const id = u.unit_id || u.id;
                    return (
                      <option key={id} value={id}>
                        {id} ({u.class_id || u.unit_type || 'Unit'})
                      </option>
                    );
                  })}
                </select>
                <select
                  value={crewStatus}
                  onChange={(e) => handleCrewStatusChange(e.target.value)}
                  className="bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-full px-3 py-0.5 text-xs font-bold uppercase"
                >
                  <option value="available">Available</option>
                  <option value="en_route">En Route</option>
                  <option value="on_scene">On Scene</option>
                  <option value="returning">Returning</option>
                  <option value="offline">Offline</option>
                </select>
              </div>
              <p className="text-xs text-[#737373] font-medium mt-1">
                <b className="text-[#202124]">{vehicleProfile.name}</b> • Wading Clearance:{' '}
                <b className="text-[#E87532]">{vehicleProfile.max_water_clearance_cm || 30} cm</b>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-sm font-mono">
            <button
              type="button"
              onClick={requestSingleGPSFix}
              className="px-3.5 py-2 rounded-xl border border-[#C2410C] bg-[#FCE9DD] hover:bg-[#F6B17A]/40 text-[#7C2D12] font-bold flex items-center gap-1.5 transition"
            >
              <MapPin className="w-4 h-4" />
              <span>{gpsState === 'acquiring' || gpsState === 'requesting' ? 'ACQUIRING...' : 'GET GPS FIX'}</span>
            </button>
            <button
              type="button"
              onClick={toggleLiveGPS}
              className={`px-3.5 py-2 rounded-xl border font-bold flex items-center gap-1.5 transition ${
                gpsEnabled
                  ? 'bg-emerald-100 border-emerald-600 text-emerald-950'
                  : 'bg-[#FFF9F5] border-[#D6C7BC] text-[#111827] hover:border-[#C2410C]'
              }`}
            >
              <MapPin className="w-4 h-4" />
              <span>{gpsEnabled ? 'LIVE GPS ACTIVE' : 'ENABLE DEVICE GPS'}</span>
            </button>
            <div className="px-3.5 py-2 rounded-xl bg-[#FFF9F5] border border-[#D6C7BC] flex items-center gap-1.5 text-[#111827] font-semibold">
              <MapPin className={`w-4 h-4 ${gpsState === 'locked' ? 'text-emerald-800' : gpsState === 'denied' || gpsState === 'fix_lost' ? 'text-red-700' : 'text-amber-800'}`} />
              <span className="uppercase">GPS: {gpsState} ({gpsPermissionState})</span>
            </div>
            <div className="px-3.5 py-2 rounded-xl bg-[#FFF9F5] border border-[#D6C7BC] flex items-center gap-1.5 text-[#111827] font-semibold">
              <Wifi className={`w-4 h-4 ${isOnline ? 'text-emerald-800' : 'text-red-700'}`} />
              <span>{isOnline ? 'NET: ONLINE' : 'NET: OFFLINE'}</span>
            </div>
            <div className="px-3.5 py-2 rounded-xl bg-[#FFF9F5] border border-[#D6C7BC] flex items-center gap-1.5 text-[#111827] font-semibold">
              <BatteryCharging className="w-4 h-4 text-emerald-800" />
              <span>BATT: {batteryPct !== null ? `${batteryPct}%` : 'N/A'}</span>
            </div>
            {manualNoGpsMode && !liveCoords && (
              <span className="px-3 py-2 rounded-xl bg-amber-100 border border-amber-500 text-amber-950 font-bold">
                Manual / no GPS
              </span>
            )}
            {/* Issue 34: High-contrast readable Radar/Audio Alert label */}
            <button
              type="button"
              onClick={() => setIsAudioRadarOn(!isAudioRadarOn)}
              className={`px-3.5 py-2 rounded-xl border font-bold flex items-center gap-1.5 transition ${
                isAudioRadarOn
                  ? 'bg-[#FCE9DD] border-[#C2410C] text-[#7C2D12]'
                  : 'bg-[#FFF9F5] border-[#D6C7BC] text-[#374151]'
              }`}
            >
              {isAudioRadarOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              <span>{isAudioRadarOn ? 'Audio Alert: ON' : 'Audio Alert: OFF'}</span>
            </button>
          </div>
        </div>

        {/* Blocking prompt if EN ROUTE / navigation attempted without GPS */}
        {gpsBlockingPrompt && !liveCoords && !manualNoGpsMode && (
          <div className="p-4 rounded-2xl bg-red-50 border-2 border-red-400 text-sm text-red-950 flex flex-wrap items-center justify-between gap-3">
            <div className="font-bold flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-red-700 shrink-0" />
              <span>No GPS fix. Enable GPS to start navigation.</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={requestSingleGPSFix}
                className="px-3.5 py-1.5 rounded-xl bg-red-700 text-white font-bold text-xs"
              >
                Enable GPS
              </button>
              <button
                type="button"
                onClick={() => {
                  setManualNoGpsMode(true);
                  setGpsBlockingPrompt(false);
                  setCrewStatus('en_route');
                }}
                className="px-3.5 py-1.5 rounded-xl bg-white border border-red-400 text-red-900 font-bold text-xs"
              >
                Start without GPS (manual mode)
              </button>
            </div>
          </div>
        )}

        {/* GPS Status Notice Banner with Retry (Issue 25 & 34) */}
        {gpsNotice && (
          <div
            className={`px-4 py-2.5 rounded-2xl border text-xs font-semibold flex flex-wrap items-center justify-between gap-2 ${
              gpsNotice.ok
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-red-50 border-red-300 text-red-900'
            }`}
          >
            <span>{gpsNotice.text}</span>
            {!gpsNotice.ok && (
              <button
                type="button"
                onClick={requestSingleGPSFix}
                className="px-3 py-1 rounded-lg bg-white border border-red-300 text-red-800 font-bold"
              >
                Retry GPS
              </button>
            )}
          </div>
        )}

        {liveCrewDispatch && (
          <div className="p-4 rounded-2xl bg-[#FCE9DD] border border-[#F28C45] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-1">
              <div className="font-bold text-[#9A3412] flex items-center gap-1.5">
                <Navigation className="w-4 h-4 text-[#E87532]" />
                Live Dispatch Update via WebSocket: Incident {liveCrewDispatch.incident_id}
              </div>
              <div className="text-[#202124]">
                Unit: <b>{liveCrewDispatch.recommended_unit?.unit_id}</b> → Hospital: <b>{liveCrewDispatch.recommended_hospital?.name}</b> • ETA: <b>{liveCrewDispatch.total_eta_minutes} min</b>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-900 border border-emerald-300 font-mono font-bold">
              ROUTE UPDATED
            </span>
          </div>
        )}

        {routeSafetyAlert && (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-300 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs space-y-1">
              <div className="font-bold text-red-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-red-600" />
                Route Safety Alert: Reliability dropped to {routeSafetyAlert.new_reliability_pct}%
              </div>
              <p className="text-[#202124]">Alternative elevated route computed. Confirm diversion?</p>
            </div>
            <div className="flex gap-2 text-xs">
              <button
                onClick={() => handleRouteConfirm(true)}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                Confirm Diversion
              </button>
              <button
                onClick={() => handleRouteConfirm(false)}
                className="px-3 py-1.5 rounded-lg bg-white border border-[#F0E5DD] text-[#202124] font-bold"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* 2. In-Cab Gauges */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="raksha-card p-4 text-center">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#737373] flex items-center justify-center gap-1">
              <Gauge className="w-3.5 h-3.5 text-[#E87532]" /> Device Speed
            </div>
            <div className="text-2xl font-black font-mono text-[#E87532] mt-1">
              {liveSpeedKph !== null ? `${liveSpeedKph}` : '—'} <span className="text-xs font-normal text-[#737373]">km/h</span>
            </div>
            <div className="text-[10px] text-[#737373]">
              State: {gpsState.toUpperCase()} ({gpsPermissionState})
            </div>
          </div>

          <div className="raksha-card p-4 text-center">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#374151] flex items-center justify-center gap-1">
              <Clock className="w-3.5 h-3.5 text-emerald-700" /> Corridor Transit ETA
            </div>
            <div className="text-lg sm:text-xl font-black font-mono text-emerald-800 mt-1" title={displayEta == null ? routeState.reason : undefined}>
              {displayEta != null ? `${displayEta} min` : 'ETA unavailable'}
            </div>
            <div className="text-[11px] font-semibold text-[#374151] flex items-center justify-center gap-1 mt-0.5">
              {!routeData?.is_road_verified && <AlertTriangle className="w-3 h-3 text-amber-700" />}
              <span>
                {routeData?.is_road_verified
                  ? 'Flood-Adjusted Graph'
                  : routeState.isOutOfCoverage
                  ? 'Out of Coverage'
                  : 'Estimated (Unverified)'}
              </span>
            </div>
          </div>

          <div className="raksha-card p-4 text-center">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#374151] flex items-center justify-center gap-1">
              <Navigation className="w-3.5 h-3.5 text-[#C2410C]" /> Safe Distance
            </div>
            <div className="text-2xl font-black font-mono text-[#111827] mt-1">
              {routeData?.safe_corridor?.total_distance_km ? `${Number(routeData.safe_corridor.total_distance_km).toFixed(1)}` : '—'}{' '}
              <span className="text-xs font-normal text-[#374151]">km {routeState.distanceKind}</span>
            </div>
            <div className="text-[11px] font-semibold text-[#9A3412] flex items-center justify-center gap-1 mt-0.5">
              {!routeData?.is_road_verified && <AlertTriangle className="w-3 h-3 text-amber-700" />}
              <span>
                {routeData?.is_road_verified
                  ? 'Risk-Weighted Path'
                  : routeData?.source === 'osrm'
                  ? 'OSRM road route'
                  : 'Estimated Path'}
              </span>
            </div>
          </div>

          <div className="raksha-card p-4 text-center">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#737373] flex items-center justify-center gap-1">
              <Compass className="w-3.5 h-3.5 text-[#E87532]" /> GPS Coordinates
            </div>
            <div className="text-xs font-bold font-mono text-emerald-800 mt-2">
              {liveCoords ? `${liveCoords.lat.toFixed(5)}, ${liveCoords.lon.toFixed(5)}` : 'NO LIVE FIX'}
            </div>
            <div className="text-[10px] text-[#737373] mt-0.5">
              {lastSentAt
                ? `Last sent: ${new Date(lastSentAt).toLocaleTimeString()}`
                : gpsPermissionState === 'granted'
                ? 'Tap GET GPS FIX to acquire'
                : 'Enable location & retry'}
            </div>
          </div>
        </div>

        {/* 3. Main Console: Map + Crew Reporting */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 raksha-card overflow-hidden flex flex-col">
            <div className="p-4 bg-[#FFF9F5] border-b border-[#F0E5DD] flex items-center justify-between text-xs">
              <span className="font-bold text-[#202124] flex items-center gap-2">
                <Compass className="w-4 h-4 text-[#E87532]" /> Active Navigation Corridor
              </span>
              <span className="font-mono font-bold text-[#E87532]">
                {gpsEnabled ? 'LIVE GPS STREAMING' : gpsState === 'locked' ? 'GPS LOCKED' : 'GPS STANDBY'}
              </span>
            </div>
            <div className="h-96 relative">
              <MapView
                regionCenter={liveCoords ? [liveCoords.lon, liveCoords.lat] : mapCenter}
                routeData={routeData}
                hospitals={hospitals}
                fleet={fleet}
                incidents={incidents}
                originCoords={originCoords}
                destCoords={destCoords}
                originName={originName}
                destName={destName}
                vehicleLivePos={liveCoords ? [liveCoords.lon, liveCoords.lat] : null}
                vehicleProfile={vehicleProfile}
              />
            </div>
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="raksha-card p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#F0E5DD] pb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-red-700 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-red-600" /> Field Crew Hazard Reporting
                </span>
                {offlineQueue.length > 0 && (
                  <button
                    type="button"
                    disabled={syncingQueue}
                    onClick={handleSyncOffline}
                    className="px-2.5 py-1 rounded-lg bg-yellow-100 border border-yellow-300 text-yellow-900 text-[11px] font-bold flex items-center gap-1"
                  >
                    <RefreshCw className={`w-3 h-3 ${syncingQueue ? 'animate-spin' : ''}`} />
                    <span>Sync now ({offlineQueue.length})</span>
                  </button>
                )}
              </div>

              {reportFeedback && (
                <div
                  className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                    reportFeedback.ok
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                      : 'bg-red-50 border-red-300 text-red-900'
                  }`}
                >
                  <CheckCircle className="w-4 h-4 shrink-0" />
                  <span>{reportFeedback.text}</span>
                </div>
              )}

              <form onSubmit={handleCrewReportSubmit} className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[#202124] font-semibold block mb-1">Hazard Type *</label>
                    <select
                      required
                      value={hazardType}
                      onChange={(e) => setHazardType(e.target.value)}
                      className="w-full bg-[#FFF9F5] border border-[#F0E5DD] p-2 rounded-xl text-[#202124]"
                    >
                      <option value="flooded_road">Flooded Road</option>
                      <option value="roadblock">Roadblock / Debris</option>
                      <option value="bridge_damage">Bridge / Structural Crack</option>
                      <option value="landslide">Landslide / Rockfall</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[#202124] font-semibold block mb-1">Vehicle Accessibility</label>
                    <select
                      value={vehicleAccess}
                      onChange={(e) => setManualAccessOverride(e.target.value)}
                      className="w-full bg-[#FFF9F5] border border-[#F0E5DD] p-2 rounded-xl text-[#202124]"
                    >
                      <option value="impassable">Impassable (All Vehicles)</option>
                      <option value="high_clearance_only">High Clearance Only</option>
                      <option value="passable">Passable With Caution</option>
                    </select>
                  </div>
                </div>

                {/* Issue 28: Show which vehicles can pass */}
                <div className="p-2.5 rounded-xl bg-[#FCE9DD]/60 border border-[#F6B17A] text-[11px] text-[#202124]">
                  <b>Auto-suggested:</b> {accessibilityInfo.suggested.replace(/_/g, ' ')} •{' '}
                  <span className="text-emerald-800 font-semibold">
                    Passable: {accessibilityInfo.passable.join(', ') || 'None'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[#202124] font-semibold block mb-1">
                      Water Depth: {waterDepthCm === '' ? 'Not set' : `${waterDepthCm} cm`}
                    </label>
                    <input
                      type="range"
                      min="0"
                      max="150"
                      step="5"
                      value={waterDepthCm === '' ? 0 : waterDepthCm}
                      onChange={(e) => setWaterDepthCm(Number(e.target.value))}
                      className="w-full accent-[#F28C45]"
                    />
                  </div>
                  <div>
                    <label className="text-[#202124] font-semibold block mb-1">
                      Severity Rating: {severityRating === '' ? 'Not set' : `S${severityRating}`}
                    </label>
                    <input
                      type="range"
                      min="1"
                      max="5"
                      step="1"
                      value={severityRating === '' ? 1 : severityRating}
                      onChange={(e) => setSeverityRating(Number(e.target.value))}
                      className="w-full accent-red-600"
                    />
                  </div>
                </div>

                {/* Separate System Note (only when crew entered depth) vs Crew Observation Notes */}
                <div className="space-y-1.5">
                  {suggestedNote && (
                    <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-950">
                      <span className="font-bold">System note:</span> {suggestedNote}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[#202124] font-semibold">Crew Observation Notes</label>
                    {suggestedNote && (
                      <button
                        type="button"
                        onClick={() => setNotes(suggestedNote)}
                        className="text-[11px] font-bold text-[#9A3412] hover:underline"
                      >
                        Insert suggested note
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={2}
                    placeholder="Enter what your crew directly observed on site..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full bg-[#FFF9F5] border border-[#F0E5DD] p-2 rounded-xl text-[#202124]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="cursor-pointer p-2.5 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] hover:border-[#F28C45] flex items-center justify-center gap-1.5 text-[#202124] font-semibold">
                    <Camera className="w-4 h-4 text-[#E87532]" />
                    <span className="truncate">{photoFile ? photoFile.name : 'Attach Photo'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={toggleVoiceRecording}
                    className={`p-2.5 rounded-xl border flex items-center justify-center gap-1.5 font-semibold ${
                      isRecordingVoice
                        ? 'bg-red-50 border-red-400 text-red-800 animate-pulse'
                        : voiceBlob
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-[#FFF9F5] border-[#F0E5DD] text-[#202124]'
                    }`}
                  >
                    {isRecordingVoice ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-4 h-4 text-[#E87532]" />}
                    <span>{isRecordingVoice ? 'Stop Recording' : voiceBlob ? 'Voice Recorded' : 'Record Voice Note'}</span>
                  </button>
                </div>

                {/* Issue 26: Require live fix or explicit approximate toggle */}
                <div className="p-2.5 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] text-[11px] text-[#202124] space-y-1.5">
                  <div className="font-mono">
                    Location:{' '}
                    <b>
                      {liveCoords
                        ? `${liveCoords.lat.toFixed(5)}, ${liveCoords.lon.toFixed(5)} (gps)`
                        : useApproximateLocation
                        ? `${mapCenter[1].toFixed(5)}, ${mapCenter[0].toFixed(5)} (approximate)`
                        : 'No GPS fix — tap GET GPS FIX above'}
                    </b>
                  </div>
                  {!liveCoords && (
                    <label className="flex items-center gap-1.5 cursor-pointer text-[#737373]">
                      <input
                        type="checkbox"
                        checked={useApproximateLocation}
                        onChange={(e) => setUseApproximateLocation(e.target.checked)}
                        className="accent-[#F28C45]"
                      />
                      <span>Use approximate area center ({selectedDistrict}) if GPS unavailable</span>
                    </label>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isTransmitting}
                  className="w-full py-3 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 font-bold text-white flex items-center justify-center gap-2 shadow-sm"
                >
                  {!isOnline && <CloudOff className="w-4 h-4" />}
                  <Send className="w-4 h-4" />
                  <span>{isTransmitting ? 'Transmitting...' : isOnline ? 'Submit Field Observation' : 'Queue Offline Report'}</span>
                </button>
              </form>
            </div>

            {/* Issue 31: Crew's Submitted Reports List */}
            <div className="raksha-card p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#202124]">Submitted Crew Reports ({crewReports.length})</span>
                <button type="button" onClick={loadCrewReports} className="text-[#E87532] font-bold hover:underline">
                  Refresh
                </button>
              </div>
              {crewReports.length === 0 ? (
                <p className="text-xs text-[#737373]">No crew observations submitted for {selectedDistrict} yet.</p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {crewReports.slice(0, 6).map((r) => (
                    <div key={r.id || r.client_report_id} className="p-2.5 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#202124] capitalize">{(r.hazard_type || '').replace('_', ' ')}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            r.verification_status === 'verified'
                              ? 'bg-emerald-100 text-emerald-900'
                              : r.verification_status === 'rejected'
                              ? 'bg-red-100 text-red-900'
                              : 'bg-yellow-100 text-yellow-900'
                          }`}
                        >
                          {r.verification_status === 'verified'
                            ? 'verified'
                            : r.verification_status === 'rejected'
                            ? 'rejected'
                            : 'unverified'}
                        </span>
                      </div>
                      {r.system_note && (
                        <div className="text-[11px] text-amber-900 bg-amber-50 px-2 py-1 rounded-lg">
                          <b>System note:</b> {r.system_note}
                        </div>
                      )}
                      {(r.observation_notes || r.description || r.notes) && (
                        <div className="text-[11px] text-[#374151]">
                          <b>Crew observation:</b> {r.observation_notes || r.description || r.notes}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
