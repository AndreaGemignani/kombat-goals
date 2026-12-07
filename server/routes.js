import express from 'express';
import { db, generateUniquePlayerTag } from './db.js';
import { createToken, extractToken, hashPassword, verifyPassword, verifyToken } from './auth.js';
import {
  applyGoalFailure,
  completeGoal,
  createGoal,
  failGoal,
  getClanFeed,
  getLeaderboard,
  getUserById,
  logEvent,
  processExpiredGoals,
  purchaseUpgrade,
  recordMatchResult,
  serializeUser,
  toggleEventReaction,
} from './gameLogic.js';
import { ARCHETYPES, DEFAULT_UPGRADES } from '../shared/constants.js';
import { getTelegramBotStatus } from './telegramBot.js';
import { getOnlinePlayerCount, getRecentChatMessages } from './pvpServer.js';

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

// Health check
router.get('/health', (_req, res) => {
  res.json({
    ok: true,
    game: 'KOMBAT GOALS',
    dbMode: db.mode,
    dbProvider: db.provider,
    telegramBot: getTelegramBotStatus(),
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

// Current authenticated profile + automatic expiration check
router.get('/me', requireAuth, async (req, res) => {
  try {
    const expiredReports = await processExpiredGoals(req.userId);
    const user = await getUserById(req.userId);
    const events = await db.all(
      'SELECT * FROM events_log WHERE user_id = ? ORDER BY id DESC LIMIT 25',
      [req.userId]
    );
    const recentMatches = await db.all(
      'SELECT * FROM matches WHERE p1_id = ? OR p2_id = ? ORDER BY id DESC LIMIT 12',
      [req.userId, req.userId]
    );

    res.json({ user, expiredReports, events, recentMatches });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// List user's goals (auto-expires overdue ones first)
router.get('/goals', requireAuth, async (req, res) => {
  try {
    const expiredReports = await processExpiredGoals(req.userId);
    const goals = await db.all(
      `SELECT * FROM goals WHERE user_id = ?
       ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, due_at ASC, id DESC`,
      [req.userId]
    );
    const user = await getUserById(req.userId);
    res.json({ goals, expiredReports, user });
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

// Complete goal
router.post('/goals/:id/complete', requireAuth, async (req, res) => {
  try {
    const result = await completeGoal(req.userId, Number(req.params.id));
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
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

// Delete a goal
router.delete('/goals/:id', requireAuth, async (req, res) => {
  try {
    const goal = await db.get('SELECT * FROM goals WHERE id = ? AND user_id = ?', [
      Number(req.params.id),
      req.userId,
    ]);
    if (!goal) return res.status(404).json({ error: 'Obiettivo non trovato.' });
    await db.run('DELETE FROM goals WHERE id = ?', [goal.id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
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

// Leaderboard
router.get('/leaderboard', async (req, res) => {
  try {
    const sortBy = String(req.query.sort || 'kombatScore');
    const players = await getLeaderboard(sortBy);
    res.json({ players });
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
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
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

// Record offline (vs CPU / Local 2P) match result
router.post('/matches', requireAuth, async (req, res) => {
  try {
    const body = req.body || {};
    await recordMatchResult({
      mode: body.mode || 'vs_ai',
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
    });
    res.json({ ok: true, user: await getUserById(req.userId) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
