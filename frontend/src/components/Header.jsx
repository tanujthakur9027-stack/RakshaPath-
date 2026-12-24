import React, { useState } from 'react';
import {
  ShieldCheck,
  Home,
  Route,
  FileWarning,
  Bell,
  User,
  PhoneCall,
  ChevronDown,
  Menu,
  X,
  LogOut,
  Layers,
  Crosshair,
  Globe,
  Building2,
} from 'lucide-react';
import { SUPPORTED_LANGUAGES, t } from '../api/i18n';
import { deriveConnectivityStatus, formatDisplayName } from '../api/reportUtils';

export default function Header({
  lang = 'en',
  onSelectLang = () => {},
  activeView = 'home',
  onSelectView = () => {},
  currentUser = null,
  currentRole = 'Citizen',
  allowedOpsTabs = [],
  onOpenAuth = () => {},
  onOpenSOS = () => {},
  onLogout = () => {},
  onGeolocate = () => {},
  wsStatus = 'disconnected',
  operatingMode = 'hybrid',
  incidentsCount = 0,
}) {
  const [opsOpen, setOpsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [statusPopoverOpen, setStatusPopoverOpen] = useState(false);

  const formattedUserName = formatDisplayName(currentUser?.display_name || currentRole, currentUser?.role || 'citizen');
  const userRole = currentUser?.role || 'citizen';
  const roleLabel = userRole.replace('_', ' ').toUpperCase();
  const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const connStatus = deriveConnectivityStatus({ isOnline, wsStatus, operatingMode });

  const primaryTabs = [
    { id: 'home', label: 'Home', shortLabel: 'Home', icon: Home },
    { id: 'route', label: 'Route', shortLabel: 'Route', icon: Route },
    { id: 'reports', label: 'Reports', shortLabel: 'Report', icon: FileWarning },
    { id: 'alerts', label: 'Alerts', shortLabel: 'Alerts', icon: Bell, badge: incidentsCount > 0 ? incidentsCount : null },
    { id: 'nearby', label: 'Nearby', shortLabel: 'Nearby', icon: Building2 },
    { id: 'profile', label: 'Profile', shortLabel: 'Profile', icon: User },
  ];

  const mobileTabs = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'alerts', label: 'Alerts', icon: Bell, badge: incidentsCount > 0 ? incidentsCount : null },
    { id: 'reports', label: 'Report', icon: FileWarning },
    { id: 'nearby', label: 'Nearby', icon: Building2 },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  const isOpsViewActive = allowedOpsTabs.some((tItem) => tItem.id === activeView);

  return (
    <>
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#F0E5DD] px-4 sm:px-6 py-2.5 select-none">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
          {/* Brand */}
          <div className="flex items-center gap-2.5 text-left shrink-0">
            <button
              type="button"
              onClick={() => onSelectView('home')}
              className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#F28C45] to-[#E87532] flex items-center justify-center shadow-sm hover:scale-105 transition-transform"
              aria-label="RakshaPath Home"
            >
              <ShieldCheck className="w-5 h-5 text-white" />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectView('home')}
                  className="font-display font-extrabold text-base text-[#202124] tracking-tight hover:text-[#E87532] transition-colors"
                >
                  RakshaPath
                </button>
                <div className="relative hidden sm:inline-flex items-center gap-1.5">
                  {userRole === 'citizen' ? (
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border whitespace-nowrap ${connStatus.tone}`}
                    >
                      <span className={`w-2 h-2 rounded-full ${connStatus.dot}`} />
                      <span>{connStatus.label === 'Demo data' ? 'Advisory Data' : connStatus.label}</span>
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setStatusPopoverOpen(!statusPopoverOpen)}
                        aria-expanded={statusPopoverOpen}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border whitespace-nowrap ${connStatus.tone}`}
                        title="Inspect connectivity & data source details"
                      >
                        <span className={`w-2 h-2 rounded-full ${connStatus.dot}`} />
                        <span>Mode: {String(operatingMode || 'hybrid').toUpperCase()}</span>
                        <span className="opacity-50">|</span>
                        <span>Data: {connStatus.label === 'Demo data' ? 'Demo' : connStatus.label}</span>
                      </button>

                      {statusPopoverOpen && (
                        <div className="absolute left-0 top-full mt-2 w-72 bg-white border border-[#F0E5DD] rounded-2xl shadow-xl p-3 z-50 text-xs text-[#202124] space-y-1.5">
                          <div className="font-extrabold text-[#111827] border-b border-[#F0E5DD] pb-1">
                            Data &amp; Connectivity Sources
                          </div>
                          <div className="flex justify-between"><span>Network:</span><b>{isOnline ? 'Online' : 'Offline'}</b></div>
                          <div className="flex justify-between"><span>WebSocket:</span><b>{wsStatus === 'connected' ? 'Connected' : 'Polling fallback'}</b></div>
                          <div className="flex justify-between"><span>OSRM Road Geometry:</span><b>Public / Configured</b></div>
                          <div className="flex justify-between"><span>Open-Meteo / GloFAS:</span><b>Model forecast</b></div>
                          <div className="flex justify-between"><span>Hospitals &amp; Shelters:</span><b>DEMO / SEED DATA</b></div>
                          <div className="flex justify-between"><span>112/108/HMIS/NDMA:</span><b>Demonstration adapter</b></div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
              <span className="block text-[11px] text-[#737373] hidden sm:block">
                Safe Route Navigation
              </span>
            </div>
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-1 bg-[#FFF9F5] border border-[#F0E5DD] p-1 rounded-2xl">
            {primaryTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive =
                activeView === tab.id ||
                (tab.id === 'alerts' && activeView === 'citizen');
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setOpsOpen(false);
                    onSelectView(tab.id);
                  }}
                  className={`relative px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition ${
                    isActive
                      ? 'bg-gradient-to-r from-[#F28C45] to-[#E87532] text-white shadow-sm'
                      : 'text-[#737373] hover:text-[#202124] hover:bg-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                  {tab.badge && (
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                        isActive ? 'bg-white text-[#E87532]' : 'bg-[#FCE9DD] text-[#E87532]'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}

            {allowedOpsTabs.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpsOpen(!opsOpen)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                    isOpsViewActive
                      ? 'bg-[#202124] text-white shadow-sm'
                      : 'text-[#202124] hover:bg-white'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Operations</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>

                {opsOpen && (
                  <div className="absolute right-0 top-full mt-2 w-60 bg-white border border-[#F0E5DD] rounded-2xl shadow-xl p-1.5 z-50">
                    {allowedOpsTabs.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setOpsOpen(false);
                          onSelectView(item.id);
                        }}
                        className={`w-full text-left px-3 py-2 rounded-xl transition ${
                          activeView === item.id
                            ? 'bg-[#FCE9DD] text-[#E87532]'
                            : 'hover:bg-[#FFF9F5] text-[#202124]'
                        }`}
                      >
                        <div className="text-xs font-bold">{item.label}</div>
                        <div className="text-[11px] text-[#737373]">{item.desc}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </nav>

          {/* Right Quick Actions (Indian Language Switcher, GPS, Full Name + Role Tooltip, Single SOS, Logout) */}
          <div className="flex items-center gap-1.5 shrink-0">
            <label htmlFor="lang-select" className="sr-only">Language</label>
            <div className="inline-flex items-center gap-1 bg-[#FFF9F5] border border-[#F0E5DD] rounded-xl px-2 py-1.5 text-xs">
              <Globe className="w-3.5 h-3.5 text-[#F28C45] shrink-0" />
              <select
                id="lang-select"
                value={lang}
                onChange={(e) => onSelectLang(e.target.value)}
                className="bg-transparent text-xs font-bold text-[#202124] outline-none cursor-pointer"
                title="Select Indian Language"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.native}
                  </option>
                ))}
              </select>
            </div>

            {activeView !== 'home' && (
              <button
                type="button"
                onClick={onGeolocate}
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#FFF9F5] hover:bg-[#FCE9DD]/70 border border-[#F0E5DD] text-xs font-bold text-[#202124] transition"
                title="Use my current GPS location"
              >
                <Crosshair className="w-3.5 h-3.5 text-[#F28C45]" />
                <span className="hidden xl:inline">My GPS</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenAuth}
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FCE9DD] hover:bg-[#F6B17A]/40 text-[#7C2D12] border border-[#C2410C] text-xs font-extrabold transition whitespace-nowrap"
              title={`${formattedUserName} (${roleLabel}) — Click to switch role`}
            >
              <span>{formattedUserName}</span>
            </button>

            <button
              type="button"
              onClick={onOpenSOS}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-red-700 hover:bg-red-800 text-white border border-red-900 text-xs font-extrabold shadow-sm transition whitespace-nowrap"
            >
              <PhoneCall className="w-3.5 h-3.5" />
              <span>{t(lang, 'sos')}</span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="hidden md:inline-flex p-2 rounded-xl bg-[#FFF9F5] hover:bg-red-50 text-[#737373] hover:text-red-600 border border-[#F0E5DD] transition"
              title="Log out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation: Home | Alerts | Report | Nearby | Profile */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#F0E5DD] px-1.5 py-1.5 flex items-center justify-around shadow-lg">
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive =
            activeView === tab.id || (tab.id === 'alerts' && activeView === 'citizen');
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMoreOpen(false);
                onSelectView(tab.id);
              }}
              className={`flex flex-col items-center justify-center px-2 py-1 rounded-xl min-w-[54px] transition ${
                isActive ? 'text-[#E87532] bg-[#FCE9DD]/60' : 'text-[#737373]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="text-[10px] font-bold mt-0.5 truncate max-w-[60px]">{tab.label}</span>
            </button>
          );
        })}

        {allowedOpsTabs.length > 0 && (
          <button
            type="button"
            onClick={() => setMoreOpen(!moreOpen)}
            className={`flex flex-col items-center justify-center px-2 py-1 rounded-xl min-w-[50px] transition ${
              moreOpen || isOpsViewActive ? 'text-[#E87532] bg-[#FCE9DD]/60' : 'text-[#737373]'
            }`}
          >
            {moreOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            <span className="text-[10px] font-bold mt-0.5">Ops</span>
          </button>
        )}
      </nav>

      {/* Mobile More Bottom Sheet */}
      {moreOpen && (
        <div className="lg:hidden fixed inset-0 z-30 bg-black/30" onClick={() => setMoreOpen(false)}>
          <div
            className="absolute bottom-16 left-3 right-3 bg-white border border-[#F0E5DD] rounded-3xl shadow-2xl p-4 space-y-2 max-h-[70vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                onSelectView('profile');
              }}
              className="w-full flex items-center justify-between p-3 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] text-xs font-bold text-[#202124]"
            >
              <span className="flex items-center gap-2">
                <User className="w-4 h-4 text-[#F28C45]" />
                {t(lang, 'nav_profile')}
              </span>
              <span className="text-[11px] text-[#E87532]">{formattedUserName} ({roleLabel})</span>
            </button>

            {allowedOpsTabs.length > 0 && (
              <div className="pt-1 space-y-1.5">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#737373] px-1">
                  Operations Modules
                </div>
                {allowedOpsTabs.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      onSelectView(item.id);
                    }}
                    className={`w-full text-left p-3 rounded-2xl border text-xs font-bold ${
                      activeView === item.id
                        ? 'bg-[#FCE9DD] border-[#F28C45] text-[#E87532]'
                        : 'bg-[#FFF9F5] border-[#F0E5DD] text-[#202124]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                onLogout();
              }}
              className="w-full flex items-center justify-center gap-2 p-3 rounded-2xl bg-red-50 border border-red-200 text-xs font-bold text-red-700"
            >
              <LogOut className="w-4 h-4" />
              <span>Log Out</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
