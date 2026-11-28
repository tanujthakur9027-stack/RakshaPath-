import React, { useState, useEffect } from 'react';
import { CloudRain, AlertTriangle, Radio } from 'lucide-react';
import { api } from '../api/client';

export default function NationalAlertTicker({ currentRegion = 'prayagraj', disasterType = 'flood' }) {
  const [liveWeather, setLiveWeather] = useState(null);
  const [routeAlerts, setRouteAlerts] = useState([]);
  const [backendOnline, setBackendOnline] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadTelemetry() {
      const [weatherRes, alertsRes] = await Promise.all([
        api.getLiveWeather(currentRegion),
        api.getPredictiveRouteAlerts(currentRegion, 'ambulance', 1.5),
      ]);
      if (!active) return;
      if (weatherRes?.success) {
        setLiveWeather(weatherRes);
        setBackendOnline(true);
      } else {
        setBackendOnline(false);
      }
      setRouteAlerts(alertsRes?.alerts || []);
    }
    loadTelemetry();
    return () => {
      active = false;
    };
  }, [currentRegion, disasterType]);

  const weatherObs = liveWeather?.weather?.observations?.[0];
  const riverObs = liveWeather?.river_discharge?.observations?.[0];
  const cwcSource = liveWeather?.all_sources?.find((s) => s.source_id === 'cwc_gauge');
  const ndmaSource = liveWeather?.all_sources?.find((s) => s.source_id === 'ndma_sachet');

  return (
    <div className="bg-slate-950 border-b border-slate-800/80 px-4 py-1.5 flex items-center justify-between text-xs text-slate-300 select-none overflow-hidden gap-3">
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <div className="flex items-center gap-1.5 shrink-0">
          <span className={`h-2 w-2 rounded-full ${backendOnline ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
          <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 hidden sm:inline">
            {backendOnline ? 'OPEN-METEO LIVE FEED' : 'OFFLINE / EDGE MODE'}
          </span>
        </div>

        <div className="h-3.5 w-px bg-slate-800 shrink-0 hidden sm:block" />

        <div className="flex items-center gap-2 min-w-0 flex-1 truncate text-[11px]">
          {backendOnline && weatherObs ? (
            <>
              <span className="px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 font-bold shrink-0">
                {liveWeather.region_name}
              </span>
              <span className="truncate text-slate-200">
                Rain: <b>{weatherObs.rainfall_mm_h ?? 0} mm/h</b>
                {riverObs?.discharge_cumecs != null && (
                  <> • GloFAS River Discharge: <b>{riverObs.discharge_cumecs} m³/s</b></>
                )}
                {routeAlerts.length > 0 && (
                  <> • <span className="text-amber-300 font-semibold">{routeAlerts[0].summary}</span></>
                )}
              </span>
            </>
          ) : (
            <span className="text-amber-300 truncate">
              Backend telemetry unreachable — operating in local simulation fallback (no live CWC/NDMA/weather feed).
            </span>
          )}
        </div>
      </div>

      {/* Honest Freshness & Official Source Status */}
      <div className="items-center gap-2 shrink-0 text-[10px] text-slate-400 font-mono hidden lg:flex pl-3 border-l border-slate-800/80">
        {weatherObs?.source_timestamp && (
          <span className="flex items-center gap-1 text-cyan-300">
            <CloudRain className="w-3 h-3" />
            Src: {weatherObs.source_timestamp}
          </span>
        )}
        <span className="text-slate-600">|</span>
        <span className="flex items-center gap-1 text-slate-400">
          <Radio className="w-3 h-3" />
          CWC: {cwcSource?.status || 'not_configured'} • NDMA: {ndmaSource?.status || 'not_configured'}
        </span>
      </div>
    </div>
  );
}
