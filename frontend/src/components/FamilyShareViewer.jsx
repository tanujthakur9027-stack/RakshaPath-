import React, { useEffect, useState } from 'react';
import { MapPin, RefreshCw, ShieldAlert, ArrowLeft, Clock } from 'lucide-react';
import { api } from '../api/client';

export default function FamilyShareViewer({ token, onBackHome }) {
  const [loading, setLoading] = useState(true);
  const [shareState, setShareState] = useState(null);

  const fetchShare = async () => {
    setLoading(true);
    try {
      const res = await api.getFamilyShare(token);
      setShareState(res);
    } catch {
      setShareState({ success: false, coordinates_available: false, detail: 'Unable to reach server.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchShare();
    const tId = setInterval(fetchShare, 15000);
    return () => clearInterval(tId);
  }, [token]);

  const share = shareState?.share;
  const available = Boolean(shareState?.success && shareState?.coordinates_available && share);

  return (
    <div className="min-h-screen bg-[#FFF9F5] text-[#202124] flex items-center justify-center p-4">
      <div className="raksha-card max-w-md w-full p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="font-display text-lg font-extrabold">Live Trip Share</h1>
          <button
            type="button"
            onClick={fetchShare}
            className="p-2 rounded-xl bg-[#FFF9F5] border border-[#F0E5DD] text-[#E87532]"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <span>Anyone with this private link can view the shared coordinates until the trip ends or expires.</span>
        </div>

        {loading && !shareState ? (
          <p className="text-xs text-[#737373]">Checking share link...</p>
        ) : available ? (
          <div className="p-4 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] space-y-2 text-xs">
            <div className="flex items-center gap-2 font-bold text-emerald-700">
              <MapPin className="w-4 h-4" />
              <span>Coordinates Active</span>
            </div>
            <div className="font-mono text-sm font-bold text-[#202124]">
              {Number(share.lat).toFixed(5)}, {Number(share.lon).toFixed(5)}
            </div>
            {share.accuracy_m != null && (
              <div className="text-[#737373]">Accuracy: ±{Math.round(share.accuracy_m)} m</div>
            )}
            <div className="flex items-center gap-1.5 text-[#737373]">
              <Clock className="w-3.5 h-3.5" />
              <span>Last updated: {new Date(share.updated_at).toLocaleString()}</span>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-900 space-y-1">
            <div className="font-bold">Coordinates Unavailable</div>
            <div>{shareState?.detail || 'Location sharing has stopped or expired.'}</div>
          </div>
        )}

        <button
          type="button"
          onClick={onBackHome}
          className="w-full py-2.5 rounded-xl raksha-btn-primary text-xs font-bold flex items-center justify-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Open RakshaPath Map</span>
        </button>
      </div>
    </div>
  );
}
