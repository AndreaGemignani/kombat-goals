import crypto from 'node:crypto';
import express from 'express';
import { db } from './db.js';
import { extractToken, verifyToken } from './auth.js';
import {
  callKompaiTelegram,
  computeKompaiWebhookSecret,
  dateLabelIt,
  formatRecap,
  getKompaiBotUsername,
  getUserGoalsForDate,
  handleKompaiUpdate,
  localParts,
  makePairCode,
  randomToken,
  safeEqual,
  sha256Hex,
} from '../shared/kompaiLogic.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const SHARE_TOKEN_RE = /^[A-Za-z0-9_-]{32,80}$/;
const MAX_NOTE_BYTES = 1_000_000;

let cachedKompaiUsername = null;
let cachedKompaiUsernameAt = 0;

function getKompaiBotToken() {
  return String(process.env.KOMPAI_TELEGRAM_BOT_TOKEN || '').trim();
}

function getConfiguredUnlockPassword() {
  return String(process.env.NOTES_UNLOCK_PASSWORD || '').trim();
}

async function resolveKompaiBotUsername() {
  const envName = String(process.env.KOMPAI_TELEGRAM_BOT_USERNAME || '').trim().replace(/^@/, '');
  if (envName) return envName;
  const token = getKompaiBotToken();
  if (!token) return null;
  if (cachedKompaiUsername && Date.now() - cachedKompaiUsernameAt < 10 * 60 * 1000) {
    return cachedKompaiUsername;
  }
  const username = await getKompaiBotUsername(token);
  if (username) {
    cachedKompaiUsername = username;
    cachedKompaiUsernameAt = Date.now();
  }
  return username;
}

// Strict per-user+IP rate limiter for password unlock (5 attempts / 15 min)
const unlockAttempts = new Map();
function checkUnlockRateLimit(key) {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const maxAttempts = 5;
  let rec = unlockAttempts.get(key);
  if (!rec || now > rec.resetAt) {
    rec = { count: 0, resetAt: now + windowMs };
    unlockAttempts.set(key, rec);
  }
  if (rec.count >= maxAttempts) {
    return { allowed: false, retrySec: Math.max(1, Math.ceil((rec.resetAt - now) / 1000)) };
  }
  rec.count += 1;
  return { allowed: true };
}

export function resetUnlockRateLimitForTests() {
  unlockAttempts.clear();
}

async function requireAuth(req, res, next) {
  try {
    const token = extractToken(req);
    const payload = verifyToken(token);
    if (!payload || !payload.uid) {
      return res.status(401).json({ error: 'Sessione non valida. Effettua il login.' });
    }
    const row = await db.get('SELECT id, username, notes_unlocked FROM users WHERE id = ?', [payload.uid]);
    if (!row) {
      return res.status(401).json({ error: 'Account non trovato.' });
    }
    req.userId = Number(row.id);
    req.username = row.username;
    req.notesUnlocked = Boolean(row.notes_unlocked);
    next();
  } catch (err) {
    res.status(500).json({ error: err.message || 'Errore autenticazione.' });
  }
}

function requireNotesUnlocked(req, res, next) {
  if (!req.notesUnlocked) {
    return res.status(403).json({ error: 'Sezione OnlineNote bloccata. Inserisci la parola di attivazione.' });
  }
  next();
}

function validContent(c) {
  if (!c || typeof c !== 'object') return false;
  try {
    return JSON.stringify(c).length <= MAX_NOTE_BYTES;
  } catch {
    return false;
  }
}

function serializeNoteRow(row) {
  let contentJSON = { type: 'doc', content: [{ type: 'paragraph' }] };
  try {
    contentJSON = typeof row.content_json === 'string' ? JSON.parse(row.content_json) : row.content_json;
  } catch {}
  return {
    id: row.id,
    title: row.title || '',
    contentJSON,
    preview: row.preview || '',
    pinned: Boolean(row.pinned),
    createdAt: Number(row.created_at) || Date.now(),
    updatedAt: Number(row.updated_at) || Date.now(),
    ...(row.share_token && row.share_owner_secret
      ? { share: { token: row.share_token, ownerSecret: row.share_owner_secret } }
      : {}),
  };
}

function serializeTaskRow(row) {
  return {
    id: row.id,
    task_date: row.task_date,
    title: row.title,
    due_time: row.due_time || null,
    completed: Boolean(row.completed),
    completed_at: row.completed_at || null,
  };
}

async function ensureKompaiProfile(userId) {
  let profile = await db.get('SELECT * FROM kompai_profiles WHERE user_id = ?', [userId]);
  if (profile) return profile;

  for (let attempt = 0; attempt < 15; attempt++) {
    const code = makePairCode();
    const exists = await db.get('SELECT user_id FROM kompai_profiles WHERE pair_code = ?', [code]);
    if (!exists) {
      await db.run(
        `INSERT INTO kompai_profiles (user_id, pair_code, timezone) VALUES (?, ?, 'Europe/Rome')`,
        [userId, code]
      );
      return db.get('SELECT * FROM kompai_profiles WHERE user_id = ?', [userId]);
    }
  }
  throw new Error('Impossibile generare un codice di collegamento Kompai.');
}

async function buildOwnerInfo(profile) {
  const botUsername = await resolveKompaiBotUsername();
  return {
    pairCode: profile.pair_code,
    telegramLinked: profile.telegram_chat_id !== null && profile.telegram_chat_id !== undefined,
    telegramUsername: profile.telegram_username || null,
    timezone: profile.timezone || 'Europe/Rome',
    botUsername,
    deepLink: botUsername ? `https://t.me/${botUsername}?start=${profile.pair_code}` : null,
  };
}

export function createNotesRouter() {
  const router = express.Router();

  // =========================================================================
  // 1. CONTROLLED UNLOCK GATE (Password verified server-side from env var!)
  // =========================================================================
  router.get('/notes/status', requireAuth, async (req, res) => {
    try {
      res.json({
        unlocked: req.notesUnlocked,
        configured: Boolean(getConfiguredUnlockPassword()),
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/notes/unlock', requireAuth, async (req, res) => {
    try {
      if (req.notesUnlocked) {
        await ensureKompaiProfile(req.userId);
        return res.json({ unlocked: true });
      }

      const expected = getConfiguredUnlockPassword();
      if (!expected) {
        return res.status(503).json({
          error: 'Attivazione OnlineNote non ancora configurata sul server (NOTES_UNLOCK_PASSWORD).',
        });
      }

      const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
      const rl = checkUnlockRateLimit(`${req.userId}:${ip}`);
      if (!rl.allowed) {
        return res.status(429).json({
          error: `Troppi tentativi errati. Riprova tra ${Math.ceil(rl.retrySec / 60)} minuti.`,
        });
      }

      const provided = String(req.body?.password || '').trim();
      const ok =
        provided.length > 0 &&
        provided.length === expected.length &&
        crypto.timingSafeEqual(Buffer.from(provided, 'utf8'), Buffer.from(expected, 'utf8'));

      if (!ok) {
        return res.status(403).json({ error: 'Parola di attivazione non corretta.' });
      }

      await db.run('UPDATE users SET notes_unlocked = 1 WHERE id = ?', [req.userId]);
      await ensureKompaiProfile(req.userId);
      unlockAttempts.delete(`${req.userId}:${ip}`);
      return res.json({ unlocked: true });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Errore durante lo sblocco.' });
    }
  });

  // =========================================================================
  // 2. PRIVATE MULTI-DEVICE NOTES CRUD (STRICTLY WHERE user_id = req.userId)
  // =========================================================================
  router.get('/notes', requireAuth, requireNotesUnlocked, async (req, res) => {
    try {
      const rows = await db.all(
        'SELECT * FROM user_notes WHERE user_id = ? ORDER BY pinned DESC, updated_at DESC',
        [req.userId]
      );
      res.json({ notes: rows.map(serializeNoteRow) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/notes', requireAuth, requireNotesUnlocked, async (req, res) => {
    try {
      const body = req.body || {};
      const title = String(body.title ?? '').slice(0, 300);
      const contentJSON = body.contentJSON ?? { type: 'doc', content: [{ type: 'paragraph' }] };
      if (!validContent(contentJSON)) {
        return res.status(400).json({ error: 'Contenuto della nota non valido o troppo grande (max 1 MB).' });
      }
      const preview = String(body.preview ?? '').slice(0, 200);
      const pinned = body.pinned ? 1 : 0;
      const now = Date.now();
      const createdAt = Number.isFinite(Number(body.createdAt)) ? Number(body.createdAt) : now;
      const updatedAt = Number.isFinite(Number(body.updatedAt)) ? Number(body.updatedAt) : now;
      const id = `n_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
      const shareToken = typeof body.share?.token === 'string' ? body.share.token.slice(0, 80) : null;
      const shareSecret = typeof body.share?.ownerSecret === 'string' ? body.share.ownerSecret.slice(0, 80) : null;

      await db.run(
        `INSERT INTO user_notes (
          id, user_id, title, content_json, preview, pinned, share_token, share_owner_secret, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          req.userId,
          title,
          JSON.stringify(contentJSON),
          preview,
          pinned,
          shareToken,
          shareSecret,
          createdAt,
          updatedAt,
        ]
      );

      const created = await db.get('SELECT * FROM user_notes WHERE id = ? AND user_id = ?', [id, req.userId]);
      res.status(201).json({ note: serializeNoteRow(created) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // Batch import backup (for migrating personal notes from old GemiNote localStorage JSON or multiple .html files)
  router.post('/notes/import-batch', requireAuth, requireNotesUnlocked, async (req, res) => {
    try {
      const incoming = Array.isArray(req.body?.notes) ? req.body.notes : [];
      if (incoming.length === 0 || incoming.length > 200) {
        return res.status(400).json({ error: 'Fornisci tra 1 e 200 note valide da importare.' });
      }

      const imported = [];
      const now = Date.now();
      for (const item of incoming) {
        if (!item || typeof item !== 'object') continue;
        const contentJSON = item.contentJSON ?? { type: 'doc', content: [{ type: 'paragraph' }] };
        if (!validContent(contentJSON)) continue;
        const id = `n_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
        const title = String(item.title ?? '').slice(0, 300);
        const preview = String(item.preview ?? '').slice(0, 200);
        const pinned = item.pinned ? 1 : 0;
        const createdAt = Number.isFinite(Number(item.createdAt)) ? Number(item.createdAt) : now;
        const updatedAt = Number.isFinite(Number(item.updatedAt)) ? Number(item.updatedAt) : now;
        const shareToken = typeof item.share?.token === 'string' ? item.share.token.slice(0, 80) : null;
        const shareSecret = typeof item.share?.ownerSecret === 'string' ? item.share.ownerSecret.slice(0, 80) : null;

        await db.run(
          `INSERT INTO user_notes (
            id, user_id, title, content_json, preview, pinned, share_token, share_owner_secret, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            req.userId,
            title,
            JSON.stringify(contentJSON),
            preview,
            pinned,
            shareToken,
            shareSecret,
            createdAt,
            updatedAt,
          ]
        );
        const row = await db.get('SELECT * FROM user_notes WHERE id = ? AND user_id = ?', [id, req.userId]);
        if (row) imported.push(serializeNoteRow(row));
      }

      res.status(201).json({ importedCount: imported.length, notes: imported });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.put('/notes/:id', requireAuth, requireNotesUnlocked, async (req, res) => {
    try {
      const noteId = String(req.params.id || '');
      const existing = await db.get('SELECT * FROM user_notes WHERE id = ? AND user_id = ?', [
        noteId,
        req.userId,
      ]);
      if (!existing) {
        return res.status(404).json({ error: 'Nota non trovata.' });
      }

      const body = req.body || {};
      const nextTitle = body.title !== undefined ? String(body.title).slice(0, 300) : existing.title;
      let nextContentStr = existing.content_json;
      if (body.contentJSON !== undefined) {
        if (!validContent(body.contentJSON)) {
          return res.status(400).json({ error: 'Contenuto della nota non valido o troppo grande.' });
        }
        nextContentStr = JSON.stringify(body.contentJSON);
      }
      const nextPreview = body.preview !== undefined ? String(body.preview).slice(0, 200) : existing.preview;
      const nextPinned = body.pinned !== undefined ? (body.pinned ? 1 : 0) : existing.pinned;
      let nextShareToken = existing.share_token;
      let nextShareSecret = existing.share_owner_secret;
      if ('share' in body) {
        if (body.share === null || body.share === undefined) {
          nextShareToken = null;
          nextShareSecret = null;
        } else if (typeof body.share === 'object') {
          nextShareToken = typeof body.share.token === 'string' ? body.share.token.slice(0, 80) : null;
          nextShareSecret = typeof body.share.ownerSecret === 'string' ? body.share.ownerSecret.slice(0, 80) : null;
        }
      }
      const updatedAt = Date.now();

      await db.run(
        `UPDATE user_notes
         SET title = ?, content_json = ?, preview = ?, pinned = ?, share_token = ?, share_owner_secret = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`,
        [
          nextTitle,
          nextContentStr,
          nextPreview,
          nextPinned,
          nextShareToken,
          nextShareSecret,
          updatedAt,
          noteId,
          req.userId,
        ]
      );

      const updated = await db.get('SELECT * FROM user_notes WHERE id = ? AND user_id = ?', [noteId, req.userId]);
      res.json({ note: serializeNoteRow(updated) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.delete('/notes/:id', requireAuth, requireNotesUnlocked, async (req, res) => {
    try {
      const noteId = String(req.params.id || '');
      const existing = await db.get('SELECT id FROM user_notes WHERE id = ? AND user_id = ?', [
        noteId,
        req.userId,
      ]);
      if (!existing) {
        return res.status(404).json({ error: 'Nota non trovata.' });
      }
      await db.run('DELETE FROM user_notes WHERE id = ? AND user_id = ?', [noteId, req.userId]);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // =========================================================================
  // 3. SHARED NOTES (Capability-URL sharing: /s/:token & /?copy=<token>)
  //    - create / revoke require authenticated unlocked user
  //    - get / update work publicly ONLY with valid 256-bit capability token
  // =========================================================================
  router.post('/shared-notes', async (req, res) => {
    try {
      const body = req.body || {};
      const action = String(body.action || '');
      const title = typeof body.title === 'string' ? body.title.slice(0, 300) : '';

      if (action === 'create') {
        const authToken = extractToken(req);
        const payload = verifyToken(authToken);
        if (!payload?.uid) return res.status(401).json({ error: 'Login richiesto per condividere una nota.' });
        const uRow = await db.get('SELECT id, notes_unlocked FROM users WHERE id = ?', [payload.uid]);
        if (!uRow || !uRow.notes_unlocked) {
          return res.status(403).json({ error: 'Sezione OnlineNote non sbloccata.' });
        }
        if (!validContent(body.content)) return res.status(400).json({ error: 'Contenuto non valido.' });

        const token = randomToken();
        const ownerSecret = randomToken();
        const id = crypto.randomUUID();
        const nowIso = new Date().toISOString();
        const isSnapshot = body.snapshot ? 1 : 0;

        await db.run(
          `INSERT INTO shared_notes (
            id, owner_user_id, token_hash, owner_secret_hash, title, content_json, version, is_snapshot, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
          [
            id,
            Number(uRow.id),
            await sha256Hex(token),
            await sha256Hex(ownerSecret),
            title,
            JSON.stringify(body.content),
            isSnapshot,
            nowIso,
            nowIso,
          ]
        );
        return res.json({ token, ownerSecret, version: 1, updatedAt: nowIso });
      }

      if (typeof body.token !== 'string' || !SHARE_TOKEN_RE.test(body.token)) {
        return res.status(404).json({ error: 'Link non valido.' });
      }
      const tokenHash = await sha256Hex(body.token);

      if (action === 'get') {
        const row = await db.get(
          'SELECT title, content_json, version, updated_at FROM shared_notes WHERE token_hash = ?',
          [tokenHash]
        );
        if (!row) return res.status(404).json({ error: 'Nota non trovata o condivisione disattivata.' });
        let content = { type: 'doc', content: [{ type: 'paragraph' }] };
        try {
          content = typeof row.content_json === 'string' ? JSON.parse(row.content_json) : row.content_json;
        } catch {}
        return res.json({
          title: row.title,
          content,
          version: Number(row.version),
          updatedAt: row.updated_at,
        });
      }

      if (action === 'update') {
        if (!validContent(body.content)) return res.status(400).json({ error: 'Contenuto non valido.' });
        const cur = await db.get('SELECT id, version FROM shared_notes WHERE token_hash = ?', [tokenHash]);
        if (!cur) return res.status(404).json({ error: 'Nota non trovata o condivisione disattivata.' });
        const nextVersion = Number(cur.version) + 1;
        const nowIso = new Date().toISOString();
        await db.run(
          'UPDATE shared_notes SET title = ?, content_json = ?, version = ?, updated_at = ? WHERE id = ?',
          [title, JSON.stringify(body.content), nextVersion, nowIso, cur.id]
        );
        return res.json({ version: nextVersion, updatedAt: nowIso });
      }

      if (action === 'revoke') {
        if (typeof body.ownerSecret !== 'string') return res.status(403).json({ error: 'Non autorizzato.' });
        const secretHash = await sha256Hex(body.ownerSecret);
        const cur = await db.get(
          'SELECT id FROM shared_notes WHERE token_hash = ? AND owner_secret_hash = ?',
          [tokenHash, secretHash]
        );
        if (!cur) return res.status(403).json({ error: 'Non autorizzato.' });
        await db.run('DELETE FROM shared_notes WHERE id = ?', [cur.id]);
        return res.json({ ok: true });
      }

      return res.status(400).json({ error: 'Azione sconosciuta.' });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Errore del server.' });
    }
  });

  // =========================================================================
  // 4. DAILY TASKS & KOMPAI TELEGRAM PROFILE (STRICTLY WHERE user_id = req.userId)
  // =========================================================================
  router.get('/tasks/profile', requireAuth, requireNotesUnlocked, async (req, res) => {
    try {
      const profile = await ensureKompaiProfile(req.userId);
      res.json({ owner: await buildOwnerInfo(profile) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/tasks/profile/unlink', requireAuth, requireNotesUnlocked, async (req, res) => {
    try {
      await ensureKompaiProfile(req.userId);
      await db.run(
        'UPDATE kompai_profiles SET telegram_chat_id = NULL, telegram_username = NULL WHERE user_id = ?',
        [req.userId]
      );
      const profile = await db.get('SELECT * FROM kompai_profiles WHERE user_id = ?', [req.userId]);
      res.json({ ok: true, owner: await buildOwnerInfo(profile) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/tasks', requireAuth, requireNotesUnlocked, async (req, res) => {
    try {
      const from = String(req.query.from || '');
      const to = String(req.query.to || '');
      if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
        return res.status(400).json({ error: 'Date non valide (usa YYYY-MM-DD).' });
      }
      const [rows, profile, goalRows] = await Promise.all([
        db.all(
          `SELECT id, task_date, title, due_time, completed, completed_at
           FROM daily_tasks
           WHERE user_id = ? AND task_date >= ? AND task_date <= ?
           ORDER BY task_date ASC, CASE WHEN due_time IS NULL THEN 1 ELSE 0 END ASC, due_time ASC, created_at ASC`,
          [req.userId, from, to]
        ),
        db.get('SELECT timezone FROM kompai_profiles WHERE user_id = ?', [req.userId]),
        db.all(
          `SELECT id, title, category, difficulty, reward_points, penalty_points, due_at, status
           FROM goals
           WHERE user_id = ? AND status IN ('active', 'completed', 'failed', 'expired')
           ORDER BY due_at ASC`,
          [req.userId]
        ),
      ]);
      const tz = profile?.timezone || 'Europe/Rome';
      const goals = [];
      for (const g of goalRows ?? []) {
        const ms = Date.parse(String(g.due_at || ''));
        if (Number.isNaN(ms)) continue;
        const loc = localParts(tz, ms);
        if (loc.date >= from && loc.date <= to) {
          goals.push({
            id: Number(g.id),
            task_date: loc.date,
            due_time: loc.time,
            title: g.title,
            category: g.category,
            difficulty: g.difficulty,
            reward_points: Number(g.reward_points || 0),
            penalty_points: Number(g.penalty_points || 0),
            status: g.status,
          });
        }
      }
      res.json({ tasks: rows.map(serializeTaskRow), goals });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/tasks', requireAuth, requireNotesUnlocked, async (req, res) => {
    try {
      const title = String(req.body?.title ?? '').trim();
      const date = String(req.body?.date ?? '');
      const rawDue = req.body?.dueTime ? String(req.body.dueTime).trim().slice(0, 5) : null;
      if (!title || title.length > 300) return res.status(400).json({ error: 'Titolo non valido.' });
      if (!DATE_RE.test(date)) return res.status(400).json({ error: 'Data non valida.' });
      if (rawDue && !TIME_RE.test(rawDue)) return res.status(400).json({ error: 'Orario non valido.' });

      const id = crypto.randomUUID();
      const nowIso = new Date().toISOString();
      await db.run(
        `INSERT INTO daily_tasks (id, user_id, task_date, title, due_time, completed, position, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?)`,
        [id, req.userId, date, title, rawDue, nowIso, nowIso]
      );
      const row = await db.get(
        'SELECT id, task_date, title, due_time, completed, completed_at FROM daily_tasks WHERE id = ? AND user_id = ?',
        [id, req.userId]
      );
      res.status(201).json({ task: serializeTaskRow(row) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.patch('/tasks/:id', requireAuth, requireNotesUnlocked, async (req, res) => {
    try {
      const id = String(req.params.id || '');
      const existing = await db.get('SELECT * FROM daily_tasks WHERE id = ? AND user_id = ?', [
        id,
        req.userId,
      ]);
      if (!existing) return res.status(404).json({ error: 'Attività non trovata.' });

      const sets = [];
      const params = [];
      if (typeof req.body?.title === 'string') {
        const title = req.body.title.trim();
        if (!title || title.length > 300) return res.status(400).json({ error: 'Titolo non valido.' });
        sets.push('title = ?');
        params.push(title);
      }
      if (req.body?.dueTime !== undefined) {
        const dueTime = req.body.dueTime ? String(req.body.dueTime).trim().slice(0, 5) : null;
        if (dueTime && !TIME_RE.test(dueTime)) return res.status(400).json({ error: 'Orario non valido.' });
        sets.push('due_time = ?', 'reminded_at = NULL', 'snoozed_until = NULL');
        params.push(dueTime);
      }
      if (typeof req.body?.completed === 'boolean') {
        sets.push('completed = ?', 'completed_at = ?');
        params.push(req.body.completed ? 1 : 0, req.body.completed ? new Date().toISOString() : null);
        if (req.body.completed) sets.push('snoozed_until = NULL');
      }
      if (sets.length === 0) return res.status(400).json({ error: 'Nessuna modifica.' });

      sets.push('updated_at = ?');
      params.push(new Date().toISOString(), id, req.userId);
      await db.run(`UPDATE daily_tasks SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`, params);

      const updated = await db.get(
        'SELECT id, task_date, title, due_time, completed, completed_at FROM daily_tasks WHERE id = ? AND user_id = ?',
        [id, req.userId]
      );
      res.json({ task: serializeTaskRow(updated) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.delete('/tasks/:id', requireAuth, requireNotesUnlocked, async (req, res) => {
    try {
      const id = String(req.params.id || '');
      const existing = await db.get('SELECT id FROM daily_tasks WHERE id = ? AND user_id = ?', [
        id,
        req.userId,
      ]);
      if (!existing) return res.status(404).json({ error: 'Attività non trovata.' });
      await db.run('DELETE FROM daily_tasks WHERE id = ? AND user_id = ?', [id, req.userId]);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/tasks/recap', requireAuth, requireNotesUnlocked, async (req, res) => {
    try {
      const date = String(req.body?.date || '');
      if (!DATE_RE.test(date)) return res.status(400).json({ error: 'Data non valida.' });
      const profile = await db.get('SELECT telegram_chat_id, timezone FROM kompai_profiles WHERE user_id = ?', [req.userId]);
      if (!profile?.telegram_chat_id) {
        return res.status(400).json({ error: 'Telegram (Kompai) non collegato.' });
      }
      const token = getKompaiBotToken();
      if (!token) {
        return res.status(503).json({ error: 'Bot Kompai non configurato sul server.' });
      }
      const tz = profile.timezone || 'Europe/Rome';
      const [tasks, goalsInfo] = await Promise.all([
        db.all(
          `SELECT id, title, due_time, completed
           FROM daily_tasks
           WHERE user_id = ? AND task_date = ?
           ORDER BY CASE WHEN due_time IS NULL THEN 1 ELSE 0 END ASC, due_time ASC, created_at ASC`,
          [req.userId, date]
        ),
        getUserGoalsForDate(db, req.userId, date, tz),
      ]);
      await callKompaiTelegram(
        'sendMessage',
        {
          chat_id: profile.telegram_chat_id,
          text: formatRecap(dateLabelIt(date), tasks ?? [], goalsInfo.dayGoals),
          parse_mode: 'HTML',
        },
        token
      );
      res.json({ ok: true, sent: (tasks?.length ?? 0) + goalsInfo.dayGoals.length });
    } catch (err) {
      res.status(500).json({ error: err.message || 'Invio riepilogo fallito.' });
    }
  });

  // Optional Express webhook endpoint for Kompai (used for local dev/testing or fallback if CF Worker isn't used)
  router.post('/kompai/webhook', async (req, res) => {
    const token = getKompaiBotToken();
    if (!token) return res.status(503).json({ ok: false, error: 'Kompai bot token not configured' });
    const expected = await computeKompaiWebhookSecret(token);
    const provided = String(req.headers['x-telegram-bot-api-secret-token'] || '');
    if (!safeEqual(provided, expected)) {
      return res.status(401).json({ ok: false, error: 'Unauthorized' });
    }
    try {
      await handleKompaiUpdate(req.body, { db, botToken: token });
      return res.json({ ok: true });
    } catch (err) {
      console.error('[KOMPAI WEBHOOK] error:', err?.message || err);
      return res.json({ ok: true });
    }
  });

  return router;
}
