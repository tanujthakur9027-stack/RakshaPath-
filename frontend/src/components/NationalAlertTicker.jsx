import React, { useState, useEffect } from 'react';
import { CloudRain, Radio } from 'lucide-react';
import { api } from '../api/client';
import { formatTimestamp } from '../api/reportUtils';

export default function NationalAlertTicker({ currentRegion = 'lucknow', disasterType = 'flood' }) {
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
    <div className="bg-[#FCE9DD]/75 border-b border-[#F0E5DD] px-4 py-1.5 flex items-center justify-between text-xs text-[#202124] select-none overflow-hidden gap-3">
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <div className="flex items-center gap-1.5 shrink-0">
          <span className={`h-2 w-2 rounded-full ${backendOnline ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#E87532] hidden sm:inline">
            {backendOnline ? 'OPEN-METEO LIVE FEED' : 'OFFLINE / EDGE MODE'}
          </span>
        </div>

        <div className="h-3.5 w-px bg-[#F0E5DD] shrink-0 hidden sm:block" />

        <div className="flex items-center gap-2 min-w-0 flex-1 truncate text-[11px]">
          {backendOnline && weatherObs ? (
            <>
              <span className="px-2 py-0.5 rounded-full bg-white text-emerald-700 border border-emerald-200 font-bold shrink-0">
                {liveWeather.region_name}
              </span>
              <span className="truncate text-[#202124]">
                Rain: <b>{weatherObs.rainfall_mm_h ?? 0} mm/h</b>
                {riverObs?.discharge_cumecs != null && (
                  <> • GloFAS River Discharge: <b>{riverObs.discharge_cumecs} m³/s</b> ({formatTimestamp(riverObs.source_timestamp, { dailyOnly: true }).display})</>
                )}
                {routeAlerts.length > 0 && Number(weatherObs.rainfall_mm_h || 0) >= 30 && (
                  <> • <span className="text-[#E87532] font-semibold">{routeAlerts[0].summary}</span></>
                )}
              </span>
            </>
          ) : (
            <span className="text-[#E87532] truncate">
              Backend telemetry unreachable — operating in local simulation fallback.
            </span>
          )}
        </div>
      </div>

      <div className="items-center gap-2 shrink-0 text-[10px] text-[#737373] font-mono hidden lg:flex pl-3 border-l border-[#F0E5DD]">
        {weatherObs?.source_timestamp && (
          <span className="flex items-center gap-1 text-[#202124]" title={formatTimestamp(weatherObs.source_timestamp).utcTooltip}>
            <CloudRain className="w-3 h-3 text-[#F28C45]" />
            Src: {formatTimestamp(weatherObs.source_timestamp).display}
          </span>
        )}
        <span className="text-[#F0E5DD]">|</span>
        <span className="flex items-center gap-1">
          <Radio className="w-3 h-3 text-[#F28C45]" />
          CWC: {cwcSource?.status || 'not_configured'} • NDMA: {ndmaSource?.status || 'not_configured'}
        </span>
      </div>
    </div>
  );
}
