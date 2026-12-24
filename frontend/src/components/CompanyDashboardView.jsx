import React, { useState, useEffect } from 'react';
import { Building, Truck, ShieldAlert, FileCheck2, KeyRound, Plus } from 'lucide-react';
import { api } from '../api/client';

export default function CompanyDashboardView({ currentUser }) {
  const [data, setData] = useState(null);
  const [regInput, setRegInput] = useState('');
  const [catInput, setCatInput] = useState('delivery_van');
  const [statusMsg, setStatusMsg] = useState('');

  const [loadError, setLoadError] = useState(false);
  const load = async () => {
    setLoadError(false);
    setData(null);
    try {
      const res = await fetch(`${api.baseUrl}/api/v1/company/dashboard`, { headers: api.getAuthHeaders() });
      if (!res.ok) throw new Error('Dashboard unavailable');
      const result = await res.json();
      if (!result?.summary) throw new Error('Incomplete dashboard');
      setData(result);
    } catch {
      setLoadError(true);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleAddVehicle = async (e) => {
    e.preventDefault();
    if (!regInput.trim()) return;
    setStatusMsg('');
    try {
      const res = await fetch(`${api.baseUrl}/api/v1/company/vehicles`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...api.getAuthHeaders() },
        body: JSON.stringify({ registration: regInput.trim(), category: catInput }),
      });
      if (!res.ok) throw new Error('Unable to add vehicle');
      setRegInput('');
      setStatusMsg('Vehicle registered.');
      load();
    } catch (err) {
      setStatusMsg(err.message);
    }
  };

  if (loadError) return <div role="alert">Dashboard unavailable. <button onClick={load}>Retry</button></div>;
  if (!data) return <div role="status">Loading dashboard...</div>;
  const s = data.summary;

  return (
    <div className="flex-1 overflow-y-auto bg-[#FFF9F5] p-4 sm:p-6 space-y-5">
      <div className="max-w-6xl mx-auto space-y-5">
        <div>
          <h1 className="font-display text-xl font-extrabold text-[#202124] flex items-center gap-2">
            <Building className="w-5 h-5 text-[#F28C45]" />
            <span>Enterprise Fleet &amp; Delivery Safety Dashboard</span>
          </h1>
          <p className="text-xs text-[#737373]">
            Organization-isolated fleet management, dynamic delivery safety zones, hazard delay evidence, and B2B Safety API usage.
          </p>
        </div>

        {statusMsg && <div className="p-3 rounded-xl bg-orange-50 border border-orange-200 text-xs font-semibold">{statusMsg}</div>}

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Registered Vehicles', val: s.registered_vehicles ?? 0 },
            { label: 'Active Vehicles', val: s.active_vehicles ?? 0 },
            { label: 'Registered Drivers', val: s.registered_drivers ?? 0 },
            { label: 'Delay Evidence', val: s.delay_evidence_records ?? 0 },
            { label: 'API Calls (Month)', val: s.api_calls_this_month ?? 0 },
          ].map((k) => (
            <div key={k.label} className="raksha-card p-3.5 text-center">
              <div className="text-[11px] text-[#737373] font-semibold">{k.label}</div>
              <div className="text-xl font-extrabold text-[#202124] mt-1">{k.val}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="raksha-card p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#202124] flex items-center gap-1.5">
              <Truck className="w-4 h-4 text-[#F28C45]" /> Fleet Vehicles
            </h2>
            <form onSubmit={handleAddVehicle} className="flex flex-wrap gap-2">
              <input
                type="text"
                placeholder="Registration (e.g. UP-81-XX-1234)"
                value={regInput}
                onChange={(e) => setRegInput(e.target.value)}
                className="flex-1 min-w-[160px] px-3 py-2 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] text-xs"
              />
              <select value={catInput} onChange={(e) => setCatInput(e.target.value)} className="px-3 py-2 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] text-xs">
                <option value="bike">Bike</option>
                <option value="scooty">Scooty</option>
                <option value="auto">Auto Rickshaw</option>
                <option value="car">Car</option>
                <option value="delivery_van">Delivery Van</option>
                <option value="school_bus">School Bus</option>
                <option value="truck">Truck</option>
              </select>
              <button type="submit" className="px-3 py-2 rounded-xl raksha-btn-primary text-xs font-bold flex items-center gap-1">
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </form>
            <div className="space-y-2 text-xs">
              {(data?.vehicles || []).map((v) => (
                <div key={v.vehicle_id} className="p-2.5 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] flex justify-between">
                  <div>
                    <b className="text-[#202124]">{v.registration}</b> <span className="text-[#737373]">({v.category})</span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-white border border-[#F0E5DD] text-[10px] font-bold uppercase">{v.status}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="raksha-card p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#202124] flex items-center gap-1.5">
              <FileCheck2 className="w-4 h-4 text-[#F28C45]" /> Hazard Delay Evidence &amp; B2B API
            </h2>
            <p className="text-xs text-[#737373]">
              Evidence logs record hazard-induced delays for fair human review. No employees are automatically penalized.
            </p>
            <div className="p-3 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] text-[11px] space-y-1">
              <div className="font-bold text-[#202124] flex items-center gap-1"><KeyRound className="w-3.5 h-3.5 text-[#E87532]" /> B2B Safety API Endpoints</div>
              <div className="font-mono text-[#737373]">POST /api/v1/routes/risk • POST /api/v1/vehicles/accessibility • GET /api/v1/zones/risk</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
