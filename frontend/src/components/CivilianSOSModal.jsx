import React, { useState, useEffect, useRef } from 'react';
import {
  PhoneCall,
  X,
  Waves,
  Activity,
  Flame,
  Car,
  HeartPulse,
  AlertCircle,
  CheckCircle2,
  ShieldAlert,
  Send,
  MapPin,
  Share2,
  Clock,
} from 'lucide-react';
import { api } from '../api/client';
import { getDevicePosition } from '../api/geolocation';

const CONTACTS_STORAGE_KEY = 'rakshapath_emergency_contacts';

export default function CivilianSOSModal({
  isOpen = false,
  onClose = () => {},
  regionId = 'lucknow',
  disasterType = 'flood',
  userGpsCoords = null,
  regionCenter = null,
  operatingMode = 'hybrid',
  onReportSubmitted = () => {},
}) {
  const [selectedHazard, setSelectedHazard] = useState('medical_emergency');
  const [description, setDescription] = useState('');
  const [landmark, setLandmark] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [userConfirmed, setUserConfirmed] = useState(false);
  const [enableLiveShare, setEnableLiveShare] = useState(true);
  const [notifyContacts, setNotifyContacts] = useState(true);

  const [gpsStatus, setGpsStatus] = useState(userGpsCoords ? 'granted' : 'idle');
  const [gpsError, setGpsError] = useState('');
  const [gpsAccuracyM, setGpsAccuracyM] = useState(null);
  const [gpsTimestamp, setGpsTimestamp] = useState(null);
  const [locationSource, setLocationSource] = useState(userGpsCoords ? 'gps' : 'unset'); // 'unset' | 'gps' | 'manual_area'
  const [coords, setCoords] = useState(
    userGpsCoords ? { lat: userGpsCoords[1], lon: userGpsCoords[0] } : null
  );

  const [contacts] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(CONTACTS_STORAGE_KEY) || '[]');
    } catch {
      return [];
    }
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [countdown, setCountdown] = useState(null);
  const [sosResult, setSosResult] = useState(null);
  const countdownTimerRef = useRef(null);

  const handleAcquireGPS = async () => {
    setGpsError('');
    setGpsStatus('requesting');
    try {
      const { pos } = await getDevicePosition();
      setCoords({ lat: pos.coords.latitude, lon: pos.coords.longitude });
      setLocationSource('gps');
      setGpsAccuracyM(pos.coords.accuracy != null ? Math.round(pos.coords.accuracy) : null);
      setGpsTimestamp(new Date(pos.timestamp || Date.now()).toLocaleTimeString());
      setGpsStatus('granted');
    } catch (err) {
      setGpsStatus(err?.state || 'denied');
      setGpsError(err?.message || 'GPS unavailable. Call 112 directly or confirm an approximate area + landmark below.');
    }
  };

  // Sync live GPS if available, or auto-request device GPS when modal opens
  useEffect(() => {
    if (!isOpen) {
      if (countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      setCountdown(null);
      return;
    }
    if (userGpsCoords && Array.isArray(userGpsCoords) && userGpsCoords.length >= 2) {
      setCoords({ lat: userGpsCoords[1], lon: userGpsCoords[0] });
      setLocationSource('gps');
      setGpsStatus('granted');
      setGpsTimestamp(new Date().toLocaleTimeString());
    } else if (locationSource === 'unset') {
      handleAcquireGPS();
    }
  }, [isOpen, userGpsCoords]);

  useEffect(() => {
    return () => {
      if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
    };
  }, []);

  if (!isOpen) return null;

  const helplines = [
    { number: '112', title: 'National Emergency Support' },
    { number: '108', title: 'Emergency Medical Transport' },
    { number: '1078', title: 'NDRF Disaster Helpline' },
    { number: '1070', title: 'State Disaster Relief' },
  ];

  const hazardOptions = [
    { id: 'medical_emergency', label: 'Medical Emergency', icon: HeartPulse, color: 'text-red-600' },
    { id: 'road_accident', label: 'Road Accident', icon: Car, color: 'text-amber-600' },
    { id: 'trapped_in_flood', label: 'Trapped in Flood', icon: Waves, color: 'text-[#F28C45]' },
    { id: 'fire_emergency', label: 'Fire Emergency', icon: Flame, color: 'text-orange-600' },
    { id: 'collapsed_structure', label: 'Collapsed Structure', icon: Activity, color: 'text-rose-700' },
    { id: 'other_emergency', label: 'Other Emergency', icon: AlertCircle, color: 'text-[#737373]' },
  ];

  const handleConfirmManualArea = () => {
    if (!regionCenter || regionCenter.length < 2) return;
    setCoords({ lat: regionCenter[1], lon: regionCenter[0] });
    setLocationSource('manual_area');
    setGpsAccuracyM(null);
    setGpsTimestamp(new Date().toLocaleTimeString());
    setGpsError('');
  };

  const executeSosSubmit = async () => {
    if (!coords || !userConfirmed) return;
    setIsSubmitting(true);
    try {
      const fullDesc = [
        landmark.trim() ? `Landmark: ${landmark.trim()}` : '',
        description.trim(),
        locationSource !== 'gps' ? '[Manual/Approximate area — GPS unavailable]' : '',
      ]
        .filter(Boolean)
        .join(' | ');

      const res = await api.sendCivilianSOS({
        region_id: regionId,
        lat: coords.lat,
        lon: coords.lon,
        hazard_type: selectedHazard,
        description: fullDesc,
        contact_phone: phoneNumber,
        disaster_type: disasterType,
        user_confirmed: true,
        gps_permission: locationSource === 'gps' ? gpsStatus : 'manual_unverified',
        emergency_contacts: notifyContacts ? contacts : [],
        enable_live_share: enableLiveShare && locationSource === 'gps',
      });
      setSosResult(res);
      onReportSubmitted();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartCountdown = (e) => {
    e.preventDefault();
    if (!userConfirmed || !coords) return;
    if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
    setCountdown(3);
    let remaining = 3;
    countdownTimerRef.current = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
        setCountdown(null);
        executeSosSubmit();
      } else {
        setCountdown(remaining);
      }
    }, 1000);
  };

  const handleCancelCountdown = () => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdown(null);
  };

  const isDemoMode = operatingMode !== 'live';
  const hasLocationConfirmed = Boolean(coords && (locationSource === 'gps' || (locationSource === 'manual_area' && landmark.trim().length > 0)));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-sm p-4">
      <div className="bg-white border border-[#F0E5DD] rounded-3xl max-w-lg w-full shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="raksha-peach-banner px-6 py-4 border-b border-[#F0E5DD] flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-red-600 flex items-center justify-center text-white shadow-sm">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-display font-extrabold text-base text-[#202124]">Emergency SOS</h3>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    isDemoMode ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-800'
                  }`}
                >
                  {isDemoMode ? 'Demo Mode' : 'Operational'}
                </span>
              </div>
              <p className="text-xs text-[#737373]">Instant 112/108 Calling &amp; Confirmed SOS Request</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              handleCancelCountdown();
              setSosResult(null);
              onClose();
            }}
            className="w-8 h-8 rounded-full bg-white border border-[#F0E5DD] hover:bg-[#FFF9F5] flex items-center justify-center text-[#737373]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4 text-[#202124]">
          {/* Quick Dial Helplines — Always accessible without GPS or form */}
          <div className="grid grid-cols-2 gap-2.5">
            {helplines.map((h) => (
              <a
                key={h.number}
                href={`tel:${h.number}`}
                className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] hover:border-red-300 transition block text-left group"
              >
                <div className="flex items-center justify-between">
                  <span className="text-base font-extrabold font-mono text-red-600">{h.number}</span>
                  <PhoneCall className="w-3.5 h-3.5 text-[#737373] group-hover:text-red-600" />
                </div>
                <div className="text-[11px] font-medium text-[#737373] mt-0.5">{h.title}</div>
              </a>
            ))}
          </div>

          {sosResult ? (
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-3 text-xs">
              <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
                <CheckCircle2 className="w-5 h-5" />
                <span>SOS Request Created: {sosResult.sos_id || 'Local Fallback'}</span>
              </div>
              <div className="text-[#202124] space-y-1">
                <div>
                  Request Status:{' '}
                  <b>
                    {sosResult.delivery_status === 'acknowledged'
                      ? 'Acknowledged'
                      : sosResult.delivery_status === 'offline_fallback'
                      ? 'Offline — Use 112 Call/SMS'
                      : 'Request Created (Pending Operator Acknowledgement)'}
                  </b>
                </div>
                {isDemoMode && (
                  <div className="text-amber-800 font-semibold">
                    Demo Mode: No live government ambulance or rescue team has been dispatched. Call 112/108 for real emergencies.
                  </div>
                )}
                {coords && (
                  <div>
                    Location ({locationSource === 'gps' ? 'GPS' : 'Manual Area'}):{' '}
                    <span className="font-mono">{coords.lat.toFixed(5)}, {coords.lon.toFixed(5)}</span>
                  </div>
                )}
                {sosResult.share_token && (
                  <div className="flex items-center gap-1.5 text-[#E87532]">
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Live Share Token: <b className="font-mono">{sosResult.share_token}</b></span>
                  </div>
                )}
              </div>
              {sosResult.offline_fallback && (
                <div className="p-3 rounded-xl bg-white border border-[#F0E5DD] space-y-1 text-[11px] text-[#737373]">
                  <div className="font-bold text-[#E87532]">Low-Signal Fallback Instructions:</div>
                  {sosResult.offline_fallback.instructions.map((ins, i) => (
                    <div key={i}>• {ins}</div>
                  ))}
                  <div className="font-mono text-[#202124] pt-1">
                    SMS Text: {sosResult.offline_fallback.sms_payload}
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setSosResult(null);
                  onClose();
                }}
                className="w-full py-2.5 rounded-xl bg-[#202124] text-white font-bold"
              >
                Close
              </button>
            </div>
          ) : (
            <form onSubmit={handleStartCountdown} className="space-y-3.5 border-t border-[#F0E5DD] pt-4 text-xs">
              {/* GPS Permission & Accuracy */}
              <div className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-[#202124] flex items-center gap-1.5">
                      <span>
                        {locationSource === 'gps'
                          ? 'Device GPS Confirmed'
                          : locationSource === 'manual_area'
                          ? 'Manual Approximate Area Confirmed'
                          : `GPS Location (${gpsStatus.toUpperCase()})`}
                      </span>
                    </div>
                    {coords ? (
                      <div className="font-mono text-[11px] text-[#737373] flex flex-wrap items-center gap-2 mt-0.5">
                        <span>{coords.lat.toFixed(5)}, {coords.lon.toFixed(5)}</span>
                        {gpsAccuracyM != null && <span>• ±{gpsAccuracyM} m</span>}
                        {gpsTimestamp && (
                          <span className="inline-flex items-center gap-0.5">
                            <Clock className="w-3 h-3" /> {gpsTimestamp}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="text-[11px] text-amber-800 mt-0.5">
                        No GPS coordinates yet. Tap Retry GPS or confirm a landmark below.
                      </div>
                    )}
                    {gpsError && <div className="text-[10px] text-red-600 mt-0.5">{gpsError}</div>}
                  </div>
                  <button
                    type="button"
                    onClick={handleAcquireGPS}
                    className="px-3 py-1.5 rounded-xl bg-[#FCE9DD] hover:bg-[#F6B17A]/40 text-[#E87532] font-bold flex items-center gap-1 shrink-0"
                  >
                    <MapPin className="w-3.5 h-3.5" /> {gpsStatus === 'requesting' ? 'Locating...' : 'Retry GPS'}
                  </button>
                </div>

                {locationSource !== 'gps' && (
                  <div className="pt-2 border-t border-[#F0E5DD] space-y-2">
                    <input
                      type="text"
                      value={landmark}
                      onChange={(e) => setLandmark(e.target.value)}
                      placeholder="Enter exact landmark, street, or house/building name *"
                      className="w-full px-3 py-2 rounded-xl bg-white border border-[#F0E5DD] text-[#202124] outline-none focus:border-[#F28C45]"
                    />
                    {regionCenter && locationSource !== 'manual_area' && (
                      <button
                        type="button"
                        onClick={handleConfirmManualArea}
                        className="text-[11px] font-bold text-[#E87532] hover:underline"
                      >
                        Confirm selected city area + landmark (when GPS is unavailable)
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Emergency Category */}
              <div className="grid grid-cols-2 gap-2">
                {hazardOptions.map((opt) => {
                  const Icon = opt.icon;
                  return (
                    <button
                      type="button"
                      key={opt.id}
                      onClick={() => setSelectedHazard(opt.id)}
                      className={`p-2.5 rounded-xl border text-left flex items-center gap-2 ${
                        selectedHazard === opt.id
                          ? 'bg-[#FCE9DD] border-[#F28C45] text-[#202124]'
                          : 'bg-[#FFF9F5] border-[#F0E5DD] text-[#737373]'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${opt.color}`} />
                      <span className="font-semibold leading-tight">{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional situation details (people trapped, injuries...)"
                className="w-full px-3.5 py-2 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] text-[#202124] outline-none focus:border-[#F28C45]"
              />

              <input
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="Your mobile number (+91) for callback (optional)"
                className="w-full px-3.5 py-2 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] text-[#202124] outline-none focus:border-[#F28C45]"
              />

              {/* Saved Emergency Contacts (managed in Profile) */}
              <div className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#202124]">Saved Trusted Contacts ({contacts.length})</span>
                  <span className="text-[10px] text-[#737373]">Manage in Profile</span>
                </div>
                {contacts.length > 0 ? (
                  <>
                    <label className="flex items-center gap-2 text-[#202124] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={notifyContacts}
                        onChange={(e) => setNotifyContacts(e.target.checked)}
                        className="accent-[#F28C45]"
                      />
                      <span>Notify my trusted contacts with my SOS details</span>
                    </label>
                    <div className="flex flex-wrap gap-1">
                      {contacts.map((c, idx) => (
                        <span key={idx} className="px-2 py-0.5 rounded-full bg-white border border-[#F0E5DD] text-[10px] text-[#202124]">
                          {c.name}
                        </span>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="text-[11px] text-[#737373]">
                    No saved contacts yet. You can add trusted contacts in Profile settings anytime.
                  </p>
                )}
              </div>

              {locationSource === 'gps' && (
                <label className="flex items-center gap-2 text-[#737373] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableLiveShare}
                    onChange={(e) => setEnableLiveShare(e.target.checked)}
                    className="accent-[#F28C45]"
                  />
                  <span>Share live GPS link with trusted contacts</span>
                </label>
              )}

              <label className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={userConfirmed}
                  onChange={(e) => setUserConfirmed(e.target.checked)}
                  className="accent-red-600"
                />
                <span>I confirm this is a real emergency request.</span>
              </label>

              {countdown !== null ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCancelCountdown}
                    className="flex-1 py-3 px-4 rounded-xl bg-[#202124] hover:bg-black text-white font-bold transition"
                  >
                    Cancel SOS ({countdown}s)
                  </button>
                </div>
              ) : (
                <button
                  type="submit"
                  disabled={isSubmitting || !userConfirmed || !hasLocationConfirmed}
                  className="w-full py-3 px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white font-bold flex items-center justify-center gap-2 transition"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? 'Sending SOS Request...' : 'Send Confirmed SOS Request'}</span>
                </button>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
