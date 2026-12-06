import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_UPGRADES } from '../shared/constants.js';
import { hashPassword } from './auth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = process.env.DATA_DIR || path.resolve(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'kombat-goals.db');
export const db = new DatabaseSync(DB_PATH);

// Enable WAL mode & foreign keys
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
`);

// Schema definition
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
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
    upgrades_json TEXT NOT NULL,
    is_bot INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS goals (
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
    completed_at TEXT,
    failed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS events_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    details TEXT NOT NULL,
    points_delta INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS matches (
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
  );

  CREATE INDEX IF NOT EXISTS idx_goals_user_status ON goals(user_id, status);
  CREATE INDEX IF NOT EXISTS idx_events_user ON events_log(user_id, id DESC);
`);

// Seed iconic arcade rivals if database has no bots yet
export function seedArcadeRivals() {
  const existing = db.prepare('SELECT COUNT(*) as cnt FROM users WHERE is_bot = 1').get();
  if (existing.cnt > 0) return;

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

  const insert = db.prepare(`
    INSERT INTO users (
      username, display_name, password_hash, archetype,
      points, total_points_earned, xp, streak, best_streak,
      goals_completed, goals_failed, pvp_wins, pvp_losses,
      upgrades_json, is_bot
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  const dummyHash = hashPassword('arcade-cpu-rival-locked');
  for (const r of rivals) {
    insert.run(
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
      JSON.stringify(r.upgrades)
    );
  }
}

seedArcadeRivals();
