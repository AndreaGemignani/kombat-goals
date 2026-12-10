import crypto from 'node:crypto';
import WebSocket from 'ws';
import { db } from './db.js';
import { extractToken, verifyToken } from './auth.js';
import { getPublicBaseUrl, getTelegramBotStatus } from './telegramBot.js';

/**
 * Zero-Knowledge Telegram DM Notifier for BitChat Lab.
 * - Stores ONLY public Nostr `pubkey_hex` <-> `chat_id` (+ hashed client `manage_token`).
 * - NEVER receives or stores `nsec`, contacts, Daily Ratchet keys, or plaintext messages.
 * - Listens to `Kind 1059` (NIP-59 Gift Wrap) envelopes on shared Nostr relays and sends a
 *   100% content-free neutral Telegram alert when a new encrypted DM arrives, even when
 *   the user's browser is completely closed.
 */

const DEFAULT_WATCHER_RELAYS = [
  'wss://relay.primal.net',
  'wss://relay.chorus.community',
  'wss://relay.ditto.pub',
];

const MAX_SEEN_EVENT_IDS = 5000;
const ALERT_COOLDOWN_MS = 12000;
const TEST_ALERT_COOLDOWN_MS = 12000;
const PAIR_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

let activeNotifierInstance = null;

function sha256Hex(str) {
  return crypto.createHash('sha256').update(String(str || '')).digest('hex');
}

function isValidPubkeyHex(pk) {
  return typeof pk === 'string' && /^[0-9a-f]{64}$/i.test(pk.trim());
}

function generatePairCode() {
  const bytes = crypto.randomBytes(6);
  let out = 'BC-';
  for (let i = 0; i < 6; i += 1) {
    out += PAIR_CHARS[bytes[i] % PAIR_CHARS.length];
  }
  return out;
}

function resolveBotToken(botKind) {
  const arcade = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const kompai = String(process.env.KOMPAI_TELEGRAM_BOT_TOKEN || '').trim();
  if (botKind === 'kompai') return kompai || arcade;
  return arcade || kompai;
}

export function buildNeutralDmAlertPayload({ isTest = false } = {}) {
  const baseUrl = getPublicBaseUrl();
  const text = isTest
    ? [
        '🔔 <b>Test Avvisi BitChat riuscito!</b>',
        'Riceverai un avviso discreto come questo quando arriva un nuovo messaggio cifrato in chat privata.',
        '<i>Mittente e contenuto restano sempre cifrati E2EE e invisibili al server.</i>',
      ].join('\n')
    : [
        '📡 <b>Nuovo messaggio cifrato</b>',
        'Hai ricevuto un nuovo messaggio in chat privata su <b>BitChat</b>.',
        '<i>Mittente e contenuto sono cifrati E2EE e invisibili al server.</i>',
      ].join('\n');

  return {
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    reply_markup: {
      inline_keyboard: [[{ text: '📡 APRI BITCHAT', url: `${baseUrl}/?lab=bitchat` }]],
    },
  };
}

async function sendTelegramAlert(chatId, botKind, { isTest = false, customFetch = fetch } = {}) {
  const token = resolveBotToken(botKind);
  if (!token || !chatId) return { ok: false, reason: 'bot_not_configured' };

  const body = {
    chat_id: chatId,
    ...buildNeutralDmAlertPayload({ isTest }),
  };

  try {
    const res = await customFetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: Boolean(res.ok && data?.ok !== false), data };
  } catch (err) {
    return { ok: false, error: err?.message || 'network_error' };
  }
}

async function resolveAccountTelegramTargets(req) {
  const token = extractToken(req);
  const payload = verifyToken(token);
  if (!payload?.uid) return { authenticated: false, userId: null, targets: [] };

  const userRow = await db.get('SELECT id, telegram_id FROM users WHERE id = ?', [payload.uid]);
  if (!userRow) return { authenticated: false, userId: null, targets: [] };

  const kompaiRow = await db.get(
    'SELECT telegram_chat_id, telegram_username FROM kompai_profiles WHERE user_id = ?',
    [userRow.id]
  );

  const targets = [];
  if (kompaiRow?.telegram_chat_id && resolveBotToken('kompai')) {
    targets.push({
      botKind: 'kompai',
      chatId: Number(kompaiRow.telegram_chat_id),
      label: kompaiRow.telegram_username ? `Kompai (@${kompaiRow.telegram_username})` : 'Bot Kompai',
    });
  }
  if (userRow.telegram_id && /^\d+$/.test(String(userRow.telegram_id)) && resolveBotToken('arcade')) {
    const botStatus = getTelegramBotStatus();
    targets.push({
      botKind: 'arcade',
      chatId: Number(userRow.telegram_id),
      label: botStatus.username ? `@${botStatus.username}` : 'Bot Kombat Goals',
    });
  }

  return { authenticated: true, userId: Number(userRow.id), targets };
}

/**
 * Called by server/telegramBot.js when a user sends `/start bitchat_BC-XXXXXX` to @KombatGoalsArcadebot.
 */
export async function completeTelegramBitchatPairing(pairCode, chatId) {
  const cleanCode = String(pairCode || '').trim().toUpperCase();
  if (!/^BC-[A-Z0-9]{6}$/.test(cleanCode) || !chatId) {
    return { ok: false, reason: 'invalid_code' };
  }

  const row = await db.get('SELECT pubkey_hex FROM bitchat_tg_alerts WHERE pair_code = ?', [cleanCode]);
  if (!row) {
    return { ok: false, reason: 'not_found' };
  }

  await db.run(
    `UPDATE bitchat_tg_alerts
     SET chat_id = ?, bot_kind = 'arcade', enabled = 1, pair_code = NULL
     WHERE pubkey_hex = ?`,
    [Number(chatId), row.pubkey_hex]
  );

  if (activeNotifierInstance) {
    activeNotifierInstance.refreshFromDb().catch(() => {});
  }
  return { ok: true, pubkeyHex: row.pubkey_hex };
}

/**
 * Called by server/telegramBot.js when a user sends `/mutebitchat` directly in Telegram.
 */
export async function muteBitchatAlertsForChat(chatId) {
  if (!chatId) return { ok: false, removed: 0 };
  const existing = await db.all('SELECT pubkey_hex FROM bitchat_tg_alerts WHERE chat_id = ?', [Number(chatId)]);
  await db.run('DELETE FROM bitchat_tg_alerts WHERE chat_id = ?', [Number(chatId)]);
  if (activeNotifierInstance) {
    activeNotifierInstance.refreshFromDb().catch(() => {});
  }
  return { ok: true, removed: existing.length };
}

export function createBitchatDmNotifier({
  relays = DEFAULT_WATCHER_RELAYS,
  disableWatcher = process.env.BITCHAT_DISABLE_NOTIFIER === '1',
  createTorAgent = null,
  onTorChange = null,
  cooldownMs = ALERT_COOLDOWN_MS,
  customFetch = fetch,
} = {}) {
  const activeSubs = new Map(); // pubkeyHex -> { chatId, botKind }
  const seenEventIds = new Set();
  const lastAlertAt = new Map(); // pubkeyHex -> timestampMs
  const lastTestAt = new Map(); // pubkeyHex -> timestampMs
  const relaySockets = new Map(); // relayUrl -> { ws, state, currentSubId, eoseSubId, retryTimer, retryCount, disposed }

  let subGeneration = 0;
  let lastSubKey = '';
  let closed = false;
  let heartbeatTimer = null;
  let unsubscribeTor = null;

  function markEventSeen(eventId) {
    if (!eventId) return;
    seenEventIds.add(eventId);
    if (seenEventIds.size > MAX_SEEN_EVENT_IDS) {
      const oldest = seenEventIds.values().next().value;
      seenEventIds.delete(oldest);
    }
  }

  function closeRelayEntry(entry) {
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

  function sendSubToRelay(entry) {
    if (!entry || entry.disposed || !entry.ws || entry.ws.readyState !== WebSocket.OPEN) return;
    const pubkeys = [...activeSubs.keys()];
    if (pubkeys.length === 0) return;

    if (entry.currentSubId) {
      try {
        entry.ws.send(JSON.stringify(['CLOSE', entry.currentSubId]));
      } catch {}
    }

    const nextSubId = `tg-${++subGeneration}`;
    entry.currentSubId = nextSubId;
    entry.eoseSubId = null;
    const since = Math.floor(Date.now() / 1000) - 48 * 3600;
    try {
      entry.ws.send(
        JSON.stringify([
          'REQ',
          nextSubId,
          {
            kinds: [1059],
            '#p': pubkeys,
            since,
            limit: 150,
          },
        ])
      );
    } catch {}
  }

  async function handleIncomingGiftWrap(ev, { bypassEose = false, fetchImpl = customFetch } = {}) {
    if (!ev || ev.kind !== 1059 || !ev.id) return { notified: false, reason: 'invalid_event' };
    if (seenEventIds.has(ev.id)) return { notified: false, reason: 'duplicate' };
    markEventSeen(ev.id);

    if (!bypassEose) return { notified: false, reason: 'pre_eose_absorbed' };

    const tags = Array.isArray(ev.tags) ? ev.tags : [];
    const pTag = tags.find((t) => Array.isArray(t) && t[0] === 'p' && typeof t[1] === 'string');
    if (!pTag) return { notified: false, reason: 'no_recipient_tag' };

    const recipientPk = pTag[1].trim().toLowerCase();
    const sub = activeSubs.get(recipientPk);
    if (!sub) return { notified: false, reason: 'not_subscribed' };

    const now = Date.now();
    const prev = lastAlertAt.get(recipientPk) || 0;
    if (cooldownMs > 0 && now - prev < cooldownMs) {
      return { notified: false, reason: 'cooldown' };
    }
    lastAlertAt.set(recipientPk, now);

    const sent = await sendTelegramAlert(sub.chatId, sub.botKind, {
      isTest: false,
      customFetch: fetchImpl,
    });
    return { notified: sent.ok, botKind: sub.botKind, chatId: sub.chatId, result: sent };
  }

  function openWatcherRelay(url, idx, { forceDirect = false, retryCount = 0 } = {}) {
    if (closed || disableWatcher || activeSubs.size === 0) return;
    const prev = relaySockets.get(url);
    if (prev && !prev.disposed && (prev.state === 'open' || prev.state === 'connecting') && !forceDirect) {
      return;
    }
    if (prev) closeRelayEntry(prev);

    const entry = {
      url,
      idx,
      ws: null,
      state: 'connecting',
      currentSubId: null,
      eoseSubId: null,
      retryTimer: null,
      retryCount,
      disposed: false,
    };
    relaySockets.set(url, entry);

    const agent = !forceDirect && typeof createTorAgent === 'function' ? createTorAgent(idx) : null;
    let ws;
    try {
      ws = new WebSocket(url, {
        agent: agent || undefined,
        handshakeTimeout: 20000,
        maxPayload: 256 * 1024,
        perMessageDeflate: false,
        headers: { 'User-Agent': 'BitChat-Relay-Client/2.2' },
      });
    } catch {
      entry.state = 'error';
      return;
    }
    entry.ws = ws;

    ws.on('open', () => {
      if (entry.disposed) {
        try {
          ws.terminate();
        } catch {}
        return;
      }
      entry.state = 'open';
      entry.retryCount = 0;
      sendSubToRelay(entry);
    });

    ws.on('message', (raw) => {
      if (entry.disposed) return;
      let frame;
      try {
        frame = JSON.parse(raw.toString('utf8'));
      } catch {
        return;
      }
      if (!Array.isArray(frame) || frame.length < 2) return;
      const verb = frame[0];

      if (verb === 'EOSE' && frame[1] === entry.currentSubId) {
        entry.eoseSubId = entry.currentSubId;
        return;
      }

      if (verb === 'EVENT' && frame.length >= 3 && frame[1] === entry.currentSubId) {
        const isLive = entry.eoseSubId === entry.currentSubId;
        handleIncomingGiftWrap(frame[2], { bypassEose: isLive }).catch(() => {});
      }
    });

    const scheduleReconnect = () => {
      if (entry.disposed || closed || activeSubs.size === 0) return;
      if (agent && !forceDirect && entry.state === 'connecting') {
        closeRelayEntry(entry);
        openWatcherRelay(url, idx, { forceDirect: true, retryCount }).catch?.(() => {});
        return;
      }
      const nextRetry = Math.min(6, entry.retryCount + 1);
      const delay = Math.min(60000, 4000 * nextRetry);
      entry.retryTimer = setTimeout(() => {
        entry.retryTimer = null;
        if (!closed && activeSubs.size > 0) {
          openWatcherRelay(url, idx, { retryCount: nextRetry });
        }
      }, delay);
      entry.retryTimer.unref?.();
    };

    ws.on('error', () => {
      if (entry.disposed) return;
      const wasConnecting = entry.state === 'connecting';
      entry.state = 'error';
      if (wasConnecting && agent && !forceDirect) {
        closeRelayEntry(entry);
        openWatcherRelay(url, idx, { forceDirect: true, retryCount });
      } else {
        scheduleReconnect();
      }
    });

    ws.on('close', () => {
      if (entry.disposed) return;
      entry.ws = null;
      entry.state = 'closed';
      scheduleReconnect();
    });
  }

  function reconcileWatcherSockets() {
    if (closed || disableWatcher) return;
    if (activeSubs.size === 0) {
      for (const entry of relaySockets.values()) {
        closeRelayEntry(entry);
      }
      relaySockets.clear();
      lastSubKey = '';
      return;
    }

    const nextKey = [...activeSubs.keys()].sort().join(',');
    const keysChanged = nextKey !== lastSubKey;
    lastSubKey = nextKey;

    relays.forEach((url, idx) => {
      const existing = relaySockets.get(url);
      if (!existing || existing.disposed || existing.state === 'closed' || existing.state === 'error') {
        openWatcherRelay(url, idx);
      } else if (keysChanged && existing.state === 'open') {
        sendSubToRelay(existing);
      }
    });
  }

  async function refreshFromDb() {
    if (closed) return;
    const rows = await db.all(
      'SELECT pubkey_hex, chat_id, bot_kind FROM bitchat_tg_alerts WHERE enabled = 1 AND chat_id IS NOT NULL'
    );
    activeSubs.clear();
    for (const r of rows) {
      if (isValidPubkeyHex(r.pubkey_hex) && r.chat_id) {
        activeSubs.set(r.pubkey_hex.toLowerCase(), {
          chatId: Number(r.chat_id),
          botKind: r.bot_kind === 'kompai' ? 'kompai' : 'arcade',
        });
      }
    }
    reconcileWatcherSockets();
  }

  if (!disableWatcher) {
    heartbeatTimer = setInterval(() => {
      if (closed || activeSubs.size === 0) return;
      for (const entry of relaySockets.values()) {
        if (!entry.disposed && entry.ws && entry.ws.readyState === WebSocket.OPEN) {
          try {
            entry.ws.ping();
          } catch {}
        }
      }
    }, 25000);
    heartbeatTimer.unref?.();

    if (typeof onTorChange === 'function') {
      unsubscribeTor = onTorChange((st) => {
        if (st?.torReady && activeSubs.size > 0) {
          reconcileWatcherSockets();
        }
      });
    }
  }

  function getWatcherStatus() {
    let openRelays = 0;
    for (const entry of relaySockets.values()) {
      if (!entry.disposed && entry.state === 'open') openRelays += 1;
    }
    return {
      subscribedCount: activeSubs.size,
      watcherRelaysOpen: openRelays,
      watcherRelaysTotal: relays.length,
    };
  }

  function attachRoutes(app) {
    // 1) Status check for current BitChat pubkey + optional Kombat Goals account Telegram targets
    app.get('/api/bitchat/alerts/status', async (req, res) => {
      try {
        const pubkey = String(req.query.pubkey || '').trim().toLowerCase();
        const manageToken = String(req.headers['x-bitchat-manage'] || '').trim();
        const account = await resolveAccountTelegramTargets(req);
        const botStatus = getTelegramBotStatus();

        let active = false;
        let pendingPairCode = null;
        let botKind = null;

        if (isValidPubkeyHex(pubkey)) {
          const row = await db.get(
            'SELECT pubkey_hex, chat_id, bot_kind, pair_code, manage_token_hash, enabled FROM bitchat_tg_alerts WHERE pubkey_hex = ?',
            [pubkey]
          );
          if (row && manageToken && sha256Hex(manageToken) === row.manage_token_hash) {
            active = Boolean(Number(row.enabled) === 1 && row.chat_id);
            botKind = row.bot_kind || 'arcade';
            pendingPairCode = !active && row.pair_code ? row.pair_code : null;
          }
        }

        res.setHeader('Cache-Control', 'no-store');
        res.json({
          ok: true,
          active,
          botKind,
          pendingPairCode,
          hasAccountTelegram: account.targets.length > 0,
          accountBots: account.targets.map((t) => ({ botKind: t.botKind, label: t.label })),
          arcadeBotConfigured: Boolean(resolveBotToken('arcade')),
          arcadeBotUsername: botStatus.username || null,
          ...getWatcherStatus(),
        });
      } catch (err) {
        res.status(500).json({ error: err?.message || 'Errore stato avvisi Telegram.' });
      }
    });

    // 2) 1-Click activation using the user's already-linked Kombat Goals / Kompai Telegram bot
    app.post('/api/bitchat/alerts/enable-account', async (req, res) => {
      try {
        const pubkey = String(req.body?.pubkeyHex || '').trim().toLowerCase();
        const preferredKind = String(req.body?.botKind || '').trim().toLowerCase();
        if (!isValidPubkeyHex(pubkey)) {
          return res.status(400).json({ error: 'Chiave pubblica BitChat non valida.' });
        }

        const account = await resolveAccountTelegramTargets(req);
        if (!account.authenticated || account.targets.length === 0) {
          return res.status(400).json({
            error: 'Nessun bot Telegram già collegato a questo account. Usa il collegamento anonimo 1-tap.',
          });
        }

        const chosen =
          account.targets.find((t) => t.botKind === preferredKind) || account.targets[0];
        const manageToken = crypto.randomBytes(24).toString('hex');
        const manageHash = sha256Hex(manageToken);

        await db.run('DELETE FROM bitchat_tg_alerts WHERE pubkey_hex = ?', [pubkey]);
        await db.run(
          `INSERT INTO bitchat_tg_alerts (pubkey_hex, chat_id, bot_kind, pair_code, manage_token_hash, enabled)
           VALUES (?, ?, ?, NULL, ?, 1)`,
          [pubkey, chosen.chatId, chosen.botKind, manageHash]
        );

        await refreshFromDb();

        res.json({
          ok: true,
          active: true,
          botKind: chosen.botKind,
          label: chosen.label,
          manageToken,
        });
      } catch (err) {
        res.status(500).json({ error: err?.message || 'Errore attivazione avvisi Telegram.' });
      }
    });

    // 3) Anonymous 1-tap pairing for ANY BitChat user (no Kombat Goals account or Kompai required!)
    app.post('/api/bitchat/alerts/start-pair', async (req, res) => {
      try {
        const pubkey = String(req.body?.pubkeyHex || '').trim().toLowerCase();
        if (!isValidPubkeyHex(pubkey)) {
          return res.status(400).json({ error: 'Chiave pubblica BitChat non valida.' });
        }
        if (!resolveBotToken('arcade')) {
          return res.status(503).json({ error: 'Bot Telegram non configurato su questo server.' });
        }

        const manageToken = crypto.randomBytes(24).toString('hex');
        const manageHash = sha256Hex(manageToken);
        let pairCode = generatePairCode();
        for (let i = 0; i < 6; i += 1) {
          const dup = await db.get('SELECT pubkey_hex FROM bitchat_tg_alerts WHERE pair_code = ?', [pairCode]);
          if (!dup) break;
          pairCode = generatePairCode();
        }

        await db.run('DELETE FROM bitchat_tg_alerts WHERE pubkey_hex = ?', [pubkey]);
        await db.run(
          `INSERT INTO bitchat_tg_alerts (pubkey_hex, chat_id, bot_kind, pair_code, manage_token_hash, enabled)
           VALUES (?, NULL, 'arcade', ?, ?, 0)`,
          [pubkey, pairCode, manageHash]
        );

        const botStatus = getTelegramBotStatus();
        const botUsername = botStatus.username || 'KombatGoalsArcadebot';
        res.json({
          ok: true,
          pairCode,
          manageToken,
          botUsername,
          deepLink: `https://t.me/${botUsername}?start=bitchat_${pairCode}`,
        });
      } catch (err) {
        res.status(500).json({ error: err?.message || 'Errore avvio collegamento Telegram.' });
      }
    });

    // 4) Disable / delete alert subscription (also triggered automatically on Panic Wipe!)
    app.post('/api/bitchat/alerts/disable', async (req, res) => {
      try {
        const pubkey = String(req.body?.pubkeyHex || '').trim().toLowerCase();
        const manageToken = String(req.body?.manageToken || req.headers['x-bitchat-manage'] || '').trim();
        if (!isValidPubkeyHex(pubkey) || !manageToken) {
          return res.status(400).json({ error: 'Parametri mancanti.' });
        }

        const row = await db.get('SELECT manage_token_hash FROM bitchat_tg_alerts WHERE pubkey_hex = ?', [pubkey]);
        if (row && sha256Hex(manageToken) === row.manage_token_hash) {
          await db.run('DELETE FROM bitchat_tg_alerts WHERE pubkey_hex = ?', [pubkey]);
          await refreshFromDb();
        }
        res.json({ ok: true, active: false });
      } catch (err) {
        res.status(500).json({ error: err?.message || 'Errore disattivazione avvisi.' });
      }
    });

    // 5) Send a content-free test notification to verify Telegram delivery
    app.post('/api/bitchat/alerts/test', async (req, res) => {
      try {
        const pubkey = String(req.body?.pubkeyHex || '').trim().toLowerCase();
        const manageToken = String(req.body?.manageToken || req.headers['x-bitchat-manage'] || '').trim();
        if (!isValidPubkeyHex(pubkey) || !manageToken) {
          return res.status(400).json({ error: 'Parametri mancanti.' });
        }

        const row = await db.get(
          'SELECT chat_id, bot_kind, manage_token_hash, enabled FROM bitchat_tg_alerts WHERE pubkey_hex = ?',
          [pubkey]
        );
        if (!row || sha256Hex(manageToken) !== row.manage_token_hash || !row.chat_id || Number(row.enabled) !== 1) {
          return res.status(404).json({ error: 'Avvisi Telegram non attivi per questa identità.' });
        }

        const now = Date.now();
        if (now - (lastTestAt.get(pubkey) || 0) < TEST_ALERT_COOLDOWN_MS) {
          return res.status(429).json({ error: 'Attendi qualche secondo prima di un altro test.' });
        }
        lastTestAt.set(pubkey, now);

        const sent = await sendTelegramAlert(Number(row.chat_id), row.bot_kind, {
          isTest: true,
          customFetch,
        });
        if (!sent.ok) {
          return res.status(502).json({ error: 'Invio test su Telegram fallito. Verifica di aver avviato il bot.' });
        }
        res.json({ ok: true });
      } catch (err) {
        res.status(500).json({ error: err?.message || 'Errore test avviso Telegram.' });
      }
    });
  }

  function close() {
    closed = true;
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (unsubscribeTor) {
      unsubscribeTor();
      unsubscribeTor = null;
    }
    for (const entry of relaySockets.values()) {
      closeRelayEntry(entry);
    }
    relaySockets.clear();
    activeSubs.clear();
    if (activeNotifierInstance === instance) {
      activeNotifierInstance = null;
    }
  }

  const instance = {
    attachRoutes,
    refreshFromDb,
    handleIncomingGiftWrap,
    getWatcherStatus,
    close,
  };
  activeNotifierInstance = instance;
  return instance;
}
