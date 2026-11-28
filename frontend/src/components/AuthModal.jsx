import React, { useState } from 'react';
import { Shield, X } from 'lucide-react';
import { api } from '../api/client';

export default function AuthModal({
  isOpen,
  onClose,
  currentRole = 'NDRF Tactical Lead',
  onSelectRole,
  onAuthSuccess = () => {},
  onSelectView = () => {},
}) {
  const [activeTab, setActiveTab] = useState('commander'); // 'citizen' | 'field_crew' | 'dispatcher' | 'commander' | 'admin'
  const [userId, setUserId] = useState('NDRF-7701');
  const [displayName, setDisplayName] = useState('NDRF Tactical Lead');
  const [unitId, setUnitId] = useState('AMB-01');
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const roleConfigs = [
    { id: 'citizen', label: 'Citizen', defaultName: 'Civilian Evacuee', view: 'citizen', desc: 'Public safety, evacuation routes, shelters, and SOS.' },
    { id: 'field_crew', label: 'Field Crew', defaultName: 'Rescue Crew AMB-01', view: 'crew', desc: 'Live GPS beacon, turn-by-turn navigation, and photo/voice reporting.' },
    { id: 'dispatcher', label: 'Dispatcher', defaultName: 'EMS Dispatcher', view: 'officer', desc: 'Claim/lock incidents, verify crew reports, approve dispatch re-optimizations.' },
    { id: 'commander', label: 'Commander', defaultName: 'NDRF Tactical Lead', view: 'officer', desc: 'Override incident locks, switch Simulation/Live modes, view National Dashboard.' },
    { id: 'admin', label: 'Admin', defaultName: 'System Administrator', view: 'ops', desc: 'Full operational health, IoT sensor management, and security audit logs.' },
  ];

  const activeCfg = roleConfigs.find((r) => r.id === activeTab) || roleConfigs[3];

  const handleSignIn = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const session = await api.login({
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
      <div className="relative w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl p-6 text-slate-100">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="text-center mb-5">
          <div className="inline-flex p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 mb-2">
            <Shield className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-bold text-white">RakshaPath 3.0 RBAC Portal</h2>
          <p className="text-xs text-slate-400 mt-1">
            Role-Based Authentication &amp; WebSocket Authorization
          </p>
        </div>

        <div className="grid grid-cols-5 gap-1 p-1 bg-slate-950 rounded-xl mb-4 text-[11px] font-semibold">
          {roleConfigs.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                setActiveTab(r.id);
                setDisplayName(r.defaultName);
              }}
              className={`py-2 px-1 rounded-lg transition ${
                activeTab === r.id
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-300 mb-4">
          <strong className="text-cyan-300">{activeCfg.label} Role:</strong> {activeCfg.desc}
        </div>

        <form onSubmit={handleSignIn} className="space-y-3 text-xs">
          <div>
            <label className="text-slate-400 block mb-1">Operator / User ID</label>
            <input
              type="text"
              required
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
            />
          </div>

          <div>
            <label className="text-slate-400 block mb-1">Display Name / Callsign</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white"
            />
          </div>

          {activeTab === 'field_crew' && (
            <div>
              <label className="text-slate-400 block mb-1">Assigned Vehicle Unit ID</label>
              <input
                type="text"
                value={unitId}
                onChange={(e) => setUnitId(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 mt-2 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-bold rounded-xl shadow-lg transition"
          >
            {loading ? 'Issuing JWT Session...' : `Authenticate as ${activeCfg.label}`}
          </button>
        </form>
      </div>
    </div>
  );
}
