import React, { useState } from 'react';
import {
  ShieldCheck,
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  ArrowRight,
  PhoneCall,
  AlertCircle,
  CheckCircle2,
  Truck,
  Sparkles,
} from 'lucide-react';
import { api } from '../api/client';
import { formatDisplayName } from '../api/reportUtils';

const ROLE_OPTIONS = [
  { id: 'citizen', label: 'Citizen', defaultName: 'Citizen Traveller', desc: 'Find safe routes, shelters, alerts & SOS help' },
  { id: 'field_crew', label: 'Field Crew', defaultName: 'Rescue Crew AMB-01', desc: 'Vehicle GPS beacon, navigation & hazard uploads' },
  { id: 'dispatcher', label: 'Dispatcher', defaultName: 'EMS Dispatcher', desc: 'Incident queue, claims & dynamic fleet dispatch' },
  { id: 'commander', label: 'Commander', defaultName: 'NDRF Tactical Lead', desc: 'Multi-basin monitoring, live mode & command overrides' },
  { id: 'admin', label: 'Admin', defaultName: 'System Administrator', desc: 'System diagnostics, IoT sensors & audit controls' },
];

export default function AuthPage({
  onAuthComplete,
  onReplaySplash,
  onOpenSOS,
}) {
  const [authTab, setAuthTab] = useState('login'); // 'login' | 'signup' | 'forgot'
  const [role, setRole] = useState('citizen');
  const [emailOrId, setEmailOrId] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [unitId, setUnitId] = useState('AMB-01');
  const [showPass, setShowPass] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [loading, setLoading] = useState(false);

  const selectedRoleCfg = ROLE_OPTIONS.find((r) => r.id === role) || ROLE_OPTIONS[0];

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const trimmedId = emailOrId.trim();
    if (!trimmedId || trimmedId.length < 3) {
      setErrorMsg('Please enter a valid Email address or User ID (minimum 3 characters).');
      return;
    }

    if (authTab === 'forgot') {
      setInfoMsg(
        role === 'citizen'
          ? `To reset access for "${trimmedId}", create a new credential under Sign Up or contact helpline 1078 for verified operator recovery.`
          : `Operator credential resets for ${selectedRoleCfg.label} (${trimmedId}) are authorized via your Command Administrator.`
      );
      return;
    }

    if (!password || password.length < 6) {
      setErrorMsg('Password must be at least 6 characters long.');
      return;
    }

    if (authTab === 'signup') {
      if (!fullName.trim()) {
        setErrorMsg('Please enter your Full Name to register.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match. Please re-enter carefully.');
        return;
      }
    }

    setLoading(true);
    try {
      const rawName =
        (authTab === 'signup' ? fullName.trim() : '') ||
        (trimmedId.includes('@') ? trimmedId.split('@')[0] : trimmedId);
      const displayName = formatDisplayName(rawName, role);

      // Authenticate using existing FastAPI /auth/token JWT pipeline; password is never stored client-side
      const session = await api.login({
        userId: trimmedId,
        role,
        displayName,
        unitId: role === 'field_crew' ? unitId.trim() || 'AMB-01' : null,
      });

      if (!session || (!session.access_token && !session.user)) {
        setErrorMsg('Authentication service returned an invalid response. Please try again.');
        return;
      }

      // Clear sensitive password field from component state immediately
      setPassword('');
      setConfirmPassword('');
      onAuthComplete?.(session);
    } catch (err) {
      setErrorMsg(err.message || 'Unable to sign in right now. Check connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[#FFF9F5] relative flex flex-col justify-between px-4 py-6 sm:px-6 overflow-y-auto">
      {/* Subtle soft peach radial atmosphere */}
      <div
        className="pointer-events-none fixed inset-0 overflow-hidden"
        aria-hidden="true"
      >
        <div className="absolute -top-28 -right-24 w-80 h-80 rounded-full bg-[#FCE9DD] opacity-80 blur-3xl" />
        <div className="absolute -bottom-28 -left-24 w-80 h-80 rounded-full bg-[#FCE9DD] opacity-70 blur-3xl" />
      </div>

      {/* Top minimal header */}
      <div className="relative z-10 max-w-md w-full mx-auto flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#F28C45] to-[#E87532] flex items-center justify-center shadow-soft">
            <ShieldCheck className="w-5 h-5 text-white" />
          </div>
          <div>
            <span className="font-display font-extrabold text-base text-[#202124] tracking-tight">
              RakshaPath
            </span>
            <span className="block text-[11px] text-[#737373]">Safe Emergency Navigation</span>
          </div>
        </div>

        {onReplaySplash && (
          <button
            type="button"
            onClick={onReplaySplash}
            className="text-xs font-semibold text-[#E87532] hover:text-[#F28C45] px-2.5 py-1 rounded-full bg-[#FCE9DD]/70 transition"
          >
            Intro
          </button>
        )}
      </div>

      {/* Main Centered Login Card */}
      <div className="relative z-10 max-w-md w-full mx-auto my-6">
        <div className="bg-white rounded-3xl border border-[#F0E5DD] shadow-soft p-6 sm:p-8">
          <div className="text-center mb-6">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FCE9DD] text-[#E87532] text-xs font-semibold mb-3">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Safe Route &amp; Rescue Access</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#202124] tracking-tight">
              Welcome to RakshaPath
            </h1>
            <p className="text-sm text-[#737373] mt-1.5">
              {authTab === 'login' && 'Sign in to plan safer routes during emergencies.'}
              {authTab === 'signup' && 'Create your RakshaPath account in seconds.'}
              {authTab === 'forgot' && 'Recover access to your RakshaPath account.'}
            </p>
          </div>

          {/* Auth Mode Tabs */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] mb-5">
            <button
              type="button"
              onClick={() => { setAuthTab('login'); setErrorMsg(''); setInfoMsg(''); }}
              className={`py-2 rounded-xl text-sm font-bold transition ${
                authTab === 'login'
                  ? 'bg-white text-[#202124] shadow-sm border border-[#F0E5DD]'
                  : 'text-[#737373] hover:text-[#202124]'
              }`}
            >
              Log In
            </button>
            <button
              type="button"
              onClick={() => { setAuthTab('signup'); setErrorMsg(''); setInfoMsg(''); }}
              className={`py-2 rounded-xl text-sm font-bold transition ${
                authTab === 'signup'
                  ? 'bg-white text-[#202124] shadow-sm border border-[#F0E5DD]'
                  : 'text-[#737373] hover:text-[#202124]'
              }`}
            >
              Sign Up
            </button>
          </div>

          {/* Role Selection Chips */}
          {authTab !== 'forgot' && (
            <div className="mb-5">
              <label className="block text-xs font-bold text-[#737373] uppercase tracking-wider mb-2">
                Select Account Role
              </label>
              <div className="flex flex-wrap gap-1.5">
                {ROLE_OPTIONS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setRole(r.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition border ${
                      role === r.id
                        ? 'bg-[#FCE9DD] text-[#E87532] border-[#F6B17A]'
                        : 'bg-[#FFF9F5] text-[#737373] border-[#F0E5DD] hover:text-[#202124]'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-[#737373] mt-2">{selectedRoleCfg.desc}</p>
            </div>
          )}

          {errorMsg && (
            <div className="mb-4 p-3 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="mb-4 p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {authTab === 'signup' && (
              <div>
                <label className="block text-xs font-semibold text-[#202124] mb-1.5">
                  Full Name
                </label>
                <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] focus-within:border-[#F28C45] focus-within:bg-white transition">
                  <User className="w-4 h-4 text-[#737373] shrink-0" />
                  <input
                    type="text"
                    placeholder="e.g., Aarav Sharma"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full bg-transparent text-sm text-[#202124] placeholder-[#737373]/70 outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#202124] mb-1.5">
                Email or User ID
              </label>
              <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] focus-within:border-[#F28C45] focus-within:bg-white transition">
                <Mail className="w-4 h-4 text-[#737373] shrink-0" />
                <input
                  type="text"
                  autoComplete="username"
                  placeholder={role === 'citizen' ? 'you@example.com or phone/ID' : 'e.g., NDRF-7701'}
                  value={emailOrId}
                  onChange={(e) => setEmailOrId(e.target.value)}
                  className="w-full bg-transparent text-sm text-[#202124] placeholder-[#737373]/70 outline-none"
                />
              </div>
            </div>

            {role === 'field_crew' && authTab !== 'forgot' && (
              <div>
                <label className="block text-xs font-semibold text-[#202124] mb-1.5">
                  Assigned Vehicle Unit ID
                </label>
                <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] focus-within:border-[#F28C45] focus-within:bg-white transition">
                  <Truck className="w-4 h-4 text-[#737373] shrink-0" />
                  <input
                    type="text"
                    placeholder="AMB-01"
                    value={unitId}
                    onChange={(e) => setUnitId(e.target.value)}
                    className="w-full bg-transparent text-sm text-[#202124] outline-none font-mono"
                  />
                </div>
              </div>
            )}

            {authTab !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-[#202124]">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => { setAuthTab('forgot'); setErrorMsg(''); setInfoMsg(''); }}
                    className="text-xs font-semibold text-[#E87532] hover:underline"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] focus-within:border-[#F28C45] focus-within:bg-white transition">
                  <Lock className="w-4 h-4 text-[#737373] shrink-0" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    autoComplete={authTab === 'login' ? 'current-password' : 'new-password'}
                    placeholder="Enter at least 6 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-transparent text-sm text-[#202124] placeholder-[#737373]/70 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="text-[#737373] hover:text-[#202124]"
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {authTab === 'signup' && (
              <div>
                <label className="block text-xs font-semibold text-[#202124] mb-1.5">
                  Confirm Password
                </label>
                <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] focus-within:border-[#F28C45] focus-within:bg-white transition">
                  <Lock className="w-4 h-4 text-[#737373] shrink-0" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Re-enter password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full bg-transparent text-sm text-[#202124] placeholder-[#737373]/70 outline-none"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-2xl raksha-btn-primary font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-60 mt-2"
            >
              <span>
                {loading
                  ? 'Signing In...'
                  : authTab === 'login'
                  ? 'Log In to RakshaPath'
                  : authTab === 'signup'
                  ? 'Create Safe Route Account'
                  : 'Request Recovery Instructions'}
              </span>
              {!loading && <ArrowRight className="w-4 h-4" />}
            </button>

            {authTab === 'forgot' && (
              <button
                type="button"
                onClick={() => { setAuthTab('login'); setErrorMsg(''); setInfoMsg(''); }}
                className="w-full py-2.5 rounded-2xl text-xs font-bold text-[#737373] hover:text-[#202124] transition"
              >
                ← Back to Log In
              </button>
            )}
          </form>
        </div>
      </div>

      {/* Emergency SOS Footer (Always reachable even before login) */}
      <div className="relative z-10 max-w-md w-full mx-auto flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-white/80 border border-[#F0E5DD]">
        <div className="text-xs text-[#737373]">
          <strong className="text-[#202124]">Need urgent help?</strong>{' '}
          Call <a href="tel:112" className="text-[#DC2626] font-bold underline">112</a> or{' '}
          <a href="tel:108" className="text-[#E87532] font-bold underline">108</a>
        </div>
        {onOpenSOS && (
          <button
            type="button"
            onClick={onOpenSOS}
            className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 transition"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>SOS</span>
          </button>
        )}
      </div>
    </div>
  );
}
