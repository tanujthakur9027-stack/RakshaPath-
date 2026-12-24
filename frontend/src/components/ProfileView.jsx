import React, { useState } from 'react';
import {
  User,
  Shield,
  MapPin,
  PhoneCall,
  Plus,
  Trash2,
  LogOut,
  Trophy,
  BookOpen,
  Compass,
  Sliders,
  Volume2,
  FileWarning,
  Settings,
} from 'lucide-react';
import { CITY_PRESETS } from '../api/embeddedEngine';
import { formatDisplayName } from '../api/reportUtils';

const CONTACTS_STORAGE_KEY = 'rakshapath_emergency_contacts';
const SAFETY_PREFS_KEY = 'rakshapath_safety_prefs';

export default function ProfileView({
  currentUser,
  currentRole,
  currentCityId,
  onSelectCity,
  onOpenAuth,
  onOpenGuide,
  onOpenHackathonPitch,
  onOpenSOS,
  onLogout,
  onSelectView,
  allowedOpsTabs = [],
}) {
  const userRole = currentUser?.role || 'citizen';
  const isStaff = userRole !== 'citizen';

  const [contacts, setContacts] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(CONTACTS_STORAGE_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [safetyPrefs, setSafetyPrefs] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem(SAFETY_PREFS_KEY) ||
          '{"voiceAlerts":true,"hazardNotifications":true,"defaultVehicle":"car"}'
      );
    } catch {
      return { voiceAlerts: true, hazardNotifications: true, defaultVehicle: 'car' };
    }
  });

  const updateSafetyPref = (key, val) => {
    const next = { ...safetyPrefs, [key]: val };
    setSafetyPrefs(next);
    localStorage.setItem(SAFETY_PREFS_KEY, JSON.stringify(next));
  };

  const addContact = (e) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;
    const next = [...contacts, { name: name.trim(), phone: phone.trim() }];
    setContacts(next);
    localStorage.setItem(CONTACTS_STORAGE_KEY, JSON.stringify(next));
    setName('');
    setPhone('');
  };

  const removeContact = (idx) => {
    const next = contacts.filter((_, i) => i !== idx);
    setContacts(next);
    localStorage.setItem(CONTACTS_STORAGE_KEY, JSON.stringify(next));
  };

  const roleLabel = userRole.replace('_', ' ').toUpperCase();

  return (
    <div className="flex-1 overflow-y-auto bg-[#FFF9F5] pb-24 md:pb-12">
      <div className="raksha-peach-banner px-4 sm:px-6 py-6 border-b border-[#F0E5DD]">
        <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#F28C45] to-[#E87532] flex items-center justify-center text-white shadow-soft">
              <User className="w-7 h-7" />
            </div>
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[#202124]">
                {formatDisplayName(currentUser?.display_name || currentRole, userRole)}
              </h1>
              <div className="flex items-center gap-2 mt-1 flex-wrap">
                {isStaff && (
                  <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#F0E5DD] text-xs font-bold text-[#E87532]">
                    {roleLabel}
                  </span>
                )}
                {currentUser?.user_id && (
                  <span className="text-xs text-[#737373]">ID: {currentUser.user_id}</span>
                )}
                {currentUser?.unit_id && (
                  <span className="text-xs font-mono font-semibold text-[#E87532]">Unit: {currentUser.unit_id}</span>
                )}
                <span className="text-xs text-[#737373]">Preferred Region: {currentCityId}</span>
              </div>
            </div>
          </div>

          {currentUser ? (
            <button
              type="button"
              onClick={onLogout}
              className="px-4 py-2 rounded-xl bg-white hover:bg-red-50 text-red-600 border border-[#F0E5DD] text-xs font-bold flex items-center gap-1.5 transition"
            >
              <LogOut className="w-4 h-4" />
              <span>Log Out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-4 py-2 rounded-xl raksha-btn-primary text-xs font-bold flex items-center gap-1.5"
            >
              <Shield className="w-4 h-4" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* A. Personal Information & Preferred Region */}
        <div className="raksha-card p-5 space-y-4">
          <h2 className="font-display text-sm font-extrabold text-[#202124] flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#F28C45]" />
            Personal Information &amp; Preferred City Region
          </h2>

          <div className="flex flex-wrap gap-2">
            {CITY_PRESETS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectCity(c.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition ${
                  currentCityId === c.id
                    ? 'bg-[#FCE9DD] border-[#F28C45] text-[#E87532]'
                    : 'bg-[#FFF9F5] border-[#F0E5DD] text-[#737373] hover:text-[#202124]'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>

        {/* B. Emergency Contacts */}
        <div className="raksha-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-extrabold text-[#202124] flex items-center gap-2">
              <PhoneCall className="w-4 h-4 text-[#F28C45]" />
              Trusted SOS Emergency Contacts
            </h2>
            <button
              type="button"
              onClick={onOpenSOS}
              className="text-xs font-bold text-red-600 hover:underline"
            >
              Open Emergency SOS
            </button>
          </div>

          <form onSubmit={addContact} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              placeholder="Contact Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] text-xs outline-none focus:border-[#F28C45]"
            />
            <input
              type="tel"
              placeholder="Phone Number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] text-xs outline-none focus:border-[#F28C45]"
            />
            <button
              type="submit"
              className="px-3 py-2 rounded-xl raksha-btn-primary text-xs font-bold flex items-center justify-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Contact</span>
            </button>
          </form>

          {contacts.length === 0 ? (
            <p className="text-xs text-[#737373]">
              Add family or trusted contacts here so Emergency SOS and Family Sharing can notify them with your consent.
            </p>
          ) : (
            <div className="space-y-2">
              {contacts.map((c, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] text-xs"
                >
                  <div>
                    <span className="font-bold text-[#202124]">{c.name}</span>{' '}
                    <span className="text-[#737373]">• {c.phone}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeContact(idx)}
                    className="text-[#737373] hover:text-red-600 p-1"
                    aria-label="Remove contact"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* C. Safety Settings */}
        <div className="raksha-card p-5 space-y-3">
          <h2 className="font-display text-sm font-extrabold text-[#202124] flex items-center gap-2">
            <Settings className="w-4 h-4 text-[#F28C45]" />
            Safety Settings
          </h2>
          <div className="space-y-2.5 text-xs">
            <label className="flex items-center justify-between p-3 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] cursor-pointer">
              <span className="flex items-center gap-2 font-semibold text-[#202124]">
                <Volume2 className="w-4 h-4 text-[#F28C45]" />
                Voice Navigation &amp; Hazard Alerts
              </span>
              <input
                type="checkbox"
                checked={Boolean(safetyPrefs.voiceAlerts)}
                onChange={(e) => updateSafetyPref('voiceAlerts', e.target.checked)}
                className="accent-[#F28C45]"
              />
            </label>
            <label className="flex items-center justify-between p-3 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] cursor-pointer">
              <span className="font-semibold text-[#202124]">Route &amp; Area Hazard Notifications</span>
              <input
                type="checkbox"
                checked={Boolean(safetyPrefs.hazardNotifications)}
                onChange={(e) => updateSafetyPref('hazardNotifications', e.target.checked)}
                className="accent-[#F28C45]"
              />
            </label>
          </div>
        </div>

        {/* Role-Permitted Operational Modules (Staff Only) */}
        {allowedOpsTabs.length > 0 && (
          <div className="raksha-card p-5 space-y-3">
            <h2 className="font-display text-sm font-extrabold text-[#202124] flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#F28C45]" />
              Operations Modules (Permitted for {roleLabel})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {allowedOpsTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectView(t.id)}
                  className="p-3.5 rounded-2xl bg-[#FFF9F5] hover:bg-[#FCE9DD]/60 border border-[#F0E5DD] text-left transition"
                >
                  <div className="text-sm font-bold text-[#202124]">{t.label}</div>
                  <div className="text-xs text-[#737373] mt-0.5">{t.desc}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* D. Activity & Utilities */}
        <div className="raksha-card p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onSelectView('reports')}
              className="px-3.5 py-2 rounded-xl bg-[#FCE9DD] hover:bg-[#F6B17A]/40 text-[#E87532] text-xs font-bold flex items-center gap-1.5"
            >
              <FileWarning className="w-3.5 h-3.5" />
              <span>My Reports</span>
            </button>
            <button
              type="button"
              onClick={onOpenGuide}
              className="px-3.5 py-2 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] text-[#202124] text-xs font-bold flex items-center gap-1.5"
            >
              <BookOpen className="w-3.5 h-3.5 text-[#F28C45]" />
              <span>How It Works</span>
            </button>
            {isStaff && (
              <>
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="px-3.5 py-2 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] text-[#202124] text-xs font-bold flex items-center gap-1.5"
                >
                  <Shield className="w-3.5 h-3.5 text-[#F28C45]" />
                  <span>Switch Role / Account</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenHackathonPitch}
                  className="px-3.5 py-2 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] text-[#202124] text-xs font-bold flex items-center gap-1.5"
                >
                  <Trophy className="w-3.5 h-3.5 text-[#E87532]" />
                  <span>Guided Demo Scenarios</span>
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => onSelectView('home')}
            className="text-xs font-bold text-[#E87532] flex items-center gap-1 hover:underline"
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Back to Home</span>
          </button>
        </div>
      </div>
    </div>
  );
}
