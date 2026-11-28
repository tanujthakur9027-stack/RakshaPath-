/**
 * Resilient Browser Geolocation Helper for RakshaPath 3.0.
 * Tries high-accuracy GPS first, automatically falling back to network/Wi-Fi
 * positioning on laptops/desktops when high-accuracy times out or is unavailable.
 * Never fabricates coordinates when permission is denied or unavailable.
 */

export async function getGeolocationPermissionState() {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return 'unsupported';
  if (!navigator.permissions?.query) return 'prompt';
  try {
    const res = await navigator.permissions.query({ name: 'geolocation' });
    return res.state; // 'granted' | 'prompt' | 'denied'
  } catch {
    return 'prompt';
  }
}

function classifyGeoError(err) {
  if (!err) return { state: 'unavailable', message: 'Location unavailable on this device.' };
  if (err.code === 1) {
    return {
      state: 'denied',
      message: 'Location permission denied in browser site settings. Please allow Location access for this site.',
    };
  }
  if (err.code === 2) {
    return {
      state: 'unavailable',
      message: 'Device location unavailable (enable OS Location Services / Wi-Fi positioning).',
    };
  }
  if (err.code === 3) {
    return {
      state: 'timeout',
      message: 'GPS fix timed out. Move near a window or enable OS Location Services.',
    };
  }
  return { state: 'unavailable', message: err.message || 'Could not acquire GPS fix.' };
}

export function getDevicePosition() {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject({ state: 'unsupported', message: 'Geolocation is not supported by this browser.' });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ pos, mode: 'high_accuracy' }),
      (err) => {
        if (err.code === 1) {
          reject(classifyGeoError(err));
          return;
        }
        // Fallback to network/Wi-Fi positioning on desktop/laptop browsers
        navigator.geolocation.getCurrentPosition(
          (pos2) => resolve({ pos: pos2, mode: 'network_fallback' }),
          (err2) => reject(classifyGeoError(err2)),
          { enableHighAccuracy: false, maximumAge: 60000, timeout: 10000 }
        );
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 6000 }
    );
  });
}

export function watchDevicePosition(onPosition, onError) {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    onError?.({ state: 'unsupported', message: 'Geolocation is not supported by this browser.' });
    return () => {};
  }

  let activeWatchId = null;
  let usingFallback = false;

  const startWatch = (highAccuracy) => {
    if (activeWatchId !== null) {
      navigator.geolocation.clearWatch(activeWatchId);
    }
    activeWatchId = navigator.geolocation.watchPosition(
      (pos) => onPosition(pos, highAccuracy ? 'high_accuracy' : 'network_fallback'),
      (err) => {
        if (err.code !== 1 && highAccuracy && !usingFallback) {
          usingFallback = true;
          startWatch(false);
          return;
        }
        onError?.(classifyGeoError(err));
      },
      highAccuracy
        ? { enableHighAccuracy: true, maximumAge: 5000, timeout: 8000 }
        : { enableHighAccuracy: false, maximumAge: 30000, timeout: 12000 }
    );
  };

  startWatch(true);

  return () => {
    if (activeWatchId !== null) {
      navigator.geolocation.clearWatch(activeWatchId);
      activeWatchId = null;
    }
  };
}
