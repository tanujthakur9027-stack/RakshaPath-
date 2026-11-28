import React, { useState } from 'react';
import {
  PhoneCall,
  X,
  Waves,
  Activity,
  Wind,
  Mountain,
  CheckCircle2,
  ShieldAlert,
  Send,
  MapPin,
  Share2,
  Plus,
} from 'lucide-react';
import { api } from '../api/client';
import { getDevicePosition } from '../api/geolocation';

const CONTACTS_STORAGE_KEY = 'rakshapath_emergency_contacts';

export default function CivilianSOSModal({
  isOpen = false,
  onClose = () => {},
  regionId = 'prayagraj',
  disasterType = 'flood',
  userLocation = [81.8463, 25.4358],
  onReportSubmitted = () => {},
}) {
  const [selectedHazard, setSelectedHazard] = useState('flooded_road');
  const [description, setDescription] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [userConfirmed, setUserConfirmed] = useState(false);
  const [enableLiveShare, setEnableLiveShare] = useState(true);
  const [gpsStatus, setGpsStatus] = useState('ready'); // 'ready' | 'granted' | 'denied' | 'unavailable'
  const [gpsError, setGpsError] = useState('');
  const [coords, setCoords] = useState({ lat: userLocation?.[1] || 25.4358, lon: userLocation?.[0] || 81.8463 });
  const [contacts, setContacts] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(CONTACTS_STORAGE_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const [newContactName, setNewContactName] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sosResult, setSosResult] = useState(null);

  if (!isOpen) return null;

  const helplines = [
    { number: '112', title: 'National Emergency Support', desc: 'Police, Fire, Ambulance & NDRF integration' },
    { number: '108', title: 'Emergency Medical Transport', desc: 'Government Ambulance Services' },
    { number: '1078', title: 'NDRF Disaster Helpline', desc: 'Specialized search, rescue & evacuation' },
    { number: '1070', title: 'State Disaster Relief', desc: 'State emergency operations centre' },
  ];

  const hazardOptions = [
    { id: 'flooded_road', label: 'Flooded Road / Deep Water', icon: Waves, color: 'text-cyan-400' },
    { id: 'building_debris', label: 'Collapsed Rubble / Structural', icon: Activity, color: 'text-rose-400' },
    { id: 'fallen_tree', label: 'Fallen Tree / Power Line', icon: Wind, color: 'text-amber-400' },
    { id: 'landslide', label: 'Landslide / Rockfall', icon: Mountain, color: 'text-emerald-400' },
  ];

  const handleAcquireGPS = async () => {
    setGpsError('');
    try {
      const { pos } = await getDevicePosition();
      setCoords({ lat: pos.coords.latitude, lon: pos.coords.longitude });
      setGpsStatus('granted');
    } catch (err) {
      setGpsStatus(err.state || 'denied');
      setGpsError(err.message || 'Location unavailable');
    }
  };

  const handleAddContact = () => {
    if (!newContactName.trim() || !newContactPhone.trim()) return;
    const updated = [...contacts, { name: newContactName.trim(), phone: newContactPhone.trim() }];
    setContacts(updated);
    localStorage.setItem(CONTACTS_STORAGE_KEY, JSON.stringify(updated));
    setNewContactName('');
    setNewContactPhone('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!userConfirmed) return;
    setIsSubmitting(true);
    try {
      const res = await api.sendCivilianSOS({
        region_id: regionId,
        lat: coords.lat,
        lon: coords.lon,
        hazard_type: selectedHazard,
        description,
        contact_phone: phoneNumber,
        disaster_type: disasterType,
        user_confirmed: true,
        gps_permission: gpsStatus,
        emergency_contacts: contacts,
        enable_live_share: enableLiveShare,
      });
      setSosResult(res);
      onReportSubmitted();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="bg-slate-950 px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-rose-600/20 border border-rose-500/30 flex items-center justify-center text-rose-400">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-white">Civilian SOS &amp; Emergency Bridge</h3>
              <p className="text-xs text-slate-400">Confirmed Dispatch Alert, Live Location Share &amp; 112/108 Fallback</p>
            </div>
          </div>
          <button
            onClick={() => {
              setSosResult(null);
              onClose();
            }}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {/* Quick Dial Official Helplines */}
          <div className="grid grid-cols-2 gap-2.5">
            {helplines.map((h) => (
              <a
                key={h.number}
                href={`tel:${h.number}`}
                className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 hover:border-rose-500/60 transition-colors block text-left group"
              >
                <div className="flex items-center justify-between">
                  <span className="text-base font-bold font-mono text-white group-hover:text-rose-400">{h.number}</span>
                  <PhoneCall className="w-3.5 h-3.5 text-slate-500 group-hover:text-rose-400" />
                </div>
                <div className="text-[11px] font-medium text-slate-300 mt-0.5">{h.title}</div>
              </a>
            ))}
          </div>

          {sosResult ? (
            <div className="p-4 rounded-xl bg-emerald-950/50 border border-emerald-700 space-y-3 text-xs">
              <div className="flex items-center gap-2 text-emerald-300 font-bold text-sm">
                <CheckCircle2 className="w-5 h-5" />
                <span>SOS Registered: {sosResult.sos_id}</span>
              </div>
              <div className="text-slate-300 space-y-1">
                <div>Delivery Status: <b className="text-white">{sosResult.delivery_status}</b></div>
                <div>Coordinates: <span className="font-mono">{coords.lat.toFixed(5)}, {coords.lon.toFixed(5)}</span></div>
                {sosResult.share_token && (
                  <div className="flex items-center gap-1.5 text-cyan-300">
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Live Share Token: <b className="font-mono">{sosResult.share_token}</b></span>
                  </div>
                )}
              </div>
              {sosResult.offline_fallback && (
                <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-1 text-[11px] text-slate-300">
                  <div className="font-bold text-amber-300">Offline / Low-Signal Fallback Instructions:</div>
                  {sosResult.offline_fallback.instructions.map((ins, i) => (
                    <div key={i}>• {ins}</div>
                  ))}
                  <div className="font-mono text-cyan-300 pt-1">
                    SMS Text: {sosResult.offline_fallback.sms_payload}
                  </div>
                </div>
              )}
              <button
                onClick={() => {
                  setSosResult(null);
                  onClose();
                }}
                className="w-full py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold"
              >
                Close
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4 border-t border-slate-800 pt-4 text-xs">
              {/* GPS Permission & Coords */}
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950 border border-slate-800">
                <div>
                  <div className="font-semibold text-white">GPS Location ({gpsStatus.toUpperCase()})</div>
                  <div className="font-mono text-[11px] text-slate-400">
                    {coords.lat.toFixed(5)}, {coords.lon.toFixed(5)}
                  </div>
                  {gpsError && <div className="text-[10px] text-rose-400 mt-0.5">{gpsError}</div>}
                </div>
                <button
                  type="button"
                  onClick={handleAcquireGPS}
                  className="px-2.5 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/40 text-cyan-300 border border-cyan-700 font-bold flex items-center gap-1"
                >
                  <MapPin className="w-3.5 h-3.5" /> Lock GPS
                </button>
              </div>

              {/* Hazard Type */}
              <div className="grid grid-cols-2 gap-2">
                {hazardOptions.map((opt) => {
                  const Icon = opt.icon;
                  return (
                    <button
                      type="button"
                      key={opt.id}
                      onClick={() => setSelectedHazard(opt.id)}
                      className={`p-2 rounded-xl border text-left flex items-center gap-2 ${
                        selectedHazard === opt.id
                          ? 'bg-slate-800 border-slate-500 text-white'
                          : 'bg-slate-950 border-slate-800 text-slate-400'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${opt.color}`} />
                      <span className="font-medium leading-tight">{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Situation details / landmark / people trapped..."
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
              />

              <input
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="Your mobile number (+91) for callback"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
              />

              {/* Authorized Emergency Contacts */}
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="font-semibold text-slate-300">Emergency Contacts ({contacts.length})</div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    placeholder="Name"
                    value={newContactName}
                    onChange={(e) => setNewContactName(e.target.value)}
                    className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white"
                  />
                  <input
                    type="tel"
                    placeholder="Phone"
                    value={newContactPhone}
                    onChange={(e) => setNewContactPhone(e.target.value)}
                    className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white"
                  />
                  <button
                    type="button"
                    onClick={handleAddContact}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                {contacts.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {contacts.map((c, idx) => (
                      <span key={idx} className="px-2 py-0.5 rounded bg-slate-800 text-[10px] text-slate-300">
                        {c.name} ({c.phone})
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableLiveShare}
                  onChange={(e) => setEnableLiveShare(e.target.checked)}
                />
                <span>Generate live location sharing token for emergency contacts</span>
              </label>

              <label className="flex items-center gap-2 p-2.5 rounded-xl bg-rose-950/30 border border-rose-800/60 text-rose-200 cursor-pointer font-semibold">
                <input
                  type="checkbox"
                  checked={userConfirmed}
                  onChange={(e) => setUserConfirmed(e.target.checked)}
                />
                <span>I confirm this is a real emergency / verified hazard report.</span>
              </label>

              <button
                type="submit"
                disabled={isSubmitting || !userConfirmed}
                className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white font-bold flex items-center justify-center gap-2"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isSubmitting ? 'Transmitting SOS...' : 'Confirm & Send One-Tap SOS'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
