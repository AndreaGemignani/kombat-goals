import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';
import { DEFAULT_UPGRADES } from '../shared/constants.js';
import { hashPassword } from './auth.js';

const { Pool } = pg;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATABASE_URL = (process.env.DATABASE_URL || '').trim();
const USE_POSTGRES = /^postgres(ql)?:\/\//i.test(DATABASE_URL);

let localSqlite = null;
let pgPool = null;

if (USE_POSTGRES) {
  const needsSsl =
    /sslmode=require/i.test(DATABASE_URL) ||
    /\.render\.com|\.neon\.tech|\.supabase\.co/i.test(DATABASE_URL);
  pgPool = new Pool({
    connectionString: DATABASE_URL,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    max: 15,
    idleTimeoutMillis: 20000,
    connectionTimeoutMillis: 12000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
    allowExitOnIdle: true,
  });
  // CRITICAL: Prevent unhandled pool client errors from crashing Node when Neon closes idle serverless connections!
  pgPool.on('error', (err) => {
    console.error('[DB POOL] Idle PostgreSQL client error (auto-recovered):', err?.message || err);
  });
} else {
  const DATA_DIR = process.env.DATA_DIR || path.resolve(__dirname, '..', 'data');
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'kombat-goals.db');
  localSqlite = new DatabaseSync(DB_PATH);
  localSqlite.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
  `);
}

// Convert SQLite-style `?` placeholders to PostgreSQL `$1, $2, ...`
export function toPgSql(sql, appendReturningId = false) {
  let idx = 0;
  let inSingleQuote = false;
  let out = '';

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }

  if (
    appendReturningId &&
    /^\s*INSERT\s+INTO\s+/i.test(out) &&
    !/^\s*INSERT\s+INTO\s+(app_settings|kompai_profiles|telegram_updates|user_notes|shared_notes|daily_tasks|telegram_prompts|bitchat_tg_alerts)\b/i.test(out) &&
    !/\bRETURNING\b/i.test(out)
  ) {
    out = `${out.trim().replace(/;$/, '')} RETURNING id`;
  }

  return out;
}

function normalizeRow(row) {
  if (!row) return null;
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    out[k] = typeof v === 'bigint' ? Number(v) : v;
  }
  return out;
}

function isTransientPgError(err) {
  const msg = String(err?.message || '');
  const code = String(err?.code || '');
  return (
    code === '57P01' ||
    code === '57P02' ||
    code === '57P03' ||
    code === '08006' ||
    code === '08003' ||
    code === 'ECONNRESET' ||
    /Connection terminated|terminating connection|Client has encountered a connection error/i.test(msg)
  );
}

async function pgQueryWithRetry(sql, args, allowRetry = true) {
  try {
    return await pgPool.query(sql, args);
  } catch (err) {
    if (allowRetry && isTransientPgError(err)) {
      return await pgPool.query(sql, args);
    }
    throw err;
  }
}

export const db = {
  mode: USE_POSTGRES ? 'postgres' : 'local_sqlite',
  provider: USE_POSTGRES ? (/\.neon\.tech/i.test(DATABASE_URL) ? 'neon' : 'postgres') : 'local_sqlite',

  async get(sql, args = []) {
    if (USE_POSTGRES) {
      const res = await pgQueryWithRetry(toPgSql(sql, false), args, true);
      return res.rows.length > 0 ? normalizeRow(res.rows[0]) : null;
    }
    const row = localSqlite.prepare(sql).get(...args);
    return row ? normalizeRow(row) : null;
  },

  async all(sql, args = []) {
    if (USE_POSTGRES) {
      const res = await pgQueryWithRetry(toPgSql(sql, false), args, true);
      return res.rows.map(normalizeRow);
    }
    const rows = localSqlite.prepare(sql).all(...args);
    return rows.map(normalizeRow);
  },

  async run(sql, args = []) {
    if (USE_POSTGRES) {
      const isInsert = /^\s*INSERT\s+INTO\s+/i.test(sql);
      const res = await pgQueryWithRetry(toPgSql(sql, isInsert), args, false);
      const insertedId = res.rows && res.rows[0] && res.rows[0].id !== undefined ? Number(res.rows[0].id) : 0;
      return {
        lastInsertRowid: insertedId,
        rowsAffected: Number(res.rowCount || 0),
      };
    }
    const info = localSqlite.prepare(sql).run(...args);
    return {
      lastInsertRowid: Number(info.lastInsertRowid || 0),
      rowsAffected: Number(info.changes || 0),
    };
  },

  async close() {
    if (USE_POSTGRES && pgPool) {
      await pgPool.end();
    } else if (localSqlite) {
      localSqlite.close();
    }
  },
};

const SQLITE_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    player_tag TEXT UNIQUE,
    password_hash TEXT NOT NULL,
    archetype TEXT NOT NULL,
    points INTEGER NOT NULL DEFAULT 100,
    total_points_earned INTEGER NOT NULL DEFAULT 100,
    total_points_lost INTEGER NOT NULL DEFAULT 0,
    xp INTEGER NOT NULL DEFAULT 0,
    streak INTEGER NOT NULL DEFAULT 0,
    best_streak INTEGER NOT NULL DEFAULT 0,
    goals_completed INTEGER NOT NULL DEFAULT 0,
    goals_failed INTEGER NOT NULL DEFAULT 0,
    downgrade_count INTEGER NOT NULL DEFAULT 0,
    pvp_wins INTEGER NOT NULL DEFAULT 0,
    pvp_losses INTEGER NOT NULL DEFAULT 0,
    cpu_wins INTEGER NOT NULL DEFAULT 0,
    cpu_losses INTEGER NOT NULL DEFAULT 0,
    is_guest INTEGER NOT NULL DEFAULT 0,
    telegram_id TEXT,
    last_goal_day TEXT,
    streak_shields INTEGER NOT NULL DEFAULT 0,
    active_skin TEXT NOT NULL DEFAULT 'default',
    unlocked_skins_json TEXT NOT NULL DEFAULT '["default"]',
    last_archetype_switch_at TEXT,
    fake_strikes INTEGER NOT NULL DEFAULT 0,
    notes_unlocked INTEGER NOT NULL DEFAULT 0,
    russian_state_json TEXT NOT NULL DEFAULT '{}',
    upgrades_json TEXT NOT NULL,
    is_bot INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS goals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    category TEXT NOT NULL DEFAULT 'personale',
    difficulty TEXT NOT NULL DEFAULT 'medium',
    timeframe TEXT NOT NULL DEFAULT 'today',
    reward_points INTEGER NOT NULL,
    reward_xp INTEGER NOT NULL,
    penalty_points INTEGER NOT NULL,
    due_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    recurrence TEXT NOT NULL DEFAULT 'none',
    tz_offset_min INTEGER,
    notified_expiring INTEGER NOT NULL DEFAULT 0,
    tg_notified_expiring INTEGER NOT NULL DEFAULT 0,
    earned_points INTEGER NOT NULL DEFAULT 0,
    focus_verified INTEGER NOT NULL DEFAULT 0,
    fake_revoked INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,
    failed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS events_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    details TEXT NOT NULL,
    points_delta INTEGER NOT NULL DEFAULT 0,
    goal_id INTEGER,
    verified INTEGER NOT NULL DEFAULT 0,
    revoked INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS matches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mode TEXT NOT NULL,
    stage TEXT NOT NULL,
    p1_id INTEGER,
    p1_name TEXT NOT NULL,
    p1_archetype TEXT NOT NULL,
    p2_id INTEGER,
    p2_name TEXT NOT NULL,
    p2_archetype TEXT NOT NULL,
    winner_side INTEGER NOT NULL,
    winner_name TEXT NOT NULL,
    p1_rounds INTEGER NOT NULL DEFAULT 0,
    p2_rounds INTEGER NOT NULL DEFAULT 0,
    fatality INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_goals_user_status ON goals(user_id, status)`,
  `CREATE INDEX IF NOT EXISTS idx_events_user ON events_log(user_id, id DESC)`,
  `CREATE TABLE IF NOT EXISTS event_reactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    reaction TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(event_id, user_id),
    FOREIGN KEY (event_id) REFERENCES events_log(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_reactions_event ON event_reactions(event_id)`,
  `CREATE TABLE IF NOT EXISTS global_chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    kind TEXT NOT NULL DEFAULT 'text',
    message TEXT NOT NULL,
    room_code TEXT,
    stage TEXT,
    balanced_mode INTEGER NOT NULL DEFAULT 0,
    challenge_status TEXT,
    accepted_by_name TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_global_chat_id ON global_chat_messages(id DESC)`,
  `CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS push_subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    endpoint TEXT UNIQUE NOT NULL,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions(user_id)`,
  `CREATE TABLE IF NOT EXISTS friend_pacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    creator_id INTEGER NOT NULL,
    challenger_id INTEGER,
    title TEXT NOT NULL,
    target_goals INTEGER NOT NULL DEFAULT 5,
    stake_kp INTEGER NOT NULL DEFAULT 100,
    duration_days INTEGER NOT NULL DEFAULT 7,
    creator_progress INTEGER NOT NULL DEFAULT 0,
    challenger_progress INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    winner_id INTEGER,
    ends_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    settled_at TEXT,
    FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (challenger_id) REFERENCES users(id) ON DELETE SET NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_pacts_status ON friend_pacts(status, ends_at)`,
  `CREATE TABLE IF NOT EXISTS pact_checkins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pact_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    note TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (pact_id) REFERENCES friend_pacts(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_pact_checkins_pact ON pact_checkins(pact_id, id DESC)`,
  `CREATE TABLE IF NOT EXISTS event_fake_flags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(event_id, user_id),
    FOREIGN KEY (event_id) REFERENCES events_log(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_fake_flags_event ON event_fake_flags(event_id)`,
  `CREATE TABLE IF NOT EXISTS kompai_profiles (
    user_id INTEGER PRIMARY KEY,
    pair_code TEXT UNIQUE NOT NULL,
    telegram_chat_id BIGINT UNIQUE,
    telegram_username TEXT,
    timezone TEXT NOT NULL DEFAULT 'Europe/Rome',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS daily_tasks (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    task_date TEXT NOT NULL,
    title TEXT NOT NULL,
    due_time TEXT,
    completed INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,
    reminded_at TEXT,
    snoozed_until TEXT,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_daily_tasks_user_date ON daily_tasks(user_id, task_date)`,
  `CREATE INDEX IF NOT EXISTS idx_daily_tasks_due ON daily_tasks(task_date, due_time)`,
  `CREATE TABLE IF NOT EXISTS telegram_updates (
    update_id BIGINT PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS telegram_prompts (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    chat_id BIGINT NOT NULL,
    task_id TEXT NOT NULL,
    message_id BIGINT,
    answered INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (task_id) REFERENCES daily_tasks(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_telegram_prompts_chat ON telegram_prompts(chat_id, answered, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS user_notes (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    content_json TEXT NOT NULL,
    preview TEXT NOT NULL DEFAULT '',
    pinned INTEGER NOT NULL DEFAULT 0,
    share_token TEXT,
    share_owner_secret TEXT,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_user_notes_user ON user_notes(user_id, pinned DESC, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS shared_notes (
    id TEXT PRIMARY KEY,
    owner_user_id INTEGER,
    token_hash TEXT UNIQUE NOT NULL,
    owner_secret_hash TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    content_json TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    is_snapshot INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (owner_user_id) REFERENCES users(id) ON DELETE SET NULL
  )`,
  `CREATE TABLE IF NOT EXISTS bitchat_tg_alerts (
    pubkey_hex TEXT PRIMARY KEY,
    chat_id BIGINT,
    bot_kind TEXT NOT NULL DEFAULT 'arcade',
    pair_code TEXT UNIQUE,
    manage_token_hash TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE INDEX IF NOT EXISTS idx_bitchat_tg_alerts_enabled ON bitchat_tg_alerts(enabled, chat_id)`,
];

const POSTGRES_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    player_tag TEXT UNIQUE,
    password_hash TEXT NOT NULL,
    archetype TEXT NOT NULL,
    points INTEGER NOT NULL DEFAULT 100,
    total_points_earned INTEGER NOT NULL DEFAULT 100,
    total_points_lost INTEGER NOT NULL DEFAULT 0,
    xp INTEGER NOT NULL DEFAULT 0,
    streak INTEGER NOT NULL DEFAULT 0,
    best_streak INTEGER NOT NULL DEFAULT 0,
    goals_completed INTEGER NOT NULL DEFAULT 0,
    goals_failed INTEGER NOT NULL DEFAULT 0,
    downgrade_count INTEGER NOT NULL DEFAULT 0,
    pvp_wins INTEGER NOT NULL DEFAULT 0,
    pvp_losses INTEGER NOT NULL DEFAULT 0,
    cpu_wins INTEGER NOT NULL DEFAULT 0,
    cpu_losses INTEGER NOT NULL DEFAULT 0,
    is_guest INTEGER NOT NULL DEFAULT 0,
    telegram_id TEXT,
    last_goal_day TEXT,
    streak_shields INTEGER NOT NULL DEFAULT 0,
    active_skin TEXT NOT NULL DEFAULT 'default',
    unlocked_skins_json TEXT NOT NULL DEFAULT '["default"]',
    last_archetype_switch_at TEXT,
    fake_strikes INTEGER NOT NULL DEFAULT 0,
    notes_unlocked INTEGER NOT NULL DEFAULT 0,
    russian_state_json TEXT NOT NULL DEFAULT '{}',
    upgrades_json TEXT NOT NULL,
    is_bot INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::TEXT)
  )`,
  `CREATE TABLE IF NOT EXISTS goals (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    category TEXT NOT NULL DEFAULT 'personale',
    difficulty TEXT NOT NULL DEFAULT 'medium',
    timeframe TEXT NOT NULL DEFAULT 'today',
    reward_points INTEGER NOT NULL,
    reward_xp INTEGER NOT NULL,
    penalty_points INTEGER NOT NULL,
    due_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    recurrence TEXT NOT NULL DEFAULT 'none',
    tz_offset_min INTEGER,
    notified_expiring INTEGER NOT NULL DEFAULT 0,
    tg_notified_expiring INTEGER NOT NULL DEFAULT 0,
    earned_points INTEGER NOT NULL DEFAULT 0,
    focus_verified INTEGER NOT NULL DEFAULT 0,
    fake_revoked INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,
    failed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::TEXT)
  )`,
  `CREATE TABLE IF NOT EXISTS events_log (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    details TEXT NOT NULL,
    points_delta INTEGER NOT NULL DEFAULT 0,
    goal_id INTEGER,
    verified INTEGER NOT NULL DEFAULT 0,
    revoked INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::TEXT)
  )`,
  `CREATE TABLE IF NOT EXISTS matches (
    id SERIAL PRIMARY KEY,
    mode TEXT NOT NULL,
    stage TEXT NOT NULL,
    p1_id INTEGER,
    p1_name TEXT NOT NULL,
    p1_archetype TEXT NOT NULL,
    p2_id INTEGER,
    p2_name TEXT NOT NULL,
    p2_archetype TEXT NOT NULL,
    winner_side INTEGER NOT NULL,
    winner_name TEXT NOT NULL,
    p1_rounds INTEGER NOT NULL DEFAULT 0,
    p2_rounds INTEGER NOT NULL DEFAULT 0,
    fatality INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::TEXT)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_goals_user_status ON goals(user_id, status)`,
  `CREATE INDEX IF NOT EXISTS idx_events_user ON events_log(user_id, id DESC)`,
  `CREATE TABLE IF NOT EXISTS event_reactions (
    id SERIAL PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events_log(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reaction TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::TEXT),
    UNIQUE(event_id, user_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_reactions_event ON event_reactions(event_id)`,
  `CREATE TABLE IF NOT EXISTS global_chat_messages (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL DEFAULT 'text',
    message TEXT NOT NULL,
    room_code TEXT,
    stage TEXT,
    balanced_mode INTEGER NOT NULL DEFAULT 0,
    challenge_status TEXT,
    accepted_by_name TEXT,
    created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::TEXT)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_global_chat_id ON global_chat_messages(id DESC)`,
  `CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS push_subscriptions (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT UNIQUE NOT NULL,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::TEXT)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions(user_id)`,
  `CREATE TABLE IF NOT EXISTS friend_pacts (
    id SERIAL PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    creator_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    challenger_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    target_goals INTEGER NOT NULL DEFAULT 5,
    stake_kp INTEGER NOT NULL DEFAULT 100,
    duration_days INTEGER NOT NULL DEFAULT 7,
    creator_progress INTEGER NOT NULL DEFAULT 0,
    challenger_progress INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    winner_id INTEGER,
    ends_at TEXT,
    created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::TEXT),
    settled_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_pacts_status ON friend_pacts(status, ends_at)`,
  `CREATE TABLE IF NOT EXISTS pact_checkins (
    id SERIAL PRIMARY KEY,
    pact_id INTEGER NOT NULL REFERENCES friend_pacts(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    note TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::TEXT)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_pact_checkins_pact ON pact_checkins(pact_id, id DESC)`,
  `CREATE TABLE IF NOT EXISTS event_fake_flags (
    id SERIAL PRIMARY KEY,
    event_id INTEGER NOT NULL REFERENCES events_log(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::TEXT),
    UNIQUE(event_id, user_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_fake_flags_event ON event_fake_flags(event_id)`,
  `CREATE TABLE IF NOT EXISTS kompai_profiles (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    pair_code TEXT UNIQUE NOT NULL,
    telegram_chat_id BIGINT UNIQUE,
    telegram_username TEXT,
    timezone TEXT NOT NULL DEFAULT 'Europe/Rome',
    created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::TEXT)
  )`,
  `CREATE TABLE IF NOT EXISTS daily_tasks (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    task_date TEXT NOT NULL,
    title TEXT NOT NULL,
    due_time TEXT,
    completed INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,
    reminded_at TEXT,
    snoozed_until TEXT,
    position INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::TEXT),
    updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::TEXT)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_daily_tasks_user_date ON daily_tasks(user_id, task_date)`,
  `CREATE INDEX IF NOT EXISTS idx_daily_tasks_due ON daily_tasks(task_date, due_time)`,
  `CREATE TABLE IF NOT EXISTS telegram_updates (
    update_id BIGINT PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::TEXT)
  )`,
  `CREATE TABLE IF NOT EXISTS telegram_prompts (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    chat_id BIGINT NOT NULL,
    task_id TEXT NOT NULL REFERENCES daily_tasks(id) ON DELETE CASCADE,
    message_id BIGINT,
    answered INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::TEXT)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_telegram_prompts_chat ON telegram_prompts(chat_id, answered, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS user_notes (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT '',
    content_json TEXT NOT NULL,
    preview TEXT NOT NULL DEFAULT '',
    pinned INTEGER NOT NULL DEFAULT 0,
    share_token TEXT,
    share_owner_secret TEXT,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_user_notes_user ON user_notes(user_id, pinned DESC, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS shared_notes (
    id TEXT PRIMARY KEY,
    owner_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    token_hash TEXT UNIQUE NOT NULL,
    owner_secret_hash TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    content_json TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    is_snapshot INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::TEXT),
    updated_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::TEXT)
  )`,
  `CREATE TABLE IF NOT EXISTS bitchat_tg_alerts (
    pubkey_hex TEXT PRIMARY KEY,
    chat_id BIGINT,
    bot_kind TEXT NOT NULL DEFAULT 'arcade',
    pair_code TEXT UNIQUE,
    manage_token_hash TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::TEXT)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_bitchat_tg_alerts_enabled ON bitchat_tg_alerts(enabled, chat_id)`,
];

const TAG_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

export async function generateUniquePlayerTag() {
  for (let attempt = 0; attempt < 25; attempt++) {
    let suffix = '';
    for (let i = 0; i < 4; i++) {
      suffix += TAG_CHARS[Math.floor(Math.random() * TAG_CHARS.length)];
    }
    const candidate = `#KG${suffix}`;
    const existing = await db.get('SELECT id FROM users WHERE player_tag = ?', [candidate]);
    if (!existing) return candidate;
  }
  return `#KG${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

let initialized = false;

export async function initDb() {
  if (initialized) return;

  const statements = USE_POSTGRES ? POSTGRES_SCHEMA : SQLITE_SCHEMA;
  for (const stmt of statements) {
    await db.run(stmt);
  }

  // Safe migrations for existing SQLite / Neon PostgreSQL databases
  if (USE_POSTGRES) {
    await db.run('ALTER TABLE users ADD COLUMN IF NOT EXISTS player_tag TEXT');
    await db.run('ALTER TABLE users ADD COLUMN IF NOT EXISTS cpu_wins INTEGER NOT NULL DEFAULT 0');
    await db.run('ALTER TABLE users ADD COLUMN IF NOT EXISTS cpu_losses INTEGER NOT NULL DEFAULT 0');
    await db.run('ALTER TABLE users ADD COLUMN IF NOT EXISTS is_guest INTEGER NOT NULL DEFAULT 0');
    await db.run('ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_id TEXT');
    await db.run('ALTER TABLE users ADD COLUMN IF NOT EXISTS last_goal_day TEXT');
    await db.run('ALTER TABLE users ADD COLUMN IF NOT EXISTS streak_shields INTEGER NOT NULL DEFAULT 0');
    await db.run("ALTER TABLE users ADD COLUMN IF NOT EXISTS active_skin TEXT NOT NULL DEFAULT 'default'");
    await db.run(`ALTER TABLE users ADD COLUMN IF NOT EXISTS unlocked_skins_json TEXT NOT NULL DEFAULT '["default"]'`);
    await db.run('ALTER TABLE users ADD COLUMN IF NOT EXISTS last_archetype_switch_at TEXT');
    await db.run('ALTER TABLE users ADD COLUMN IF NOT EXISTS fake_strikes INTEGER NOT NULL DEFAULT 0');
    await db.run('ALTER TABLE users ADD COLUMN IF NOT EXISTS notes_unlocked INTEGER NOT NULL DEFAULT 0');
    await db.run("ALTER TABLE users ADD COLUMN IF NOT EXISTS russian_state_json TEXT NOT NULL DEFAULT '{}'");
    await db.run("ALTER TABLE goals ADD COLUMN IF NOT EXISTS recurrence TEXT NOT NULL DEFAULT 'none'");
    await db.run('ALTER TABLE goals ADD COLUMN IF NOT EXISTS tz_offset_min INTEGER');
    await db.run('ALTER TABLE goals ADD COLUMN IF NOT EXISTS notified_expiring INTEGER NOT NULL DEFAULT 0');
    await db.run('ALTER TABLE goals ADD COLUMN IF NOT EXISTS tg_notified_expiring INTEGER NOT NULL DEFAULT 0');
    await db.run('ALTER TABLE goals ADD COLUMN IF NOT EXISTS earned_points INTEGER NOT NULL DEFAULT 0');
    await db.run('ALTER TABLE goals ADD COLUMN IF NOT EXISTS focus_verified INTEGER NOT NULL DEFAULT 0');
    await db.run('ALTER TABLE goals ADD COLUMN IF NOT EXISTS fake_revoked INTEGER NOT NULL DEFAULT 0');
    await db.run('ALTER TABLE events_log ADD COLUMN IF NOT EXISTS goal_id INTEGER');
    await db.run('ALTER TABLE events_log ADD COLUMN IF NOT EXISTS verified INTEGER NOT NULL DEFAULT 0');
    await db.run('ALTER TABLE events_log ADD COLUMN IF NOT EXISTS revoked INTEGER NOT NULL DEFAULT 0');
    await db.run('ALTER TABLE global_chat_messages ADD COLUMN IF NOT EXISTS balanced_mode INTEGER NOT NULL DEFAULT 0');
  } else {
    const userCols = await db.all('PRAGMA table_info(users)');
    const addUserCol = async (name, def) => {
      if (!userCols.some((c) => c.name === name)) {
        await db.run(`ALTER TABLE users ADD COLUMN ${name} ${def}`);
      }
    };
    await addUserCol('player_tag', 'TEXT');
    await addUserCol('cpu_wins', 'INTEGER NOT NULL DEFAULT 0');
    await addUserCol('cpu_losses', 'INTEGER NOT NULL DEFAULT 0');
    await addUserCol('is_guest', 'INTEGER NOT NULL DEFAULT 0');
    await addUserCol('telegram_id', 'TEXT');
    await addUserCol('last_goal_day', 'TEXT');
    await addUserCol('streak_shields', 'INTEGER NOT NULL DEFAULT 0');
    await addUserCol('active_skin', "TEXT NOT NULL DEFAULT 'default'");
    await addUserCol('unlocked_skins_json', `TEXT NOT NULL DEFAULT '["default"]'`);
    await addUserCol('last_archetype_switch_at', 'TEXT');
    await addUserCol('fake_strikes', 'INTEGER NOT NULL DEFAULT 0');
    await addUserCol('notes_unlocked', 'INTEGER NOT NULL DEFAULT 0');
    await addUserCol('russian_state_json', "TEXT NOT NULL DEFAULT '{}'");

    const goalCols = await db.all('PRAGMA table_info(goals)');
    const addGoalCol = async (name, def) => {
      if (!goalCols.some((c) => c.name === name)) {
        await db.run(`ALTER TABLE goals ADD COLUMN ${name} ${def}`);
      }
    };
    await addGoalCol('recurrence', "TEXT NOT NULL DEFAULT 'none'");
    await addGoalCol('tz_offset_min', 'INTEGER');
    await addGoalCol('notified_expiring', 'INTEGER NOT NULL DEFAULT 0');
    await addGoalCol('tg_notified_expiring', 'INTEGER NOT NULL DEFAULT 0');
    await addGoalCol('earned_points', 'INTEGER NOT NULL DEFAULT 0');
    await addGoalCol('focus_verified', 'INTEGER NOT NULL DEFAULT 0');
    await addGoalCol('fake_revoked', 'INTEGER NOT NULL DEFAULT 0');

    const evCols = await db.all('PRAGMA table_info(events_log)');
    const addEvCol = async (name, def) => {
      if (!evCols.some((c) => c.name === name)) {
        await db.run(`ALTER TABLE events_log ADD COLUMN ${name} ${def}`);
      }
    };
    await addEvCol('goal_id', 'INTEGER');
    await addEvCol('verified', 'INTEGER NOT NULL DEFAULT 0');
    await addEvCol('revoked', 'INTEGER NOT NULL DEFAULT 0');

    const chatCols = await db.all('PRAGMA table_info(global_chat_messages)');
    if (!chatCols.some((c) => c.name === 'balanced_mode')) {
      await db.run('ALTER TABLE global_chat_messages ADD COLUMN balanced_mode INTEGER NOT NULL DEFAULT 0');
    }
  }
  await db.run('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_player_tag ON users(player_tag)');
  await db.run('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_telegram_id ON users(telegram_id)');
  await db.run('CREATE INDEX IF NOT EXISTS idx_goals_status_due ON goals(status, due_at)');
  await db.run('CREATE INDEX IF NOT EXISTS idx_users_isbot_pts ON users(is_bot, total_points_earned DESC)');
  await db.run('CREATE INDEX IF NOT EXISTS idx_matches_p1 ON matches(p1_id, id DESC)');
  await db.run('CREATE INDEX IF NOT EXISTS idx_matches_p2 ON matches(p2_id, id DESC)');
  await db.run('CREATE INDEX IF NOT EXISTS idx_pacts_creator ON friend_pacts(creator_id, status)');
  await db.run('CREATE INDEX IF NOT EXISTS idx_pacts_challenger ON friend_pacts(challenger_id, status)');

  // Seed iconic arcade rivals if database has no bots yet
  const existing = await db.get('SELECT COUNT(*) as cnt FROM users WHERE is_bot = 1');
  if (!existing || Number(existing.cnt) === 0) {
    const rivals = [
      {
        username: 'shao_bot',
        display_name: 'SHAO-BOT 9000',
        archetype: 'scorch_wraith',
        points: 420,
        total_points_earned: 2450,
        xp: 1200,
        streak: 9,
        best_streak: 14,
        goals_completed: 22,
        goals_failed: 2,
        pvp_wins: 11,
        pvp_losses: 3,
        upgrades: {
          ...DEFAULT_UPGRADES,
          vitality: 4,
          strength: 5,
          armor: 3,
          agility: 3,
          spirit: 4,
          neon_weapon: 1,
          kombat_aura: 1,
          overdrive_mk2: 1,
        },
      },
      {
        username: 'sub_pixel',
        display_name: 'SUB-PIXEL',
        archetype: 'zero_frost',
        points: 280,
        total_points_earned: 1580,
        xp: 780,
        streak: 6,
        best_streak: 8,
        goals_completed: 15,
        goals_failed: 1,
        pvp_wins: 7,
        pvp_losses: 4,
        upgrades: {
          ...DEFAULT_UPGRADES,
          vitality: 3,
          strength: 2,
          armor: 4,
          agility: 2,
          spirit: 3,
          neon_weapon: 1,
          kombat_aura: 1,
        },
      },
      {
        username: 'neon_raiden',
        display_name: 'VOLT-MASTER',
        archetype: 'raid_volt',
        points: 190,
        total_points_earned: 990,
        xp: 480,
        streak: 4,
        best_streak: 6,
        goals_completed: 9,
        goals_failed: 2,
        pvp_wins: 5,
        pvp_losses: 5,
        upgrades: {
          ...DEFAULT_UPGRADES,
          vitality: 2,
          strength: 2,
          armor: 1,
          agility: 2,
          spirit: 3,
          neon_weapon: 1,
        },
      },
      {
        username: 'cyber_kitsune',
        display_name: 'CYBER-KITSUNE',
        archetype: 'cyber_blade',
        points: 115,
        total_points_earned: 460,
        xp: 220,
        streak: 3,
        best_streak: 4,
        goals_completed: 5,
        goals_failed: 1,
        pvp_wins: 2,
        pvp_losses: 3,
        upgrades: {
          ...DEFAULT_UPGRADES,
          vitality: 1,
          strength: 1,
          armor: 1,
          agility: 2,
          spirit: 1,
        },
      },
    ];

    const dummyHash = hashPassword('arcade-cpu-rival-locked');
    const insertSql = USE_POSTGRES
      ? `INSERT INTO users (
          username, display_name, password_hash, archetype,
          points, total_points_earned, xp, streak, best_streak,
          goals_completed, goals_failed, pvp_wins, pvp_losses,
          upgrades_json, is_bot
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        ON CONFLICT (username) DO NOTHING`
      : `INSERT OR IGNORE INTO users (
          username, display_name, password_hash, archetype,
          points, total_points_earned, xp, streak, best_streak,
          goals_completed, goals_failed, pvp_wins, pvp_losses,
          upgrades_json, is_bot
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`;

    for (const r of rivals) {
      await db.run(insertSql, [
        r.username,
        r.display_name,
        dummyHash,
        r.archetype,
        r.points,
        r.total_points_earned,
        r.xp,
        r.streak,
        r.best_streak,
        r.goals_completed,
        r.goals_failed,
        r.pvp_wins,
        r.pvp_losses,
        JSON.stringify(r.upgrades),
      ]);
    }
  }

  // Backfill permanent unique Clash-of-Clans #KGXXXX player_tag for any existing user or bot missing one
  const untagged = await db.all("SELECT id FROM users WHERE player_tag IS NULL OR player_tag = ''");
  for (const row of untagged) {
    const tag = await generateUniquePlayerTag();
    await db.run('UPDATE users SET player_tag = ? WHERE id = ?', [tag, row.id]);
  }

  // Seed 1 iconic welcome message in Global Chat if completely empty
  const chatCnt = await db.get('SELECT COUNT(*) as cnt FROM global_chat_messages');
  if (!chatCnt || Number(chatCnt.cnt) === 0) {
    const shao = await db.get("SELECT id FROM users WHERE username = 'shao_bot'");
    if (shao?.id) {
      await db.run(
        `INSERT INTO global_chat_messages (user_id, kind, message) VALUES (?, 'text', ?)`,
        [
          shao.id,
          'Benvenuti nella Chat Globale! Parla con tutti i guerrieri e tocca ⚔ SFIDA per lanciare un duello live stile Clash of Clans!',
        ]
      );
    }
  }

  initialized = true;
  console.log(`[KOMBAT GOALS] Database initialized in mode: ${db.mode}`);
}
