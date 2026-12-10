import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket, { WebSocketServer } from 'ws';
import { SocksProxyAgent } from 'socks-proxy-agent';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MAX_PROXY_CLIENTS = 100;
const MAX_RELAYS_PER_CLIENT = 9;
const MAX_CLIENT_PAYLOAD_BYTES = 64 * 1024;
const MAX_UPSTREAM_PAYLOAD_BYTES = 256 * 1024;
const MAX_FRAMES_PER_10S = 120;
const UPSTREAM_HANDSHAKE_TIMEOUT_MS = 25000;
const MAX_UPSTREAM_RETRIES = 3;
const ALLOWED_NOSTR_VERBS = new Set(['EVENT', 'REQ', 'CLOSE', 'AUTH']);

let activeProxyStatusFn = () => ({
  torInstalled: false,
  torReady: false,
  torBootstrapPct: 0,
  activeClients: 0,
});

export function getBitchatProxyHealth() {
  return activeProxyStatusFn();
}

export function isPrivateOrReservedIp(rawIp) {
  const ip = String(rawIp || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!ip) return true;

  // Unwrap IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (ip.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(ip.slice(7));
  }

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map((n) => Number(n));
    if (octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
    const [a, b] = octets;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 192 && b === 0) return true; // 192.0.0.0/24, 192.0.2.0/24
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  // IPv6 private/reserved checks
  if (ip.includes(':')) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // ULA fc00::/7
    if (/^fe[89ab]/.test(ip)) return true; // link-local fe80::/10
    if (ip.startsWith('ff')) return true; // multicast
    if (ip.startsWith('2001:db8:')) return true; // documentation
    return false;
  }

  return false;
}

function isLocalHostname(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    h === '0.0.0.0' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.arpa')
  );
}

/**
 * Strict SSRF-safe validation for Nostr relay WebSocket URLs.
 * Only allows public wss:// relays (ports 443 or 8443) in production.
 */
export function validateRelayUrl(rawUrl, { allowLocalForTest = false } = {}) {
  if (typeof rawUrl !== 'string') return { ok: false, error: 'URL relay non valido.' };
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 200) {
    return { ok: false, error: 'URL relay vuoto o troppo lungo.' };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Formato URL relay non valido.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Credenziali nell URL relay non consentite.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const isLocal = isLocalHostname(host);

  if (allowLocalForTest && parsed.protocol === 'ws:' && (host === '127.0.0.1' || host === 'localhost')) {
    const normalized = `${parsed.protocol}//${parsed.host}${parsed.pathname === '/' ? '' : parsed.pathname}`;
    return { ok: true, url: normalized, hostname: host, isLocalTest: true };
  }

  if (parsed.protocol !== 'wss:') {
    return { ok: false, error: 'Sono consentiti solo relay cifrati wss://.' };
  }

  if (!host || isLocal || !host.includes('.')) {
    return { ok: false, error: 'Host relay locale o non valido bloccato.' };
  }

  if (net.isIP(host) && isPrivateOrReservedIp(host)) {
    return { ok: false, error: 'Indirizzo IP privato/riservato bloccato.' };
  }

  if (parsed.port && parsed.port !== '443' && parsed.port !== '8443') {
    return { ok: false, error: 'Porta relay non consentita (usa 443 o 8443).' };
  }

  const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname;
  const normalized = `wss://${parsed.hostname.toLowerCase()}${parsed.port && parsed.port !== '443' ? `:${parsed.port}` : ''}${cleanPath}`;
  return { ok: true, url: normalized, hostname: host, isLocalTest: false };
}

async function assertPublicDnsResolution(hostname) {
  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('IP privato/riservato bloccato');
    }
    return;
  }
  const records = await dns.lookup(hostname, { all: true, verbatim: true });
  if (!records || records.length === 0) {
    throw new Error('DNS relay non risolvibile');
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error('DNS relay punta a rete privata (SSRF bloccato)');
    }
  }
}

function checkTcpPortOpen(host, port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const sock = net.createConnection({ host, port });
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      try {
        sock.destroy();
      } catch {}
      resolve(ok);
    };
    sock.setTimeout(timeoutMs);
    sock.once('connect', () => finish(true));
    sock.once('timeout', () => finish(false));
    sock.once('error', () => finish(false));
  });
}

class TorManager {
  constructor({ disabled = false, torPort = 9050 } = {}) {
    this.disabled = disabled;
    this.torPort = torPort;
    this.torInstalled = false;
    this.torReady = false;
    this.bootstrapPct = 0;
    this.proc = null;
    this.stopping = false;
    this.restartAttempts = 0;
    this.restartTimer = null;
    this.probeTimer = null;
    this.listeners = new Set();

    if (!this.disabled) {
      this.torInstalled = this._detectTorBinary();
      if (this.torInstalled) {
        this._spawnTor();
        this.probeTimer = setInterval(() => {
          if (this.stopping || !this.proc) return;
          if (this.bootstrapPct >= 100 && !this.torReady) {
            checkTcpPortOpen('127.0.0.1', this.torPort).then((open) => {
              if (open && !this.torReady) {
                this.torReady = true;
                this._notify();
              }
            });
          }
        }, 5000);
        this.probeTimer.unref?.();
      }
    }
  }

  _detectTorBinary() {
    try {
      const res = spawnSync('tor', ['--version'], { stdio: 'ignore', timeout: 2500 });
      return !res.error && res.status === 0;
    } catch {
      return false;
    }
  }

  _spawnTor() {
    if (this.stopping || this.proc) return;
    const torrcPath = path.join(__dirname, 'torrc.kombat');
    const dataDir = path.join(os.tmpdir(), 'kombat-tor-data');
    try {
      fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
      fs.chmodSync(dataDir, 0o700);
    } catch {}

    const args = [];
    if (fs.existsSync(torrcPath)) {
      args.push('-f', torrcPath);
    }
    args.push(
      '--DataDirectory',
      dataDir,
      '--SocksPort',
      `127.0.0.1:${this.torPort} IsolateClientAuth`,
      '--ClientOnly',
      '1',
      '--MaxMemInQueues',
      '24 MB',
      '--AvoidDiskWrites',
      '1',
      '--Log',
      'notice stdout'
    );

    try {
      const child = spawn('tor', args, {
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      this.proc = child;
      this.torReady = false;
      this.bootstrapPct = 0;

      const handleChunk = (chunk) => {
        const text = String(chunk || '');
        const matches = text.matchAll(/Bootstrapped (\d+)%/g);
        for (const m of matches) {
          const pct = Number(m[1]);
          if (!Number.isNaN(pct) && pct !== this.bootstrapPct) {
            this.bootstrapPct = pct;
            if (pct >= 100) {
              checkTcpPortOpen('127.0.0.1', this.torPort).then((open) => {
                if (open && !this.stopping) {
                  this.torReady = true;
                  this.restartAttempts = 0;
                  console.log(`[BITCHAT TOR] Daemon pronto (100%) su socks5h://127.0.0.1:${this.torPort}`);
                  this._notify();
                }
              });
            } else {
              this._notify();
            }
          }
        }
      };

      child.stdout?.on('data', handleChunk);
      child.stderr?.on('data', handleChunk);

      child.on('error', () => {
        this.proc = null;
        this.torReady = false;
        this.bootstrapPct = 0;
        this._notify();
      });

      child.on('exit', () => {
        this.proc = null;
        const wasReady = this.torReady;
        this.torReady = false;
        this.bootstrapPct = 0;
        if (wasReady) this._notify();
        if (!this.stopping && this.restartAttempts < 10) {
          this.restartAttempts += 1;
          const delay = Math.min(60000, 5000 * this.restartAttempts);
          this.restartTimer = setTimeout(() => {
            this.restartTimer = null;
            this._spawnTor();
          }, delay);
          this.restartTimer.unref?.();
        }
      });
    } catch {
      this.proc = null;
      this.torReady = false;
    }
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _notify() {
    for (const fn of this.listeners) {
      try {
        fn(this.getStatus());
      } catch {}
    }
  }

  isReady() {
    return Boolean(this.torInstalled && this.torReady);
  }

  getStatus() {
    return {
      torInstalled: this.torInstalled,
      torReady: this.torReady,
      torBootstrapPct: this.bootstrapPct,
    };
  }

  createIsolatedAgent(sessionNonce, relayIndex) {
    // RFC 1929 username:password isolation forces Tor to allocate a distinct circuit per relay & session.
    // socks5h:// guarantees DNS resolution happens INSIDE the Tor network (zero DNS leak!).
    const user = `${sessionNonce}r${relayIndex}`;
    const pass = crypto.randomBytes(8).toString('hex');
    return new SocksProxyAgent(`socks5h://${user}:${pass}@127.0.0.1:${this.torPort}`);
  }

  stop() {
    this.stopping = true;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.probeTimer) {
      clearInterval(this.probeTimer);
      this.probeTimer = null;
    }
    if (this.proc) {
      try {
        this.proc.kill('SIGTERM');
      } catch {}
      this.proc = null;
    }
    this.torReady = false;
  }
}

function safeJsonSend(ws, payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {}
  }
}

/**
 * Zero-Knowledge Anonymous Blind WebSocket Proxy for BitChat Lab (/ws-bitchat).
 * - Never authenticates Kombat Goals users (no JWT, no cookies, no userId).
 * - Never writes to Neon/SQLite DB and never logs client IPs, pubkeys, or Nostr payloads.
 * - Routes upstream Nostr relay traffic through isolated Tor circuits (socks5h://) when available.
 */
export function createBitchatProxyServer({
  allowLocalForTest = false,
  disableTor = process.env.BITCHAT_DISABLE_TOR === '1',
  torPort = Number(process.env.BITCHAT_TOR_PORT || 9050),
} = {}) {
  const torManager = new TorManager({ disabled: disableTor, torPort });

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_CLIENT_PAYLOAD_BYTES,
    perMessageDeflate: false,
  });

  const clientSessions = new Set();

  function getStatus() {
    return {
      ...torManager.getStatus(),
      activeClients: clientSessions.size,
    };
  }

  activeProxyStatusFn = getStatus;

  function buildClientStatusPayload(session) {
    const tor = torManager.getStatus();
    const relays = {};
    for (const [url, entry] of session.upstreams.entries()) {
      relays[url] = {
        state: entry.state,
        transport: entry.transport,
        ...(entry.error ? { error: entry.error } : {}),
      };
    }
    return {
      op: 'status',
      torInstalled: tor.torInstalled,
      torReady: tor.torReady,
      torBootstrapPct: tor.torBootstrapPct,
      strictTor: session.strictTor,
      relays,
    };
  }

  function closeUpstreamEntry(entry) {
    if (!entry) return;
    entry.disposed = true;
    if (entry.retryTimer) {
      clearTimeout(entry.retryTimer);
      entry.retryTimer = null;
    }
    if (entry.ws) {
      try {
        entry.ws.removeAllListeners();
        entry.ws.terminate();
      } catch {}
      entry.ws = null;
    }
  }

  function scheduleUpstreamRetry(session, entry, relayInfo) {
    if (entry.disposed || session.clientWs.readyState !== WebSocket.OPEN) return;
    if (entry.retryCount >= MAX_UPSTREAM_RETRIES) return;
    const nextAttempt = entry.retryCount + 1;
    const delayMs = nextAttempt === 1 ? 3000 : nextAttempt === 2 ? 8000 : 18000;
    if (entry.retryTimer) clearTimeout(entry.retryTimer);
    entry.retryTimer = setTimeout(() => {
      entry.retryTimer = null;
      if (entry.disposed || session.clientWs.readyState !== WebSocket.OPEN) return;
      if (session.upstreams.get(relayInfo.url) !== entry) return;
      // Rotate to a brand-new Tor circuit (fresh RFC 1929 user:pass) on reconnect
      openUpstreamRelay(session, relayInfo, { retryCount: nextAttempt, forceReopen: true }).catch(() => {});
    }, delayMs);
    entry.retryTimer.unref?.();
  }

  async function openUpstreamRelay(session, relayInfo, { forceDirect = false, retryCount = 0, forceReopen = false } = {}) {
    const { url, hostname, isLocalTest } = relayInfo;
    const prev = session.upstreams.get(url);
    if (
      prev &&
      !prev.disposed &&
      (prev.state === 'open' || prev.state === 'connecting') &&
      !forceDirect &&
      !forceReopen
    ) {
      return;
    }
    if (prev) closeUpstreamEntry(prev);

    const entry = {
      url,
      hostname,
      isLocalTest,
      ws: null,
      state: 'connecting',
      transport: 'tor',
      error: null,
      disposed: false,
      retryCount,
      retryTimer: null,
      relayIdx: ++session.relayCounter,
    };
    session.upstreams.set(url, entry);

    const useTor = !forceDirect && !isLocalTest && torManager.isReady();
    if (!useTor && !isLocalTest && session.strictTor) {
      const tor = torManager.getStatus();
      entry.state = tor.torInstalled ? 'waiting_tor' : 'blocked_no_tor';
      entry.transport = 'tor';
      entry.error = tor.torInstalled
        ? `Tor in avvio (${tor.torBootstrapPct}%)...`
        : 'Strict Tor attivo ma Tor non è installato su questo server';
      safeJsonSend(session.clientWs, buildClientStatusPayload(session));
      return;
    }

    let agent;
    if (useTor) {
      entry.transport = 'tor';
      agent = torManager.createIsolatedAgent(session.nonce, entry.relayIdx);
    } else {
      entry.transport = 'direct';
      if (!isLocalTest) {
        try {
          await assertPublicDnsResolution(hostname);
        } catch (err) {
          if (entry.disposed) return;
          entry.state = 'error';
          entry.error = err?.message || 'Relay bloccato';
          safeJsonSend(session.clientWs, buildClientStatusPayload(session));
          return;
        }
      }
    }

    if (entry.disposed || session.clientWs.readyState !== WebSocket.OPEN) return;
    safeJsonSend(session.clientWs, buildClientStatusPayload(session));

    let upstreamWs;
    try {
      upstreamWs = new WebSocket(url, {
        agent,
        handshakeTimeout: UPSTREAM_HANDSHAKE_TIMEOUT_MS,
        maxPayload: MAX_UPSTREAM_PAYLOAD_BYTES,
        perMessageDeflate: false,
        headers: {
          // Neutral generic header — never forward Kombat Goals user-agent, origin, or cookies!
          'User-Agent': 'BitChat-Relay-Client/2.2',
        },
      });
    } catch (err) {
      entry.state = 'error';
      entry.error = 'Connessione relay fallita';
      safeJsonSend(session.clientWs, buildClientStatusPayload(session));
      return;
    }

    entry.ws = upstreamWs;

    upstreamWs.on('open', () => {
      if (entry.disposed) {
        try {
          upstreamWs.terminate();
        } catch {}
        return;
      }
      entry.state = 'open';
      entry.error = null;
      entry.retryCount = 0;
      safeJsonSend(session.clientWs, buildClientStatusPayload(session));
    });

    upstreamWs.on('message', (data) => {
      if (entry.disposed || session.clientWs.readyState !== WebSocket.OPEN) return;
      let frame;
      try {
        frame = JSON.parse(data.toString('utf8'));
      } catch {
        return;
      }
      if (!Array.isArray(frame) || frame.length < 1) return;
      safeJsonSend(session.clientWs, {
        op: 'relay_msg',
        relay: url,
        frame,
      });
    });

    upstreamWs.on('error', () => {
      if (entry.disposed) return;
      // If a relay rejects Tor exit nodes during handshake and user allows fallback (strictTor=false), retry via datacenter proxy.
      if (useTor && !session.strictTor && !forceDirect && entry.state === 'connecting') {
        closeUpstreamEntry(entry);
        openUpstreamRelay(session, relayInfo, { forceDirect: true }).catch(() => {});
        return;
      }
      entry.state = 'error';
      entry.error = useTor ? 'Relay irraggiungibile via Tor' : 'Relay irraggiungibile';
      safeJsonSend(session.clientWs, buildClientStatusPayload(session));
      // Automatically retry with a fresh Tor exit circuit (new RFC 1929 credentials)
      if (!isLocalTest) {
        scheduleUpstreamRetry(session, entry, relayInfo);
      }
    });

    upstreamWs.on('close', () => {
      if (entry.disposed) return;
      const wasOpen = entry.state === 'open';
      if (entry.state !== 'error') {
        entry.state = 'closed';
      }
      entry.ws = null;
      safeJsonSend(session.clientWs, buildClientStatusPayload(session));
      // Auto-reconnect idle/dropped upstream relays cleanly
      if (wasOpen && !isLocalTest) {
        scheduleUpstreamRetry(session, entry, relayInfo);
      }
    });
  }

  // Whenever Tor finishes bootstrapping (or status changes), notify clients & upgrade waiting relays
  const unsubscribeTor = torManager.onChange(() => {
    for (const session of clientSessions) {
      if (torManager.isReady()) {
        for (const [url, entry] of session.upstreams.entries()) {
          if (!entry.disposed && (entry.state === 'waiting_tor' || (entry.transport === 'direct' && !entry.isLocalTest))) {
            openUpstreamRelay(session, {
              url,
              hostname: entry.hostname,
              isLocalTest: entry.isLocalTest,
            }).catch(() => {});
          }
        }
      }
      safeJsonSend(session.clientWs, buildClientStatusPayload(session));
    }
  });

  // 25s heartbeat: reap silent mobile disconnects AND keep open upstream Tor relays alive!
  const heartbeatTimer = setInterval(() => {
    for (const client of wss.clients) {
      if (client.isAlive === false) {
        try {
          client.terminate();
        } catch {}
        continue;
      }
      client.isAlive = false;
      try {
        client.ping();
      } catch {}
    }
    for (const session of clientSessions) {
      for (const entry of session.upstreams.values()) {
        if (!entry.disposed && entry.ws && entry.ws.readyState === WebSocket.OPEN) {
          try {
            entry.ws.ping();
          } catch {}
        }
      }
    }
  }, 25000);
  heartbeatTimer.unref?.();

  wss.on('connection', (clientWs) => {
    if (clientSessions.size >= MAX_PROXY_CLIENTS) {
      try {
        clientWs.close(1013, 'Proxy occupato, riprova tra poco');
      } catch {}
      return;
    }

    clientWs.isAlive = true;
    clientWs.on('pong', () => {
      clientWs.isAlive = true;
    });

    const session = {
      clientWs,
      nonce: crypto.randomBytes(10).toString('hex'),
      strictTor: torManager.torInstalled,
      relayCounter: 0,
      upstreams: new Map(),
      sendTimestamps: [],
    };
    clientSessions.add(session);

    safeJsonSend(clientWs, buildClientStatusPayload(session));

    clientWs.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString('utf8'));
      } catch {
        return safeJsonSend(clientWs, { op: 'error', code: 'bad_json', message: 'Payload JSON non valido.' });
      }
      if (!msg || typeof msg !== 'object') return;

      if (msg.op === 'ping') {
        return safeJsonSend(clientWs, { op: 'pong', ts: Date.now() });
      }

      if (msg.op === 'reconnect_all') {
        for (const [url, entry] of [...session.upstreams.entries()]) {
          const info = { url, hostname: entry.hostname, isLocalTest: entry.isLocalTest };
          closeUpstreamEntry(entry);
          openUpstreamRelay(session, info, { forceReopen: true }).catch(() => {});
        }
        return safeJsonSend(clientWs, buildClientStatusPayload(session));
      }

      if (msg.op === 'set_policy') {
        const nextStrict = Boolean(msg.strictTor);
        if (nextStrict !== session.strictTor) {
          session.strictTor = nextStrict;
          // Re-evaluate all active relays under the new Tor policy
          for (const [url, entry] of [...session.upstreams.entries()]) {
            const info = { url, hostname: entry.hostname, isLocalTest: entry.isLocalTest };
            closeUpstreamEntry(entry);
            openUpstreamRelay(session, info).catch(() => {});
          }
          safeJsonSend(clientWs, buildClientStatusPayload(session));
        }
        return;
      }

      if (msg.op === 'connect') {
        if (typeof msg.strictTor === 'boolean') {
          session.strictTor = msg.strictTor;
        }
        const requested = Array.isArray(msg.relays) ? msg.relays : [];
        const validMap = new Map();
        const rejected = [];

        for (const r of requested) {
          if (validMap.size >= MAX_RELAYS_PER_CLIENT) break;
          const check = validateRelayUrl(r, { allowLocalForTest });
          if (check.ok) {
            validMap.set(check.url, check);
          } else {
            rejected.push({ relay: String(r).slice(0, 80), error: check.error });
          }
        }

        for (const rej of rejected) {
          safeJsonSend(clientWs, { op: 'error', code: 'invalid_relay', relay: rej.relay, message: rej.error });
        }

        // Disconnect relays no longer requested
        for (const [url, entry] of [...session.upstreams.entries()]) {
          if (!validMap.has(url)) {
            closeUpstreamEntry(entry);
            session.upstreams.delete(url);
          }
        }

        // Open requested relays
        for (const info of validMap.values()) {
          openUpstreamRelay(session, info).catch(() => {});
        }

        safeJsonSend(clientWs, buildClientStatusPayload(session));
        return;
      }

      if (msg.op === 'disconnect') {
        if (msg.relay) {
          const entry = session.upstreams.get(String(msg.relay));
          if (entry) {
            closeUpstreamEntry(entry);
            session.upstreams.delete(entry.url);
          }
        } else {
          for (const entry of session.upstreams.values()) {
            closeUpstreamEntry(entry);
          }
          session.upstreams.clear();
        }
        safeJsonSend(clientWs, buildClientStatusPayload(session));
        return;
      }

      if (msg.op === 'send') {
        const now = Date.now();
        session.sendTimestamps = session.sendTimestamps.filter((ts) => now - ts < 10000);
        if (session.sendTimestamps.length >= MAX_FRAMES_PER_10S) {
          return safeJsonSend(clientWs, { op: 'error', code: 'rate_limit', message: 'Limite invio frame superato.' });
        }

        const frame = msg.frame;
        if (!Array.isArray(frame) || frame.length < 2 || frame.length > 10 || !ALLOWED_NOSTR_VERBS.has(frame[0])) {
          return safeJsonSend(clientWs, { op: 'error', code: 'invalid_frame', message: 'Frame Nostr non valido.' });
        }

        let serialized;
        try {
          serialized = JSON.stringify(frame);
        } catch {
          return;
        }
        if (serialized.length > 60 * 1024) {
          return safeJsonSend(clientWs, { op: 'error', code: 'payload_too_large', message: 'Evento Nostr troppo grande.' });
        }

        session.sendTimestamps.push(now);

        let targets;
        if (typeof msg.relay === 'string') {
          const entry = session.upstreams.get(msg.relay);
          targets = entry ? [entry] : [];
        } else if (Array.isArray(msg.relays)) {
          targets = msg.relays.map((u) => session.upstreams.get(String(u))).filter(Boolean);
        } else {
          targets = [...session.upstreams.values()];
        }

        for (const entry of targets) {
          if (entry.ws && entry.ws.readyState === WebSocket.OPEN) {
            try {
              entry.ws.send(serialized);
            } catch {}
          }
        }
      }
    });

    clientWs.on('close', () => {
      for (const entry of session.upstreams.values()) {
        closeUpstreamEntry(entry);
      }
      session.upstreams.clear();
      clientSessions.delete(session);
    });
  });

  function attachRoutes(app) {
    app.get('/api/bitchat/status', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        ...getStatus(),
      });
    });
  }

  function close() {
    clearInterval(heartbeatTimer);
    unsubscribeTor();
    for (const session of clientSessions) {
      for (const entry of session.upstreams.values()) {
        closeUpstreamEntry(entry);
      }
      session.upstreams.clear();
      try {
        session.clientWs.terminate();
      } catch {}
    }
    clientSessions.clear();
    torManager.stop();
    try {
      wss.close();
    } catch {}
  }

  function createWatcherTorAgent(idx = 0) {
    if (!torManager.isReady()) return null;
    return torManager.createIsolatedAgent('bcwatch', idx);
  }

  return { wss, getStatus, attachRoutes, close, createWatcherTorAgent, onTorChange: (fn) => torManager.onChange(fn) };
}
