import { useState } from 'react';
import { LocateFixed } from 'lucide-react';

/**
 * Accessible lat/lon input pair with explicit "Use my location" consent button.
 * Never populates or submits a default coordinate silently.
 */
export default function LocationField({
  lat,
  lon,
  onChange,
  latName = 'lat',
  lonName = 'lon',
  idPrefix = 'loc',
  required = true,
  label = 'Location coordinates',
}) {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  function useMyLocation() {
    if (!navigator.geolocation) {
      setStatus('Geolocation is not supported by this browser. Enter coordinates manually.');
      return;
    }
    setBusy(true);
    setStatus('Requesting location permission…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = pos.coords.latitude.toFixed(5);
        const nextLon = pos.coords.longitude.toFixed(5);
        onChange(nextLat, nextLon);
        setStatus(`Location captured (${nextLat}, ${nextLon}). Review before submitting.`);
        setBusy(false);
      },
      (err) => {
        setStatus(err.code === 1
          ? 'Location permission denied. Enter latitude and longitude manually.'
          : 'Could not determine location. Enter latitude and longitude manually.');
        setBusy(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#0F2341]">{label}</span>
        <button
          type="button"
          onClick={useMyLocation}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#1D4ED8] hover:bg-[#EFF6FF] disabled:opacity-50 cursor-pointer"
        >
          <LocateFixed className="h-3.5 w-3.5" />
          {busy ? 'Locating…' : 'Use my location'}
        </button>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <label htmlFor={`${idPrefix}-lat`} className="block text-[11px] font-medium text-[#475569]">
            Latitude
          </label>
          <input
            id={`${idPrefix}-lat`}
            name={latName}
            type="number"
            step="any"
            min={-90}
            max={90}
            required={required}
            value={lat}
            onChange={(e) => onChange(e.target.value, lon)}
            placeholder="e.g. 26.8467"
            className="mt-1 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-lon`} className="block text-[11px] font-medium text-[#475569]">
            Longitude
          </label>
          <input
            id={`${idPrefix}-lon`}
            name={lonName}
            type="number"
            step="any"
            min={-180}
            max={180}
            required={required}
            value={lon}
            onChange={(e) => onChange(lat, e.target.value)}
            placeholder="e.g. 80.9462"
            className="mt-1 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
      </div>
      <p className="text-[11px] text-[#475569]">
        {status || 'Location is only read when you click "Use my location" and is sent only when you submit.'}
      </p>
    </div>
  );
}
