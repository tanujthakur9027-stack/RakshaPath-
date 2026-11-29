/**
 * RakshaPath 3.0 Real-Time WebSocket Client (Module 2)
 * Handles JWT token auth, exponential backoff auto-reconnection, heartbeat ping/pong,
 * event_id deduplication, and BroadcastChannel multi-tab fallback when backend is offline.
 */

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000';
const WS_BASE = API_BASE.replace(/^http/i, 'ws');

class RakshaRealtimeClient {
  constructor() {
    this.ws = null;
    this.status = 'disconnected'; // 'connected' | 'reconnecting' | 'disconnected' | 'fallback_offline'
    this.listeners = new Set();
    this.statusListeners = new Set();
    this.seenEventIds = new Set();
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
    this.heartbeatTimer = null;
    this.regionId = 'prayagraj';
    this.token = null;
    this.manualClose = false;
    this.lastEventAt = null;
    this.channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('rakshapath-realtime') : null;

    if (this.channel) {
      this.channel.onmessage = (e) => {
        if (e?.data) this._dispatchIncoming(e.data);
      };
    }
  }

  connect({ token = null, regionId = 'prayagraj' } = {}) {
    this.token = token;
    this.regionId = regionId || 'prayagraj';
    this.manualClose = false;
    this._cleanupSocket();

    const params = new URLSearchParams();
    if (this.token) params.set('token', this.token);
    if (this.regionId) params.set('region_id', this.regionId);

    const url = `${WS_BASE}/ws?${params.toString()}`;
    try {
      this.ws = new WebSocket(url);
    } catch {
      this._setStatus('fallback_offline');
      this._scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.reconnectAttempts = 0;
      this._setStatus('connected');
      this._startHeartbeat();
    };

    this.ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        this._dispatchIncoming(msg);
      } catch {
        // Ignore malformed frames
      }
    };

    this.ws.onerror = () => {
      this.lastError = 'WebSocket connection error';
      if (!this.manualClose) {
        this._setStatus(this.reconnectAttempts > 1 ? 'fallback_offline' : 'reconnecting');
      }
    };

    this.ws.onclose = () => {
      this._stopHeartbeat();
      if (!this.manualClose) {
        this._setStatus(this.reconnectAttempts > 1 ? 'fallback_offline' : 'reconnecting');
        this._scheduleReconnect();
      } else {
        this._setStatus('disconnected');
      }
    };
  }

  disconnect() {
    this.manualClose = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this._stopHeartbeat();
    this._cleanupSocket();
    this._setStatus('disconnected');
  }

  switchRegion(regionId) {
    this.regionId = regionId;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'subscribe_region', region_id: regionId }));
    }
  }

  publishLocalFallback(eventType, payload, regionId = null) {
    const evt = {
      event_id: `LOC-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      event_type: eventType,
      timestamp: new Date().toISOString(),
      region_id: regionId || this.regionId,
      data_origin: 'local_fallback',
      payload,
    };
    this._dispatchIncoming(evt);
    if (this.channel) {
      try {
        this.channel.postMessage(evt);
      } catch {
        // ignore
      }
    }
  }

  subscribe(callback) {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  subscribeStatus(callback) {
    this.statusListeners.add(callback);
    callback({ status: this.status, lastEventAt: this.lastEventAt });
    return () => this.statusListeners.delete(callback);
  }

  _dispatchIncoming(msg) {
    if (!msg || !msg.event_type) return;
    if (msg.event_id) {
      if (this.seenEventIds.has(msg.event_id)) return;
      this.seenEventIds.add(msg.event_id);
      if (this.seenEventIds.size > 1500) {
        const arr = Array.from(this.seenEventIds).slice(-750);
        this.seenEventIds = new Set(arr);
      }
    }
    this.lastEventAt = msg.timestamp || new Date().toISOString();
    this.listeners.forEach((cb) => {
      try {
        cb(msg);
      } catch {
        // isolate subscriber errors
      }
    });
  }

  _startHeartbeat() {
    this._stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, 20000);
  }

  _stopHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  _cleanupSocket() {
    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }

  _scheduleReconnect() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    const delayMs = Math.min(30000, 1500 * Math.pow(1.6, this.reconnectAttempts));
    this.reconnectAttempts += 1;
    this.reconnectTimer = setTimeout(() => {
      if (!this.manualClose) {
        this.connect({ token: this.token, regionId: this.regionId });
      }
    }, delayMs);
  }

  _setStatus(newStatus) {
    this.status = newStatus;
    this.statusListeners.forEach((cb) => cb({ status: this.status, lastEventAt: this.lastEventAt }));
  }
}

export const realtimeClient = new RakshaRealtimeClient();
