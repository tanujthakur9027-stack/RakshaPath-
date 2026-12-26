import React, { useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { api } from '../api/client';

export default function AuthModal({
  isOpen,
  onClose,
  onSelectRole,
  onAuthSuccess = () => {},
  onSelectView = () => {},
}) {
  const [activeTab, setActiveTab] = useState('commander');
  const [password, setPassword] = useState('');
  const [userId, setUserId] = useState('NDRF-7701');
  const [displayName, setDisplayName] = useState('NDRF Tactical Lead');
  const [unitId, setUnitId] = useState('AMB-01');
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const roleConfigs = [
    { id: 'citizen', label: 'Citizen', defaultName: 'Civilian Evacuee', view: 'home', desc: 'Safe routes, shelters, alerts & SOS.' },
    { id: 'field_crew', label: 'Field Crew', defaultName: 'Rescue Crew AMB-01', view: 'crew', desc: 'Live GPS beacon, navigation & crew hazard reports.' },
    { id: 'dispatcher', label: 'Dispatcher', defaultName: 'EMS Dispatcher', view: 'officer', desc: 'Incident queue, locks, verification & Hungarian dispatch.' },
    { id: 'commander', label: 'Commander', defaultName: 'NDRF Tactical Lead', view: 'officer', desc: 'Command overrides, Live Mode & National Basins.' },
    { id: 'admin', label: 'Admin', defaultName: 'System Administrator', view: 'ops', desc: 'Ops & Sensors, IoT health & audit logs.' },
  ];

  const activeCfg = roleConfigs.find((r) => r.id === activeTab) || roleConfigs[3];

  const handleSignIn = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const session = await api.login({
        password,
        userId: userId || activeTab,
        role: activeTab,
        displayName: displayName || activeCfg.defaultName,
        unitId: activeTab === 'field_crew' ? unitId : null,
      });
      onSelectRole(session.user?.display_name || activeCfg.defaultName);
      onAuthSuccess(session);
      onSelectView(activeCfg.view);
      onClose();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm">
      <div className="relative w-full max-w-lg bg-white border border-[#F0E5DD] rounded-3xl shadow-2xl p-6 text-[#202124]">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-full text-[#737373] hover:text-[#202124] hover:bg-[#FFF9F5]"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="text-center mb-5">
          <div className="inline-flex p-3 rounded-2xl bg-[#FCE9DD] text-[#E87532] mb-2">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h2 className="font-display text-xl font-extrabold text-[#202124]">Switch Account / Role</h2>
          <p className="text-xs text-[#737373] mt-1">
            Role-Based Access &amp; Backend JWT Authorization
          </p>
        </div>

        <div className="grid grid-cols-5 gap-1 p-1 bg-[#FFF9F5] border border-[#F0E5DD] rounded-2xl mb-4 text-[11px] font-bold">
          {roleConfigs.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                setActiveTab(r.id);
                setDisplayName(r.defaultName);
              }}
              className={`py-2 px-1 rounded-xl transition ${
                activeTab === r.id
                  ? 'bg-[#FCE9DD] text-[#E87532] shadow-sm'
                  : 'text-[#737373] hover:text-[#202124]'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        <div className="p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] text-xs text-[#737373] mb-4">
          <strong className="text-[#E87532]">{activeCfg.label}:</strong> {activeCfg.desc}
        </div>

        <form onSubmit={handleSignIn} className="space-y-3 text-xs">
          <div>
            <label className="text-[#202124] font-semibold block mb-1">Operator / User ID</label>
            <input
              type="text"
              required
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              className="w-full bg-[#FFF9F5] border border-[#F0E5DD] rounded-xl px-3.5 py-2.5 text-[#202124] font-mono outline-none focus:border-[#F28C45]"
            />
          </div>

          {import.meta.env.VITE_ENABLE_DEMO_FALLBACKS !== 'true' && (
            <label>Password
              <input type="password" autoComplete="current-password" required className="w-full border rounded-xl p-3" value={password} onChange={e => setPassword(e.target.value)} />
            </label>
          )}
          <div>
            <label className="text-[#202124] font-semibold block mb-1">Display Name / Callsign</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full bg-[#FFF9F5] border border-[#F0E5DD] rounded-xl px-3.5 py-2.5 text-[#202124] outline-none focus:border-[#F28C45]"
            />
          </div>

          {activeTab === 'field_crew' && (
            <div>
              <label className="text-[#202124] font-semibold block mb-1">Assigned Vehicle Unit ID</label>
              <input
                type="text"
                value={unitId}
                onChange={(e) => setUnitId(e.target.value)}
                className="w-full bg-[#FFF9F5] border border-[#F0E5DD] rounded-xl px-3.5 py-2.5 text-[#202124] font-mono outline-none focus:border-[#F28C45]"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 mt-2 raksha-btn-primary font-bold rounded-2xl text-xs"
          >
            {loading ? 'Updating Session...' : `Switch to ${activeCfg.label}`}
          </button>
        </form>
      </div>
    </div>
  );
}
