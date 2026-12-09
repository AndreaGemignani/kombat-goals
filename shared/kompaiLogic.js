// ============================================================================
// KOMPAI — SHARED TELEGRAM ASSISTANT & REMINDER ENGINE (BIDIRECTIONAL)
// Pure Web-Standard ESM: runs identically in Node.js 24 (Express / Tests)
// and Cloudflare Workers (24/7 zero-sleep Webhook + 1-min Cron).
// Supports BOTH OnlineNote daily_tasks AND Kombat Goals missions (`goals`).
// ============================================================================

import {
  FAIR_PLAY_CONFIG,
  GOAL_CATEGORIES,
  GOAL_DIFFICULTIES,
  GOAL_TIMEFRAMES,
  calculateGoalRewards,
  getGoalMinWaitMs,
} from './constants.js';

const PAIR_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SNOOZE_MS = 10 * 60 * 1000;
const APP_PUBLIC_URL = 'https://kombat-goals.onrender.com';

export const YES_RE = /^(s[iì]+|yes|y|ok|fatto|completata|completato|done|✅|👍)$/i;
export const NO_RE = /^(no|n|nope|non ancora|not yet|❌|👎)$/i;
export const DEL_RE = /^(elimina|cancella|delete|rimuovi|🗑️?)$/i;

export const KOMPAI_HELP =
  '📝 <b>Kompai — Assistente OnlineNote + Kombat Goals</b>\n\n' +
  '📌 <b>Promemoria rapidi (OnlineNote, senza penalità):</b>\n' +
  '/promemoria [oggi|domani|GG/MM] [HH:MM] testo\n' +
  '  es. <code>/promemoria 15:30 Comprare il pane</code>\n\n' +
  '⚔ <b>Missioni Kombat Goals (+KP / Streak):</b>\n' +
  '/obiettivo [facile|media|difficile|epica] [oggi|domani|settimana|mese|GG/MM] [HH:MM] testo\n' +
  '  es. <code>/obiettivo difficile domani 18:00 Finire relazione</code>\n' +
  '/obiettivi — lista missioni Kombat attive\n\n' +
  '📅 <b>Riepiloghi unificati (Missioni + Promemoria):</b>\n' +
  '/oggi — tutto ciò che hai oggi\n' +
  '/domani — impegni e missioni di domani\n\n' +
  'Ai promemoria rispondi con i pulsanti o scrivendo «sì», «no» o «elimina».\n' +
  'Per rimandare: «ricordamelo tra 20 minuti», «tra 1 ora» o «alle 18:30».';

export function makePairCode() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += PAIR_ALPHABET[b % PAIR_ALPHABET.length];
  return out;
}

export function randomToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sha256Hex(str) {
  const data = new TextEncoder().encode(String(str));
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeKompaiWebhookSecret(botToken) {
  if (!botToken) return '';
  const data = new TextEncoder().encode(`kompai-webhook:${botToken}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  let bin = '';
  for (const b of new Uint8Array(digest)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function todayIn(tz = 'Europe/Rome', offsetDays = 0, nowMs = Date.now()) {
  const d = new Date(nowMs + offsetDays * 86400000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function localParts(tz = 'Europe/Rome', nowMs = Date.now()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(new Date(nowMs)).map((p) => [p.type, p.value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour === '24' ? '00' : parts.hour}:${parts.minute}`,
  };
}

export function dateLabelIt(date) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('it-IT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

export function zonedToUtc(date, time, tz = 'Europe/Rome') {
  const guess = new Date(`${date}T${time}:00Z`);
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(guess)
      .map((x) => [x.type, x.value])
  );
  const asLocal = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return new Date(guess.getTime() - (asLocal - guess.getTime()));
}

/** JS-compatible timezone offset in minutes (e.g. Rome UTC+1 => -60, UTC+2 => -120). */
export function getTzOffsetMinForZone(tz = 'Europe/Rome', nowMs = Date.now()) {
  const { date, time } = localParts(tz, nowMs);
  const asUtc = Date.parse(`${date}T${time}:00Z`);
  const nowMin = Math.floor(nowMs / 60000) * 60000;
  return Math.round((nowMin - asUtc) / 60000);
}

function parseTimestampMs(raw) {
  if (!raw) return 0;
  const str = String(raw).trim();
  const normalized = str.includes('T') ? str : `${str.replace(' ', 'T')}Z`;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? 0 : ms;
}

export function parseSnooze(raw, tz = 'Europe/Rome', nowMs = Date.now()) {
  const t = String(raw || '')
    .toLowerCase()
    .replace(/^\/(snooze|rimanda|ricorda)(@\w+)?\s*/, '')
    .trim();
  const isSnooze =
    /^(ricordamelo|ricordami|rimanda|rimandalo|posticipa|tra|fra|alle|ore|\d)/.test(t) ||
    /^\/(snooze|rimanda|ricorda)/i.test(String(raw || ''));
  if (!isSnooze) return null;

  let m = t.match(/(?:tra|fra)\s+(\d{1,4}|un|una|mezz)\s*('?ora|ore|h|minuti|minuto|min|m)?/);
  if (m) {
    const n = m[1] === 'un' || m[1] === 'una' ? 1 : m[1] === 'mezz' ? 30 : Number(m[1]);
    const unit = m[2] ?? 'min';
    const mins = m[1] === 'mezz' ? 30 : /ora|ore|h/.test(unit) ? n * 60 : n;
    if (!mins || mins > 7 * 24 * 60) return { error: 'Durata non valida.' };
    return { until: new Date(nowMs + mins * 60000) };
  }

  m = t.match(/(?:alle|ore)?\s*(\d{1,2})(?:[:.](\d{2}))?\s*$/);
  if (m && /alle|ore|[:.]/.test(t)) {
    const h = Number(m[1]);
    const mi = Number(m[2] ?? 0);
    if (h > 23 || mi > 59) return { error: 'Orario non valido.' };
    const hhmm = `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
    let until = zonedToUtc(todayIn(tz, 0, nowMs), hhmm, tz);
    if (until.getTime() <= nowMs) until = zonedToUtc(todayIn(tz, 1, nowMs), hhmm, tz);
    return { until };
  }

  return null;
}

export function parseReminder(raw, tz = 'Europe/Rome', nowMs = Date.now()) {
  const tokens = String(raw || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  let date = todayIn(tz, 0, nowMs);
  let time = null;
  const rest = [];
  const year = Number(date.slice(0, 4));

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const low = t.toLowerCase();
    if (low === 'oggi') {
      date = todayIn(tz, 0, nowMs);
      continue;
    }
    if (low === 'domani') {
      date = todayIn(tz, 1, nowMs);
      continue;
    }
    if (low === 'dopodomani') {
      date = todayIn(tz, 2, nowMs);
      continue;
    }
    let m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      date = `${m[1]}-${m[2]}-${m[3]}`;
      continue;
    }
    m = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
    if (m) {
      const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : year;
      date = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
      continue;
    }
    m = t.match(/^(\d{1,2})[:.](\d{2})$/);
    if (m && Number(m[1]) < 24 && Number(m[2]) < 60) {
      time = `${m[1].padStart(2, '0')}:${m[2]}`;
      if (/^(alle|ore)$/i.test(rest[rest.length - 1] ?? '')) rest.pop();
      continue;
    }
    rest.push(t);
  }

  const title = rest.join(' ').trim();
  if (!title) return { error: 'Scrivi anche il testo del promemoria.' };
  if (title.length > 300) return { error: 'Testo troppo lungo (max 300 caratteri).' };
  if (Number.isNaN(new Date(`${date}T12:00:00Z`).getTime())) return { error: 'Data non valida.' };
  return { date, time, title };
}

const DIFF_MAP = {
  facile: 'easy',
  easy: 'easy',
  media: 'medium',
  medio: 'medium',
  medium: 'medium',
  difficile: 'hard',
  hard: 'hard',
  epica: 'epic',
  epico: 'epic',
  epic: 'epic',
};

const CAT_MAP = {
  studio: 'studio',
  lavoro: 'lavoro',
  fitness: 'fitness',
  palestra: 'fitness',
  personale: 'personale',
  creativita: 'creativita',
  creatività: 'creativita',
};

/** Parses `/obiettivo [facile|media|difficile|epica] [studio|lavoro|fitness|...] [oggi|domani|settimana|mese|GG/MM] [HH:MM] titolo` */
export function parseGoalCommand(raw, tz = 'Europe/Rome', nowMs = Date.now()) {
  const tokens = String(raw || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  let difficulty = 'medium';
  let category = 'personale';
  let timeframe = 'today';
  let customDate = null;
  let customTime = null;
  const rest = [];
  const todayStr = todayIn(tz, 0, nowMs);
  const year = Number(todayStr.slice(0, 4));

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const low = t.toLowerCase();
    // Parse modifiers primarily before the title starts (or clear date/time tokens)
    if (rest.length === 0 && DIFF_MAP[low]) {
      difficulty = DIFF_MAP[low];
      continue;
    }
    if (rest.length === 0 && CAT_MAP[low]) {
      category = CAT_MAP[low];
      continue;
    }
    if (low === 'oggi') {
      timeframe = 'today';
      customDate = todayStr;
      continue;
    }
    if (low === 'domani') {
      timeframe = 'tomorrow';
      customDate = todayIn(tz, 1, nowMs);
      continue;
    }
    if (low === 'dopodomani') {
      timeframe = 'custom';
      customDate = todayIn(tz, 2, nowMs);
      continue;
    }
    if (low === 'settimana' || low === 'week') {
      timeframe = 'week';
      customDate = todayIn(tz, 7, nowMs);
      continue;
    }
    if (low === 'mese' || low === 'month') {
      timeframe = 'month';
      customDate = todayIn(tz, 30, nowMs);
      continue;
    }
    let m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      timeframe = 'custom';
      customDate = `${m[1]}-${m[2]}-${m[3]}`;
      continue;
    }
    m = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
    if (m) {
      const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : year;
      timeframe = 'custom';
      customDate = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
      continue;
    }
    m = t.match(/^(\d{1,2})[:.](\d{2})$/);
    if (m && Number(m[1]) < 24 && Number(m[2]) < 60) {
      customTime = `${m[1].padStart(2, '0')}:${m[2]}`;
      if (/^(alle|ore)$/i.test(rest[rest.length - 1] ?? '')) rest.pop();
      continue;
    }
    rest.push(t);
  }

  const title = rest.join(' ').trim().replace(/\s+/g, ' ');
  if (title.length < FAIR_PLAY_CONFIG.minTitleLength) {
    return { error: `Inserisci un titolo reale (almeno ${FAIR_PLAY_CONFIG.minTitleLength} caratteri).` };
  }
  const letters = title.toLowerCase().replace(/[^a-zàèéìòù0-9]/g, '');
  if (letters.length < 3 || new Set(letters.split('')).size < 2 || /(.)\1{4,}/i.test(title)) {
    return { error: 'Titolo non valido: scrivi un vero obiettivo.' };
  }

  const targetDate = customDate || todayStr;
  if (Number.isNaN(new Date(`${targetDate}T12:00:00Z`).getTime())) {
    return { error: 'Data non valida.' };
  }
  const dueDateObj = customTime
    ? zonedToUtc(targetDate, customTime, tz)
    : new Date(zonedToUtc(targetDate, '23:59', tz).getTime() + 59_999);
  if (customTime && timeframe === 'today') {
    // Keep timeframe='today' unless explicit future date; due_at honors the exact requested hour!
  }
  return {
    title: title.slice(0, 120),
    category: GOAL_CATEGORIES[category] ? category : 'personale',
    difficulty: GOAL_DIFFICULTIES[difficulty] ? difficulty : 'medium',
    timeframe: GOAL_TIMEFRAMES[timeframe] ? timeframe : 'today',
    date: targetDate,
    time: customTime,
    dueAtIso: dueDateObj.toISOString(),
  };
}

export async function getUserGoalsForDate(db, userId, targetDate, tz = 'Europe/Rome') {
  const rows = await db.all(
    `SELECT id, title, category, difficulty, timeframe, reward_points, reward_xp, penalty_points, due_at, status, completed_at
     FROM goals
     WHERE user_id = ? AND status IN ('active', 'completed', 'failed', 'expired')
     ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'completed' THEN 1 ELSE 2 END, due_at ASC`,
    [userId]
  );

  const dayGoals = [];
  let otherActiveCount = 0;

  for (const g of rows ?? []) {
    const dueMs = parseTimestampMs(g.due_at);
    if (!dueMs) continue;
    const dueLocal = localParts(tz, dueMs);
    if (dueLocal.date === targetDate) {
      dayGoals.push({
        ...g,
        localDate: dueLocal.date,
        localTime: dueLocal.time,
      });
    } else if (g.status === 'active') {
      otherActiveCount += 1;
    }
  }

  return { dayGoals, otherActiveCount };
}

export function formatRecap(dateLabel, tasks, goals = [], extra = {}) {
  const taskList = Array.isArray(tasks) ? tasks : [];
  const goalList = Array.isArray(goals) ? goals : [];
  const otherActiveCount = Number(extra.otherActiveCount || 0);

  if (taskList.length === 0 && goalList.length === 0) {
    const lines = [`📅 <b>${escapeHtml(dateLabel)}</b>`, '', 'Nessuna attività per questo giorno.'];
    if (otherActiveCount > 0) {
      lines.push('', `⚔ Hai <b>${otherActiveCount}</b> missioni Kombat attive su altre date → /obiettivi`);
    }
    return lines.join('\n');
  }

  const out = [`📅 <b>${escapeHtml(dateLabel)}</b>`];

  if (goalList.length > 0) {
    out.push('', '⚔ <b>Missioni Kombat Goals</b>');
    for (const g of goalList) {
      const icon = g.status === 'completed' ? '✅' : g.status === 'active' ? '🎯' : '💀';
      const timeTag = g.localTime && g.localTime !== '23:59' ? ` entro ${g.localTime}` : '';
      out.push(`${icon} ${escapeHtml(g.title)} <i>(+${g.reward_points} KP${timeTag})</i>`);
    }
  }

  if (taskList.length > 0) {
    if (goalList.length > 0) out.push('', '📌 <b>Promemoria OnlineNote</b>');
    else out.push('');
    for (const t of taskList) {
      const icon = t.completed ? '✅' : '❌';
      const time = t.due_time ? ` <i>(${String(t.due_time).slice(0, 5)})</i>` : '';
      out.push(`${icon} ${escapeHtml(t.title)}${time}`);
    }
  }

  const totalCount = taskList.length + goalList.length;
  const doneCount =
    taskList.filter((t) => Boolean(t.completed)).length +
    goalList.filter((g) => g.status === 'completed').length;
  const left = totalCount - doneCount;

  out.push(
    '',
    left === 0
      ? `🎉 Tutto completato (${doneCount}/${totalCount})`
      : `Rimanenti: <b>${left}</b> su ${totalCount}`
  );

  if (otherActiveCount > 0) {
    out.push(`📋 Altre <b>${otherActiveCount}</b> missioni attive (settimana/mese) → /obiettivi`);
  }

  return out.join('\n');
}

export async function callKompaiTelegram(method, payload, botToken, customFetch = fetch) {
  if (!botToken) throw new Error('KOMPAI_TELEGRAM_BOT_TOKEN is not configured');
  const res = await customFetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`[${res.status}]: ${text}`);
  }
  const json = JSON.parse(text);
  if (json.ok === false) {
    throw new Error(`[telegram]: ${json.description ?? text}`);
  }
  return json.result;
}

export async function getKompaiBotUsername(botToken, customFetch = fetch) {
  if (!botToken) return null;
  try {
    const me = await callKompaiTelegram('getMe', {}, botToken, customFetch);
    return me?.username ?? null;
  } catch {
    return null;
  }
}

async function createKombatGoalFromKompai(db, userId, parsed, tz, nowMs) {
  const activeGoals = await db.all(`SELECT title FROM goals WHERE user_id = ? AND status = 'active'`, [userId]);
  if ((activeGoals?.length || 0) >= FAIR_PLAY_CONFIG.maxActiveGoals) {
    return {
      error: `Hai già il massimo di ${FAIR_PLAY_CONFIG.maxActiveGoals} missioni attive. Completane alcune prima di aggiungerne altre!`,
    };
  }
  const normTitle = parsed.title.toLowerCase();
  if ((activeGoals ?? []).some((g) => String(g.title || '').trim().toLowerCase() === normTitle)) {
    return { error: 'Hai già una missione attiva con questo stesso titolo!' };
  }

  const todayKey = todayIn(tz, 0, nowMs);
  const cutoffIso = new Date(nowMs - 36 * 60 * 60 * 1000).toISOString();
  const completedRecent = await db.all(
    `SELECT title, completed_at FROM goals WHERE user_id = ? AND status = 'completed' AND completed_at >= ?`,
    [userId, cutoffIso]
  );
  const dupToday = (completedRecent ?? []).some((g) => {
    if (String(g.title || '').trim().toLowerCase() !== normTitle) return false;
    const ms = parseTimestampMs(g.completed_at);
    return ms > 0 && todayIn(tz, 0, ms) === todayKey;
  });
  if (dupToday) {
    return { error: 'Hai già completato questa stessa missione oggi!' };
  }

  const rewards = calculateGoalRewards(parsed.difficulty, parsed.timeframe);
  const tzOffsetMin = getTzOffsetMinForZone(tz, nowMs);
  const nowIso = new Date(nowMs).toISOString();

  await db.run(
    `INSERT INTO goals (
      user_id, title, description, category, difficulty, timeframe, recurrence, tz_offset_min,
      reward_points, reward_xp, penalty_points, due_at, status, created_at
    ) VALUES (?, ?, '', ?, ?, ?, 'none', ?, ?, ?, ?, ?, 'active', ?)`,
    [
      userId,
      parsed.title,
      parsed.category,
      parsed.difficulty,
      parsed.timeframe,
      tzOffsetMin,
      rewards.points,
      rewards.xp,
      rewards.penalty,
      parsed.dueAtIso,
      nowIso,
    ]
  );

  const created = await db.get(
    `SELECT id, title, difficulty, timeframe, reward_points, penalty_points, due_at
     FROM goals WHERE user_id = ? AND status = 'active' ORDER BY id DESC LIMIT 1`,
    [userId]
  );
  return { goal: created };
}

async function completeKombatGoalFromKompai(db, userId, goalId, tz, nowMs) {
  const goal = await db.get('SELECT * FROM goals WHERE id = ? AND user_id = ?', [goalId, userId]);
  if (!goal) return { error: 'Missione non trovata.' };
  if (goal.status !== 'active') return { error: 'Questa missione è già stata chiusa.' };

  const userRow = await db.get('SELECT * FROM users WHERE id = ?', [userId]);
  if (!userRow) return { error: 'Utente non trovato.' };

  // Fair Play maturation check (same rule as web app!)
  const isFirstEverGoal = Number(userRow.goals_completed || 0) === 0;
  const minWaitMs = getGoalMinWaitMs(goal.difficulty);
  const createdMs = parseTimestampMs(goal.created_at);
  if (!isFirstEverGoal && createdMs > 0) {
    const elapsedMs = nowMs - createdMs;
    if (elapsedMs < minWaitMs) {
      const minsLeft = Math.max(1, Math.ceil((minWaitMs - elapsedMs) / 60000));
      const diffLabel = (GOAL_DIFFICULTIES[goal.difficulty]?.label || goal.difficulty).toUpperCase();
      return {
        error: `⏳ Fair Play: attendi ancora ${minsLeft} min prima di completare una missione ${diffLabel} (oppure usa Focus Mode nell'app).`,
      };
    }
  }

  // Daily KP economy cap (same rule as web app!)
  const todayKey = todayIn(tz, 0, nowMs);
  const yesterdayKey = todayIn(tz, -1, nowMs);
  const cutoffIso = new Date(nowMs - 36 * 60 * 60 * 1000).toISOString();
  const recentCompleted = await db.all(
    `SELECT difficulty, reward_points, earned_points, completed_at
     FROM goals
     WHERE user_id = ? AND status = 'completed' AND (fake_revoked IS NULL OR fake_revoked = 0)
       AND completed_at IS NOT NULL AND completed_at >= ?`,
    [userId, cutoffIso]
  );

  let kpEarnedToday = 0;
  let goalsCompletedToday = 0;
  let epicCompletedToday = 0;
  for (const row of recentCompleted ?? []) {
    const ms = parseTimestampMs(row.completed_at);
    if (ms > 0 && todayIn(tz, 0, ms) === todayKey) {
      kpEarnedToday += Number(row.earned_points || row.reward_points || 0);
      goalsCompletedToday += 1;
      if (row.difficulty === 'epic') epicCompletedToday += 1;
    }
  }

  const prevDayKey = userRow.last_goal_day || null;
  const currentStreak = Number(userRow.streak || 0);
  let newStreak = currentStreak;
  let dayAdvanced = false;
  if (prevDayKey === todayKey) {
    newStreak = Math.max(1, currentStreak);
  } else if (prevDayKey === yesterdayKey && currentStreak > 0) {
    newStreak = currentStreak + 1;
    dayAdvanced = true;
  } else {
    newStreak = 1;
    dayAdvanced = true;
  }

  let streakShields = Number(userRow.streak_shields || 0);
  if (dayAdvanced && newStreak > 0 && newStreak % 7 === 0 && streakShields < 2) {
    streakShields += 1;
  }
  const bestStreak = Math.max(Number(userRow.best_streak || 0), newStreak);
  const streakMultiplier = 1 + Math.min(0.3, (newStreak - 1) * 0.05);
  const rawEarned = Math.round(Number(goal.reward_points) * streakMultiplier);

  const fullCap = FAIR_PLAY_CONFIG.dailyFullKpCap;
  const hardCap = FAIR_PLAY_CONFIG.dailyHardKpCap;
  const remainingFull = Math.max(0, fullCap - kpEarnedToday);
  const remainingHard = Math.max(0, hardCap - kpEarnedToday);
  const inFatigue = kpEarnedToday >= fullCap || goalsCompletedToday >= FAIR_PLAY_CONFIG.dailyMaxFullGoals;
  const epicAlreadyUsed = goal.difficulty === 'epic' && epicCompletedToday >= FAIR_PLAY_CONFIG.dailyMaxEpicGoals;

  let earnedPoints = rawEarned;
  if (kpEarnedToday >= hardCap) {
    earnedPoints = 0;
  } else if (inFatigue || epicAlreadyUsed) {
    earnedPoints = Math.min(remainingHard, Math.round(rawEarned * 0.25));
  } else if (kpEarnedToday + rawEarned > fullCap) {
    earnedPoints = Math.min(remainingHard, remainingFull + Math.round((rawEarned - remainingFull) * 0.25));
  }

  const earnedXp = Number(goal.reward_xp || 0);
  const nowIso = new Date(nowMs).toISOString();

  await db.run(
    `UPDATE goals SET status = 'completed', completed_at = ?, earned_points = ? WHERE id = ? AND user_id = ?`,
    [nowIso, earnedPoints, goalId, userId]
  );

  await db.run(
    `UPDATE users SET
      points = points + ?,
      total_points_earned = total_points_earned + ?,
      xp = xp + ?,
      streak = ?,
      best_streak = ?,
      last_goal_day = ?,
      streak_shields = ?,
      goals_completed = goals_completed + 1
     WHERE id = ?`,
    [earnedPoints, earnedPoints, earnedXp, newStreak, bestStreak, todayKey, streakShields, userId]
  );

  await db.run(
    `INSERT INTO events_log (user_id, type, title, details, points_delta, goal_id, verified)
     VALUES (?, 'goal_completed', ?, ?, ?, ?, 0)`,
    [userId, `OBIETTIVO COMPLETATO: ${goal.title}`, `+${earnedPoints} KP, +${earnedXp} XP (via Kompai)`, earnedPoints, goal.id]
  );

  return { goal, earnedPoints, earnedXp, newStreak };
}

export async function handleKompaiUpdate(update, { db, botToken, customFetch = fetch, nowMs = Date.now() }) {
  if (!update || typeof update.update_id !== 'number') {
    return { ok: true, ignored: 'invalid_update' };
  }

  const tg = (method, payload) => callKompaiTelegram(method, payload, botToken, customFetch);

  // Idempotency guard against Telegram webhook retries
  try {
    await db.run('INSERT INTO telegram_updates (update_id) VALUES (?)', [update.update_id]);
  } catch {
    return { ok: true, ignored: 'duplicate' };
  }

  const stripButtons = (chatId, messageId) =>
    messageId
      ? tg('editMessageReplyMarkup', {
          chat_id: chatId,
          message_id: messageId,
          reply_markup: { inline_keyboard: [] },
        }).catch(() => {})
      : Promise.resolve();

  async function applyAnswer(taskId, userId, chatId, verb) {
    const task = await db.get('SELECT id, title FROM daily_tasks WHERE id = ? AND user_id = ?', [
      taskId,
      userId,
    ]);
    if (!task) return null;

    const prompts = await db.all(
      'SELECT id, message_id FROM telegram_prompts WHERE task_id = ? AND user_id = ? AND answered = 0',
      [taskId, userId]
    );
    for (const p of prompts ?? []) {
      await stripButtons(chatId, p.message_id);
    }
    await db.run('UPDATE telegram_prompts SET answered = 1 WHERE task_id = ? AND user_id = ?', [
      taskId,
      userId,
    ]);

    const title = escapeHtml(task.title);
    const nowIso = new Date(nowMs).toISOString();
    if (verb === 'del') {
      await db.run('DELETE FROM daily_tasks WHERE id = ? AND user_id = ?', [taskId, userId]);
      return `🗑️ <b>${title}</b> eliminata.`;
    }
    if (verb === 'done') {
      await db.run(
        'UPDATE daily_tasks SET completed = 1, completed_at = ?, snoozed_until = NULL, updated_at = ? WHERE id = ? AND user_id = ?',
        [nowIso, nowIso, taskId, userId]
      );
      return `✅ <b>${title}</b> segnata come completata.`;
    }
    const snoozeIso = new Date(nowMs + SNOOZE_MS).toISOString();
    await db.run(
      'UPDATE daily_tasks SET completed = 0, completed_at = NULL, snoozed_until = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      [snoozeIso, nowIso, taskId, userId]
    );
    return `❌ <b>${title}</b> resta da completare. Te la ricordo tra 10 minuti ⏳`;
  }

  const cb = update.callback_query;
  const msg = update.message ?? update.edited_message;

  // ---- Inline button callback (STRICTLY private chats only!) ----
  if (cb) {
    const chat = cb.message?.chat;
    const chatId = chat?.id;
    if (chat?.type && chat.type !== 'private') {
      await tg('answerCallbackQuery', { callback_query_id: cb.id }).catch(() => {});
      return { ok: true, ignored: 'non_private_callback' };
    }
    const [verb, itemId] = String(cb.data ?? '').split(':');

    // Complete a Kombat Goals mission directly from Telegram (`gdone:<goalId>`)
    if (chatId && itemId && verb === 'gdone') {
      const profile = await db.get('SELECT user_id, timezone FROM kompai_profiles WHERE telegram_chat_id = ?', [chatId]);
      if (!profile) {
        await tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Profilo non collegato' }).catch(() => {});
        return { ok: true, handled: 'callback_unlinked' };
      }
      const res = await completeKombatGoalFromKompai(
        db,
        profile.user_id,
        Number(itemId),
        profile.timezone || 'Europe/Rome',
        nowMs
      );
      if (res.error) {
        await tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Non completabile ora' }).catch(() => {});
        await tg('sendMessage', { chat_id: chatId, text: res.error, parse_mode: 'HTML' });
        return { ok: true, handled: 'callback:gdone_blocked' };
      }
      await stripButtons(chatId, cb.message?.message_id);
      await tg('answerCallbackQuery', { callback_query_id: cb.id, text: `+${res.earnedPoints} KP!` }).catch(() => {});
      await tg('sendMessage', {
        chat_id: chatId,
        text: `⚔✅ <b>${escapeHtml(res.goal.title)}</b> completata!\n💰 <b>+${res.earnedPoints} KP</b> • ✨ +${res.earnedXp} XP • 🔥 Streak ${res.newStreak}`,
        parse_mode: 'HTML',
      });
      return { ok: true, handled: 'callback:gdone' };
    }

    if (chatId) await stripButtons(chatId, cb.message?.message_id);
    if (chatId && itemId && (verb === 'done' || verb === 'todo' || verb === 'del')) {
      const profile = await db.get('SELECT user_id FROM kompai_profiles WHERE telegram_chat_id = ?', [chatId]);
      const reply = profile ? await applyAnswer(itemId, profile.user_id, chatId, verb) : null;
      await tg('answerCallbackQuery', {
        callback_query_id: cb.id,
        text: reply ? 'Fatto' : 'Promemoria non più disponibile',
      }).catch(() => {});
      if (reply) await tg('sendMessage', { chat_id: chatId, text: reply, parse_mode: 'HTML' });
      return { ok: true, handled: `callback:${verb}` };
    }
    await tg('answerCallbackQuery', { callback_query_id: cb.id }).catch(() => {});
    return { ok: true, handled: 'callback_noop' };
  }

  const chat = msg?.chat;
  const chatId = chat?.id;
  if (!chatId) return { ok: true, ignored: 'no_chat' };

  // STRICT PRIVACY: Kompai NEVER prints personal reminders/goals or accepts commands in group chats!
  if (chat.type && chat.type !== 'private') {
    return { ok: true, ignored: 'non_private_chat' };
  }

  const text = String(msg?.text ?? '').trim();
  if (!text) return { ok: true, ignored: 'empty_text' };

  // ---- /start <pair_code> ----
  if (text.startsWith('/start')) {
    const code = text.split(/\s+/)[1]?.toUpperCase();
    if (code) {
      const targetProfile = await db.get(
        'SELECT user_id, telegram_chat_id FROM kompai_profiles WHERE pair_code = ?',
        [code]
      );
      if (targetProfile) {
        const existingOwner = await db.get(
          'SELECT user_id FROM kompai_profiles WHERE telegram_chat_id = ?',
          [chatId]
        );
        if (existingOwner && Number(existingOwner.user_id) !== Number(targetProfile.user_id)) {
          await tg('sendMessage', {
            chat_id: chatId,
            text: '⚠️ Questo account Telegram è già collegato a un altro profilo. Scollegalo prima da quel profilo.',
            parse_mode: 'HTML',
          });
          return { ok: true, handled: 'pair_conflict' };
        }
        if (
          targetProfile.telegram_chat_id !== null &&
          targetProfile.telegram_chat_id !== undefined &&
          Number(targetProfile.telegram_chat_id) !== Number(chatId)
        ) {
          await tg('sendMessage', {
            chat_id: chatId,
            text: '⚠️ Questo codice appartiene a un profilo già collegato a un altro Telegram.',
            parse_mode: 'HTML',
          });
          return { ok: true, handled: 'pair_profile_taken' };
        }

        await db.run(
          'UPDATE kompai_profiles SET telegram_chat_id = ?, telegram_username = ? WHERE user_id = ?',
          [chatId, msg?.from?.username ?? null, targetProfile.user_id]
        );
        await tg('sendMessage', {
          chat_id: chatId,
          text: '🔗 <b>Collegamento riuscito!</b>\n\n' + KOMPAI_HELP,
          parse_mode: 'HTML',
        });
        return { ok: true, handled: 'paired' };
      }
    }

    await tg('sendMessage', {
      chat_id: chatId,
      text: '👋 Ciao! Per collegarti, apri OnlineNote nei Lab dell’app e premi <b>Collega Telegram</b>.',
      parse_mode: 'HTML',
    });
    return { ok: true, handled: 'start_unpaired' };
  }

  const profile = await db.get(
    'SELECT user_id, timezone FROM kompai_profiles WHERE telegram_chat_id = ?',
    [chatId]
  );
  if (!profile) {
    await tg('sendMessage', {
      chat_id: chatId,
      text: 'Questo account non è ancora collegato. Apri OnlineNote nell’app e premi «Collega Telegram».',
    });
    return { ok: true, handled: 'not_linked' };
  }

  const userId = profile.user_id;
  const tz = profile.timezone || 'Europe/Rome';

  // ---- /obiettivo (/missione, /goal): Create a real Kombat Goals mission! ----
  const goalAddMatch = text.match(/^\/(obiettivo|missione|goal)(?:@\w+)?(?:\s+([\s\S]*))?$/i);
  if (goalAddMatch) {
    const args = (goalAddMatch[2] ?? '').trim();
    if (!args) {
      await tg('sendMessage', { chat_id: chatId, text: KOMPAI_HELP, parse_mode: 'HTML' });
      return { ok: true, handled: 'goal_help' };
    }
    const parsed = parseGoalCommand(args, tz, nowMs);
    if ('error' in parsed) {
      await tg('sendMessage', {
        chat_id: chatId,
        text: `⚠️ ${parsed.error}\n\nEsempio: <code>/obiettivo difficile domani 18:00 Finire relazione</code>`,
        parse_mode: 'HTML',
      });
      return { ok: true, handled: 'goal_invalid' };
    }
    const res = await createKombatGoalFromKompai(db, userId, parsed, tz, nowMs);
    if (res.error) {
      await tg('sendMessage', { chat_id: chatId, text: `⚠️ ${res.error}`, parse_mode: 'HTML' });
      return { ok: true, handled: 'goal_rejected' };
    }
    const g = res.goal;
    const diffLabel = GOAL_DIFFICULTIES[parsed.difficulty]?.label || parsed.difficulty.toUpperCase();
    const timeNote = parsed.time ? ` alle ${parsed.time}` : ' entro le 23:59';
    await tg('sendMessage', {
      chat_id: chatId,
      text:
        `⚔ <b>Missione Kombat aggiunta!</b>\n\n` +
        `<b>${escapeHtml(g.title)}</b>\n` +
        `⚡ ${diffLabel} • 🗓️ ${escapeHtml(dateLabelIt(parsed.date))}${timeNote}\n` +
        `💰 <b>+${g.reward_points} KP</b> • 💀 -${g.penalty_points} KP se scade`,
      parse_mode: 'HTML',
    });
    return { ok: true, handled: 'goal_add_ok', goalId: g.id };
  }

  // ---- /obiettivi (/missioni, /goals): List all active Kombat Goals missions ----
  if (/^\/(obiettivi|missioni|goals)(?:@\w+)?\b/i.test(text)) {
    const activeGoals = await db.all(
      `SELECT id, title, difficulty, reward_points, penalty_points, due_at
       FROM goals WHERE user_id = ? AND status = 'active'
       ORDER BY due_at ASC LIMIT 20`,
      [userId]
    );
    if (!activeGoals || activeGoals.length === 0) {
      await tg('sendMessage', {
        chat_id: chatId,
        text: '⚔ <b>Missioni Kombat Goals</b>\n\nNessuna missione attiva al momento.\nAggiungine una con <code>/obiettivo testo</code>!',
        parse_mode: 'HTML',
      });
      return { ok: true, handled: 'goals_list_empty' };
    }

    const lines = ['⚔ <b>Missioni Kombat Goals attive</b>', ''];
    const keyboard = [];
    for (const g of activeGoals) {
      const dueMs = parseTimestampMs(g.due_at);
      const local = dueMs ? localParts(tz, dueMs) : { date: '', time: '' };
      const ddmm = local.date ? `${local.date.slice(8, 10)}/${local.date.slice(5, 7)}` : '';
      const diffLabel = GOAL_DIFFICULTIES[g.difficulty]?.label || g.difficulty;
      lines.push(
        `🎯 <b>${escapeHtml(g.title)}</b>\n   <i>${diffLabel} • +${g.reward_points} KP • scade ${ddmm} ${local.time}</i>`
      );
      if (keyboard.length < 5) {
        const shortTitle = g.title.length > 26 ? `${g.title.slice(0, 25)}…` : g.title;
        keyboard.push([{ text: `✅ Completa: ${shortTitle}`, callback_data: `gdone:${g.id}` }]);
      }
    }

    await tg('sendMessage', {
      chat_id: chatId,
      text: lines.join('\n'),
      parse_mode: 'HTML',
      reply_markup: keyboard.length > 0 ? { inline_keyboard: keyboard } : undefined,
    });
    return { ok: true, handled: 'goals_list' };
  }

  // ---- /promemoria (OnlineNote daily_tasks) ----
  const addMatch = text.match(/^\/(promemoria|task|nuovo|add|reminder)(?:@\w+)?(?:\s+([\s\S]*))?$/i);
  if (addMatch) {
    const args = (addMatch[2] ?? '').trim();
    if (!args) {
      await tg('sendMessage', { chat_id: chatId, text: KOMPAI_HELP, parse_mode: 'HTML' });
      return { ok: true, handled: 'add_help' };
    }
    const parsed = parseReminder(args, tz, nowMs);
    if ('error' in parsed) {
      await tg('sendMessage', {
        chat_id: chatId,
        text: `⚠️ ${parsed.error}\n\n${KOMPAI_HELP}`,
        parse_mode: 'HTML',
      });
      return { ok: true, handled: 'add_invalid' };
    }
    const id = crypto.randomUUID();
    const nowIso = new Date(nowMs).toISOString();
    await db.run(
      `INSERT INTO daily_tasks (id, user_id, task_date, title, due_time, completed, position, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?)`,
      [id, userId, parsed.date, parsed.title, parsed.time, nowIso, nowIso]
    );
    await tg('sendMessage', {
      chat_id: chatId,
      text:
        `📌 Promemoria aggiunto\n\n<b>${escapeHtml(parsed.title)}</b>\n🗓️ ${escapeHtml(dateLabelIt(parsed.date))}` +
        (parsed.time ? `\n⏰ ore ${parsed.time} — ti scrivo a quell'ora` : '\n(senza orario: nessun avviso automatico)'),
      parse_mode: 'HTML',
    });
    return { ok: true, handled: 'add_ok', taskId: id };
  }

  // ---- /oggi, /domani (Unified briefing: Kombat Goals + OnlineNote tasks!) ----
  const isTomorrow = /^\/(domani|tomorrow)\b/i.test(text);
  if (isTomorrow || /^\/(oggi|today|recap)\b/i.test(text)) {
    const date = todayIn(tz, isTomorrow ? 1 : 0, nowMs);
    const [tasks, goalsInfo] = await Promise.all([
      db.all(
        `SELECT id, title, due_time, completed
         FROM daily_tasks
         WHERE user_id = ? AND task_date = ?
         ORDER BY CASE WHEN due_time IS NULL THEN 1 ELSE 0 END ASC, due_time ASC, created_at ASC`,
        [userId, date]
      ),
      getUserGoalsForDate(db, userId, date, tz),
    ]);
    await tg('sendMessage', {
      chat_id: chatId,
      text: formatRecap(dateLabelIt(date), tasks ?? [], goalsInfo.dayGoals, {
        otherActiveCount: isTomorrow ? 0 : goalsInfo.otherActiveCount,
      }),
      parse_mode: 'HTML',
    });
    return { ok: true, handled: isTomorrow ? 'domani' : 'oggi' };
  }

  // ---- Natural snooze ("ricordamelo tra 20 minuti" / "alle 18:30") ----
  const snooze = parseSnooze(text, tz, nowMs);
  if (snooze) {
    let taskId = null;
    const openPrompt = await db.get(
      `SELECT task_id FROM telegram_prompts
       WHERE chat_id = ? AND user_id = ? AND answered = 0
       ORDER BY created_at DESC LIMIT 1`,
      [chatId, userId]
    );
    taskId = openPrompt?.task_id ?? null;
    if (!taskId) {
      const lastReminded = await db.get(
        `SELECT id FROM daily_tasks
         WHERE user_id = ? AND completed = 0 AND reminded_at IS NOT NULL
         ORDER BY reminded_at DESC LIMIT 1`,
        [userId]
      );
      taskId = lastReminded?.id ?? null;
    }

    let reply = 'Non ho promemoria a cui riferire questa richiesta.';
    if ('error' in snooze) {
      reply = `⚠️ ${snooze.error}`;
    } else if (taskId) {
      const task = await db.get('SELECT id, title FROM daily_tasks WHERE id = ? AND user_id = ?', [
        taskId,
        userId,
      ]);
      if (task) {
        const prompts = await db.all(
          'SELECT id, message_id FROM telegram_prompts WHERE task_id = ? AND user_id = ? AND answered = 0',
          [taskId, userId]
        );
        for (const p of prompts ?? []) await stripButtons(chatId, p.message_id);
        await db.run('UPDATE telegram_prompts SET answered = 1 WHERE task_id = ? AND user_id = ?', [
          taskId,
          userId,
        ]);
        const nowIso = new Date(nowMs).toISOString();
        await db.run(
          'UPDATE daily_tasks SET completed = 0, completed_at = NULL, snoozed_until = ?, updated_at = ? WHERE id = ? AND user_id = ?',
          [snooze.until.toISOString(), nowIso, taskId, userId]
        );
        const hhmm = new Intl.DateTimeFormat('it-IT', {
          timeZone: tz,
          hour: '2-digit',
          minute: '2-digit',
        }).format(snooze.until);
        reply = `⏰ Ok! Ti ricordo <b>${escapeHtml(task.title)}</b> alle ${hhmm}.`;
      }
    }
    await tg('sendMessage', { chat_id: chatId, text: reply, parse_mode: 'HTML' });
    return { ok: true, handled: 'snooze' };
  }

  // ---- Plain YES / NO / DELETE reply to latest prompt ----
  const verb = YES_RE.test(text) ? 'done' : NO_RE.test(text) ? 'todo' : DEL_RE.test(text) ? 'del' : null;
  if (verb) {
    const prompt = await db.get(
      `SELECT id, task_id FROM telegram_prompts
       WHERE chat_id = ? AND user_id = ? AND answered = 0
       ORDER BY created_at DESC LIMIT 1`,
      [chatId, userId]
    );
    const reply = prompt ? await applyAnswer(prompt.task_id, userId, chatId, verb) : null;
    await tg('sendMessage', {
      chat_id: chatId,
      text: reply ?? 'Non ho promemoria in sospeso a cui riferire questa risposta.',
      parse_mode: 'HTML',
    });
    return { ok: true, handled: `reply:${verb}` };
  }

  await tg('sendMessage', { chat_id: chatId, text: KOMPAI_HELP, parse_mode: 'HTML' });
  return { ok: true, handled: 'help' };
}

export async function runKompaiReminders({ db, botToken, customFetch = fetch, nowMs = Date.now() }) {
  if (!botToken) return { ok: false, sent: 0, error: 'KOMPAI_TELEGRAM_BOT_TOKEN not configured' };
  const tg = (method, payload) => callKompaiTelegram(method, payload, botToken, customFetch);

  const profiles = await db.all(
    'SELECT user_id, telegram_chat_id, timezone FROM kompai_profiles WHERE telegram_chat_id IS NOT NULL'
  );

  let sent = 0;
  let goalAlertsSent = 0;
  const nowIso = new Date(nowMs).toISOString();
  const snoozeCutoffIso = new Date(nowMs + 30_000).toISOString();
  const twoHoursIso = new Date(nowMs + 2 * 60 * 60 * 1000).toISOString();

  for (const profile of profiles ?? []) {
    const tz = profile.timezone || 'Europe/Rome';
    const { date, time } = localParts(tz, nowMs);

    // 1. OnlineNote daily_tasks reminders & snoozes
    const dueTasks = await db.all(
      `SELECT id, title, due_time FROM daily_tasks
       WHERE user_id = ? AND task_date = ? AND completed = 0
         AND reminded_at IS NULL AND due_time IS NOT NULL AND due_time <= ?`,
      [profile.user_id, date, `${time}:59`]
    );

    const snoozed = await db.all(
      `SELECT id, title, due_time FROM daily_tasks
       WHERE user_id = ? AND completed = 0
         AND snoozed_until IS NOT NULL AND snoozed_until <= ?`,
      [profile.user_id, snoozeCutoffIso]
    );

    const seen = new Set();
    const tasks = [...(dueTasks ?? []), ...(snoozed ?? [])].filter((t) =>
      seen.has(t.id) ? false : (seen.add(t.id), true)
    );

    for (const task of tasks) {
      try {
        const oldPrompts = await db.all(
          'SELECT id, message_id FROM telegram_prompts WHERE task_id = ? AND user_id = ? AND answered = 0',
          [task.id, profile.user_id]
        );
        for (const p of oldPrompts ?? []) {
          if (p.message_id) {
            await tg('editMessageReplyMarkup', {
              chat_id: profile.telegram_chat_id,
              message_id: p.message_id,
              reply_markup: { inline_keyboard: [] },
            }).catch(() => {});
          }
          await db.run('UPDATE telegram_prompts SET answered = 1 WHERE id = ?', [p.id]);
        }

        const sentMsg = await tg('sendMessage', {
          chat_id: profile.telegram_chat_id,
          text:
            `⏰ <b>Promemoria</b>\n\n<b>${escapeHtml(task.title)}</b>` +
            (task.due_time ? ` — ore ${String(task.due_time).slice(0, 5)}` : '') +
            `\n\nL'hai completata?`,
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [
              [
                { text: '✅ Sì', callback_data: `done:${task.id}` },
                { text: '❌ No', callback_data: `todo:${task.id}` },
                { text: '🗑️ Elimina', callback_data: `del:${task.id}` },
              ],
            ],
          },
        });

        await db.run(
          'UPDATE daily_tasks SET reminded_at = ?, snoozed_until = NULL, updated_at = ? WHERE id = ? AND user_id = ?',
          [nowIso, nowIso, task.id, profile.user_id]
        );
        await db.run(
          `INSERT INTO telegram_prompts (id, user_id, chat_id, task_id, message_id, answered, created_at)
           VALUES (?, ?, ?, ?, ?, 0, ?)`,
          [crypto.randomUUID(), profile.user_id, profile.telegram_chat_id, task.id, sentMsg?.message_id ?? null, nowIso]
        );
        sent += 1;
      } catch (err) {
        console.error('[KOMPAI REMINDERS] send failed', task.id, err?.message || err);
      }
    }

    // 2. Kombat Goals 2-hour deadline warnings (24/7 even while Render sleeps!)
    try {
      const soonGoals = await db.all(
        `SELECT id, title, reward_points, penalty_points, due_at
         FROM goals
         WHERE user_id = ? AND status = 'active' AND tg_notified_expiring = 0
           AND due_at >= ? AND due_at <= ?`,
        [profile.user_id, nowIso, twoHoursIso]
      );
      for (const g of soonGoals ?? []) {
        try {
          const dueMs = parseTimestampMs(g.due_at);
          const dueLocal = dueMs ? localParts(tz, dueMs) : { time: '23:59' };
          await tg('sendMessage', {
            chat_id: profile.telegram_chat_id,
            text:
              `⚔ <b>Scadenza Missione Kombat tra meno di 2 ore!</b>\n\n` +
              `<b>${escapeHtml(g.title)}</b> — entro le ${dueLocal.time}\n` +
              `💰 +${g.reward_points} KP • 💀 -${g.penalty_points} KP (rischio DOWNGRADE)`,
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [
                [
                  { text: '✅ Completata', callback_data: `gdone:${g.id}` },
                  { text: '🕹 Apri Kombat Goals', url: APP_PUBLIC_URL },
                ],
              ],
            },
          });
          await db.run('UPDATE goals SET tg_notified_expiring = 1 WHERE id = ? AND user_id = ?', [
            g.id,
            profile.user_id,
          ]);
          goalAlertsSent += 1;
        } catch (err) {
          console.error('[KOMPAI GOAL ALERT] send failed', g.id, err?.message || err);
        }
      }
    } catch {
      // Safe fallback if tg_notified_expiring column is mid-migration
    }
  }

  return { ok: true, sent, goalAlertsSent };
}
