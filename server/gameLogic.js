import { db } from './db.js';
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
    row.total_points_earned - row.total_points_lost + stats.powerLevel
  );

  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    archetype: row.archetype,
    archetypeInfo,
    points: row.points,
    totalPointsEarned: row.total_points_earned,
    totalPointsLost: row.total_points_lost,
    xp: row.xp,
    streak: row.streak,
    bestStreak: row.best_streak,
    goalsCompleted: row.goals_completed,
    goalsFailed: row.goals_failed,
    downgradeCount: row.downgrade_count,
    pvpWins: row.pvp_wins,
    pvpLosses: row.pvp_losses,
    isBot: Boolean(row.is_bot),
    createdAt: row.created_at,
    upgrades,
    stats,
    kombatScore,
  };
}

export function getUserById(userId) {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  return row ? serializeUser(row) : null;
}

export function logEvent(userId, type, title, details, pointsDelta = 0) {
  db.prepare(
    'INSERT INTO events_log (user_id, type, title, details, points_delta) VALUES (?, ?, ?, ?, ?)'
  ).run(userId, type, title, details, pointsDelta);
}

export function computeDueDate(timeframe, customDueAt) {
  const now = new Date();
  if (timeframe === 'custom' && customDueAt) {
    const parsed = new Date(customDueAt);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }

  const due = new Date(now);
  if (timeframe === 'today') {
    due.setHours(23, 59, 59, 999);
  } else if (timeframe === 'tomorrow') {
    due.setDate(due.getDate() + 1);
    due.setHours(23, 59, 59, 999);
  } else if (timeframe === 'week') {
    due.setDate(due.getDate() + 7);
    due.setHours(23, 59, 59, 999);
  } else if (timeframe === 'month') {
    due.setDate(due.getDate() + 30);
    due.setHours(23, 59, 59, 999);
  } else {
    due.setHours(23, 59, 59, 999);
  }
  return due.toISOString();
}

export function createGoal(userId, { title, description = '', category = 'personale', difficulty = 'medium', timeframe = 'today', customDueAt = null }) {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle || cleanTitle.length < 2) {
    throw new Error('Inserisci un titolo valido per l\'obiettivo (almeno 2 caratteri).');
  }
  if (!GOAL_CATEGORIES[category]) category = 'personale';
  if (!GOAL_DIFFICULTIES[difficulty]) difficulty = 'medium';
  if (!GOAL_TIMEFRAMES[timeframe]) timeframe = 'today';

  const rewards = calculateGoalRewards(difficulty, timeframe);
  const dueAt = computeDueDate(timeframe, customDueAt);

  const info = db
    .prepare(
      `INSERT INTO goals (
        user_id, title, description, category, difficulty, timeframe,
        reward_points, reward_xp, penalty_points, due_at, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`
    )
    .run(
      userId,
      cleanTitle.slice(0, 120),
      String(description || '').trim().slice(0, 400),
      category,
      difficulty,
      timeframe,
      rewards.points,
      rewards.xp,
      rewards.penalty,
      dueAt
    );

  return db.prepare('SELECT * FROM goals WHERE id = ?').get(info.lastInsertRowid);
}

export function completeGoal(userId, goalId) {
  const goal = db.prepare('SELECT * FROM goals WHERE id = ? AND user_id = ?').get(goalId, userId);
  if (!goal) throw new Error('Obiettivo non trovato.');
  if (goal.status !== 'active') throw new Error('Questo obiettivo è già stato chiuso.');

  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!userRow) throw new Error('Utente non trovato.');

  const newStreak = userRow.streak + 1;
  const bestStreak = Math.max(userRow.best_streak, newStreak);
  const streakMultiplier = 1 + Math.min(0.3, (newStreak - 1) * 0.05);
  const earnedPoints = Math.round(goal.reward_points * streakMultiplier);
  const earnedXp = goal.reward_xp;

  const nowIso = new Date().toISOString();
  db.prepare(`UPDATE goals SET status = 'completed', completed_at = ? WHERE id = ?`).run(nowIso, goalId);

  db.prepare(
    `UPDATE users SET
      points = points + ?,
      total_points_earned = total_points_earned + ?,
      xp = xp + ?,
      streak = ?,
      best_streak = ?,
      goals_completed = goals_completed + 1
    WHERE id = ?`
  ).run(earnedPoints, earnedPoints, earnedXp, newStreak, bestStreak, userId);

  const bonusNote = streakMultiplier > 1 ? ` (incl. +${Math.round((streakMultiplier - 1) * 100)}% Streak Bonus)` : '';
  logEvent(
    userId,
    'goal_completed',
    `OBIETTIVO COMPLETATO: ${goal.title}`,
    `+${earnedPoints} KP, +${earnedXp} XP${bonusNote}`,
    earnedPoints
  );

  return {
    goal: db.prepare('SELECT * FROM goals WHERE id = ?').get(goalId),
    earnedPoints,
    earnedXp,
    streakMultiplier,
    user: getUserById(userId),
  };
}

function pickUpgradeToDowngrade(upgrades) {
  // First find highest-level stat upgrade (> 0)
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

  // Otherwise check gear upgrades from highest tier down
  const sortedGear = [...GEAR_UPGRADES].sort((a, b) => b.tier - a.tier);
  for (const gear of sortedGear) {
    if ((upgrades[gear.id] || 0) > 0) {
      return { kind: 'gear', cfg: gear, currentLevel: 1 };
    }
  }
  return null;
}

export function applyGoalFailure(userId, goal, reason = 'failed') {
  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!userRow) throw new Error('Utente non trovato.');

  const prevStats = computeFighterStats(userRow.archetype, parseUpgrades(userRow.upgrades_json));
  const upgrades = parseUpgrades(userRow.upgrades_json);

  let points = userRow.points - goal.penalty_points;
  const xpLost = Math.min(userRow.xp, Math.round(goal.penalty_points * 0.4));
  const newXp = Math.max(0, userRow.xp - xpLost);
  const downgrades = [];

  // If points drop below 0, automatically downgrade character upgrades to cover discipline debt!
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
  db.prepare(`UPDATE goals SET status = ?, failed_at = ? WHERE id = ?`).run(
    reason === 'expired' ? 'expired' : 'failed',
    nowIso,
    goal.id
  );

  db.prepare(
    `UPDATE users SET
      points = ?,
      total_points_lost = total_points_lost + ?,
      xp = ?,
      streak = 0,
      goals_failed = goals_failed + 1,
      downgrade_count = downgrade_count + ?,
      upgrades_json = ?
    WHERE id = ?`
  ).run(
    Math.round(points),
    goal.penalty_points,
    newXp,
    downgrades.length,
    JSON.stringify(upgrades),
    userId
  );

  const newStats = computeFighterStats(userRow.archetype, upgrades);
  const rankDropped = newStats.rank.minPower < prevStats.rank.minPower;

  const reasonLabel = reason === 'expired' ? 'SCADUTO' : 'FALLITO';
  logEvent(
    userId,
    downgrades.length > 0 ? 'downgrade' : 'goal_failed',
    `OBIETTIVO ${reasonLabel}: ${goal.title}`,
    downgrades.length > 0
      ? `-${goal.penalty_points} KP • DOWNGRADE: ${downgrades.map((d) => d.label).join(', ')}`
      : `-${goal.penalty_points} KP • Streak azzerata`,
    -goal.penalty_points
  );

  return {
    goalId: goal.id,
    goalTitle: goal.title,
    reason,
    penaltyPoints: goal.penalty_points,
    xpLost,
    downgrades,
    rankDropped,
    previousRank: prevStats.rank.name,
    newRank: newStats.rank.name,
    powerDelta: newStats.powerLevel - prevStats.powerLevel,
  };
}

export function failGoal(userId, goalId, reason = 'failed') {
  const goal = db.prepare('SELECT * FROM goals WHERE id = ? AND user_id = ?').get(goalId, userId);
  if (!goal) throw new Error('Obiettivo non trovato.');
  if (goal.status !== 'active') throw new Error('Questo obiettivo è già stato chiuso.');

  const penaltyReport = applyGoalFailure(userId, goal, reason);
  return {
    penaltyReport,
    goal: db.prepare('SELECT * FROM goals WHERE id = ?').get(goalId),
    user: getUserById(userId),
  };
}

export function processExpiredGoals(userId) {
  const nowIso = new Date().toISOString();
  const expired = db
    .prepare(`SELECT * FROM goals WHERE user_id = ? AND status = 'active' AND due_at < ? ORDER BY due_at ASC`)
    .all(userId, nowIso);

  const reports = [];
  for (const goal of expired) {
    reports.push(applyGoalFailure(userId, goal, 'expired'));
  }
  return reports;
}

export function purchaseUpgrade(userId, upgradeId) {
  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!userRow) throw new Error('Utente non trovato.');

  const upgrades = parseUpgrades(userRow.upgrades_json);

  // Check stat upgrades
  const statCfg = STAT_UPGRADES.find((s) => s.id === upgradeId);
  if (statCfg) {
    const currentLevel = upgrades[upgradeId] || 0;
    if (currentLevel >= statCfg.maxLevel) {
      throw new Error(`${statCfg.name} è già al livello massimo (LV.${statCfg.maxLevel})!`);
    }
    const cost = getStatUpgradeCost(upgradeId, currentLevel);
    if (userRow.points < cost) {
      throw new Error(`Servono ${cost} KP (hai solo ${userRow.points} KP). Completa altri obiettivi!`);
    }

    upgrades[upgradeId] = currentLevel + 1;
    db.prepare(`UPDATE users SET points = points - ?, upgrades_json = ? WHERE id = ?`).run(
      cost,
      JSON.stringify(upgrades),
      userId
    );

    logEvent(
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
      user: getUserById(userId),
    };
  }

  // Check gear upgrades
  const gearCfg = GEAR_UPGRADES.find((g) => g.id === upgradeId);
  if (gearCfg) {
    if ((upgrades[upgradeId] || 0) > 0) {
      throw new Error(`Hai già sbloccato ${gearCfg.name}!`);
    }
    if (userRow.points < gearCfg.cost) {
      throw new Error(`Servono ${gearCfg.cost} KP (hai solo ${userRow.points} KP).`);
    }

    upgrades[upgradeId] = 1;
    db.prepare(`UPDATE users SET points = points - ?, upgrades_json = ? WHERE id = ?`).run(
      gearCfg.cost,
      JSON.stringify(upgrades),
      userId
    );

    logEvent(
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
      user: getUserById(userId),
    };
  }

  throw new Error('Upgrade non riconosciuto.');
}

export function recordMatchResult({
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
}) {
  const winnerName = winnerSide === 1 ? p1Name : p2Name;

  db.prepare(
    `INSERT INTO matches (
      mode, stage, p1_id, p1_name, p1_archetype,
      p2_id, p2_name, p2_archetype, winner_side, winner_name,
      p1_rounds, p2_rounds, fatality
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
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
    fatality ? 1 : 0
  );

  // Battles are purely for fun & bragging rights: ZERO KP and ZERO XP awarded.
  // Character progression comes strictly from completing real-life goals!
  const updatePlayer = (uid, won, opponentName) => {
    if (!uid) return;
    const row = db.prepare('SELECT id, is_bot FROM users WHERE id = ?').get(uid);
    if (!row) return;
    if (won) {
      db.prepare(`UPDATE users SET pvp_wins = pvp_wins + 1 WHERE id = ?`).run(uid);
      if (!row.is_bot) {
        logEvent(
          uid,
          'pvp_win',
          `VITTORIA IN ARENA vs ${opponentName}${fatality ? ' (FATALITY!)' : ''}`,
          'Gloria in Arena (0 KP — i crediti si guadagnano solo dagli obiettivi)',
          0
        );
      }
    } else {
      db.prepare(`UPDATE users SET pvp_losses = pvp_losses + 1 WHERE id = ?`).run(uid);
      if (!row.is_bot) {
        logEvent(
          uid,
          'pvp_loss',
          `SCONFITTA IN ARENA vs ${opponentName}`,
          'Sfida registrata in classifica (0 KP)',
          0
        );
      }
    }
  };

  if (p1Id && p1Id !== p2Id) {
    updatePlayer(p1Id, winnerSide === 1, p2Name);
  }
  if (p2Id && p2Id !== p1Id) {
    updatePlayer(p2Id, winnerSide === 2, p1Name);
  }
}

export function getLeaderboard(sortBy = 'kombatScore') {
  const rows = db.prepare('SELECT * FROM users').all();
  const users = rows.map(serializeUser);

  const sorters = {
    kombatScore: (a, b) => b.kombatScore - a.kombatScore || b.stats.powerLevel - a.stats.powerLevel,
    powerLevel: (a, b) => b.stats.powerLevel - a.stats.powerLevel || b.kombatScore - a.kombatScore,
    pvpWins: (a, b) => b.pvpWins - a.pvpWins || b.stats.powerLevel - a.stats.powerLevel,
    goalsCompleted: (a, b) => b.goalsCompleted - a.goalsCompleted || b.streak - a.streak,
  };

  users.sort(sorters[sortBy] || sorters.kombatScore);
  return users.map((u, idx) => ({ ...u, position: idx + 1 }));
}
