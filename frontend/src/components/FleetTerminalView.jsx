import React, { useState, useEffect, useRef } from 'react';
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
import { VEHICLE_PROFILES } from '../api/embeddedEngine';
import { api } from '../api/client';
import { getDevicePosition, watchDevicePosition, getGeolocationPermissionState } from '../api/geolocation';

export default function FleetTerminalView({
  currentCityId = 'prayagraj',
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
  onReportIncident,
  selectedState,
  selectedDistrict,
}) {
  const [isAudioRadarOn, setIsAudioRadarOn] = useState(true);
  const [isReportingBlock, setIsReportingBlock] = useState(false);

  // Live GPS & Telemetry State (Module 3)
  const [selectedUnitId, setSelectedUnitId] = useState('AMB-01');
  const [gpsEnabled, setGpsEnabled] = useState(false);
  const [gpsPermissionState, setGpsPermissionState] = useState('prompt');
  const [gpsNotice, setGpsNotice] = useState(null);
  const [liveCoords, setLiveCoords] = useState(null);
  const [liveSpeedKph, setLiveSpeedKph] = useState(null);
  const [batteryPct, setBatteryPct] = useState(null);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [crewStatus, setCrewStatus] = useState('en_route');
  const [routeSafetyAlert, setRouteSafetyAlert] = useState(null);
  const stopWatchRef = useRef(null);

  // Advanced Field Crew Report State (Module 5)
  const [hazardType, setHazardType] = useState('flooded_road');
  const [waterDepthCm, setWaterDepthCm] = useState(45);
  const [vehicleAccess, setVehicleAccess] = useState('impassable');
  const [severityRating, setSeverityRating] = useState(4);
  const [blockReason, setBlockReason] = useState('Water depth exceeds ambulance safe wading clearance');
  const [photoFile, setPhotoFile] = useState(null);
  const [voiceBlob, setVoiceBlob] = useState(null);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const mediaRecorderRef = useRef(null);
  const [isTransmitting, setIsTransmitting] = useState(false);
  const [reportFeedback, setReportFeedback] = useState(null);
  const [offlineQueueCount, setOfflineQueueCount] = useState(() => api.getOfflineFieldReports().length);

  const vehicleProfile = VEHICLE_PROFILES[vehicleType] || VEHICLE_PROFILES.ambulance;

  useEffect(() => {
    if (fleet?.length > 0 && !fleet.some((u) => (u.unit_id || u.id) === selectedUnitId)) {
      setSelectedUnitId(fleet[0].unit_id || fleet[0].id);
    }
  }, [fleet, selectedUnitId]);

  // Monitor connectivity & battery honestly
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      api.syncOfflineFieldReports().then((res) => {
        setOfflineQueueCount(res.remaining);
      });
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

  const transmitGPS = async (lat, lon, speedMps, accuracy, heading, mode = 'high_accuracy') => {
    const kph = speedMps != null && !Number.isNaN(speedMps) ? Math.round(speedMps * 3.6 * 10) / 10 : 0.0;
    const fixedAt = new Date().toISOString();
    setLiveCoords({ lat, lon, accuracy, fixedAt, mode });
    setLiveSpeedKph(kph);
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
      setGpsNotice({ ok: false, text: `Backend rejected telemetry (${res.status}): ${res.error}` });
    } else {
      setGpsNotice({
        ok: true,
        text: `GPS lock (${mode === 'network_fallback' ? 'Wi-Fi/Network' : 'High Accuracy'}): ${lat.toFixed(5)}, ${lon.toFixed(5)} transmitted for ${selectedUnitId}`,
      });
    }
    if (res?.route_safety_alert) {
      setRouteSafetyAlert(res.route_safety_alert);
    }
  };

  const requestSingleGPSFix = async () => {
    setGpsNotice({ ok: true, text: 'Acquiring browser GPS / location fix...' });
    try {
      const { pos, mode } = await getDevicePosition();
      setGpsPermissionState('granted');
      await transmitGPS(
        pos.coords.latitude,
        pos.coords.longitude,
        pos.coords.speed,
        pos.coords.accuracy,
        pos.coords.heading,
        mode
      );
    } catch (err) {
      setGpsPermissionState(err.state || 'unavailable');
      setGpsNotice({ ok: false, text: err.message || 'Could not acquire GPS fix.' });
    }
  };

  const toggleLiveGPS = () => {
    if (gpsEnabled) {
      if (stopWatchRef.current) {
        stopWatchRef.current();
        stopWatchRef.current = null;
      }
      setGpsEnabled(false);
      setGpsNotice({ ok: true, text: 'Live GPS streaming paused.' });
      return;
    }

    setGpsEnabled(true);
    setGpsNotice({ ok: true, text: 'Starting continuous device GPS watch...' });
    stopWatchRef.current = watchDevicePosition(
      (pos, mode) => {
        setGpsPermissionState('granted');
        transmitGPS(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.speed,
          pos.coords.accuracy,
          pos.coords.heading,
          mode
        );
      },
      (err) => {
        setGpsPermissionState(err.state || 'unavailable');
        setGpsEnabled(false);
        setGpsNotice({ ok: false, text: err.message || 'Live GPS tracking failed.' });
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
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRecorderRef.current = rec;
      rec.start();
      setIsRecordingVoice(true);
    } catch {
      setIsRecordingVoice(false);
    }
  };

  const handleCrewReportSubmit = async (e) => {
    e.preventDefault();
    setIsTransmitting(true);
    try {
      const lat = liveCoords?.lat ?? mapCenter[1];
      const lon = liveCoords?.lon ?? mapCenter[0];
      const reportedAt = new Date().toISOString();
      const res = await api.submitFieldReport(
        {
          region_id: currentCityId,
          reporter_callsign: selectedUnitId,
          report_type: 'field_crew_observation',
          hazard_type: hazardType,
          lat,
          lon,
          water_depth_cm: waterDepthCm,
          vehicle_accessibility: vehicleAccess,
          severity: severityRating,
          description: blockReason,
          reported_at: reportedAt,
        },
        photoFile,
        voiceBlob
      );

      setOfflineQueueCount(api.getOfflineFieldReports().length);
      setReportFeedback(
        res.queued_offline
          ? 'Offline: Report queued locally and will auto-sync when connectivity returns.'
          : `Report ${res.report?.id} saved & added to Officer Incident Queue (${res.report?.linked_incident_id || 'Pending Verification'}).`
      );
      setPhotoFile(null);
      setVoiceBlob(null);
    } finally {
      setIsTransmitting(false);
    }
  };

  const handleSyncOffline = async () => {
    const res = await api.syncOfflineFieldReports();
    setOfflineQueueCount(res.remaining);
    setReportFeedback(`Synced ${res.synced} queued offline report(s). Remaining: ${res.remaining}.`);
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
    <div className="flex-1 overflow-y-auto bg-[#FFF9F5] text-[#202124] font-sans p-4 sm:p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* 1. In-Cab Telemetry Status Header */}
        <div className="rounded-3xl bg-white border border-[#F0E5DD] p-5 shadow-2xl flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center space-x-4">
            <div className="w-12 h-12 rounded-2xl bg-[#F28C45]/20 border border-[#F28C45] flex items-center justify-center text-[#E87532]">
              <Truck className="w-7 h-7" />
            </div>
            <div>
              <div className="flex items-center space-x-2 flex-wrap">
                <select
                  value={selectedUnitId}
                  onChange={(e) => setSelectedUnitId(e.target.value)}
                  className="bg-[#FFF9F5] border border-[#F0E5DD] rounded-lg px-2.5 py-1 font-mono font-black text-base text-[#202124]"
                >
                  {(fleet?.length ? fleet : [{ unit_id: 'AMB-01' }]).map((u) => {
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
                  onChange={(e) => setCrewStatus(e.target.value)}
                  className="bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase"
                >
                  <option value="available">Available</option>
                  <option value="en_route">En Route</option>
                  <option value="on_scene">On Scene</option>
                  <option value="returning">Returning</option>
                  <option value="offline">Offline</option>
                </select>
              </div>
              <p className="text-xs text-[#737373] font-medium mt-1">
                {vehicleProfile.name} • Wading Clearance: <b className="text-[#E87532]">{vehicleProfile.max_water_clearance_cm || 30} cm</b>
              </p>
            </div>
          </div>

          {/* Genuine Hardware/Browser Telemetry Indicators */}
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            <button
              onClick={requestSingleGPSFix}
              className="px-3 py-1.5 rounded-xl border border-[#F6B17A] bg-[#FCE9DD]/40 hover:bg-cyan-900/50 text-[#E87532] font-bold flex items-center gap-1.5 transition"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>GET GPS FIX</span>
            </button>
            <button
              onClick={toggleLiveGPS}
              className={`px-3 py-1.5 rounded-xl border font-bold flex items-center gap-1.5 transition ${
                gpsEnabled
                  ? 'bg-emerald-600/20 border-emerald-500 text-emerald-700'
                  : 'bg-[#FFF9F5] border-[#F0E5DD] text-[#4A4A4A] hover:border-cyan-500'
              }`}
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>{gpsEnabled ? 'LIVE GPS ACTIVE' : 'ENABLE DEVICE GPS'}</span>
            </button>
            <div className="px-3 py-1.5 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] flex items-center gap-1.5 text-[#E87532]">
              <Wifi className={`w-3.5 h-3.5 ${isOnline ? 'text-emerald-700' : 'text-red-600'}`} />
              <span>{isOnline ? 'NET: ONLINE' : 'NET: OFFLINE'}</span>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] flex items-center gap-1.5 text-emerald-700">
              <BatteryCharging className="w-3.5 h-3.5" />
              <span>BATT: {batteryPct !== null ? `${batteryPct}%` : 'N/A'}</span>
            </div>
            <button
              onClick={() => setIsAudioRadarOn(!isAudioRadarOn)}
              className={`px-3 py-1.5 rounded-xl border flex items-center gap-1.5 transition ${
                isAudioRadarOn
                  ? 'bg-[#FCE9DD] border-[#F6B17A] text-[#E87532]'
                  : 'bg-[#FFF9F5] border-[#F0E5DD] text-[#737373]'
              }`}
            >
              {isAudioRadarOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{isAudioRadarOn ? 'RADAR ON' : 'RADAR OFF'}</span>
            </button>
          </div>
        </div>

        {/* GPS Status Notice Banner */}
        {gpsNotice && (
          <div
            className={`px-4 py-2.5 rounded-2xl border text-xs font-semibold ${
              gpsNotice.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-200'
                : 'bg-red-50/60 border-red-200 text-rose-200'
            }`}
          >
            {gpsNotice.text}
          </div>
        )}

        {/* Live Dispatch / Hungarian Route Update Banner */}
        {liveCrewDispatch && (
          <div className="p-4 rounded-2xl bg-[#FCE9DD] border border-cyan-500/60 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-1">
              <div className="font-bold text-[#E87532] flex items-center gap-1.5">
                <Navigation className="w-4 h-4 text-[#E87532]" />
                Live Dispatch Update via WebSocket: Incident {liveCrewDispatch.incident_id}
              </div>
              <div className="text-[#4A4A4A]">
                Unit: <b>{liveCrewDispatch.recommended_unit?.unit_id}</b> → Hospital: <b>{liveCrewDispatch.recommended_hospital?.name}</b> • ETA: <b>{liveCrewDispatch.total_eta_minutes} min</b> • Reliability: <b>{liveCrewDispatch.combined_reliability_pct}%</b>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono font-bold">
              ROUTE UPDATED
            </span>
          </div>
        )}

        {/* Route Safety Watchdog Confirmation Banner */}
        {routeSafetyAlert && (
          <div className="p-4 rounded-2xl bg-red-50/70 border border-rose-600 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs space-y-1">
              <div className="font-bold text-rose-200 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-red-600" />
                Route Safety Alert: Reliability dropped to {routeSafetyAlert.new_reliability_pct}%
              </div>
              <p className="text-[#4A4A4A]">
                Alternative elevated route computed. Confirm diversion?
              </p>
            </div>
            <div className="flex gap-2 text-xs">
              <button
                onClick={() => handleRouteConfirm(true)}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
              >
                Confirm Diversion
              </button>
              <button
                onClick={() => handleRouteConfirm(false)}
                className="px-3 py-1.5 rounded-lg bg-[#FFF9F5] hover:bg-[#FCE9DD] text-[#4A4A4A]"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* 2. Honest In-Cab HUD Gauges (no fabricated GPS!) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="p-4 rounded-2xl bg-white border border-[#F0E5DD] text-center">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#737373] flex items-center justify-center gap-1">
              <Gauge className="w-3.5 h-3.5 text-[#E87532]" /> Device Speed
            </div>
            <div className="text-2xl font-black font-mono text-[#E87532] mt-1">
              {liveSpeedKph !== null ? `${liveSpeedKph}` : '—'} <span className="text-xs font-normal text-[#737373]">km/h</span>
            </div>
            <div className="text-[10px] text-[#737373]">
              {gpsEnabled ? `GPS (${gpsPermissionState})` : 'Enable GPS for live fix'}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-[#F0E5DD] text-center">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#737373] flex items-center justify-center gap-1">
              <Clock className="w-3.5 h-3.5 text-emerald-700" /> Corridor Transit ETA
            </div>
            <div className="text-2xl font-black font-mono text-emerald-700 mt-1">
              {routeData?.safe_corridor?.estimated_transit_time_min ? `${Math.round(routeData.safe_corridor.estimated_transit_time_min)}` : '—'}{' '}
              <span className="text-xs font-normal text-[#737373]">min</span>
            </div>
            <div className="text-[10px] text-[#737373]">Flood-Adjusted Graph</div>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-[#F0E5DD] text-center">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#737373] flex items-center justify-center gap-1">
              <Navigation className="w-3.5 h-3.5 text-blue-400" /> Safe Distance
            </div>
            <div className="text-2xl font-black font-mono text-[#202124] mt-1">
              {routeData?.safe_corridor?.total_distance_km ? `${routeData.safe_corridor.total_distance_km.toFixed(1)}` : '—'}{' '}
              <span className="text-xs font-normal text-[#737373]">km</span>
            </div>
            <div className="text-[10px] text-[#E87532]">Risk-Weighted Path</div>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-[#F0E5DD] text-center">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#737373] flex items-center justify-center gap-1">
              <Compass className="w-3.5 h-3.5 text-amber-700" /> GPS Coordinates
            </div>
            <div className="text-xs font-bold font-mono text-emerald-700 mt-2">
              {liveCoords ? `${liveCoords.lat.toFixed(5)}, ${liveCoords.lon.toFixed(5)}` : 'NO LIVE FIX'}
            </div>
            <div className="text-[10px] text-[#737373] mt-0.5">
              {liveCoords?.accuracy ? `±${Math.round(liveCoords.accuracy)}m • ${new Date(liveCoords.fixedAt).toLocaleTimeString()}` : `Permission: ${gpsPermissionState}`}
            </div>
          </div>
        </div>

        {/* 3. Main Console: Map + Advanced Crew Feedback & Offline Sync */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-[#F0E5DD] rounded-3xl overflow-hidden shadow-2xl flex flex-col">
            <div className="p-4 bg-[#FFF9F5] border-b border-[#F0E5DD] flex items-center justify-between text-xs">
              <span className="font-bold text-[#202124] flex items-center gap-2">
                <Compass className="w-4 h-4 text-[#E87532]" /> Active Navigation Corridor
              </span>
              <span className="font-mono font-bold text-[#E87532]">
                {gpsEnabled ? 'LIVE GPS STREAMING' : 'GPS STANDBY'}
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

          {/* Right Panel: Advanced Crew Photo/Voice/Depth Reporting + Offline Sync */}
          <div className="lg:col-span-5 bg-white border border-[#F0E5DD] rounded-3xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#F0E5DD] pb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-red-700 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-red-600" /> Field Crew Hazard Reporting
              </span>
              {offlineQueueCount > 0 && (
                <button
                  onClick={handleSyncOffline}
                  className="px-2.5 py-1 rounded-lg bg-amber-600/20 border border-amber-500/40 text-amber-800 text-[11px] font-bold flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" /> Sync {offlineQueueCount} Offline
                </button>
              )}
            </div>

            {reportFeedback && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-200 text-xs font-semibold flex items-center gap-2">
                <CheckCircle className="w-4 h-4 shrink-0" />
                <span>{reportFeedback}</span>
              </div>
            )}

            <form onSubmit={handleCrewReportSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[#737373] block mb-1">Hazard Type</label>
                  <select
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
                  <label className="text-[#737373] block mb-1">Vehicle Accessibility</label>
                  <select
                    value={vehicleAccess}
                    onChange={(e) => setVehicleAccess(e.target.value)}
                    className="w-full bg-[#FFF9F5] border border-[#F0E5DD] p-2 rounded-xl text-[#202124]"
                  >
                    <option value="impassable">Impassable (All Vehicles)</option>
                    <option value="high_clearance_only">High Clearance Only</option>
                    <option value="passable">Passable With Caution</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[#737373] block mb-1">Water Depth: {waterDepthCm} cm</label>
                  <input
                    type="range"
                    min="0"
                    max="150"
                    step="5"
                    value={waterDepthCm}
                    onChange={(e) => setWaterDepthCm(Number(e.target.value))}
                    className="w-full accent-cyan-400"
                  />
                </div>
                <div>
                  <label className="text-[#737373] block mb-1">Severity Rating: S{severityRating}</label>
                  <input
                    type="range"
                    min="1"
                    max="5"
                    step="1"
                    value={severityRating}
                    onChange={(e) => setSeverityRating(Number(e.target.value))}
                    className="w-full accent-rose-400"
                  />
                </div>
              </div>

              <div>
                <label className="text-[#737373] block mb-1">Observation Notes</label>
                <textarea
                  rows={2}
                  value={blockReason}
                  onChange={(e) => setBlockReason(e.target.value)}
                  className="w-full bg-[#FFF9F5] border border-[#F0E5DD] p-2 rounded-xl text-[#202124]"
                />
              </div>

              {/* Photo & Voice Note Attachments */}
              <div className="grid grid-cols-2 gap-2">
                <label className="cursor-pointer p-2.5 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] hover:border-cyan-500 flex items-center justify-center gap-1.5 text-[#4A4A4A]">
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
                  className={`p-2.5 rounded-xl border flex items-center justify-center gap-1.5 ${
                    isRecordingVoice
                      ? 'bg-red-50 border-rose-500 text-red-700 animate-pulse'
                      : voiceBlob
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-[#FFF9F5] border-[#F0E5DD] text-[#4A4A4A]'
                  }`}
                >
                  {isRecordingVoice ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-4 h-4 text-[#E87532]" />}
                  <span>{isRecordingVoice ? 'Stop Recording' : voiceBlob ? 'Voice Recorded' : 'Record Voice Note'}</span>
                </button>
              </div>

              <div className="p-2.5 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] text-[11px] font-mono text-[#4A4A4A] space-y-1">
                <div>
                  GPS Coords: <b>{liveCoords ? `${liveCoords.lat.toFixed(5)}, ${liveCoords.lon.toFixed(5)} (Device GPS)` : `${mapCenter[1].toFixed(5)}, ${mapCenter[0].toFixed(5)} (Map Center — Grant GPS for live fix)`}</b>
                </div>
                <div>
                  Timestamp: <b>{new Date().toISOString()}</b> • Verification: <span className="text-amber-800">Pending Dispatcher Review</span>
                </div>
              </div>

              <button
                type="submit"
                disabled={isTransmitting}
                className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 font-bold text-white flex items-center justify-center gap-2 shadow-lg"
              >
                {!isOnline && <CloudOff className="w-4 h-4" />}
                <Send className="w-4 h-4" />
                <span>{isTransmitting ? 'Transmitting...' : isOnline ? 'Submit Field Observation' : 'Queue Offline Report'}</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
