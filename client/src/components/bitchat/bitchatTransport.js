/**
 * Anonymous WebSocket Transport Client for Kombat Goals BitChat Blind Proxy (/ws-bitchat).
 * - Never sends Kombat Goals JWT, cookies, or user metadata.
 * - Multiplexes Nostr relay connections through the server's Tor Blind Proxy.
 * - Automatically re-attaches active REQ subscriptions when relays open or reconnect.
 */

const MAX_SEEN_IDS = 2000;

export class BitChatTransport {
  constructor({ onStatus, onEvent, onOk, onNotice, onError } = {}) {
    this.onStatus = onStatus || (() => {});
    this.onEvent = onEvent || (() => {});
    this.onOk = onOk || (() => {});
    this.onNotice = onNotice || (() => {});
    this.onError = onError || (() => {});

    this.ws = null;
    this.disposed = false;
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
    this.pingTimer = null;

    this.desiredRelays = [];
    this.strictTor = null; // null = let server default (true if Tor installed, false in dev without Tor)
    this.subscriptions = new Map(); // subId -> filters[]
    this.relaySubSent = new Map(); // relayUrl -> Set<subId>
    this.seenEventIds = new Set();

    this.status = {
      wsConnected: false,
      torInstalled: false,
      torReady: false,
      torBootstrapPct: 0,
      strictTor: true,
      relays: {},
    };
  }

  _buildWsUrl() {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws-bitchat`;
  }

  start() {
    this.disposed = false;
    this._connectSocket();
  }

  _connectSocket() {
    if (this.disposed) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    let ws;
    try {
      ws = new WebSocket(this._buildWsUrl());
    } catch {
      this._scheduleReconnect();
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      if (this.disposed) {
        try {
          ws.close();
        } catch {}
        return;
      }
      this.reconnectAttempts = 0;
      this.relaySubSent.clear();
      this.status = { ...this.status, wsConnected: true };
      this.onStatus(this.status);

      if (this.desiredRelays.length > 0) {
        this._sendRaw({
          op: 'connect',
          relays: this.desiredRelays,
          ...(typeof this.strictTor === 'boolean' ? { strictTor: this.strictTor } : {}),
        });
      }

      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => {
        this._sendRaw({ op: 'ping' });
      }, 25000);
    };

    ws.onmessage = (evt) => {
      if (this.disposed) return;
      let msg;
      try {
        msg = JSON.parse(evt.data);
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      if (msg.op === 'status') {
        const prevRelays = this.status.relays || {};
        this.status = {
          wsConnected: true,
          torInstalled: Boolean(msg.torInstalled),
          torReady: Boolean(msg.torReady),
          torBootstrapPct: Number(msg.torBootstrapPct || 0),
          strictTor: Boolean(msg.strictTor),
          relays: msg.relays || {},
        };
        if (this.strictTor === null) {
          this.strictTor = this.status.strictTor;
        }

        // Send all active subscriptions to any relay that just transitioned to 'open'
        for (const [relayUrl, info] of Object.entries(this.status.relays)) {
          if (info.state === 'open') {
            if (prevRelays[relayUrl]?.state !== 'open') {
              this.relaySubSent.delete(relayUrl);
            }
            this._syncSubscriptionsToRelay(relayUrl);
          } else {
            this.relaySubSent.delete(relayUrl);
          }
        }

        this.onStatus(this.status);
        return;
      }

      if (msg.op === 'relay_msg' && Array.isArray(msg.frame)) {
        const frame = msg.frame;
        const verb = frame[0];
        if (verb === 'EVENT' && frame.length >= 3 && frame[2] && typeof frame[2] === 'object') {
          const subId = String(frame[1]);
          const ev = frame[2];
          const dedupeKey = `${subId}:${ev.id || ''}`;
          if (ev.id && this.seenEventIds.has(dedupeKey)) return;
          if (ev.id) {
            this.seenEventIds.add(dedupeKey);
            if (this.seenEventIds.size > MAX_SEEN_IDS) {
              const first = this.seenEventIds.values().next().value;
              this.seenEventIds.delete(first);
            }
          }
          this.onEvent({ subId, event: ev, relay: msg.relay });
        } else if (verb === 'OK' && frame.length >= 3) {
          this.onOk({
            eventId: String(frame[1]),
            accepted: Boolean(frame[2]),
            message: String(frame[3] || ''),
            relay: msg.relay,
          });
        } else if (verb === 'NOTICE' && frame[1]) {
          this.onNotice({ message: String(frame[1]), relay: msg.relay });
        }
        return;
      }

      if (msg.op === 'error') {
        this.onError(msg);
      }
    };

    ws.onclose = () => {
      if (this.pingTimer) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      this.ws = null;
      this.relaySubSent.clear();
      this.status = { ...this.status, wsConnected: false, relays: {} };
      this.onStatus(this.status);
      if (!this.disposed) {
        this._scheduleReconnect();
      }
    };

    ws.onerror = () => {
      try {
        ws.close();
      } catch {}
    };
  }

  _scheduleReconnect() {
    if (this.disposed || this.reconnectTimer) return;
    this.reconnectAttempts += 1;
    const delay = Math.min(10000, 1200 * this.reconnectAttempts);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this._connectSocket();
    }, delay);
  }

  _sendRaw(obj) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(obj));
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  _syncSubscriptionsToRelay(relayUrl) {
    let sentSet = this.relaySubSent.get(relayUrl);
    if (!sentSet) {
      sentSet = new Set();
      this.relaySubSent.set(relayUrl, sentSet);
    }
    for (const [subId, filters] of this.subscriptions.entries()) {
      if (!sentSet.has(subId)) {
        this._sendRaw({ op: 'send', relay: relayUrl, frame: ['REQ', subId, ...filters] });
        sentSet.add(subId);
      }
    }
  }

  connectRelays(relays, strictTor) {
    this.desiredRelays = [...new Set((relays || []).filter(Boolean))].slice(0, 9);
    if (typeof strictTor === 'boolean') {
      this.strictTor = strictTor;
    }
    this._sendRaw({
      op: 'connect',
      relays: this.desiredRelays,
      ...(typeof this.strictTor === 'boolean' ? { strictTor: this.strictTor } : {}),
    });
  }

  reconnectAll() {
    this.relaySubSent.clear();
    this._sendRaw({ op: 'reconnect_all' });
  }

  setStrictTor(strictTor) {
    this.strictTor = Boolean(strictTor);
    this._sendRaw({ op: 'set_policy', strictTor: this.strictTor });
  }

  subscribe(subId, filters) {
    const cleanFilters = Array.isArray(filters) ? filters : [filters];
    this.subscriptions.set(subId, cleanFilters);
    // Re-send REQ to every currently open relay
    for (const [relayUrl, info] of Object.entries(this.status.relays || {})) {
      if (info.state === 'open') {
        let sentSet = this.relaySubSent.get(relayUrl);
        if (!sentSet) {
          sentSet = new Set();
          this.relaySubSent.set(relayUrl, sentSet);
        }
        sentSet.add(subId);
        this._sendRaw({ op: 'send', relay: relayUrl, frame: ['REQ', subId, ...cleanFilters] });
      }
    }
  }

  unsubscribe(subId) {
    if (!this.subscriptions.has(subId)) return;
    this.subscriptions.delete(subId);
    for (const sentSet of this.relaySubSent.values()) {
      sentSet.delete(subId);
    }
    this._sendRaw({ op: 'send', frame: ['CLOSE', subId] });
  }

  publish(signedEvent, targetRelays = null) {
    const payload = { op: 'send', frame: ['EVENT', signedEvent] };
    if (Array.isArray(targetRelays) && targetRelays.length > 0) {
      payload.relays = targetRelays;
    }
    return this._sendRaw(payload);
  }

  clearSeenCache() {
    this.seenEventIds.clear();
  }

  close() {
    this.disposed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    this.subscriptions.clear();
    this.relaySubSent.clear();
    this.seenEventIds.clear();
  }
}
