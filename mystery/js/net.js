// Thin WebSocket client with request/response correlation and auto-reconnect.
// Works for the TV/host connection, controller connections and tests.

export function resolveConfig() {
  const cfg = (typeof window !== 'undefined' && window.GLEELUME_CONFIG) || {};
  const url = typeof cfg.gameServerUrl === 'string' ? cfg.gameServerUrl.trim().replace(/\/+$/, '') : '';
  return { gameServerUrl: url };
}

/** HTTP origin of the game server ('' config means same origin). */
export function serverBase() {
  const { gameServerUrl } = resolveConfig();
  if (gameServerUrl) return gameServerUrl;
  if (typeof location === 'undefined' || location.protocol === 'file:') return '';
  // A Pages project path does not provide a same-origin WebSocket.
  if (location.hostname.endsWith('.github.io')) return '';
  return location.origin;
}

/** WebSocket endpoint derived from the HTTP origin. */
export function wsUrl() {
  const base = serverBase();
  if (!base) return '';
  try {
    const u = new URL(base);
    u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
    u.pathname = `${u.pathname.replace(/\/+$/, '')}/ws`;
    u.search = '';
    u.hash = '';
    return u.toString();
  } catch {
    return '';
  }
}

export class RequestError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'RequestError';
    this.code = code || 'REQUEST_FAILED';
  }
}

let counter = 0;
export function nextReqId(prefix = 'r') {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Events (all optional callbacks passed to the constructor):
 *   onMessage(msg)     every parsed message
 *   onStatus(status)   'connecting' | 'open' | 'closed' | 'waiting'
 *   onOpen()           called each time the socket opens (re-send hello here)
 */
export class Connection {
  constructor({ url, onMessage, onStatus, onOpen, autoReconnect = true, pingMs = 20000 } = {}) {
    this.url = url || wsUrl();
    this.onMessage = onMessage || (() => {});
    this.onStatus = onStatus || (() => {});
    this.onOpen = onOpen || (() => {});
    this.autoReconnect = autoReconnect;
    this.pingMs = pingMs;
    this.ws = null;
    this.status = 'closed';
    this.pending = new Map();
    this.closedByUser = false;
    this.retry = 0;
    this.retryTimer = null;
    this.pingTimer = null;
    this.pingSentAt = 0;
  }

  setStatus(status) {
    this.status = status;
    try { this.onStatus(status); } catch (err) { console.error(err); }
  }

  connect() {
    this.closedByUser = false;
    if (this.retryTimer) { clearTimeout(this.retryTimer); this.retryTimer = null; }
    if (!this.url) {
      this.setStatus('waiting');
      this._rejectAll('NO_SERVER', 'No game server address is configured.');
      return;
    }
    if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return;
    this.setStatus('connecting');
    let ws;
    try {
      ws = new WebSocket(this.url);
    } catch {
      this._scheduleReconnect();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.retry = 0;
      this.setStatus('open');
      this._startPing();
      try { this.onOpen(); } catch (err) { console.error(err); }
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'pong') { this.pingSentAt = 0; }
      if (msg.reqId !== undefined && msg.reqId !== null && this.pending.has(msg.reqId)) {
        const { resolve, reject, timer, expect } = this.pending.get(msg.reqId);
        if (msg.type === 'error') {
          clearTimeout(timer);
          this.pending.delete(msg.reqId);
          reject(new RequestError(msg.code, msg.message));
        } else if (!expect || msg.type === expect) {
          clearTimeout(timer);
          this.pending.delete(msg.reqId);
          resolve(msg);
        }
      }
      try { this.onMessage(msg); } catch (err) { console.error(err); }
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this._stopPing();
      this._rejectAll('DISCONNECTED', 'The connection to the game server was lost.');
      if (this.closedByUser) { this.setStatus('closed'); return; }
      this.setStatus('closed');
      if (this.autoReconnect) this._scheduleReconnect();
    };
    ws.onerror = () => { /* onclose follows */ };
  }

  _scheduleReconnect() {
    if (this.closedByUser) return;
    if (this.retryTimer) return;
    const delay = Math.min(6000, 400 * 2 ** Math.min(this.retry, 4));
    this.retry += 1;
    this.setStatus(this.retry > 1 ? 'waiting' : 'connecting');
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.connect();
    }, delay);
  }

  _startPing() {
    this._stopPing();
    this.pingTimer = setInterval(() => {
      if (this.status !== 'open') return;
      // If a ping sent long ago never came back, force a reconnect.
      if (this.pingSentAt && Date.now() - this.pingSentAt > 45000) {
        try { this.ws.close(); } catch { /* ignore */ }
        return;
      }
      this.pingSentAt = Date.now();
      this.send({ type: 'ping' });
    }, this.pingMs);
  }

  _stopPing() {
    if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null; }
    this.pingSentAt = 0;
  }

  _rejectAll(code, message) {
    for (const { reject, timer } of this.pending.values()) {
      clearTimeout(timer);
      reject(new RequestError(code, message));
    }
    this.pending.clear();
  }

  isOpen() { return this.status === 'open' && this.ws && this.ws.readyState === 1; }

  send(obj) {
    if (!this.isOpen()) return false;
    try { this.ws.send(JSON.stringify(obj)); return true; } catch { return false; }
  }

  /**
   * Send a request and resolve with the matching response (ignoring `error`,
   * which rejects with RequestError). `expect` optionally names the success type.
   */
  request(obj, { expect = null, timeout = 10000 } = {}) {
    return new Promise((resolve, reject) => {
      if (!this.isOpen()) { reject(new RequestError('DISCONNECTED', 'Not connected to the game server.')); return; }
      const reqId = obj.reqId || nextReqId('r');
      const timer = setTimeout(() => {
        this.pending.delete(reqId);
        reject(new RequestError('TIMEOUT', 'The game server did not answer in time. Please try again.'));
      }, timeout);
      this.pending.set(reqId, { resolve, reject, timer, expect });
      const ok = this.send({ ...obj, reqId });
      if (!ok) {
        clearTimeout(timer);
        this.pending.delete(reqId);
        reject(new RequestError('DISCONNECTED', 'Not connected to the game server.'));
      }
    });
  }

  close() {
    this.closedByUser = true;
    if (this.retryTimer) { clearTimeout(this.retryTimer); this.retryTimer = null; }
    this._stopPing();
    this._rejectAll('CLOSED', 'Connection closed.');
    const ws = this.ws;
    this.ws = null;
    if (ws) { try { ws.close(); } catch { /* ignore */ } }
    this.setStatus('closed');
  }
}
