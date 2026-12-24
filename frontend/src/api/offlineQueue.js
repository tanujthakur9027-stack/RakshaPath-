/**
 * Offline & Low-Network Queue for RakshaPath (PWA Support)
 * States: 'Saved locally' | 'Waiting for network' | 'Sent' | 'Acknowledged' | 'Failed'
 * Never marks a queued emergency request as delivered until server acknowledgement.
 */
const QUEUE_KEY = 'rakshapath_offline_report_queue';
const CACHE_ROUTE_KEY = 'rakshapath_cached_route_summary';

export function getOfflineQueue() {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
  } catch {
    return [];
  }
}

export function enqueueOfflineReport(payload) {
  const queue = getOfflineQueue();
  const item = {
    local_id: `OFF-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    payload,
    sync_state: navigator.onLine ? 'Waiting for network' : 'Saved locally',
    created_at: new Date().toISOString(),
  };
  queue.push(item);
  localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  return item;
}

export async function flushOfflineQueue(submitFn) {
  if (!navigator.onLine) return { flushed: 0, remaining: getOfflineQueue().length };
  const queue = getOfflineQueue();
  const remaining = [];
  let flushed = 0;

  for (const item of queue) {
    try {
      const res = await submitFn(item.payload);
      if (res && res.success !== false) {
        flushed += 1;
      } else {
        remaining.push({ ...item, sync_state: 'Failed' });
      }
    } catch {
      remaining.push({ ...item, sync_state: 'Waiting for network' });
    }
  }
  localStorage.setItem(QUEUE_KEY, JSON.stringify(remaining));
  return { flushed, remaining: remaining.length };
}

export function saveOfflineRouteSummary(summary) {
  try {
    localStorage.setItem(
      CACHE_ROUTE_KEY,
      JSON.stringify({
        ...summary,
        cached_at: new Date().toISOString(),
        is_offline_cache: true,
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function getOfflineRouteSummary() {
  try {
    return JSON.parse(localStorage.getItem(CACHE_ROUTE_KEY) || 'null');
  } catch {
    return null;
  }
}
