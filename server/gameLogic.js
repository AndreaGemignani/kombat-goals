import { db } from './db.js';
import { sendPushToUser } from './webPush.js';
import {
  ARCHETYPES,
  DEFAULT_UPGRADES,
  GEAR_UPGRADES,
  GOAL_CATEGORIES,
  GOAL_DIFFICULTIES,
  GOAL_TIMEFRAMES,
  STAT_UPGRADES,
  calculateGoalRewards,
  computeFighterStats,
  getStatUpgradeCost,
  getUpgradeRefundValue,
} from '../shared/constants.js';

export const GOAL_DELETE_GRACE_MS = 15 * 60 * 1000; // 15-minute anti-escape lock!

export function parseUpgrades(jsonStr) {
  try {
    return { ...DEFAULT_UPGRADES, ...JSON.parse(jsonStr || '{}') };
  } catch {
    return { ...DEFAULT_UPGRADES };
  }
}

export function serializeUser(row) {
  if (!row) return null;
  const upgrades = parseUpgrades(row.upgrades_json);
  const stats = computeFighterStats(row.archetype, upgrades);
  const archetypeInfo = ARCHETYPES[row.archetype] || ARCHETYPES.scorch_wraith;
  const kombatScore = Math.max(
    0,
    Number(row.total_points_earned) - Number(row.total_points_lost) + stats.powerLevel
  );

  return {
    id: Number(row.id),
    username: row.username,
    displayName: row.display_name,
    playerTag: row.player_tag || `#KG${String(row.id || 0).padStart(4, '0')}`,
    archetype: row.archetype,
    archetypeInfo,
    points: Number(row.points),
    totalPointsEarned: Number(row.total_points_earned),
    totalPointsLost: Number(row.total_points_lost),
    xp: Number(row.xp),
    streak: Number(row.streak),
    bestStreak: Number(row.best_streak),
    goalsCompleted: Number(row.goals_completed),
    goalsFailed: Number(row.goals_failed),
    downgradeCount: Number(row.downgrade_count),
    pvpWins: Number(row.pvp_wins),
    pvpLosses: Number(row.pvp_losses),
    cpuWins: Number(row.cpu_wins || 0),
    cpuLosses: Number(row.cpu_losses || 0),
    isBot: Boolean(row.is_bot),
    createdAt: row.created_at,
    upgrades,
    stats,
    kombatScore,
  };
}

export async function getUserById(userId) {
  const row = await db.get('SELECT * FROM users WHERE id = ?', [userId]);
  return row ? serializeUser(row) : null;
}

export async function logEvent(userId, type, title, details, pointsDelta = 0) {
  await db.run(
    'INSERT INTO events_log (user_id, type, title, details, points_delta) VALUES (?, ?, ?, ?, ?)',
    [userId, type, title, details, pointsDelta]
  );
}

export function computeDueDate(timeframe, customDueAt, tzOffsetMin = null) {
  const now = new Date();
  if (timeframe === 'custom' && customDueAt) {
    const parsed = new Date(customDueAt);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }

  const daysToAdd =
    timeframe === 'tomorrow' ? 1 : timeframe === 'week' ? 7 : timeframe === 'month' ? 30 : 0;

  // Respect the user's real local timezone (JS getTimezoneOffset(): Rome UTC+1 => -60, UTC+2 => -120)
  // so "OGGI" always expires at 23:59:59 in the player's own clock, never Render's UTC midnight!
  const tz = Number(tzOffsetMin);
  if (tzOffsetMin !== null && tzOffsetMin !== undefined && Number.isFinite(tz) && tz >= -840 && tz <= 840) {
    const localMs = now.getTime() - tz * 60 * 1000;
    const localDate = new Date(localMs);
    localDate.setUTCDate(localDate.getUTCDate() + daysToAdd);
    localDate.setUTCHours(23, 59, 59, 999);
    return new Date(localDate.getTime() + tz * 60 * 1000).toISOString();
  }

  const due = new Date(now);
  if (daysToAdd > 0) due.setDate(due.getDate() + daysToAdd);
  due.setHours(23, 59, 59, 999);
  return due.toISOString();
}

export async function createGoal(
  userId,
  {
    title,
    description = '',
    category = 'personale',
    difficulty = 'medium',
    timeframe = 'today',
    customDueAt = null,
    tzOffsetMin = null,
  }
) {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle || cleanTitle.length < 2) {
    throw new Error("Inserisci un titolo valido per l'obiettivo (almeno 2 caratteri).");
  }
  if (!GOAL_CATEGORIES[category]) category = 'personale';
  if (!GOAL_DIFFICULTIES[difficulty]) difficulty = 'medium';
  if (!GOAL_TIMEFRAMES[timeframe]) timeframe = 'today';

  const rewards = calculateGoalRewards(difficulty, timeframe);
  const dueAt = computeDueDate(timeframe, customDueAt, tzOffsetMin);

  const info = await db.run(
    `INSERT INTO goals (
      user_id, title, description, category, difficulty, timeframe,
      reward_points, reward_xp, penalty_points, due_at, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
    [
      userId,
      cleanTitle.slice(0, 120),
      String(description || '').trim().slice(0, 400),
      category,
      difficulty,
      timeframe,
      rewards.points,
      rewards.xp,
      rewards.penalty,
      dueAt,
    ]
  );

  return db.get('SELECT * FROM goals WHERE id = ?', [info.lastInsertRowid]);
}

function parseDbTimestampMs(raw) {
  if (!raw) return 0;
  const str = String(raw).trim();
  const normalized = str.includes('T') ? str : `${str.replace(' ', 'T')}Z`;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? 0 : ms;
}

export async function deleteGoal(userId, goalId) {
  const goal = await db.get('SELECT * FROM goals WHERE id = ? AND user_id = ?', [goalId, userId]);
  if (!goal) {
    const err = new Error('Obiettivo non trovato.');
    err.status = 404;
    throw err;
  }

  // Anti-escape lock: active goals cannot be deleted once 15 minutes have passed since creation!
  if (goal.status === 'active') {
    const createdMs = parseDbTimestampMs(goal.created_at);
    if (createdMs > 0 && Date.now() - createdMs > GOAL_DELETE_GRACE_MS) {
      const err = new Error(
        'LOCK ANTI-FUGA: dopo 15 minuti un obiettivo attivo è bloccato! Completalo o affronta la penalità.'
      );
      err.status = 403;
      throw err;
    }
  }

  await db.run('DELETE FROM goals WHERE id = ?', [goal.id]);
  return { ok: true };
}

export async function completeGoal(userId, goalId, opts = {}) {
  const goal = await db.get('SELECT * FROM goals WHERE id = ? AND user_id = ?', [goalId, userId]);
  if (!goal) throw new Error('Obiettivo non trovato.');
  if (goal.status !== 'active') throw new Error('Questo obiettivo è già stato chiuso.');

  const userRow = await db.get('SELECT * FROM users WHERE id = ?', [userId]);
  if (!userRow) throw new Error('Utente non trovato.');

  const focusMinutes = Math.max(0, Math.min(180, Math.floor(Number(opts?.focusMinutes || 0))));
  const newStreak = Number(userRow.streak) + 1;
  const bestStreak = Math.max(Number(userRow.best_streak), newStreak);
  const streakMultiplier = 1 + Math.min(0.3, (newStreak - 1) * 0.05);
  const baseEarned = Math.round(Number(goal.reward_points) * streakMultiplier);
  const focusBonus = focusMinutes >= 5 ? Math.round(baseEarned * 0.2) : 0;
  const earnedPoints = baseEarned + focusBonus;
  const earnedXp = Number(goal.reward_xp);

  const nowIso = new Date().toISOString();
  await db.run(`UPDATE goals SET status = 'completed', completed_at = ? WHERE id = ?`, [nowIso, goalId]);

  await db.run(
    `UPDATE users SET
      points = points + ?,
      total_points_earned = total_points_earned + ?,
      xp = xp + ?,
      streak = ?,
      best_streak = ?,
      goals_completed = goals_completed + 1
    WHERE id = ?`,
    [earnedPoints, earnedPoints, earnedXp, newStreak, bestStreak, userId]
  );

  const notes = [];
  if (streakMultiplier > 1) notes.push(`+${Math.round((streakMultiplier - 1) * 100)}% Streak`);
  if (focusBonus > 0) notes.push(`🧘 Focus ${focusMinutes}m (+${focusBonus} KP)`);
  const bonusNote = notes.length > 0 ? ` (${notes.join(' • ')})` : '';
  await logEvent(
    userId,
    'goal_completed',
    `OBIETTIVO COMPLETATO: ${goal.title}`,
    `+${earnedPoints} KP, +${earnedXp} XP${bonusNote}`,
    earnedPoints
  );

  const updatedPacts = await advanceActivePactsForUser(userId, userRow.display_name).catch(() => []);

  return {
    goal: await db.get('SELECT * FROM goals WHERE id = ?', [goalId]),
    earnedPoints,
    focusBonus,
    earnedXp,
    streakMultiplier,
    updatedPacts,
    user: await getUserById(userId),
  };
}

function pickUpgradeToDowngrade(upgrades) {
  let bestStat = null;
  let bestStatLevel = 0;
  for (const stat of STAT_UPGRADES) {
    const lvl = upgrades[stat.id] || 0;
    if (lvl > bestStatLevel) {
      bestStatLevel = lvl;
      bestStat = stat;
    }
  }
  if (bestStat) {
    return { kind: 'stat', cfg: bestStat, currentLevel: bestStatLevel };
  }

  const sortedGear = [...GEAR_UPGRADES].sort((a, b) => b.tier - a.tier);
  for (const gear of sortedGear) {
    if ((upgrades[gear.id] || 0) > 0) {
      return { kind: 'gear', cfg: gear, currentLevel: 1 };
    }
  }
  return null;
}

export async function applyGoalFailure(userId, goal, reason = 'failed') {
  const userRow = await db.get('SELECT * FROM users WHERE id = ?', [userId]);
  if (!userRow) throw new Error('Utente non trovato.');

  const prevStats = computeFighterStats(userRow.archetype, parseUpgrades(userRow.upgrades_json));
  const upgrades = parseUpgrades(userRow.upgrades_json);

  const penaltyPts = Number(goal.penalty_points);
  let points = Number(userRow.points) - penaltyPts;
  const xpLost = Math.min(Number(userRow.xp), Math.round(penaltyPts * 0.4));
  const newXp = Math.max(0, Number(userRow.xp) - xpLost);
  const downgrades = [];

  while (points < 0) {
    const target = pickUpgradeToDowngrade(upgrades);
    if (!target) {
      points = 0;
      break;
    }

    const oldLvl = target.currentLevel;
    const newLvl = oldLvl - 1;
    upgrades[target.cfg.id] = newLvl;
    const refund = getUpgradeRefundValue(target.cfg.id, oldLvl);
    points += refund;

    const label =
      target.kind === 'stat'
        ? `${target.cfg.name} (LV.${oldLvl} → LV.${newLvl})`
        : `${target.cfg.name} (PERSO!)`;

    downgrades.push({
      upgradeId: target.cfg.id,
      name: target.cfg.name,
      oldLevel: oldLvl,
      newLevel: newLvl,
      label,
      debtRecovered: refund,
    });
  }

  if (points < 0) points = 0;

  const nowIso = new Date().toISOString();
  await db.run(`UPDATE goals SET status = ?, failed_at = ? WHERE id = ?`, [
    reason === 'expired' ? 'expired' : 'failed',
    nowIso,
    goal.id,
  ]);

  await db.run(
    `UPDATE users SET
      points = ?,
      total_points_lost = total_points_lost + ?,
      xp = ?,
      streak = 0,
      goals_failed = goals_failed + 1,
      downgrade_count = downgrade_count + ?,
      upgrades_json = ?
    WHERE id = ?`,
    [Math.round(points), penaltyPts, newXp, downgrades.length, JSON.stringify(upgrades), userId]
  );

  const newStats = computeFighterStats(userRow.archetype, upgrades);
  const rankDropped = newStats.rank.minPower < prevStats.rank.minPower;

  const reasonLabel = reason === 'expired' ? 'SCADUTO' : 'FALLITO';
  await logEvent(
    userId,
    downgrades.length > 0 ? 'downgrade' : 'goal_failed',
    `OBIETTIVO ${reasonLabel}: ${goal.title}`,
    downgrades.length > 0
      ? `-${penaltyPts} KP • DOWNGRADE: ${downgrades.map((d) => d.label).join(', ')}`
      : `-${penaltyPts} KP • Streak azzerata`,
    -penaltyPts
  );

  if (reason === 'expired') {
    sendPushToUser(userId, {
      title: downgrades.length > 0 ? '⚠ DOWNGRADE SUBITO!' : '💀 OBIETTIVO SCADUTO!',
      body:
        downgrades.length > 0
          ? `"${goal.title}" è scaduto (-${penaltyPts} KP) • Perso: ${downgrades.map((d) => d.name).join(', ')}`
          : `"${goal.title}" è scaduto (-${penaltyPts} KP e streak azzerata).`,
      url: '/',
      tag: `goal-expired-${goal.id}`,
      urgency: 'high',
    }).catch(() => {});
  }

  return {
    goalId: Number(goal.id),
    goalTitle: goal.title,
    reason,
    penaltyPoints: penaltyPts,
    xpLost,
    downgrades,
    rankDropped,
    previousRank: prevStats.rank.name,
    newRank: newStats.rank.name,
    powerDelta: newStats.powerLevel - prevStats.powerLevel,
  };
}

export async function failGoal(userId, goalId, reason = 'failed') {
  const goal = await db.get('SELECT * FROM goals WHERE id = ? AND user_id = ?', [goalId, userId]);
  if (!goal) throw new Error('Obiettivo non trovato.');
  if (goal.status !== 'active') throw new Error('Questo obiettivo è già stato chiuso.');

  const penaltyReport = await applyGoalFailure(userId, goal, reason);
  return {
    penaltyReport,
    goal: await db.get('SELECT * FROM goals WHERE id = ?', [goalId]),
    user: await getUserById(userId),
  };
}

export async function processExpiredGoals(userId) {
  const nowIso = new Date().toISOString();
  const expired = await db.all(
    `SELECT * FROM goals WHERE user_id = ? AND status = 'active' AND due_at < ? ORDER BY due_at ASC`,
    [userId, nowIso]
  );

  const reports = [];
  for (const goal of expired) {
    reports.push(await applyGoalFailure(userId, goal, 'expired'));
  }
  return reports;
}

export async function purchaseUpgrade(userId, upgradeId) {
  const userRow = await db.get('SELECT * FROM users WHERE id = ?', [userId]);
  if (!userRow) throw new Error('Utente non trovato.');

  const upgrades = parseUpgrades(userRow.upgrades_json);

  const statCfg = STAT_UPGRADES.find((s) => s.id === upgradeId);
  if (statCfg) {
    const currentLevel = upgrades[upgradeId] || 0;
    if (currentLevel >= statCfg.maxLevel) {
      throw new Error(`${statCfg.name} è già al livello massimo (LV.${statCfg.maxLevel})!`);
    }
    const cost = getStatUpgradeCost(upgradeId, currentLevel);
    if (Number(userRow.points) < cost) {
      throw new Error(`Servono ${cost} KP (hai solo ${userRow.points} KP). Completa altri obiettivi!`);
    }

    upgrades[upgradeId] = currentLevel + 1;
    await db.run(`UPDATE users SET points = points - ?, upgrades_json = ? WHERE id = ?`, [
      cost,
      JSON.stringify(upgrades),
      userId,
    ]);

    await logEvent(
      userId,
      'upgrade_bought',
      `UPGRADE: ${statCfg.name} LV.${currentLevel + 1}`,
      `Spesi ${cost} KP (${statCfg.bonusPerLevel})`,
      -cost
    );

    return {
      upgradeId,
      name: statCfg.name,
      newLevel: currentLevel + 1,
      cost,
      user: await getUserById(userId),
    };
  }

  const gearCfg = GEAR_UPGRADES.find((g) => g.id === upgradeId);
  if (gearCfg) {
    if ((upgrades[upgradeId] || 0) > 0) {
      throw new Error(`Hai già sbloccato ${gearCfg.name}!`);
    }
    if (Number(userRow.points) < gearCfg.cost) {
      throw new Error(`Servono ${gearCfg.cost} KP (hai solo ${userRow.points} KP).`);
    }

    upgrades[upgradeId] = 1;
    await db.run(`UPDATE users SET points = points - ?, upgrades_json = ? WHERE id = ?`, [
      gearCfg.cost,
      JSON.stringify(upgrades),
      userId,
    ]);

    await logEvent(
      userId,
      'upgrade_bought',
      `GEAR SBLOCCATO: ${gearCfg.name}`,
      `Spesi ${gearCfg.cost} KP — ${gearCfg.visualTag}`,
      -gearCfg.cost
    );

    return {
      upgradeId,
      name: gearCfg.name,
      newLevel: 1,
      cost: gearCfg.cost,
      user: await getUserById(userId),
    };
  }

  throw new Error('Upgrade non riconosciuto.');
}

export async function recordMatchResult({
  mode,
  stage,
  p1Id,
  p1Name,
  p1Archetype,
  p2Id,
  p2Name,
  p2Archetype,
  winnerSide,
  p1Rounds,
  p2Rounds,
  fatality = false,
  serverAuthoritative = false,
}) {
  const winnerName = winnerSide === 1 ? p1Name : p2Name;

  await db.run(
    `INSERT INTO matches (
      mode, stage, p1_id, p1_name, p1_archetype,
      p2_id, p2_name, p2_archetype, winner_side, winner_name,
      p1_rounds, p2_rounds, fatality
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      mode,
      stage || 'neon_pit',
      p1Id || null,
      p1Name,
      p1Archetype,
      p2Id || null,
      p2Name,
      p2Archetype,
      winnerSide,
      winnerName,
      p1Rounds || 0,
      p2Rounds || 0,
      fatality ? 1 : 0,
    ]
  );

  // Anti-cheat: real PvP Wins/Losses are ONLY incremented by server-authoritative WebSocket matches!
  // Offline VS CPU / Local 2P battles are tracked separately in cpu_wins/cpu_losses so nobody can farm PvP rank.
  const isOfficialLivePvp = mode === 'pvp_online' && serverAuthoritative === true;

  const updatePlayer = async (uid, won, opponentName) => {
    if (!uid) return;
    const row = await db.get('SELECT id, is_bot FROM users WHERE id = ?', [uid]);
    if (!row) return;
    if (isOfficialLivePvp) {
      if (won) {
        await db.run(`UPDATE users SET pvp_wins = pvp_wins + 1 WHERE id = ?`, [uid]);
        if (!row.is_bot) {
          await logEvent(
            uid,
            'pvp_win',
            `VITTORIA PVP LIVE vs ${opponentName}${fatality ? ' (FATALITY!)' : ''}`,
            'Gloria in Arena Live (0 KP — i crediti si guadagnano solo dagli obiettivi)',
            0
          );
        }
      } else {
        await db.run(`UPDATE users SET pvp_losses = pvp_losses + 1 WHERE id = ?`, [uid]);
        if (!row.is_bot) {
          await logEvent(
            uid,
            'pvp_loss',
            `SCONFITTA PVP LIVE vs ${opponentName}`,
            'Sfida PvP registrata in classifica (0 KP)',
            0
          );
        }
      }
    } else if (!row.is_bot) {
      if (won) {
        await db.run(`UPDATE users SET cpu_wins = cpu_wins + 1 WHERE id = ?`, [uid]);
      } else {
        await db.run(`UPDATE users SET cpu_losses = cpu_losses + 1 WHERE id = ?`, [uid]);
      }
    }
  };

  if (p1Id && p1Id !== p2Id) {
    await updatePlayer(p1Id, winnerSide === 1, p2Name);
  }
  if (isOfficialLivePvp && p2Id && p2Id !== p1Id) {
    await updatePlayer(p2Id, winnerSide === 2, p1Name);
  }
}

// Global Leaderboard: ONLY real human players (no CPU bots!) + bounded LIMIT 100
export async function getLeaderboard(sortBy = 'kombatScore', limit = 100) {
  const rows = await db.all('SELECT * FROM users WHERE is_bot = 0');
  const users = rows.map(serializeUser);

  const sorters = {
    kombatScore: (a, b) => b.kombatScore - a.kombatScore || b.stats.powerLevel - a.stats.powerLevel,
    powerLevel: (a, b) => b.stats.powerLevel - a.stats.powerLevel || b.kombatScore - a.kombatScore,
    pvpWins: (a, b) => b.pvpWins - a.pvpWins || b.stats.powerLevel - a.stats.powerLevel,
    goalsCompleted: (a, b) => b.goalsCompleted - a.goalsCompleted || b.streak - a.streak,
  };

  users.sort(sorters[sortBy] || sorters.kombatScore);
  return users.slice(0, limit).map((u, idx) => ({ ...u, position: idx + 1 }));
}

// Arena VS IA sparring list: includes real human ghosts + the 4 arcade CPU sparring bots
export async function getArenaRivals(excludeUserId = null) {
  const rows = await db.all('SELECT * FROM users ORDER BY is_bot ASC, total_points_earned DESC LIMIT 60');
  return rows
    .map(serializeUser)
    .filter((u) => !excludeUserId || u.id !== Number(excludeUserId));
}

export async function getClanFeed(viewerUserId = null, limit = 30) {
  const rows = await db.all(
    `SELECT e.id, e.user_id, e.type, e.title, e.details, e.points_delta, e.created_at,
            u.username, u.display_name, u.player_tag, u.archetype, u.is_bot, u.streak, u.upgrades_json
     FROM events_log e
     JOIN users u ON u.id = e.user_id
     WHERE u.is_bot = 0
     ORDER BY e.id DESC
     LIMIT ?`,
    [limit]
  );

  if (rows.length === 0) return [];

  // Indexed scoped query (eliminates full table scan on event_reactions!)
  const eventIds = rows.map((r) => Number(r.id));
  const placeholders = eventIds.map(() => '?').join(', ');
  const reactions = await db.all(
    `SELECT event_id, user_id, reaction FROM event_reactions WHERE event_id IN (${placeholders})`,
    eventIds
  );

  const byEvent = new Map();
  for (const r of reactions) {
    const eid = Number(r.event_id);
    if (!byEvent.has(eid)) {
      byEvent.set(eid, { respect: 0, shame: 0, myReaction: null });
    }
    const bucket = byEvent.get(eid);
    if (r.reaction === 'respect') bucket.respect += 1;
    if (r.reaction === 'shame') bucket.shame += 1;
    if (viewerUserId && Number(r.user_id) === Number(viewerUserId)) {
      bucket.myReaction = r.reaction;
    }
  }

  return rows.map((row) => {
    const eid = Number(row.id);
    const counts = byEvent.get(eid) || { respect: 0, shame: 0, myReaction: null };
    return {
      id: eid,
      userId: Number(row.user_id),
      username: row.username,
      displayName: row.display_name,
      playerTag: row.player_tag || `#KG${String(row.user_id || 0).padStart(4, '0')}`,
      archetype: row.archetype,
      isBot: Boolean(row.is_bot),
      streak: Number(row.streak || 0),
      upgrades: parseUpgrades(row.upgrades_json),
      type: row.type,
      title: row.title,
      details: row.details,
      points_delta: Number(row.points_delta || 0),
      created_at: row.created_at,
      respectCount: counts.respect,
      shameCount: counts.shame,
      myReaction: counts.myReaction,
    };
  });
}

export async function toggleEventReaction(userId, eventId, reaction) {
  if (reaction !== 'respect' && reaction !== 'shame') {
    throw new Error('Reazione non valida.');
  }
  const ev = await db.get('SELECT id, user_id, title FROM events_log WHERE id = ?', [eventId]);
  if (!ev) throw new Error('Evento non trovato.');

  const existing = await db.get(
    'SELECT id, reaction FROM event_reactions WHERE event_id = ? AND user_id = ?',
    [eventId, userId]
  );

  let myReaction = reaction;
  let notifyNew = false;
  if (existing) {
    if (existing.reaction === reaction) {
      await db.run('DELETE FROM event_reactions WHERE id = ?', [existing.id]);
      myReaction = null;
    } else {
      await db.run('UPDATE event_reactions SET reaction = ? WHERE id = ?', [reaction, existing.id]);
      notifyNew = true;
    }
  } else {
    await db.run(
      'INSERT INTO event_reactions (event_id, user_id, reaction) VALUES (?, ?, ?)',
      [eventId, userId, reaction]
    );
    notifyNew = true;
  }

  if (notifyNew && Number(ev.user_id) !== Number(userId)) {
    const actor = await db.get('SELECT display_name FROM users WHERE id = ?', [userId]);
    const actorName = actor?.display_name || 'Un guerriero';
    sendPushToUser(Number(ev.user_id), {
      title: reaction === 'shame' ? `💀 ${actorName} TI HA MESSO SHAME!` : `🔥 ${actorName} TI HA MESSO RESPECT!`,
      body: ev.title,
      url: '/',
      tag: `react-${eventId}`,
    }).catch(() => {});
  }

  const allR = await db.all('SELECT reaction FROM event_reactions WHERE event_id = ?', [eventId]);
  const respectCount = allR.filter((r) => r.reaction === 'respect').length;
  const shameCount = allR.filter((r) => r.reaction === 'shame').length;

  return { eventId, respectCount, shameCount, myReaction };
}

// ============================================================================
// FRIEND PACTS ("PATTO TRA AMICI" — 1v1 ACCOUNTABILITY CHALLENGE!)
// ============================================================================
const PACT_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

async function generateUniquePactCode() {
  for (let i = 0; i < 20; i++) {
    let suffix = '';
    for (let k = 0; k < 4; k++) suffix += PACT_CHARS[Math.floor(Math.random() * PACT_CHARS.length)];
    const code = `PT-${suffix}`;
    const exists = await db.get('SELECT id FROM friend_pacts WHERE code = ?', [code]);
    if (!exists) return code;
  }
  return `PT-${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

async function applyStakeDeduction(userId, amount, reasonTitle) {
  const userRow = await db.get('SELECT * FROM users WHERE id = ?', [userId]);
  if (!userRow) return { downgrades: [] };
  const upgrades = parseUpgrades(userRow.upgrades_json);
  let points = Number(userRow.points) - amount;
  const downgrades = [];

  while (points < 0) {
    const target = pickUpgradeToDowngrade(upgrades);
    if (!target) {
      points = 0;
      break;
    }
    const oldLvl = target.currentLevel;
    upgrades[target.cfg.id] = oldLvl - 1;
    points += getUpgradeRefundValue(target.cfg.id, oldLvl);
    downgrades.push(target.cfg.name);
  }
  if (points < 0) points = 0;

  await db.run(
    `UPDATE users SET points = ?, total_points_lost = total_points_lost + ?, downgrade_count = downgrade_count + ?, upgrades_json = ? WHERE id = ?`,
    [Math.round(points), amount, downgrades.length, JSON.stringify(upgrades), userId]
  );
  await logEvent(
    userId,
    downgrades.length > 0 ? 'downgrade' : 'goal_failed',
    reasonTitle,
    downgrades.length > 0 ? `-${amount} KP • DOWNGRADE: ${downgrades.join(', ')}` : `-${amount} KP`,
    -amount
  );
  return { downgrades };
}

async function hydratePactRow(row) {
  if (!row) return null;
  const creator = row.creator_id ? await getUserById(row.creator_id) : null;
  const challenger = row.challenger_id ? await getUserById(row.challenger_id) : null;
  const target = Number(row.target_goals);
  const cProg = Number(row.creator_progress || 0);
  const pProg = Number(row.challenger_progress || 0);
  const outcome =
    row.status === 'completed'
      ? cProg >= target && pProg >= target
        ? 'both_won'
        : row.winner_id
          ? 'single_winner'
          : 'both_failed'
      : null;

  return {
    id: Number(row.id),
    code: row.code,
    title: row.title,
    targetGoals: target,
    stakeKp: Number(row.stake_kp),
    durationDays: Number(row.duration_days),
    creatorId: Number(row.creator_id),
    challengerId: row.challenger_id ? Number(row.challenger_id) : null,
    partnerId: row.challenger_id ? Number(row.challenger_id) : null,
    creatorProgress: cProg,
    challengerProgress: pProg,
    partnerProgress: pProg,
    status: row.status,
    outcome,
    winnerId: row.winner_id ? Number(row.winner_id) : null,
    endsAt: row.ends_at || null,
    createdAt: row.created_at,
    settledAt: row.settled_at || null,
    creator: creator
      ? {
          id: creator.id,
          displayName: creator.displayName,
          playerTag: creator.playerTag,
          archetype: creator.archetype,
          upgrades: creator.upgrades,
          stats: creator.stats,
        }
      : null,
    challenger: challenger
      ? {
          id: challenger.id,
          displayName: challenger.displayName,
          playerTag: challenger.playerTag,
          archetype: challenger.archetype,
          upgrades: challenger.upgrades,
          stats: challenger.stats,
        }
      : null,
    partner: challenger
      ? {
          id: challenger.id,
          displayName: challenger.displayName,
          playerTag: challenger.playerTag,
          archetype: challenger.archetype,
          upgrades: challenger.upgrades,
          stats: challenger.stats,
        }
      : null,
  };
}

export async function createPact(userId, { title, targetGoals = 5, stakeKp = 100, durationDays = 7 }) {
  const cleanTitle = String(title || '').trim().slice(0, 100);
  if (cleanTitle.length < 2) {
    throw new Error('Inserisci un titolo per il Patto (es. "Palestra 4 volte" o "5 obiettivi in 7 giorni").');
  }
  const target = Math.max(1, Math.min(30, Math.floor(Number(targetGoals) || 5)));
  const stake = Math.max(20, Math.min(500, Math.floor(Number(stakeKp) || 100)));
  const days = Math.max(1, Math.min(30, Math.floor(Number(durationDays) || 7)));

  const code = await generateUniquePactCode();
  const info = await db.run(
    `INSERT INTO friend_pacts (code, creator_id, title, target_goals, stake_kp, duration_days, status)
     VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
    [code, userId, cleanTitle, target, stake, days]
  );
  const row = await db.get('SELECT * FROM friend_pacts WHERE id = ?', [info.lastInsertRowid]);
  return hydratePactRow(row);
}

export async function getPactByCode(code) {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) return null;
  const row = await db.get('SELECT * FROM friend_pacts WHERE code = ?', [clean]);
  return hydratePactRow(row);
}

export async function acceptPact(userId, code) {
  const clean = String(code || '').trim().toUpperCase();
  const pact = await db.get('SELECT * FROM friend_pacts WHERE code = ?', [clean]);
  if (!pact) throw new Error(`Patto "${clean}" non trovato!`);
  if (pact.status !== 'pending' || pact.challenger_id) {
    throw new Error('Questo Patto è già stato accettato o concluso!');
  }
  if (Number(pact.creator_id) === Number(userId)) {
    throw new Error('Non puoi accettare il tuo stesso Patto! Condividi il link con un amico.');
  }

  const endsAt = new Date(Date.now() + Number(pact.duration_days) * 24 * 60 * 60 * 1000).toISOString();
  await db.run(
    `UPDATE friend_pacts SET challenger_id = ?, status = 'active', ends_at = ? WHERE id = ?`,
    [userId, endsAt, pact.id]
  );

  const creator = await db.get('SELECT display_name FROM users WHERE id = ?', [pact.creator_id]);
  const challenger = await db.get('SELECT display_name FROM users WHERE id = ?', [userId]);

  await logEvent(
    userId,
    'pact_started',
    `🤝 PATTO ACCETTATO con ${creator?.display_name || 'AMICO'}: ${pact.title}`,
    `Obiettivo: ${pact.target_goals} goal in ${pact.duration_days}g • Posta: ${pact.stake_kp} KP`,
    0
  );

  sendPushToUser(Number(pact.creator_id), {
    title: `🤝 ${challenger?.display_name || 'UN AMICO'} HA ACCETTATO IL PATTO!`,
    body: `"${pact.title}" (${pact.target_goals} goal in ${pact.duration_days}g • ${pact.stake_kp} KP in palio!)`,
    url: `/?pact=${pact.code}`,
    tag: `pact-accepted-${pact.code}`,
    urgency: 'high',
  }).catch(() => {});

  const updated = await db.get('SELECT * FROM friend_pacts WHERE id = ?', [pact.id]);
  return hydratePactRow(updated);
}

export async function cancelPact(userId, pactId) {
  const pact = await db.get('SELECT * FROM friend_pacts WHERE id = ?', [pactId]);
  if (!pact) throw new Error('Patto non trovato.');
  if (Number(pact.creator_id) !== Number(userId)) throw new Error('Solo chi ha creato il Patto può annullarlo.');
  if (pact.status !== 'pending') {
    throw new Error('Patto già attivo! Una volta accettato dal tuo amico non puoi più tirarti indietro.');
  }
  await db.run("UPDATE friend_pacts SET status = 'cancelled' WHERE id = ?", [pact.id]);
  return { ok: true };
}

async function settleSinglePact(pact) {
  if (!pact || pact.status !== 'active' || !pact.challenger_id) return null;
  const target = Number(pact.target_goals);
  const stake = Number(pact.stake_kp);
  const cProg = Number(pact.creator_progress || 0);
  const pProg = Number(pact.challenger_progress || 0);
  const cHit = cProg >= target;
  const pHit = pProg >= target;

  const creator = await db.get('SELECT id, display_name FROM users WHERE id = ?', [pact.creator_id]);
  const challenger = await db.get('SELECT id, display_name FROM users WHERE id = ?', [pact.challenger_id]);
  if (!creator || !challenger) return null;

  const nowIso = new Date().toISOString();
  let winnerId = null;

  if (cHit && pHit) {
    // Both honored the pact! Mutual discipline victory (+50% stake bonus to both!)
    const bonus = Math.max(20, Math.round(stake * 0.5));
    for (const u of [creator, challenger]) {
      const other = u.id === creator.id ? challenger : creator;
      await db.run('UPDATE users SET points = points + ?, total_points_earned = total_points_earned + ? WHERE id = ?', [
        bonus,
        bonus,
        u.id,
      ]);
      await logEvent(
        u.id,
        'goal_completed',
        `🤝 PATTO ONORATO con ${other.display_name}: ${pact.title}`,
        `Entrambi avete centrato ${target}/${target}! Bonus disciplina +${bonus} KP`,
        bonus
      );
      sendPushToUser(u.id, {
        title: '🏆 PATTO ONORATO DA ENTRAMBI!',
        body: `"${pact.title}" completato con ${other.display_name}! +${bonus} KP bonus!`,
        url: '/',
        tag: `pact-done-${pact.id}`,
      }).catch(() => {});
    }
  } else if (cHit || (!pHit && cProg > pProg)) {
    winnerId = creator.id;
    await db.run('UPDATE users SET points = points + ?, total_points_earned = total_points_earned + ? WHERE id = ?', [
      stake,
      stake,
      creator.id,
    ]);
    await logEvent(
      creator.id,
      'goal_completed',
      `🏆 PATTO VINTO vs ${challenger.display_name}: ${pact.title}`,
      `${cProg}/${target} vs ${pProg}/${target} • Incassati +${stake} KP dal rivale!`,
      stake
    );
    await applyStakeDeduction(
      challenger.id,
      stake,
      `💀 PATTO PERSO vs ${creator.display_name}: ${pact.title}`
    );
    sendPushToUser(creator.id, {
      title: `🏆 HAI VINTO IL PATTO (+${stake} KP)!`,
      body: `Hai battuto ${challenger.display_name} (${cProg}/${target} vs ${pProg}/${target})!`,
      url: '/',
      tag: `pact-done-${pact.id}`,
    }).catch(() => {});
    sendPushToUser(challenger.id, {
      title: `💀 PATTO PERSO (-${stake} KP)!`,
      body: `${creator.display_name} ha vinto "${pact.title}" (${cProg}/${target} vs ${pProg}/${target}).`,
      url: '/',
      tag: `pact-done-${pact.id}`,
      urgency: 'high',
    }).catch(() => {});
  } else if (pHit || (!cHit && pProg > cProg)) {
    winnerId = challenger.id;
    await db.run('UPDATE users SET points = points + ?, total_points_earned = total_points_earned + ? WHERE id = ?', [
      stake,
      stake,
      challenger.id,
    ]);
    await logEvent(
      challenger.id,
      'goal_completed',
      `🏆 PATTO VINTO vs ${creator.display_name}: ${pact.title}`,
      `${pProg}/${target} vs ${cProg}/${target} • Incassati +${stake} KP dal rivale!`,
      stake
    );
    await applyStakeDeduction(
      creator.id,
      stake,
      `💀 PATTO PERSO vs ${challenger.display_name}: ${pact.title}`
    );
    sendPushToUser(challenger.id, {
      title: `🏆 HAI VINTO IL PATTO (+${stake} KP)!`,
      body: `Hai battuto ${creator.display_name} (${pProg}/${target} vs ${cProg}/${target})!`,
      url: '/',
      tag: `pact-done-${pact.id}`,
    }).catch(() => {});
    sendPushToUser(creator.id, {
      title: `💀 PATTO PERSO (-${stake} KP)!`,
      body: `${challenger.display_name} ha vinto "${pact.title}" (${pProg}/${target} vs ${cProg}/${target}).`,
      url: '/',
      tag: `pact-done-${pact.id}`,
      urgency: 'high',
    }).catch(() => {});
  } else {
    // Tie where neither completed target
    for (const u of [creator, challenger]) {
      await logEvent(
        u.id,
        'goal_failed',
        `🤝 PATTO PARI (${cProg}/${target}): ${pact.title}`,
        'Nessuno ha raggiunto il traguardo — posta annullata.',
        0
      );
    }
  }

  await db.run(`UPDATE friend_pacts SET status = 'completed', winner_id = ?, settled_at = ? WHERE id = ?`, [
    winnerId,
    nowIso,
    pact.id,
  ]);
  return pact.id;
}

export async function settleExpiredPacts() {
  const nowIso = new Date().toISOString();
  const duePacts = await db.all(
    `SELECT * FROM friend_pacts WHERE status = 'active' AND ends_at IS NOT NULL AND ends_at <= ?`,
    [nowIso]
  );
  const settledIds = [];
  for (const p of duePacts) {
    const sid = await settleSinglePact(p);
    if (sid) settledIds.push(sid);
  }
  return settledIds;
}

export async function advanceActivePactsForUser(userId, userName) {
  const active = await db.all(
    `SELECT * FROM friend_pacts WHERE status = 'active' AND (creator_id = ? OR challenger_id = ?)`,
    [userId, userId]
  );
  const touched = [];
  for (const p of active) {
    const isCreator = Number(p.creator_id) === Number(userId);
    const col = isCreator ? 'creator_progress' : 'challenger_progress';
    const nextVal = Number(p[col] || 0) + 1;
    await db.run(`UPDATE friend_pacts SET ${col} = ? WHERE id = ?`, [nextVal, p.id]);
    const otherId = isCreator ? Number(p.challenger_id) : Number(p.creator_id);
    const updatedRow = await db.get('SELECT * FROM friend_pacts WHERE id = ?', [p.id]);
    if (otherId) {
      sendPushToUser(otherId, {
        title: `🔥 ${userName} AVANZA NEL PATTO!`,
        body: `"${p.title}": ora è a ${nextVal}/${p.target_goals} — non restare indietro!`,
        url: '/',
        tag: `pact-prog-${p.id}`,
      }).catch(() => {});
    }
    if (
      updatedRow &&
      Number(updatedRow.creator_progress) >= Number(updatedRow.target_goals) &&
      Number(updatedRow.challenger_progress) >= Number(updatedRow.target_goals)
    ) {
      await settleSinglePact(updatedRow);
    }
    touched.push(p.id);
  }
  return touched;
}

export async function listUserPacts(userId) {
  await settleExpiredPacts();
  const rows = await db.all(
    `SELECT * FROM friend_pacts
     WHERE (creator_id = ? OR challenger_id = ?) AND status != 'cancelled'
     ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END, id DESC
     LIMIT 25`,
    [userId, userId]
  );
  const out = [];
  for (const r of rows) {
    out.push(await hydratePactRow(r));
  }
  return out;
}

// ============================================================================
// BACKGROUND MAINTENANCE TICK (runs every 15 min on server)
// 1. Auto-expires overdue goals across ALL users (even if offline!) + Push
// 2. Sends 1-time "⏰ 2 ORE RIMASTE!" Push warning before deadlines!
// 3. Auto-settles expired Friend Pacts!
// ============================================================================
export async function runMaintenanceTick() {
  const nowIso = new Date().toISOString();
  const twoHoursIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

  // 1. Auto-expire overdue active goals for every user
  const overdueUsers = await db.all(
    `SELECT DISTINCT user_id FROM goals WHERE status = 'active' AND due_at < ?`,
    [nowIso]
  );
  for (const row of overdueUsers) {
    await processExpiredGoals(Number(row.user_id)).catch(() => {});
  }

  // 2. Send 2-hour deadline warnings once per goal
  const soonGoals = await db.all(
    `SELECT id, user_id, title, penalty_points FROM goals
     WHERE status = 'active' AND notified_expiring = 0 AND due_at >= ? AND due_at <= ?`,
    [nowIso, twoHoursIso]
  );
  for (const g of soonGoals) {
    await db.run('UPDATE goals SET notified_expiring = 1 WHERE id = ?', [g.id]);
    sendPushToUser(Number(g.user_id), {
      title: '⏰ SCADENZA TRA MENO DI 2 ORE!',
      body: `"${g.title}" scade presto (-${g.penalty_points} KP e rischio DOWNGRADE)!`,
      url: '/',
      tag: `goal-warn-${g.id}`,
      urgency: 'high',
    }).catch(() => {});
  }

  // 3. Auto-settle expired friend pacts
  await settleExpiredPacts().catch(() => {});
}
