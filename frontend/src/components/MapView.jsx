import React, { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import {
  Layers,
  Compass,
  Maximize2,
  Minimize2,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Info,
  MapPin,
  Satellite,
  Map as MapIcon
} from 'lucide-react';
import { getRouteLegend, getRouteState } from '../api/reportUtils';

import Fallback2DMap from './Fallback2DMap';

export function isWebGL2Supported() {
  try {
    const canvas = document.createElement('canvas');
    return !!(window.WebGL2RenderingContext && canvas.getContext('webgl2'));
  } catch {
    return false;
  }
}

class MapErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMsg: '' };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, errorMsg: error?.message || 'Map rendering failed.' };
  }
  render() {
    if (this.state.hasError) {
      return this.props.fallback(this.state.errorMsg, () => this.setState({ hasError: false, errorMsg: '' }));
    }
    return this.props.children;
  }
}

if (maplibregl.setWorkerUrl) {
  maplibregl.setWorkerUrl(maplibreWorkerUrl);
}

export default function MapView({
  roadOnly = false,
  regionCenter = [80.9462, 26.8467],
  routeData = null,
  hospitals = [],
  fleet = [],
  incidents = [],
  selectedIncident = null,
  onSelectIncident,
  originCoords = null,
  destCoords = null,
  originName = 'Origin',
  destName = 'Destination',
  vehicleLivePos = null,
  userGpsCoords = null,
  vehicleProfile,
  highlightAlternative = false,
  fitToRegionOnly = false,
}) {
  const mapContainer = useRef(null);
  const map = useRef(null);
  const markersRef = useRef({ hospitals: [], fleet: [], incidents: [], endpoints: [], vehicleBeacon: null });
  const [activePopupInfo, setActivePopupInfo] = useState(null);
  const [mapStyleMode, setMapStyleMode] = useState('street'); // 'street' | 'satellite'
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [showMobileLegend, setShowMobileLegend] = useState(false);
  const [mapError, setMapError] = useState(null);
  const [tileWarning, setTileWarning] = useState(false);
  const [ready, setReady] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  // 1. Initialize MapLibre with WebGL2 capability check & error isolation
  useEffect(() => {
    if (map.current) return;

    if (!isWebGL2Supported()) {
      setMapError('WebGL2 is not supported or disabled in this browser.');
      return;
    }

    try {
      map.current = new maplibregl.Map({
      container: mapContainer.current,
      style: {
        version: 8,
        sources: {
          'osm-tiles': {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '&copy; OpenStreetMap contributors',
          },
          'satellite-tiles': {
            type: 'raster',
            tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
            tileSize: 256,
            attribution: '&copy; Esri World Imagery',
          },
        },
        layers: [
          {
            id: 'satellite-tiles-layer',
            type: 'raster',
            source: 'satellite-tiles',
            minzoom: 0,
            maxzoom: 19,
            layout: { visibility: 'none' },
          },
          {
            id: 'osm-tiles-layer',
            type: 'raster',
            source: 'osm-tiles',
            minzoom: 0,
            maxzoom: 19,
            paint: {
              'raster-brightness-max': 1.0,
              'raster-contrast': 0.04,
              'raster-saturation': -0.1,
            },
            layout: { visibility: 'visible' },
          },
        ],
      },
      center: regionCenter,
      zoom: 12.5,
      pitch: 10,
    });

    map.current.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'bottom-right');

    map.current.on('error', (e) => {
      const msg = String(e?.error?.message || '');
      if (msg.toLowerCase().includes('webgl')) {
        setMapError('WebGL2 context was lost or unavailable.');
      } else if (e?.sourceId) {
        setTileWarning(true);
      }
    });

    map.current.on('load', () => {
      setReady(true);
      // 1. Alternative / Direct Naive Route (Subtle Slate Dashed)
      map.current.addSource('naive-route', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.current.addLayer({
        id: 'naive-route-line',
        type: 'line',
        source: 'naive-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-width': 4,
          'line-color': '#64748B',
          'line-dasharray': [2.5, 2],
          'line-opacity': 0.78,
        },
      });

      // 2. Recommended Safe Route Highlight (Primary Orange #F28C45 with Peach Glow)
      map.current.addSource('safe-corridor', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.current.addLayer({
        id: 'safe-corridor-glow',
        type: 'line',
        source: 'safe-corridor',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-width': 12,
          'line-color': '#F6B17A',
          'line-opacity': 0.45,
        },
      });
      map.current.addLayer({
        id: 'safe-corridor-line',
        type: 'line',
        source: 'safe-corridor',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-width': 6,
          'line-color': '#F28C45',
          'line-opacity': 0.98,
        },
      });
    });
    } catch (err) {
      setMapError(err?.message || 'Unable to initialize interactive map.');
    }

    return () => {
      if (map.current) {
        map.current.remove();
        map.current = null;
      }
    };
  }, [retryNonce]);

  // 2. Toggle Map Base Layer (Street vs Satellite) + Alternative Route Emphasis
  useEffect(() => {
    if (!map.current) return;
    const isSat = mapStyleMode === 'satellite';
    if (map.current.getLayer('satellite-tiles-layer')) {
      map.current.setLayoutProperty('satellite-tiles-layer', 'visibility', isSat ? 'visible' : 'none');
    }
    if (map.current.getLayer('osm-tiles-layer')) {
      map.current.setLayoutProperty('osm-tiles-layer', 'visibility', isSat ? 'none' : 'visible');
    }
    if (map.current.getLayer('naive-route-line')) {
      map.current.setPaintProperty('naive-route-line', 'line-color', highlightAlternative ? '#334155' : '#64748B');
      map.current.setPaintProperty('naive-route-line', 'line-width', highlightAlternative ? 5.5 : 3.5);
      map.current.setPaintProperty('naive-route-line', 'line-opacity', highlightAlternative ? 0.95 : 0.72);
    }
  }, [mapStyleMode, highlightAlternative]);

  // 3. Pan/FlyTo when regionCenter changes
  useEffect(() => {
    if (!map.current) return;
    map.current.flyTo({
      center: regionCenter,
      zoom: 12.5,
      essential: true,
      duration: 1200
    });
  }, [regionCenter]);

  // 4. Update Routes (Safe Corridor & Naive Path)
  useEffect(() => {
    if (!map.current) return;
    const safeSrc = map.current.getSource('safe-corridor');
    const naiveSrc = map.current.getSource('naive-route');

    const isOutOfCoverage =
      Number(routeData?.straight_line_km || 0) > 50 ||
      Boolean(routeData?.out_of_coverage);
    if (map.current.getLayer('safe-corridor-line')) {
      map.current.setPaintProperty('safe-corridor-line', 'line-color', isOutOfCoverage ? '#64748b' : '#F28C45');
      map.current.setPaintProperty('safe-corridor-line', 'line-dasharray', isOutOfCoverage ? [4, 3] : [1, 0]);
    }

    if (safeSrc && routeData?.safe_corridor?.coordinates) {
      safeSrc.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: {
              type: 'LineString',
              coordinates: routeData.safe_corridor.coordinates,
            },
          },
        ],
      });
    } else if (safeSrc) {
      safeSrc.setData({ type: 'FeatureCollection', features: [] });
    }

    if (naiveSrc && routeData?.shortest_naive?.coordinates) {
      naiveSrc.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: {
              type: 'LineString',
              coordinates: routeData.shortest_naive.coordinates,
            },
          },
        ],
      });
    } else if (naiveSrc) {
      naiveSrc.setData({ type: 'FeatureCollection', features: [] });
    }

    // Auto-fit bounds: when fitToRegionOnly is true (e.g. Alerts/Crew map with out-of-region dest), fit to regionCenter
    if (fitToRegionOnly && Array.isArray(regionCenter) && regionCenter.length === 2) {
      map.current.flyTo({ center: regionCenter, zoom: 11.5, duration: 900 });
    } else if (
      routeData?.safe_corridor?.coordinates?.length > 1 ||
      (originCoords && destCoords)
    ) {
      try {
        const bounds = new maplibregl.LngLatBounds();
        if (originCoords) bounds.extend(originCoords);
        if (destCoords) bounds.extend(destCoords);
        (routeData?.safe_corridor?.coordinates || []).forEach((coord) => bounds.extend(coord));
        if (routeData?.shortest_naive?.coordinates) {
          routeData.shortest_naive.coordinates.forEach((coord) => bounds.extend(coord));
        }
        map.current.fitBounds(bounds, { padding: 90, maxZoom: 15, duration: 1000 });
      } catch (e) {
        console.error('FitBounds error:', e);
      }
    }
  }, [routeData, originCoords, destCoords, ready]);

  // 5. Update Live Vehicle GPS Beacon Marker
  useEffect(() => {
    if (!map.current) return;

    if (markersRef.current.vehicleBeacon) {
      markersRef.current.vehicleBeacon.remove();
      markersRef.current.vehicleBeacon = null;
    }

    if (vehicleLivePos) {
      const el = document.createElement('div');
      el.className =
        'flex items-center justify-center w-9 h-9 rounded-full bg-cyan-500 border-2 border-white shadow-2xl shadow-cyan-400 ring-4 ring-cyan-400/50 transform animate-pulse cursor-pointer';
      const icon = vehicleProfile?.is_amphibious ? '🚤' : '🚑';
      el.innerHTML = `<span style="font-size: 16px;">${icon}</span>`;

      const beaconMarker = new maplibregl.Marker({ element: el })
        .setLngLat(vehicleLivePos)
        .addTo(map.current);

      markersRef.current.vehicleBeacon = beaconMarker;
    }
  }, [vehicleLivePos, vehicleProfile]);

  // 6. Update Static Markers (Hospitals, Fleet, Incidents, Endpoints)
  useEffect(() => {
    if (!map.current) return;

    // Clear existing markers
    markersRef.current.hospitals.forEach((m) => m.remove());
    markersRef.current.fleet.forEach((m) => m.remove());
    markersRef.current.incidents.forEach((m) => m.remove());
    markersRef.current.endpoints.forEach((m) => m.remove());
    markersRef.current = {
      ...markersRef.current,
      hospitals: [],
      fleet: [],
      incidents: [],
      endpoints: []
    };

    // 1. Hospital / Shelter Markers (offset overlapping markers so icons never stack)
    const placedHospitalCoords = [];
    (Array.isArray(hospitals) ? hospitals : []).forEach((h) => {
      if (h.lat == null || h.lon == null) return;
      let plotLon = Number(h.lon);
      let plotLat = Number(h.lat);
      const overlapCount = placedHospitalCoords.filter(
        ([lx, ly]) => Math.hypot(lx - plotLon, ly - plotLat) < 0.0005
      ).length;
      if (overlapCount > 0) {
        const angle = overlapCount * (Math.PI / 3);
        plotLon += Math.cos(angle) * 0.00055;
        plotLat += Math.sin(angle) * 0.00055;
      }
      placedHospitalCoords.push([plotLon, plotLat]);
      const el = document.createElement('div');
      el.className =
        'flex items-center justify-center w-8 h-8 rounded-full bg-slate-900 border-2 border-emerald-400 text-emerald-400 font-bold shadow-lg shadow-emerald-950/60 cursor-pointer transform hover:scale-110 transition-transform';
      el.innerHTML = `<span style="font-size: 15px;">🏥</span>`;

      const popup = new maplibregl.Popup({ offset: 15, closeButton: false }).setHTML(`
        <div style="background:#0f172a; color:#f8fafc; padding:10px 14px; border-radius:10px; border:1px solid #1e293b; font-family:sans-serif; min-width:200px;">
          <div style="font-weight:700; font-size:13px; color:#34d399; margin-bottom:4px;">${h.name}</div>
          <div style="font-size:12px; color:#94a3b8; margin-bottom:6px;">Emergency Relief & Medical Hub</div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:4px; font-size:12px;">
            <div style="background:#1e293b; padding:4px 6px; border-radius:4px;">Trauma Beds: <b style="color:#38bdf8;">${h.beds_trauma_avail ?? 'Unknown'}</b></div>
            <div style="background:#1e293b; padding:4px 6px; border-radius:4px;">ICU Beds: <b style="color:#a78bfa;">${h.beds_icu_avail ?? 'Unknown'}</b></div>
            <div style="background:#1e293b; padding:4px 6px; border-radius:4px; grid-column:span 2;">General Beds: <b style="color:#4ade80;">${h.beds_general_avail ?? 'Unknown'}</b></div>
          </div>
        </div>
      `);

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([plotLon, plotLat])
        .setPopup(popup)
        .addTo(map.current);

      markersRef.current.hospitals.push(marker);
    });

    // 2. Fleet Unit Markers
    (Array.isArray(fleet) ? fleet : []).forEach((v) => {
      if (v.lat == null || v.lon == null) return;
      const el = document.createElement('div');
      const vStatus = v.crew_status || v.status || 'available';
      const isAvailable = vStatus.toUpperCase() === 'AVAILABLE';
      const vType = v.class_id || v.unit_type || 'ambulance';
      const icon = (vType === 'flood_boat' || vType === 'boat_truck')
        ? '🚤'
        : vType === 'fire_tender'
        ? '🚒'
        : (vType === 'ndrf_truck' || vType === 'rescue_truck')
        ? '🚜'
        : vType === 'rapid_response'
        ? '🚙'
        : '🚑';

      el.className = `flex items-center justify-center w-7 h-7 rounded-lg bg-slate-900 border-2 ${
        v.live_gps_available ? 'border-emerald-400 ring-2 ring-emerald-400/40' : 'border-cyan-400'
      } shadow-md cursor-pointer transform hover:scale-110 transition-transform`;
      el.innerHTML = `<span style="font-size: 13px;">${icon}</span>`;

      const popup = new maplibregl.Popup({ offset: 12, closeButton: false }).setHTML(`
        <div style="background:#0f172a; color:#f8fafc; padding:8px 12px; border-radius:8px; border:1px solid #1e293b; font-size:12px;">
          <div style="font-weight:700; color:#38bdf8;">${v.display_name || v.name || v.unit_id || v.id}</div>
          <div style="font-size:10px; color:#94a3b8; text-transform:uppercase;">${vType} • ${v.live_gps_available ? 'LIVE GPS' : 'STATION BASE'}</div>
          <div style="margin-top:4px; font-size:11px;">Status: <b style="color:${isAvailable ? '#34d399' : '#fbbf24'};">${vStatus}</b></div>
          ${v.current_eta_minutes != null ? `<div style="font-size:11px; color:#38bdf8;">Live ETA: <b>${v.current_eta_minutes} min</b></div>` : ''}
          <div style="font-size:11px; color:#cbd5e1;">Clearance: <b>${v.safe_wading_depth_m ? Math.round(v.safe_wading_depth_m * 100) : (v.clearance_cm || 30)}cm</b></div>
        </div>
      `);

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([v.lon, v.lat])
        .setPopup(popup)
        .addTo(map.current);

      markersRef.current.fleet.push(marker);
    });

    // 3. Incident Markers (5-Colour Risk Classification + Colour-blind Icons)
    (Array.isArray(incidents) ? incidents : []).forEach((inc) => {
      if (inc.lat == null || inc.lon == null) return;
      const riskCat = String(inc.risk_category || (
        inc.severity === 'Critical' || inc.severity === 'P1' ? 'RED' :
        inc.severity === 'High' || inc.severity === 'P2' ? 'ORANGE' : 'YELLOW'
      )).toUpperCase();
      if (riskFilter !== 'ALL' && riskCat !== riskFilter) return;

      const isSelected = selectedIncident && selectedIncident.id === inc.id;
      const el = document.createElement('div');
      const colorMap = {
        RED: { bg: '#DC2626', sym: '✖', label: 'High Risk / Confirmed Closure' },
        ORANGE: { bg: '#EA580C', sym: '▲', label: 'Warning / Reported Hazard' },
        YELLOW: { bg: '#CA8A04', sym: '◆', label: 'Caution / Elevated Risk' },
        GREEN: { bg: '#16A34A', sym: '●', label: 'No Active Hazard Reported' },
        GREY: { bg: '#6B7280', sym: '?', label: 'Unknown / Insufficient Data' },
      };
      const meta = colorMap[riskCat] || colorMap.GREY;

      el.className = `relative flex items-center justify-center w-7 h-7 rounded-full text-white font-bold cursor-pointer transition-transform border border-white shadow ${
        isSelected ? 'scale-125 ring-4 ring-cyan-400' : 'hover:scale-110'
      }`;
      el.style.backgroundColor = meta.bg;
      el.title = `${meta.label}: ${inc.title || inc.incident_type || 'Hazard'}`;
      el.innerHTML = `
        <span style="font-size: 11px; line-height:1;">${meta.sym}</span>
        ${riskCat === 'RED' ? '<div class="absolute inset-0 rounded-full animate-ping opacity-75" style="background-color:#DC2626;"></div>' : ''}
      `;

      const srcName = inc.source_name || inc.source_id || (inc.is_synthetic ? 'Simulation' : 'Citizen / Field Report');
      const verStatus = inc.verification_status || inc.status || 'Reported';
      const obsTime = inc.observed_at || inc.created_at ? new Date(inc.observed_at || inc.created_at).toLocaleString() : 'Unknown';
      const popup = new maplibregl.Popup({ offset: 12, closeButton: false }).setHTML(`
        <div style="background:#0f172a; color:#f8fafc; padding:10px 12px; border-radius:10px; border:1px solid #1e293b; font-size:11px; min-width:210px; max-width:260px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
            <span style="font-weight:800; color:${meta.bg};">${meta.sym} ${riskCat}</span>
            <span style="font-size:10px; background:#1e293b; padding:2px 6px; border-radius:99px; color:#cbd5e1;">${verStatus}</span>
          </div>
          <div style="font-weight:700; color:#f8fafc; margin-top:4px; font-size:12px;">${inc.title || inc.incident_type || 'Hazard'}</div>
          <div style="font-size:10px; color:#94a3b8; margin-top:2px;">Road: ${inc.affected_road || 'Local corridor'} • (${Number(inc.lat).toFixed(4)}, ${Number(inc.lon).toFixed(4)})</div>
          <div style="font-size:10px; color:#cbd5e1; margin-top:4px;">Source: <b>${srcName}</b></div>
          <div style="font-size:10px; color:#94a3b8;">Observed: ${obsTime}</div>
          <div style="font-size:11px; color:#fde68a; margin-top:4px;">${inc.recommended_action || inc.description || 'Exercise caution and check alternatives.'}</div>
        </div>
      `);

      el.onclick = () => {
        if (onSelectIncident) onSelectIncident(inc);
      };

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([inc.lon, inc.lat])
        .setPopup(popup)
        .addTo(map.current);

      markersRef.current.incidents.push(marker);
    });

    // 4. Origin & Destination Markers
    if (originCoords) {
      const elOrigin = document.createElement('div');
      elOrigin.className = 'flex items-center justify-center w-8 h-8 rounded-full bg-emerald-500 border-2 border-white text-white font-bold shadow-xl';
      elOrigin.innerHTML = '🟢';
      const originMarker = new maplibregl.Marker({ element: elOrigin })
        .setLngLat(originCoords)
        .setPopup(new maplibregl.Popup({ offset: 12, closeButton: false }).setHTML(`<div style="background:#fff;color:#065f46;padding:6px 10px;border-radius:8px;border:1px solid #a7f3d0;font-size:11px;font-weight:700;">Origin: ${originName}</div>`))
        .addTo(map.current);
      markersRef.current.endpoints.push(originMarker);
    }

    if (destCoords) {
      const elDest = document.createElement('div');
      elDest.className = 'flex items-center justify-center w-8 h-8 rounded-full bg-rose-600 border-2 border-white text-white font-bold shadow-xl';
      elDest.innerHTML = '🏁';
      const destMarker = new maplibregl.Marker({ element: elDest })
        .setLngLat(destCoords)
        .setPopup(new maplibregl.Popup({ offset: 12, closeButton: false }).setHTML(`<div style="background:#fff;color:#9f1239;padding:6px 10px;border-radius:8px;border:1px solid #fecdd3;font-size:11px;font-weight:700;">Destination: ${destName}</div>`))
        .addTo(map.current);
      markersRef.current.endpoints.push(destMarker);
    }

    const gpsDifferentFromOrigin =
      userGpsCoords &&
      (!originCoords ||
        Math.hypot(userGpsCoords[0] - originCoords[0], userGpsCoords[1] - originCoords[1]) > 0.0006);

    if (gpsDifferentFromOrigin) {
      const elGps = document.createElement('div');
      elGps.className = 'flex flex-col items-center cursor-pointer';
      elGps.innerHTML = `
        <div class="flex items-center justify-center w-8 h-8 rounded-full bg-sky-600 border-2 border-white text-white font-bold shadow-xl ring-4 ring-sky-400/40">📍</div>
        <span style="margin-top:2px;background:#0369a1;color:#fff;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.2);">Your GPS</span>
      `;
      const gpsMarker = new maplibregl.Marker({ element: elGps })
        .setLngLat(userGpsCoords)
        .setPopup(new maplibregl.Popup({ offset: 12, closeButton: false }).setHTML('<div style="background:#fff;color:#0369a1;padding:6px 10px;border-radius:8px;border:1px solid #bae6fd;font-size:11px;font-weight:700;">Your Live GPS Location</div>'))
        .addTo(map.current);
      markersRef.current.endpoints.push(gpsMarker);
    }
  }, [hospitals, fleet, incidents, selectedIncident, originCoords, destCoords, userGpsCoords]);

  // Fullscreen toggle
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      mapContainer.current?.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  };

  const handleRetryMap = () => {
    if (map.current) {
      try { map.current.remove(); } catch {}
      map.current = null;
    }
    setMapError(null);
    setTileWarning(false);
    setRetryNonce((n) => n + 1);
  };

  if (roadOnly) return mapError ? <p>Map unavailable</p> : <>
    {tileWarning && <p>Map tiles unavailable or incomplete</p>}
    <div ref={mapContainer} className="w-full h-full" />
  </>;
  if (mapError) {
    return (
      <Fallback2DMap
        regionCenter={regionCenter}
        routeData={routeData}
        hospitals={hospitals}
        incidents={incidents}
        originCoords={originCoords}
        destCoords={destCoords}
        originName={originName}
        destName={destName}
        userGpsCoords={userGpsCoords}
        mapError={mapError}
        onRetry={handleRetryMap}
      />
    );
  }

  return (
    <MapErrorBoundary
      fallback={(errMsg, resetBoundary) => (
        <Fallback2DMap
          regionCenter={regionCenter}
          routeData={routeData}
          hospitals={hospitals}
          incidents={incidents}
          originCoords={originCoords}
          destCoords={destCoords}
          originName={originName}
          destName={destName}
          userGpsCoords={userGpsCoords}
          mapError={errMsg}
          onRetry={() => {
            resetBoundary();
            handleRetryMap();
          }}
        />
      )}
    >
      <div className="relative w-full h-full overflow-hidden bg-[#FFF9F5]">
        {/* Map Element */}
        <div ref={mapContainer} className="w-full h-full" />

        {tileWarning && (
          <div className="absolute top-3 left-3 z-10 max-w-xs bg-amber-50/95 border border-amber-200 rounded-xl px-3 py-2 text-[11px] text-amber-900 shadow-md flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>Map tiles failed to load. Check network or retry.</span>
            <button type="button" onClick={handleRetryMap} className="font-bold underline shrink-0">
              Retry
            </button>
          </div>
        )}

      {/* Top-Right Map Layer & View Controls */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-2 select-none">
        <div className="bg-white/95 backdrop-blur-md border border-[#F0E5DD] rounded-xl p-1 flex items-center gap-1 shadow-md">
          <button
            onClick={() => setMapStyleMode('street')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition ${
              mapStyleMode === 'street'
                ? 'bg-[#F28C45] text-white shadow-sm'
                : 'text-[#737373] hover:text-[#202124] hover:bg-[#FFF9F5]'
            }`}
            title="Street Map View"
          >
            <MapIcon className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Map</span>
          </button>

          <button
            onClick={() => setMapStyleMode('satellite')}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition ${
              mapStyleMode === 'satellite'
                ? 'bg-[#F28C45] text-white shadow-sm'
                : 'text-[#737373] hover:text-[#202124] hover:bg-[#FFF9F5]'
            }`}
            title="Satellite Imagery Layer"
          >
            <Satellite className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Satellite</span>
          </button>
        </div>

        {/* Fullscreen Button */}
        <button
          onClick={toggleFullscreen}
          className="p-2 bg-white/95 backdrop-blur-md border border-[#F0E5DD] hover:bg-[#FFF9F5] rounded-xl text-[#202124] shadow-md transition"
          title={isFullscreen ? 'Exit Fullscreen' : 'View Fullscreen Map'}
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Compact Clean 5-Colour Risk Map Legend (Accessible on Desktop & Mobile) */}
      {(() => {
        const legend = getRouteLegend(getRouteState(routeData));
        return (
          <>
            <button
              type="button"
              onClick={() => setShowMobileLegend((v) => !v)}
              className="sm:hidden absolute bottom-3 left-3 z-10 px-2.5 py-1.5 rounded-xl bg-white/95 border border-[#F0E5DD] shadow text-[10px] font-bold text-[#202124]"
            >
              {showMobileLegend ? 'Hide Risk Legend' : 'Risk Legend'}
            </button>
            <div className={`${showMobileLegend ? 'block' : 'hidden'} sm:block absolute bottom-12 sm:bottom-4 left-3 sm:left-4 z-10 bg-white/95 backdrop-blur-md border border-[#F0E5DD] rounded-2xl p-3 shadow-md text-[#202124] text-xs select-none max-w-[270px]`}>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span
                    className={`w-5 inline-block ${
                      legend.isDashed
                        ? 'h-0 border-t-2 border-dashed border-slate-500'
                        : 'h-1.5 bg-[#F28C45] rounded-full'
                    }`}
                  />
                  <span className="text-[11px] font-bold text-[#202124]">{legend.primaryLabel}</span>
                </div>
                {routeData?.shortest_naive?.coordinates?.length > 1 && (
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-0.5 border-t-2 border-dashed border-slate-500 inline-block" />
                    <span className="text-[11px] font-medium text-[#737373]">{legend.alternativeLabel}</span>
                  </div>
                )}
                <div className="pt-1.5 border-t border-[#F0E5DD] space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#737373]">Road Risk Key (Tap to filter)</div>
                  <div className="flex flex-wrap gap-1">
                    {[
                      { id: 'ALL', label: 'All', cls: 'bg-[#FFF9F5] text-[#202124] border-[#F0E5DD]' },
                      { id: 'RED', label: '✖ Closed/High', cls: 'bg-red-50 text-red-700 border-red-200' },
                      { id: 'ORANGE', label: '▲ Hazard', cls: 'bg-orange-50 text-orange-700 border-orange-200' },
                      { id: 'YELLOW', label: '◆ Caution', cls: 'bg-yellow-50 text-yellow-800 border-yellow-200' },
                      { id: 'GREEN', label: '● Clear Data', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
                      { id: 'GREY', label: '? Unknown', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
                    ].map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setRiskFilter(r.id)}
                        className={`px-1.5 py-0.5 rounded-md border text-[9px] font-bold ${r.cls} ${riskFilter === r.id ? 'ring-1 ring-[#E87532]' : 'opacity-80'}`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </>
        );
      })()}
      </div>
    </MapErrorBoundary>
  );
}
