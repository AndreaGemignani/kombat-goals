import crypto from 'node:crypto';
import express from 'express';
import { db, generateUniquePlayerTag } from './db.js';
import { createToken, extractToken, hashPassword, verifyPassword, verifyToken } from './auth.js';
import {
  acceptPact,
  applyGoalFailure,
  cancelPact,
  checkinPact,
  completeGoal,
  createGoal,
  createPact,
  deleteGoal,
  failGoal,
  getArenaRivals,
  getClanFeed,
  getDailyGoalEconomy,
  getLeaderboard,
  getPactByCode,
  getUserById,
  listUserPacts,
  logEvent,
  processExpiredGoals,
  purchaseUpgrade,
  recordMatchResult,
  selectOrBuySkin,
  serializeUser,
  spawnRecurringHabitsForUser,
  switchArchetype,
  toggleEventFakeFlag,
  toggleEventReaction,
  undoPactCheckin,
} from './gameLogic.js';
import {
  getUserPushCount,
  getVapidPublicKey,
  removePushSubscription,
  savePushSubscription,
  sendPushToUser,
} from './webPush.js';
import { ARCHETYPES, DEFAULT_UPGRADES, getCurrentSeasonInfo } from '../shared/constants.js';
import { cacheInvalidatePrefix, shouldRunUserMaintenance } from './cache.js';
import { getTelegramBotStatus } from './telegramBot.js';
import { getOnlinePlayerCount, getPvpServerStats, getRecentChatMessages } from './pvpServer.js';

export const router = express.Router();

async function requireAuth(req, res, next) {
  try {
    const token = extractToken(req);
    const payload = verifyToken(token);
    if (!payload || !payload.uid) {
      return res.status(401).json({ error: 'Sessione non valida. Effettua il login.' });
    }
    const userRow = await db.get('SELECT * FROM users WHERE id = ?', [payload.uid]);
    if (!userRow) {
      return res.status(401).json({ error: 'Account non trovato.' });
    }
    req.userId = Number(userRow.id);
    next();
  } catch (err) {
    res.status(500).json({ error: err.message || 'Errore autenticazione.' });
  }
}

// Health check + live runtime telemetry (RAM, active PvP matches, online players)
router.get('/health', (_req, res) => {
  const mem = process.memoryUsage();
  res.json({
    ok: true,
    game: 'KOMBAT GOALS',
    dbMode: db.mode,
    dbProvider: db.provider,
    telegramBot: getTelegramBotStatus(),
    runtime: {
      rssMb: Math.round(mem.rss / (1024 * 1024)),
      heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
      ...getPvpServerStats(),
    },
    timestamp: new Date().toISOString(),
  });
});

// Register new fighter
router.post('/auth/register', async (req, res) => {
  try {
    const { username, password, displayName, archetype } = req.body || {};
    const cleanUser = String(username || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (cleanUser.length < 3 || cleanUser.length > 20) {
      return res.status(400).json({ error: 'Username deve avere tra 3 e 20 caratteri (lettere, numeri, _ o -).' });
    }
    if (!password || String(password).length < 4) {
      return res.status(400).json({ error: 'Password deve avere almeno 4 caratteri.' });
    }
    if (!ARCHETYPES[archetype]) {
      return res.status(400).json({ error: 'Scegli un filone di personaggio valido.' });
    }

    const exists = await db.get('SELECT id FROM users WHERE username = ?', [cleanUser]);
    if (exists) {
      return res.status(409).json({ error: "Questo username è già occupato nell'Arena!" });
    }

    const cleanDisplay = String(displayName || cleanUser).trim().slice(0, 24) || cleanUser.toUpperCase();
    const passwordHash = hashPassword(password);
    const playerTag = await generateUniquePlayerTag();

    const info = await db.run(
      `INSERT INTO users (username, display_name, player_tag, password_hash, archetype, points, total_points_earned, upgrades_json)
       VALUES (?, ?, ?, ?, ?, 100, 100, ?)`,
      [cleanUser, cleanDisplay.toUpperCase(), playerTag, passwordHash, archetype, JSON.stringify(DEFAULT_UPGRADES)]
    );

    const userId = Number(info.lastInsertRowid);
    await logEvent(
      userId,
      'welcome',
      `NUOVO GUERRIERO: ${ARCHETYPES[archetype].name}`,
      'Bonus di benvenuto +100 KP per iniziare il tuo addestramento!',
      100
    );

    const token = createToken(userId, cleanUser);
    const user = await getUserById(userId);
    res.status(201).json({ token, user });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Errore durante la registrazione.' });
  }
});

// 1-Tap Instant Guest Account (Zero-Friction TikTok Onboarding!)
router.post('/auth/guest', async (req, res) => {
  try {
    const rawArch = req.body?.archetype;
    const archetype = ARCHETYPES[rawArch] ? rawArch : 'scorch_wraith';
    const randSuffix = crypto.randomBytes(3).toString('hex');
    const cleanUser = `guest_${randSuffix}`;
    const rawDisplay = String(req.body?.displayName || '').trim().slice(0, 24);
    const displayName = (rawDisplay || `NINJA-${randSuffix.slice(0, 4)}`).toUpperCase();
    const passwordHash = hashPassword(crypto.randomBytes(16).toString('hex'));
    const playerTag = await generateUniquePlayerTag();

    const info = await db.run(
      `INSERT INTO users (username, display_name, player_tag, password_hash, archetype, is_guest, points, total_points_earned, upgrades_json)
       VALUES (?, ?, ?, ?, ?, 1, 100, 100, ?)`,
      [cleanUser, displayName, playerTag, passwordHash, archetype, JSON.stringify(DEFAULT_UPGRADES)]
    );

    const userId = Number(info.lastInsertRowid);
    await logEvent(
      userId,
      'welcome',
      `NUOVO GUERRIERO: ${ARCHETYPES[archetype].name}`,
      'Accesso rapido 1-Tap (+100 KP bonus di benvenuto!)',
      100
    );

    const token = createToken(userId, cleanUser);
    const user = await getUserById(userId);
    res.status(201).json({ token, user });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Errore creazione ospite.' });
  }
});

// Claim a Guest account with permanent username & password (keeps ALL progress!)
router.post('/auth/claim', requireAuth, async (req, res) => {
  try {
    const { username, password, displayName } = req.body || {};
    const cleanUser = String(username || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    if (cleanUser.length < 3 || cleanUser.length > 20) {
      return res.status(400).json({ error: 'Username deve avere tra 3 e 20 caratteri (lettere, numeri, _ o -).' });
    }
    if (!password || String(password).length < 4) {
      return res.status(400).json({ error: 'Password deve avere almeno 4 caratteri.' });
    }

    const exists = await db.get('SELECT id FROM users WHERE username = ? AND id != ?', [cleanUser, req.userId]);
    if (exists) {
      return res.status(409).json({ error: "Questo username è già occupato nell'Arena!" });
    }

    const current = await db.get('SELECT display_name FROM users WHERE id = ?', [req.userId]);
    const cleanDisplay =
      String(displayName || current?.display_name || cleanUser).trim().slice(0, 24).toUpperCase() ||
      cleanUser.toUpperCase();
    const passwordHash = hashPassword(password);

    await db.run(
      `UPDATE users SET username = ?, display_name = ?, password_hash = ?, is_guest = 0 WHERE id = ?`,
      [cleanUser, cleanDisplay, passwordHash, req.userId]
    );

    const token = createToken(req.userId, cleanUser);
    const user = await getUserById(req.userId);
    res.json({ token, user });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Errore salvataggio profilo.' });
  }
});

// Official Telegram Mini App 1-Tap Auto-Login (HMAC-SHA256 verified via TELEGRAM_BOT_TOKEN!)
function verifyTelegramInitData(initDataRaw, botToken) {
  if (!initDataRaw || !botToken) return null;
  const params = new URLSearchParams(String(initDataRaw));
  const hash = params.get('hash');
  if (!hash) return null;

  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Math.abs(Date.now() / 1000 - authDate) > 86400) return null;

  const pairs = [];
  for (const [k, v] of params.entries()) {
    if (k !== 'hash') pairs.push(`${k}=${v}`);
  }
  pairs.sort();
  const dataCheckString = pairs.join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expectedHex = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  const a = Buffer.from(expectedHex, 'hex');
  const b = Buffer.from(hash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const tgUser = JSON.parse(params.get('user') || '{}');
    if (!tgUser?.id) return null;
    return tgUser;
  } catch {
    return null;
  }
}

router.post('/auth/telegram', async (req, res) => {
  try {
    const botToken = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const tgUser = verifyTelegramInitData(req.body?.initData, botToken);
    if (!tgUser) {
      return res.status(401).json({ error: 'Verifica Telegram non valida o scaduta.' });
    }

    const tgId = String(tgUser.id);
    const existing = await db.get('SELECT * FROM users WHERE telegram_id = ?', [tgId]);
    if (existing) {
      const uid = Number(existing.id);
      const expiredReports = await processExpiredGoals(uid);
      const token = createToken(uid, existing.username);
      const user = await getUserById(uid);
      return res.json({ token, user, expiredReports, isNew: false });
    }

    const rawArch = req.body?.archetype;
    const archetype = ARCHETYPES[rawArch] ? rawArch : 'scorch_wraith';
    const baseUser = String(tgUser.username || `tg_${tgId}`)
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 14) || `tg_${tgId.slice(-6)}`;
    let cleanUser = baseUser.length >= 3 ? baseUser : `tg_${baseUser}`;
    const conflict = await db.get('SELECT id FROM users WHERE username = ?', [cleanUser]);
    if (conflict) {
      cleanUser = `${cleanUser.slice(0, 14)}_${tgId.slice(-4)}`;
    }

    const displayName = String(tgUser.first_name || tgUser.username || cleanUser)
      .trim()
      .slice(0, 24)
      .toUpperCase();
    const passwordHash = hashPassword(crypto.randomBytes(16).toString('hex'));
    const playerTag = await generateUniquePlayerTag();

    const info = await db.run(
      `INSERT INTO users (username, display_name, player_tag, telegram_id, password_hash, archetype, points, total_points_earned, upgrades_json)
       VALUES (?, ?, ?, ?, ?, ?, 100, 100, ?)`,
      [cleanUser, displayName, playerTag, tgId, passwordHash, archetype, JSON.stringify(DEFAULT_UPGRADES)]
    );
    const userId = Number(info.lastInsertRowid);
    await logEvent(
      userId,
      'welcome',
      `NUOVO GUERRIERO: ${ARCHETYPES[archetype].name}`,
      'Accesso automatico Telegram Mini App (+100 KP bonus!)',
      100
    );

    const token = createToken(userId, cleanUser);
    const user = await getUserById(userId);
    res.status(201).json({ token, user, expiredReports: [], isNew: true });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Errore login Telegram.' });
  }
});

// Login
router.post('/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    const cleanUser = String(username || '').trim().toLowerCase();
    const row = await db.get('SELECT * FROM users WHERE username = ? AND is_bot = 0', [cleanUser]);
    if (!row || !verifyPassword(password || '', row.password_hash)) {
      return res.status(401).json({ error: 'Credenziali errate! Controlla username e password.' });
    }

    const uid = Number(row.id);
    const expiredReports = await processExpiredGoals(uid);
    const token = createToken(uid, row.username);
    const user = await getUserById(uid);
    res.json({ token, user, expiredReports });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Errore durante il login.' });
  }
});

// Current authenticated profile + debounced expiration & recurring habit renewal (avoids Neon DB storms!)
router.get('/me', requireAuth, async (req, res) => {
  try {
    let expiredReports = [];
    if (shouldRunUserMaintenance(req.userId, 30000)) {
      expiredReports = await processExpiredGoals(req.userId);
      await spawnRecurringHabitsForUser(req.userId).catch(() => {});
    }
    const [user, events, recentMatches] = await Promise.all([
      getUserById(req.userId),
      db.all('SELECT * FROM events_log WHERE user_id = ? ORDER BY id DESC LIMIT 25', [req.userId]),
      db.all('SELECT * FROM matches WHERE p1_id = ? OR p2_id = ? ORDER BY id DESC LIMIT 12', [
        req.userId,
        req.userId,
      ]),
    ]);

    res.json({ user, expiredReports, events, recentMatches });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// List user's goals (debounced expiry & recurring habits + parallel DB reads)
router.get('/goals', requireAuth, async (req, res) => {
  try {
    let expiredReports = [];
    if (shouldRunUserMaintenance(req.userId, 30000)) {
      expiredReports = await processExpiredGoals(req.userId);
      await spawnRecurringHabitsForUser(req.userId).catch(() => {});
    }
    const tzQuery =
      req.query.tzOffsetMin !== undefined && Number.isFinite(Number(req.query.tzOffsetMin))
        ? Number(req.query.tzOffsetMin)
        : null;
    const [goals, user, dailyEconomy] = await Promise.all([
      db.all(
        `SELECT * FROM goals WHERE user_id = ?
         ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, due_at ASC, id DESC
         LIMIT 120`,
        [req.userId]
      ),
      getUserById(req.userId),
      getDailyGoalEconomy(req.userId, tzQuery),
    ]);
    res.json({ goals, expiredReports, user, dailyEconomy });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Create goal
router.post('/goals', requireAuth, async (req, res) => {
  try {
    const goal = await createGoal(req.userId, req.body || {});
    res.status(201).json({ goal });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Complete goal (supports optional Focus Mode bonus, Fair Play maturation & daily cap!)
router.post('/goals/:id/complete', requireAuth, async (req, res) => {
  try {
    const result = await completeGoal(req.userId, Number(req.params.id), {
      focusMinutes: req.body?.focusMinutes || 0,
      tzOffsetMin: req.body?.tzOffsetMin,
    });
    res.json(result);
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

// Fail / forfeit goal (triggers penalty & possible downgrade!)
router.post('/goals/:id/fail', requireAuth, async (req, res) => {
  try {
    const reason = req.body?.reason === 'expired' ? 'expired' : 'failed';
    const result = await failGoal(req.userId, Number(req.params.id), reason);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Delete a goal (protected by 15-minute Anti-Escape Lock on active goals!)
router.delete('/goals/:id', requireAuth, async (req, res) => {
  try {
    const result = await deleteGoal(req.userId, Number(req.params.id));
    res.json(result);
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

// Trigger explicit expiration check
router.post('/goals/check-expired', requireAuth, async (req, res) => {
  try {
    const { simulateGoalId } = req.body || {};
    let reports = await processExpiredGoals(req.userId);

    if (simulateGoalId) {
      const g = await db.get(`SELECT * FROM goals WHERE id = ? AND user_id = ? AND status = 'active'`, [
        Number(simulateGoalId),
        req.userId,
      ]);
      if (g) {
        reports = [...reports, await applyGoalFailure(req.userId, g, 'expired')];
      }
    }

    const goals = await db.all(
      `SELECT * FROM goals WHERE user_id = ?
       ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, due_at ASC, id DESC`,
      [req.userId]
    );
    res.json({ expiredReports: reports, goals, user: await getUserById(req.userId) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Buy upgrade
router.post('/upgrades/buy', requireAuth, async (req, res) => {
  try {
    const { upgradeId } = req.body || {};
    const result = await purchaseUpgrade(req.userId, upgradeId);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Buy or equip Chromatic Skin in Dojo
router.post('/dojo/skin', requireAuth, async (req, res) => {
  try {
    const result = await selectOrBuySkin(req.userId, req.body?.skinId);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Switch Fighter Archetype in Dojo (free once every 7 days, or 100 KP)
router.post('/dojo/archetype', requireAuth, async (req, res) => {
  try {
    const result = await switchArchetype(req.userId, req.body?.archetype);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Global Leaderboard — REAL HUMAN PLAYERS ONLY (no CPU bots!) + Current Monthly Season
router.get('/leaderboard', async (req, res) => {
  try {
    const sortBy = String(req.query.sort || 'kombatScore');
    const players = await getLeaderboard(sortBy, 100);
    res.json({ players, season: getCurrentSeasonInfo() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Arena VS IA sparring list (real players + arcade CPU bots for solo practice)
router.get('/rivals', async (req, res) => {
  try {
    const token = extractToken(req);
    const payload = verifyToken(token);
    const rivals = await getArenaRivals(payload?.uid || null);
    res.json({ rivals });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================================
// FRIEND PACTS ("PATTO TRA AMICI" — 1v1 ACCOUNTABILITY CHALLENGES)
// ============================================================================
router.get('/pacts', requireAuth, async (req, res) => {
  try {
    const pacts = await listUserPacts(req.userId);
    res.json({ pacts });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/pacts/:code', async (req, res) => {
  try {
    const pact = await getPactByCode(req.params.code);
    if (!pact) return res.status(404).json({ error: 'Patto non trovato.' });
    res.json({ pact });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/pacts', requireAuth, async (req, res) => {
  try {
    const pact = await createPact(req.userId, req.body || {});
    res.status(201).json({ pact });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/pacts/:code/accept', requireAuth, async (req, res) => {
  try {
    const pact = await acceptPact(req.userId, req.params.code);
    res.json({ pact, user: await getUserById(req.userId) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/pacts/:id', requireAuth, async (req, res) => {
  try {
    const resObj = await cancelPact(req.userId, Number(req.params.id));
    res.json(resObj);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Direct check-in on a Friend Pact for either participant (separate from regular goals!)
router.post('/pacts/:id/checkin', requireAuth, async (req, res) => {
  try {
    const result = await checkinPact(req.userId, Number(req.params.id), req.body?.note || '');
    res.json(result);
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

// Undo own latest Friend Pact check-in (within 10-minute grace window)
router.post('/pacts/:id/undo-checkin', requireAuth, async (req, res) => {
  try {
    const result = await undoPactCheckin(req.userId, Number(req.params.id));
    res.json(result);
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

// ============================================================================
// WEB PUSH NOTIFICATIONS (VAPID — Android & iOS 16.4+ PWA)
// ============================================================================
router.get('/push/vapid-public-key', (_req, res) => {
  const publicKey = getVapidPublicKey();
  res.json({ enabled: Boolean(publicKey), publicKey });
});

router.get('/push/status', requireAuth, async (req, res) => {
  try {
    const count = await getUserPushCount(req.userId);
    res.json({ subscribed: count > 0, count, publicKey: getVapidPublicKey() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/push/subscribe', requireAuth, async (req, res) => {
  try {
    await savePushSubscription(req.userId, req.body?.subscription || req.body);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/push/unsubscribe', requireAuth, async (req, res) => {
  try {
    await removePushSubscription(req.userId, req.body?.endpoint || null);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/push/test', requireAuth, async (req, res) => {
  try {
    const out = await sendPushToUser(req.userId, {
      title: '🔔 NOTIFICHE KOMBAT GOALS ATTIVE!',
      body: 'Ti avviseremo prima delle scadenze, sulle sfide e sui Patti tra amici!',
      url: '/',
      tag: 'kg-test-push',
    });
    res.json({ ok: true, sent: out.sent });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Global Clash-of-Clans Chat history + live online count
router.get('/chat', async (_req, res) => {
  try {
    const messages = await getRecentChatMessages(50);
    res.json({ messages, onlineCount: getOnlinePlayerCount() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Clan Activity Feed (global accountability stream + Respect/Shame reactions)
router.get('/feed', async (req, res) => {
  try {
    const token = extractToken(req);
    const payload = verifyToken(token);
    const viewerId = payload?.uid ? Number(payload.uid) : null;
    const feed = await getClanFeed(viewerId, 35);
    res.json({ feed });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Toggle Respect / Shame reaction on a Clan Feed event
router.post('/feed/:id/react', requireAuth, async (req, res) => {
  try {
    const result = await toggleEventReaction(req.userId, Number(req.params.id), req.body?.reaction);
    cacheInvalidatePrefix('feed:');
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Clan Fair Play Tribunal: flag a completed goal as fake / farmed ("porchettata")
router.post('/feed/:id/flag-fake', requireAuth, async (req, res) => {
  try {
    const result = await toggleEventFakeFlag(req.userId, Number(req.params.id));
    res.json(result);
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

// Public player profile for comparison / local 2P selection
router.get('/players/:id', async (req, res) => {
  try {
    const row = await db.get('SELECT * FROM users WHERE id = ?', [Number(req.params.id)]);
    if (!row) return res.status(404).json({ error: 'Combattente non trovato.' });
    const player = serializeUser(row);
    const recentMatches = await db.all(
      'SELECT * FROM matches WHERE p1_id = ? OR p2_id = ? ORDER BY id DESC LIMIT 8',
      [row.id, row.id]
    );
    res.json({ player, recentMatches });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================================
// RUSSIAN ORAL 14-DAY BOOTCAMP — CLOUD PROGRESS & SRS SYNC
// ============================================================================
router.get('/russian/state', requireAuth, async (req, res) => {
  try {
    const row = await db.get('SELECT russian_state_json FROM users WHERE id = ?', [req.userId]);
    let state = {};
    try {
      state = JSON.parse(row?.russian_state_json || '{}') || {};
    } catch {
      state = {};
    }
    res.json({ state });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/russian/state', requireAuth, async (req, res) => {
  try {
    const incoming = req.body?.state;
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
      return res.status(400).json({ error: 'Stato corso russo non valido.' });
    }
    const clean = {
      selectedDay: Math.max(1, Math.min(14, Math.floor(Number(incoming.selectedDay) || 1))),
      displayMode: ['audio', 'ipa', 'it'].includes(incoming.displayMode) ? incoming.displayMode : 'ipa',
      voicePref: ['auto', 'f', 'm'].includes(incoming.voicePref) ? incoming.voicePref : 'auto',
      playbackRate: [0.75, 0.9, 1.0].includes(Number(incoming.playbackRate)) ? Number(incoming.playbackRate) : 0.9,
      srsStore: incoming.srsStore && typeof incoming.srsStore === 'object' ? incoming.srsStore : {},
      progress: incoming.progress && typeof incoming.progress === 'object' ? incoming.progress : {},
      notes: incoming.notes && typeof incoming.notes === 'object' ? incoming.notes : {},
      updatedAt: new Date().toISOString(),
    };
    const serialized = JSON.stringify(clean);
    if (serialized.length > 131072) {
      return res.status(400).json({ error: 'Dati del corso troppo grandi.' });
    }
    await db.run('UPDATE users SET russian_state_json = ? WHERE id = ?', [serialized, req.userId]);
    res.json({ ok: true, state: clean });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Record offline (vs CPU / Local 2P) match result — NEVER inflates real Live PvP rank!
router.post('/matches', requireAuth, async (req, res) => {
  try {
    const body = req.body || {};
    const safeMode = body.mode === 'local_2p' ? 'local_2p' : 'vs_ai';
    await recordMatchResult({
      mode: safeMode,
      stage: body.stage || 'neon_pit',
      p1Id: req.userId,
      p1Name: body.p1Name || 'PLAYER 1',
      p1Archetype: body.p1Archetype || 'scorch_wraith',
      p2Id: body.p2Id || null,
      p2Name: body.p2Name || 'RIVAL',
      p2Archetype: body.p2Archetype || 'zero_frost',
      winnerSide: body.winnerSide === 2 ? 2 : 1,
      p1Rounds: Number(body.p1Rounds || 0),
      p2Rounds: Number(body.p2Rounds || 0),
      fatality: Boolean(body.fatality),
      serverAuthoritative: false,
    });
    res.json({ ok: true, user: await getUserById(req.userId) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
