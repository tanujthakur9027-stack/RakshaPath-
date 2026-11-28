import React from 'react';
import { HelpCircle, X } from 'lucide-react';

export default function GuideModal({ isOpen = false, onClose }) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-sm p-4">
      <div className="bg-white border border-[#F0E5DD] rounded-3xl max-w-2xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[90vh] text-[#202124]">
        <div className="raksha-peach-banner px-6 py-4 border-b border-[#F0E5DD] flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-[#F28C45] flex items-center justify-center text-white">
              <HelpCircle className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-display font-extrabold text-lg text-[#202124]">How RakshaPath Works</h3>
              <p className="text-xs text-[#737373]">
                Quick Guide to Safe Emergency Navigation &amp; Response
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white border border-[#F0E5DD] hover:bg-[#FFF9F5] flex items-center justify-center text-[#737373]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4 text-xs">
          <div className="p-4 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] space-y-1.5">
            <div className="font-bold text-sm text-[#202124]">1. Simple Safe Route Planning</div>
            <p className="text-[#737373] leading-relaxed">
              On the Home screen, lock your GPS location (or search a street), pick a hospital, shelter, or landmark destination, select your hazard &amp; travel mode, and tap <b>FIND SAFE ROUTE</b>.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] space-y-1.5">
            <div className="font-bold text-sm text-[#202124]">2. Risk-Aware Corridor Comparison</div>
            <p className="text-[#737373] leading-relaxed">
              The Route Output screen highlights the <b>Recommended Safe Route in Orange</b> while showing the direct shortest path as a subtle dashed reference line, factoring water depth, debris, and vehicle clearance.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] space-y-1.5">
            <div className="font-bold text-sm text-[#202124]">3. Citizen SOS &amp; Verified Field Reports</div>
            <p className="text-[#737373] leading-relaxed">
              Tap <b>SOS</b> anytime for 112 / 108 quick-dial and live coordinate alerts. Submit flooded-road photos under <b>My Reports</b>; Dispatchers verify reports before updating routes.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] space-y-1.5">
            <div className="font-bold text-sm text-[#202124]">4. Role-Based Operations Modules</div>
            <p className="text-[#737373] leading-relaxed">
              Field Crews, Dispatchers, Commanders, and Admins unlock <b>Fleet Terminal</b>, <b>Officer Command</b>, <b>National Basins</b>, <b>Ops &amp; Sensors</b>, and <b>Simulation Lab</b> under the Operations menu.
            </p>
          </div>

          <div className="pt-2 text-center">
            <button
              onClick={onClose}
              className="px-6 py-2.5 rounded-2xl raksha-btn-primary font-bold text-xs"
            >
              Got It
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
