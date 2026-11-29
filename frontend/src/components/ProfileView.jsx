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
} from 'lucide-react';
import { CITY_PRESETS } from '../api/embeddedEngine';
import { formatDisplayName } from '../api/reportUtils';

const CONTACTS_STORAGE_KEY = 'rakshapath_emergency_contacts';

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
  const [contacts, setContacts] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(CONTACTS_STORAGE_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');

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

  const roleLabel = (currentUser?.role || 'citizen').replace('_', ' ').toUpperCase();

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
                {formatDisplayName(currentUser?.display_name || currentRole, currentUser?.role || 'citizen')}
              </h1>
              <div className="flex items-center gap-2 mt-1 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#F0E5DD] text-xs font-bold text-[#E87532]">
                  {roleLabel}
                </span>
                {currentUser?.user_id && (
                  <span className="text-xs text-[#737373]">ID: {currentUser.user_id}</span>
                )}
                {currentUser?.unit_id && (
                  <span className="text-xs font-mono font-semibold text-[#E87532]">Unit: {currentUser.unit_id}</span>
                )}
                <span className="text-xs text-[#737373]">Region: {currentCityId}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="px-4 py-2 rounded-xl bg-white hover:bg-red-50 text-red-600 border border-[#F0E5DD] text-xs font-bold flex items-center gap-1.5 transition"
          >
            <LogOut className="w-4 h-4" />
            <span>Log Out</span>
          </button>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        {/* Preferred City & Quick Tools */}
        <div className="raksha-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-extrabold text-[#202124] flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#F28C45]" />
              Preferred City Region
            </h2>
          </div>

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

        {/* Role-Permitted Operational Modules */}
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

        {/* Emergency Contacts */}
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
              Open One-Tap SOS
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
              Add family or trusted contacts here so One-Tap SOS can share your live coordinates.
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

        {/* Account & Platform Utilities */}
        <div className="raksha-card p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-3.5 py-2 rounded-xl bg-[#FCE9DD] hover:bg-[#F6B17A]/40 text-[#E87532] text-xs font-bold flex items-center gap-1.5"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Switch Role / Account</span>
            </button>
            <button
              type="button"
              onClick={onOpenGuide}
              className="px-3.5 py-2 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] text-[#202124] text-xs font-bold flex items-center gap-1.5"
            >
              <BookOpen className="w-3.5 h-3.5 text-[#F28C45]" />
              <span>How It Works</span>
            </button>
            <button
              type="button"
              onClick={onOpenHackathonPitch}
              className="px-3.5 py-2 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] text-[#202124] text-xs font-bold flex items-center gap-1.5"
            >
              <Trophy className="w-3.5 h-3.5 text-[#E87532]" />
              <span>Guided Demo Scenarios</span>
            </button>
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
