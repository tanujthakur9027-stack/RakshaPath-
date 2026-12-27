import React from 'react';
import { RefreshCw, AlertTriangle, MapPin, Navigation } from 'lucide-react';
import { getDisplayEta, getRouteState } from '../api/reportUtils';

/**
 * Lightweight 2D SVG map & text-based route fallback when WebGL2 is unsupported
 * or MapLibre GL fails to initialize.
 */
export default function Fallback2DMap({
  regionCenter = [80.9462, 26.8467],
  routeData = null,
  hospitals = [],
  incidents = [],
  originCoords = null,
  destCoords = null,
  originName = 'Origin',
  destName = 'Destination',
  userGpsCoords = null,
  mapError = 'Interactive 3D/WebGL2 map is unavailable on this device.',
  onRetry = () => {},
}) {
  const safeCoords = routeData?.safe_corridor?.coordinates || [];
  const naiveCoords = routeData?.shortest_naive?.coordinates || [];

  // Collect all points to compute bounding box
  const allPoints = [
    ...safeCoords,
    ...naiveCoords,
    ...(originCoords ? [originCoords] : []),
    ...(destCoords ? [destCoords] : []),
    ...(userGpsCoords ? [userGpsCoords] : []),
    ...(hospitals || []).filter((h) => h.lon != null && h.lat != null).map((h) => [h.lon, h.lat]),
    ...(incidents || []).filter((i) => i.lon != null && i.lat != null).map((i) => [i.lon, i.lat]),
  ];

  const center = allPoints.length > 0 ? allPoints[0] : regionCenter;
  let minLon = center[0] - 0.03;
  let maxLon = center[0] + 0.03;
  let minLat = center[1] - 0.03;
  let maxLat = center[1] + 0.03;

  if (allPoints.length > 0) {
    const lons = allPoints.map((p) => Number(p[0])).filter(Number.isFinite);
    const lats = allPoints.map((p) => Number(p[1])).filter(Number.isFinite);
    if (lons.length && lats.length) {
      minLon = Math.min(...lons);
      maxLon = Math.max(...lons);
      minLat = Math.min(...lats);
      maxLat = Math.max(...lats);
    }
  }

  const padLon = Math.max((maxLon - minLon) * 0.18, 0.008);
  const padLat = Math.max((maxLat - minLat) * 0.18, 0.008);
  minLon -= padLon;
  maxLon += padLon;
  minLat -= padLat;
  maxLat += padLat;

  const W = 600;
  const H = 340;
  const project = ([lon, lat]) => {
    const x = ((lon - minLon) / (maxLon - minLon || 1)) * (W - 40) + 20;
    const y = H - (((lat - minLat) / (maxLat - minLat || 1)) * (H - 40) + 20);
    return [x, y];
  };

  const toPolylinePoints = (coords) =>
    coords
      .filter((c) => Array.isArray(c) && c.length >= 2)
      .map((c) => project(c).join(','))
      .join(' ');

  const routeState = getRouteState(routeData);
  const steps = routeData?.turn_by_turn || routeData?.instructions || routeData?.steps || [];

  return (
    <div className="w-full h-full flex flex-col bg-[#FFF9F5] border border-[#F0E5DD] overflow-y-auto">
      {/* Status & Retry Banner */}
      <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            <b>2D Fallback Map:</b> {mapError}
          </span>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="px-3 py-1 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 font-bold flex items-center gap-1.5 transition"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry Map</span>
        </button>
      </div>

      {/* 2D SVG Canvas */}
      <div className="relative flex-1 min-h-[200px] bg-white">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-full" role="img" aria-label="2D Fallback Route Map">
          <defs>
            <pattern id="raksha-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#F0E5DD" strokeWidth="0.8" />
            </pattern>
          </defs>
          <rect width={W} height={H} fill="url(#raksha-grid)" />

          {naiveCoords.length > 1 && (
            <polyline
              fill="none"
              stroke="#64748B"
              strokeWidth="3"
              strokeDasharray="6 4"
              points={toPolylinePoints(naiveCoords)}
            />
          )}

          {safeCoords.length > 1 && (
            <polyline
              fill="none"
              stroke="#F28C45"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={toPolylinePoints(safeCoords)}
            />
          )}

          {(hospitals || []).slice(0, 12).map((h, i) => {
            if (h.lon == null || h.lat == null) return null;
            const [cx, cy] = project([h.lon, h.lat]);
            return (
              <g key={`h-${i}`} transform={`translate(${cx},${cy})`}>
                <circle r="7" fill="#059669" stroke="#fff" strokeWidth="2" />
                <text x="0" y="3.5" textAnchor="middle" fill="#fff" fontSize="10" fontWeight="bold">+</text>
              </g>
            );
          })}

          {(incidents || []).slice(0, 15).map((inc, i) => {
            if (inc.lon == null || inc.lat == null) return null;
            const [cx, cy] = project([inc.lon, inc.lat]);
            const rc = String(inc.risk_category || (inc.severity === 'Critical' || inc.severity === 'P1' ? 'RED' : inc.severity === 'High' || inc.severity === 'P2' ? 'ORANGE' : 'YELLOW')).toUpperCase();
            const colorMap = { RED: '#DC2626', ORANGE: '#EA580C', YELLOW: '#CA8A04', GREEN: '#16A34A', GREY: '#6B7280' };
            const symMap = { RED: '✖', ORANGE: '▲', YELLOW: '◆', GREEN: '●', GREY: '?' };
            return (
              <g key={`inc-${i}`} transform={`translate(${cx},${cy})`}>
                <circle r="8" fill={colorMap[rc] || '#6B7280'} stroke="#fff" strokeWidth="2" />
                <text x="0" y="3.5" textAnchor="middle" fill="#fff" fontSize="9" fontWeight="bold">{symMap[rc] || '?'}</text>
              </g>
            );
          })}

          {originCoords && (() => {
            const [cx, cy] = project(originCoords);
            return (
              <g transform={`translate(${cx},${cy})`}>
                <circle r="9" fill="#10B981" stroke="#fff" strokeWidth="2.5" />
                <text x="12" y="4" fill="#065F46" fontSize="11" fontWeight="bold">{originName}</text>
              </g>
            );
          })()}

          {destCoords && (() => {
            const [cx, cy] = project(destCoords);
            return (
              <g transform={`translate(${cx},${cy})`}>
                <circle r="9" fill="#E11D48" stroke="#fff" strokeWidth="2.5" />
                <text x="12" y="4" fill="#9F1239" fontSize="11" fontWeight="bold">{destName}</text>
              </g>
            );
          })()}

          {userGpsCoords && (() => {
            const [cx, cy] = project(userGpsCoords);
            return (
              <g transform={`translate(${cx},${cy})`}>
                <circle r="8" fill="#0284C7" stroke="#fff" strokeWidth="2.5" />
                <text x="11" y="4" fill="#0369A1" fontSize="10" fontWeight="bold">Your GPS</text>
              </g>
            );
          })()}
        </svg>
        <div className="px-3 py-1.5 bg-[#FFF9F5] border-t border-[#F0E5DD] flex flex-wrap items-center gap-2 text-[10px] font-bold">
          <span className="text-[#737373] uppercase">Road Risk Key:</span>
          <span className="text-red-700">✖ Closed/High</span>
          <span className="text-orange-700">▲ Hazard</span>
          <span className="text-yellow-800">◆ Caution</span>
          <span className="text-emerald-700">● Clear Data</span>
          <span className="text-slate-600">? Unknown</span>
        </div>
      </div>

      {/* Text-Based Route Directions Fallback */}
      {routeData && (
        <div className="p-3.5 bg-[#FFF9F5] border-t border-[#F0E5DD] text-xs space-y-2">
          <div className="flex items-center justify-between font-bold text-[#202124]">
            <span className="flex items-center gap-1.5">
              <Navigation className="w-3.5 h-3.5 text-[#F28C45]" />
              Text Route Summary ({routeState === 'blocked' ? 'Blocked' : routeState === 'caution' ? 'Caution' : 'Recommended'})
            </span>
            <span className="font-mono text-[#E87532]">
              {routeData.safe_distance_km != null ? `${Number(routeData.safe_distance_km).toFixed(1)} km` : ''}{' '}
              {getDisplayEta(routeData) ? `• ${getDisplayEta(routeData)}` : ''}
            </span>
          </div>
          <div className="flex items-center gap-2 text-[#737373]">
            <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>
              <b>From:</b> {originName} → <b>To:</b> {destName}
            </span>
          </div>
          {Array.isArray(steps) && steps.length > 0 && (
            <ol className="list-decimal list-inside space-y-1 text-[#202124] max-h-24 overflow-y-auto pt-1 border-t border-[#F0E5DD]">
              {steps.slice(0, 6).map((st, idx) => (
                <li key={idx}>{typeof st === 'string' ? st : st.instruction || st.text || JSON.stringify(st)}</li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
