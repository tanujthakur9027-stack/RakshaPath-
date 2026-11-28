import React from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Building2,
  PhoneCall,
  Info,
} from 'lucide-react';

export default function CivilianSafetyCard({
  recommendation = null,
  activeRouteType = 'primary',
  disasterType = 'flood',
  onOpenSOS = () => {},
}) {
  if (!recommendation) {
    return (
      <div className="raksha-card p-5 text-[#737373] space-y-3">
        <div className="flex items-center space-x-2 text-[#202124]">
          <ShieldCheck className="w-5 h-5 text-[#F28C45]" />
          <h3 className="font-bold text-sm">Civilian Safety &amp; Evacuation Guidance</h3>
        </div>
        <p className="text-xs leading-relaxed">
          Select a starting point and destination on the Home page to compute a safe route,
          shelter proximity, and hazard avoidance guidance.
        </p>
      </div>
    );
  }

  const route = activeRouteType === 'primary' ? recommendation.primary_route : recommendation.backup_route;
  const hospital = recommendation.assigned_hospital;

  const disasterTips = {
    flood: [
      'Avoid low-lying underpasses and riverbank roads where water depth can stall engines.',
      'Move to higher ground immediately if flood water approaches your street.',
      'Never walk or drive through fast-flowing water.',
    ],
    earthquake: [
      'Keep clear of older masonry overpasses and facades with visible cracks.',
      'Stay in open spaces away from power lines and glass structures.',
      'Be prepared for aftershocks before re-entering buildings.',
    ],
    cyclone: [
      'Stay indoors away from windows until official all-clear advisories are issued.',
      'Never touch dangling electrical cables or uprooted utility poles.',
      'Avoid tree-lined avenues prone to falling branches.',
    ],
    landslide: [
      'Avoid steep hillside cuts and mountain valley passes during heavy rain.',
      'Watch for sudden surges of muddy water or rolling stones.',
      'Evacuate slopes immediately if ground cracks appear.',
    ],
  };

  const tips = disasterTips[disasterType] || disasterTips.flood;

  const hazardAvoidedText = {
    flood: 'Bypassed submerged lowland links to keep travel within safe ground clearance.',
    earthquake: 'Diverted away from older overpass spans with structural advisory.',
    cyclone: 'Bypassed tree-canopied corridor prone to windfall obstructions.',
    landslide: 'Rerouted around steep hillside road prone to rockfall.',
  };

  return (
    <div className="raksha-card space-y-4 p-5 text-[#202124]">
      <div className="flex items-start justify-between border-b border-[#F0E5DD] pb-4">
        <div>
          <div className="flex items-center space-x-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[11px] font-bold tracking-wider uppercase text-emerald-700">
              Safe Route Advisory
            </span>
          </div>
          <h3 className="font-display font-extrabold text-base text-[#202124] mt-1">
            {activeRouteType === 'primary' ? 'Recommended Primary Corridor' : 'Alternate Diversion Route'}
          </h3>
          <p className="text-xs text-[#737373] mt-0.5">
            Evaluated for safer transit under {disasterType.replace('_', ' ')} conditions.
          </p>
        </div>

        <div className="text-right bg-[#FCE9DD] px-3 py-2 rounded-xl border border-[#F6B17A]/60 shrink-0">
          <div className="text-lg font-extrabold font-mono text-[#E87532]">
            {Math.round(route?.travel_time_min || 12)} min
          </div>
          <div className="text-[10px] text-[#737373] font-medium">Estimated Time</div>
        </div>
      </div>

      <div className="space-y-2.5">
        <h4 className="text-xs font-bold uppercase tracking-wider text-[#737373] flex items-center gap-1.5">
          <Info className="w-3.5 h-3.5 text-[#F28C45]" />
          Why This Route Is Recommended
        </h4>

        <div className="space-y-2 text-xs">
          <div className="flex items-start space-x-2.5 p-2.5 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD]">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-[#202124]">Risk-Checked Path: </span>
              <span className="text-[#737373]">
                Favors elevated roads and bridges ahead of low-lying chokepoints.
              </span>
            </div>
          </div>

          <div className="flex items-start space-x-2.5 p-2.5 rounded-xl bg-orange-50/70 border border-orange-200">
            <AlertTriangle className="w-4 h-4 text-[#E87532] shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-[#E87532]">Hazard Avoided: </span>
              <span className="text-[#737373]">
                {hazardAvoidedText[disasterType] || hazardAvoidedText.flood}
              </span>
            </div>
          </div>

          <div className="flex items-start space-x-2.5 p-2.5 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD]">
            <Building2 className="w-4 h-4 text-[#F28C45] shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-[#202124]">Nearest Medical Hub: </span>
              <span className="text-[#737373]">
                {hospital?.name || 'District Emergency Hospital'} (Reference capacity: Trauma {hospital?.beds_trauma_avail ?? 'N/A'}, ICU {hospital?.beds_icu_avail ?? 'N/A'}).
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="p-3.5 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] space-y-2">
        <h4 className="text-[11px] font-bold text-[#202124] uppercase tracking-wider flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
          Safety Guidelines
        </h4>
        <ul className="space-y-1.5 text-xs text-[#737373]">
          {tips.map((tip, idx) => (
            <li key={idx} className="flex items-start space-x-2">
              <span className="text-[#F28C45] font-bold shrink-0">•</span>
              <span>{tip}</span>
            </li>
          ))}
        </ul>
      </div>

      <button
        onClick={onOpenSOS}
        className="w-full py-3 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs transition flex items-center justify-center space-x-2 shadow-sm"
      >
        <PhoneCall className="w-4 h-4" />
        <span>Need Emergency Help or Report Danger (SOS)</span>
      </button>
    </div>
  );
}
