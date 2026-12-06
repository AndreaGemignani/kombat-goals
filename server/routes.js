import express from 'express';
import { db } from './db.js';
import { createToken, extractToken, hashPassword, verifyPassword, verifyToken } from './auth.js';
import {
  applyGoalFailure,
  completeGoal,
  createGoal,
  failGoal,
  getLeaderboard,
  getUserById,
  logEvent,
  processExpiredGoals,
  purchaseUpgrade,
  recordMatchResult,
  serializeUser,
} from './gameLogic.js';
import { ARCHETYPES, DEFAULT_UPGRADES } from '../shared/constants.js';

export const router = express.Router();

function requireAuth(req, res, next) {
  const token = extractToken(req);
  const payload = verifyToken(token);
  if (!payload || !payload.uid) {
    return res.status(401).json({ error: 'Sessione non valida. Effettua il login.' });
  }
  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.uid);
  if (!userRow) {
    return res.status(401).json({ error: 'Account non trovato.' });
  }
  req.userId = userRow.id;
  next();
}

// Health check
router.get('/health', (_req, res) => {
  res.json({ ok: true, game: 'KOMBAT GOALS', timestamp: new Date().toISOString() });
});

// Register new fighter
router.post('/auth/register', (req, res) => {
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

    const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(cleanUser);
    if (exists) {
      return res.status(409).json({ error: 'Questo username è già occupato nell\'Arena!' });
    }

    const cleanDisplay = String(displayName || cleanUser).trim().slice(0, 24) || cleanUser.toUpperCase();
    const passwordHash = hashPassword(password);

    const info = db
      .prepare(
        `INSERT INTO users (username, display_name, password_hash, archetype, points, total_points_earned, upgrades_json)
         VALUES (?, ?, ?, ?, 100, 100, ?)`
      )
      .run(cleanUser, cleanDisplay.toUpperCase(), passwordHash, archetype, JSON.stringify(DEFAULT_UPGRADES));

    const userId = Number(info.lastInsertRowid);
    logEvent(
      userId,
      'welcome',
      `NUOVO GUERRIERO: ${ARCHETYPES[archetype].name}`,
      'Bonus di benvenuto +100 KP per iniziare il tuo addestramento!',
      100
    );

    const token = createToken(userId, cleanUser);
    const user = getUserById(userId);
    res.status(201).json({ token, user });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Errore durante la registrazione.' });
  }
});

// Login
router.post('/auth/login', (req, res) => {
  try {
    const { username, password } = req.body || {};
    const cleanUser = String(username || '').trim().toLowerCase();
    const row = db.prepare('SELECT * FROM users WHERE username = ? AND is_bot = 0').get(cleanUser);
    if (!row || !verifyPassword(password || '', row.password_hash)) {
      return res.status(401).json({ error: 'Credenziali errate! Controlla username e password.' });
    }

    const expiredReports = processExpiredGoals(row.id);
    const token = createToken(row.id, row.username);
    const user = getUserById(row.id);
    res.json({ token, user, expiredReports });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Errore durante il login.' });
  }
});

// Current authenticated profile + automatic expiration check
router.get('/me', requireAuth, (req, res) => {
  const expiredReports = processExpiredGoals(req.userId);
  const user = getUserById(req.userId);
  const events = db
    .prepare('SELECT * FROM events_log WHERE user_id = ? ORDER BY id DESC LIMIT 25')
    .all(req.userId);
  const recentMatches = db
    .prepare('SELECT * FROM matches WHERE p1_id = ? OR p2_id = ? ORDER BY id DESC LIMIT 12')
    .all(req.userId, req.userId);

  res.json({ user, expiredReports, events, recentMatches });
});

// List user's goals (auto-expires overdue ones first)
router.get('/goals', requireAuth, (req, res) => {
  const expiredReports = processExpiredGoals(req.userId);
  const goals = db
    .prepare(
      `SELECT * FROM goals WHERE user_id = ?
       ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, due_at ASC, id DESC`
    )
    .all(req.userId);
  const user = getUserById(req.userId);
  res.json({ goals, expiredReports, user });
});

// Create goal
router.post('/goals', requireAuth, (req, res) => {
  try {
    const goal = createGoal(req.userId, req.body || {});
    res.status(201).json({ goal });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Complete goal
router.post('/goals/:id/complete', requireAuth, (req, res) => {
  try {
    const result = completeGoal(req.userId, Number(req.params.id));
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Fail / forfeit goal (triggers penalty & possible downgrade!)
router.post('/goals/:id/fail', requireAuth, (req, res) => {
  try {
    const reason = req.body?.reason === 'expired' ? 'expired' : 'failed';
    const result = failGoal(req.userId, Number(req.params.id), reason);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Delete a goal (only removes it without reward; active goals warn in UI that failing is for missed goals)
router.delete('/goals/:id', requireAuth, (req, res) => {
  const goal = db
    .prepare('SELECT * FROM goals WHERE id = ? AND user_id = ?')
    .get(Number(req.params.id), req.userId);
  if (!goal) return res.status(404).json({ error: 'Obiettivo non trovato.' });
  db.prepare('DELETE FROM goals WHERE id = ?').run(goal.id);
  res.json({ ok: true });
});

// Trigger explicit expiration check (or simulate expiry of an active goal for demo/testing)
router.post('/goals/check-expired', requireAuth, (req, res) => {
  const { simulateGoalId } = req.body || {};
  let reports = processExpiredGoals(req.userId);

  if (simulateGoalId) {
    const g = db
      .prepare(`SELECT * FROM goals WHERE id = ? AND user_id = ? AND status = 'active'`)
      .get(Number(simulateGoalId), req.userId);
    if (g) {
      reports = [...reports, applyGoalFailure(req.userId, g, 'expired')];
    }
  }

  const goals = db
    .prepare(
      `SELECT * FROM goals WHERE user_id = ?
       ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, due_at ASC, id DESC`
    )
    .all(req.userId);
  res.json({ expiredReports: reports, goals, user: getUserById(req.userId) });
});

// Buy upgrade
router.post('/upgrades/buy', requireAuth, (req, res) => {
  try {
    const { upgradeId } = req.body || {};
    const result = purchaseUpgrade(req.userId, upgradeId);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Leaderboard
router.get('/leaderboard', (req, res) => {
  const sortBy = String(req.query.sort || 'kombatScore');
  const players = getLeaderboard(sortBy);
  res.json({ players });
});

// Public player profile for comparison / local 2P selection
router.get('/players/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'Combattente non trovato.' });
  const player = serializeUser(row);
  const recentMatches = db
    .prepare('SELECT * FROM matches WHERE p1_id = ? OR p2_id = ? ORDER BY id DESC LIMIT 8')
    .all(row.id, row.id);
  res.json({ player, recentMatches });
});

// Record offline (vs CPU / Local 2P) match result
router.post('/matches', requireAuth, (req, res) => {
  try {
    const body = req.body || {};
    recordMatchResult({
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
    res.json({ ok: true, user: getUserById(req.userId) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
