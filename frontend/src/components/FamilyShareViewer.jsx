import React, { useEffect, useState, useRef } from 'react';
import { MapPin, RefreshCw, ShieldAlert, ArrowLeft, Clock, AlertTriangle } from 'lucide-react';
import { api } from '../api/client';
import MapView from './MapView';

const STALE_THRESHOLD_MS = 120000; // 2 minutes

export default function FamilyShareViewer({ token, onBackHome }) {
  const [loading, setLoading] = useState(true);
  const [shareState, setShareState] = useState(null);
  const intervalRef = useRef(null);

  const fetchShare = async () => {
    setLoading(true);
    try {
      const res = await api.getFamilyShare(token);
      const terminal =
        res.link_status === 'expired' ||
        res.link_status === 'revoked' ||
        res.link_status === 'unavailable' ||
        res.status === 404 ||
        res.status === 410;

      if (terminal) {
        // Clear any previously cached coordinates & stop polling permanently
        setShareState({
          success: false,
          coordinates_available: false,
          link_status: res.link_status || (res.status === 404 ? 'unavailable' : 'expired'),
          detail: res.detail || 'Location sharing has stopped or expired.',
        });
        if (intervalRef.current) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
      } else {
        setShareState(res);
      }
    } catch {
      setShareState((prev) => ({
        success: false,
        coordinates_available: false,
        link_status: 'network_error',
        detail: 'Network error: unable to reach server. Tap refresh to retry.',
        lastKnownAt: prev?.share?.updated_at || null,
      }));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchShare();
    intervalRef.current = setInterval(fetchShare, 15000);
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [token]);

  const share = shareState?.share;
  const available = Boolean(shareState?.success && shareState?.coordinates_available && share);
  const updatedMs = share?.updated_at ? new Date(share.updated_at).getTime() : 0;
  const isStale = available && updatedMs > 0 && Date.now() - updatedMs > STALE_THRESHOLD_MS;

  const statusHeading =
    shareState?.link_status === 'revoked'
      ? 'Sharing Stopped'
      : shareState?.link_status === 'expired'
      ? 'Share Link Expired'
      : shareState?.link_status === 'network_error'
      ? 'Connection Error'
      : 'Link Unavailable';

  return (
    <div className="min-h-screen bg-[#FFF9F5] text-[#202124] flex items-center justify-center p-4">
      <div className="raksha-card max-w-lg w-full p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-display text-lg font-extrabold">Family Live Location Share</h1>
            <p className="text-[11px] text-[#737373]">Token-protected traveller location view</p>
          </div>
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
          <span>Anyone with this private link can view the shared location until the traveller stops sharing or the link expires.</span>
        </div>

        {loading && !shareState ? (
          <p className="text-xs text-[#737373]">Checking share link...</p>
        ) : available ? (
          <div className="space-y-3">
            {/* Interactive Tracking Map (with automatic 2D fallback) */}
            <div className="h-56 w-full rounded-2xl overflow-hidden border border-[#F0E5DD]">
              <MapView
                regionCenter={[Number(share.lon), Number(share.lat)]}
                userGpsCoords={[Number(share.lon), Number(share.lat)]}
                fitToRegionOnly
              />
            </div>

            {isStale && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-[11px] text-amber-900 flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Tracking paused / stale GPS — last update was over 2 minutes ago.</span>
              </div>
            )}

            <div className="p-4 rounded-2xl bg-[#FFF9F5] border border-[#F0E5DD] space-y-1.5 text-xs">
              <div className={`flex items-center gap-2 font-bold ${isStale ? 'text-amber-700' : 'text-emerald-700'}`}>
                <MapPin className="w-4 h-4" />
                <span>{isStale ? 'Last Known Location (Stale)' : 'Live Location Active'}</span>
              </div>
              <div className="font-mono text-sm font-bold text-[#202124]">
                {Number(share.lat).toFixed(5)}, {Number(share.lon).toFixed(5)}
              </div>
              {share.accuracy_m != null && (
                <div className="text-[#737373]">Accuracy: ±{Math.round(share.accuracy_m)} m</div>
              )}
              <div className="flex items-center gap-1.5 text-[#737373]">
                <Clock className="w-3.5 h-3.5" />
                <span>Last GPS update: {new Date(share.updated_at).toLocaleString()}</span>
              </div>
              {share.expires_at && (
                <div className="text-[#737373]">
                  Link expires: {new Date(share.expires_at).toLocaleString()}
                </div>
              )}
              {share.destination_name && (
                <div className="text-[#202124]">
                  Destination: <b>{share.destination_name}</b> {share.eta_text ? `(${share.eta_text})` : ''}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-900 space-y-1">
            <div className="font-bold">{statusHeading}</div>
            <div>{shareState?.detail || 'Location sharing has stopped or expired. Coordinates are unavailable.'}</div>
          </div>
        )}

        <button
          type="button"
          onClick={() => onBackHome(available ? [Number(share.lon), Number(share.lat)] : null)}
          className="w-full py-2.5 rounded-xl raksha-btn-primary text-xs font-bold flex items-center justify-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{available ? 'Open Shared Location on RakshaPath Map' : 'Open RakshaPath Map'}</span>
        </button>
      </div>
    </div>
  );
}
