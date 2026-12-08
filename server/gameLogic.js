import { db } from './db.js';
import { cacheGet, cacheInvalidatePrefix, cacheSet } from './cache.js';
import { sendPushToUser } from './webPush.js';
import {
  ARCHETYPES,
  ARCHETYPE_FREE_SWITCH_DAYS,
  ARCHETYPE_SWITCH_COST,
  DEFAULT_UPGRADES,
  FAIR_PLAY_CONFIG,
  FIGHTER_SKINS,
  GEAR_UPGRADES,
  GOAL_CATEGORIES,
  GOAL_DIFFICULTIES,
  GOAL_RECURRENCES,
  GOAL_TIMEFRAMES,
  STAT_UPGRADES,
  calculateGoalRewards,
  computeFighterStats,
  computeUserBadges,
  getGoalMinWaitMs,
  getStatUpgradeCost,
  getUpgradeRefundValue,
} from '../shared/constants.js';

export const GOAL_DELETE_GRACE_MS = 15 * 60 * 1000; // 15-minute anti-escape lock!
export const PACT_CHECKIN_COOLDOWN_MS = 5 * 60 * 1000; // 5-minute anti-spam cooldown per participant
export const PACT_UNDO_GRACE_MS = 10 * 60 * 1000; // 10-minute undo window for accidental tap

export function parseUpgrades(jsonStr) {
  try {
    return { ...DEFAULT_UPGRADES, ...JSON.parse(jsonStr || '{}') };
  } catch {
    return { ...DEFAULT_UPGRADES };
  }
}

export function parseUnlockedSkins(jsonStr) {
  try {
    const parsed = JSON.parse(jsonStr || '["default"]');
    if (Array.isArray(parsed)) {
      const clean = parsed.filter((s) => Boolean(FIGHTER_SKINS[s]));
      if (!clean.includes('default')) clean.unshift('default');
      return clean;
    }
  } catch {}
  return ['default'];
}

export function canSwitchArchetypeFree(lastSwitchIso) {
  if (!lastSwitchIso) return true;
  const ms = Date.parse(String(lastSwitchIso));
  if (Number.isNaN(ms)) return true;
  return Date.now() - ms >= ARCHETYPE_FREE_SWITCH_DAYS * 24 * 60 * 60 * 1000;
}

export function getLocalDayKey(date = new Date(), tzOffsetMin = null) {
  const tz = Number(tzOffsetMin);
  if (tzOffsetMin !== null && tzOffsetMin !== undefined && Number.isFinite(tz) && tz >= -840 && tz <= 840) {
    const localDate = new Date(date.getTime() - tz * 60 * 1000);
    return localDate.toISOString().slice(0, 10);
  }
  return date.toISOString().slice(0, 10);
}

export function serializeUser(row) {
  if (!row) return null;
  const upgrades = parseUpgrades(row.upgrades_json);
  const stats = computeFighterStats(row.archetype, upgrades);
  const archetypeInfo = ARCHETYPES[row.archetype] || ARCHETYPES.scorch_wraith;
  const unlockedSkins = parseUnlockedSkins(row.unlocked_skins_json);
  const activeSkin = FIGHTER_SKINS[row.active_skin] ? row.active_skin : 'default';
  const kombatScore = Math.max(
    0,
    Number(row.total_points_earned) - Number(row.total_points_lost) + stats.powerLevel
  );

  const out = {
    id: Number(row.id),
    username: row.username,
    displayName: row.display_name,
    playerTag: row.player_tag || `#KG${String(row.id || 0).padStart(4, '0')}`,
    archetype: row.archetype,
    archetypeInfo,
    activeSkin,
    unlockedSkins,
    isGuest: Boolean(row.is_guest),
    lastGoalDay: row.last_goal_day || null,
    streakShields: Number(row.streak_shields || 0),
    lastArchetypeSwitchAt: row.last_archetype_switch_at || null,
    canFreeArchetypeSwitch: canSwitchArchetypeFree(row.last_archetype_switch_at),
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
    fakeStrikes: Number(row.fake_strikes || 0),
    honorScore: Math.max(0, 100 - Number(row.fake_strikes || 0) * 25),
    isBot: Boolean(row.is_bot),
    createdAt: row.created_at,
    upgrades,
    stats,
    kombatScore,
  };
  out.badges = computeUserBadges(out);
  return out;
}

export async function getUserById(userId) {
  const row = await db.get('SELECT * FROM users WHERE id = ?', [userId]);
  return row ? serializeUser(row) : null;
}

export async function logEvent(userId, type, title, details, pointsDelta = 0, meta = {}) {
  await db.run(
    'INSERT INTO events_log (user_id, type, title, details, points_delta, goal_id, verified) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [
      userId,
      type,
      title,
      details,
      pointsDelta,
      meta?.goalId ? Number(meta.goalId) : null,
      meta?.verified ? 1 : 0,
    ]
  );
  cacheInvalidatePrefix('feed:');
  cacheInvalidatePrefix('lb:');
  cacheInvalidatePrefix('rivals:');
}

// Compute real daily KP economy for Fair Play anti-farming cap (respects user local timezone!)
export async function getDailyGoalEconomy(userId, tzOffsetMin = null) {
  const now = new Date();
  const todayKey = getLocalDayKey(now, tzOffsetMin);
  const cutoffIso = new Date(now.getTime() - 36 * 60 * 60 * 1000).toISOString();

  const recentCompleted = await db.all(
    `SELECT difficulty, reward_points, earned_points, completed_at, tz_offset_min
     FROM goals
     WHERE user_id = ? AND status = 'completed' AND (fake_revoked IS NULL OR fake_revoked = 0)
       AND completed_at IS NOT NULL AND completed_at >= ?`,
    [userId, cutoffIso]
  );

  let kpEarnedToday = 0;
  let goalsCompletedToday = 0;
  let epicCompletedToday = 0;

  for (const row of recentCompleted) {
    const ms = parseDbTimestampMs(row.completed_at);
    if (!ms) continue;
    const tz =
      tzOffsetMin !== null && tzOffsetMin !== undefined
        ? tzOffsetMin
        : row.tz_offset_min !== null && row.tz_offset_min !== undefined
          ? Number(row.tz_offset_min)
          : null;
    if (getLocalDayKey(new Date(ms), tz) === todayKey) {
      kpEarnedToday += Number(row.earned_points || row.reward_points || 0);
      goalsCompletedToday += 1;
      if (row.difficulty === 'epic') epicCompletedToday += 1;
    }
  }

  const fullCap = FAIR_PLAY_CONFIG.dailyFullKpCap;
  const hardCap = FAIR_PLAY_CONFIG.dailyHardKpCap;
  const inFatigue =
    kpEarnedToday >= fullCap || goalsCompletedToday >= FAIR_PLAY_CONFIG.dailyMaxFullGoals;

  return {
    todayKey,
    kpEarnedToday,
    goalsCompletedToday,
    epicCompletedToday,
    fullCap,
    hardCap,
    maxFullGoals: FAIR_PLAY_CONFIG.dailyMaxFullGoals,
    maxEpicGoals: FAIR_PLAY_CONFIG.dailyMaxEpicGoals,
    remainingFullKp: Math.max(0, fullCap - kpEarnedToday),
    remainingHardKp: Math.max(0, hardCap - kpEarnedToday),
    inFatigue,
    cappedOut: kpEarnedToday >= hardCap,
  };
}

function validateGoalTitleFairPlay(rawTitle) {
  const cleanTitle = String(rawTitle || '').trim().replace(/\s+/g, ' ');
  if (cleanTitle.length < FAIR_PLAY_CONFIG.minTitleLength) {
    throw new Error(
      `FAIR PLAY: inserisci un obiettivo reale e chiaro (almeno ${FAIR_PLAY_CONFIG.minTitleLength} caratteri).`
    );
  }
  const letters = cleanTitle.toLowerCase().replace(/[^a-zàèéìòù0-9]/g, '');
  const uniqueChars = new Set(letters.split(''));
  if (letters.length < 3 || uniqueChars.size < 2 || /(.)\1{4,}/i.test(cleanTitle)) {
    throw new Error('FAIR PLAY: titolo non valido! Scrivi un vero obiettivo (niente spam o testo casuale).');
  }
  return cleanTitle;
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
    recurrence = 'none',
    customDueAt = null,
    tzOffsetMin = null,
  }
) {
  const cleanTitle = validateGoalTitleFairPlay(title);
  if (!GOAL_CATEGORIES[category]) category = 'personale';
  if (!GOAL_DIFFICULTIES[difficulty]) difficulty = 'medium';
  if (!GOAL_TIMEFRAMES[timeframe]) timeframe = 'today';
  if (!GOAL_RECURRENCES[recurrence]) recurrence = 'none';
  const tzVal = Number.isFinite(Number(tzOffsetMin)) ? Math.round(Number(tzOffsetMin)) : null;

  // Fair Play Anti-Spam: cap simultaneous active goals & block duplicate identical goals on the same day!
  const activeGoals = await db.all(`SELECT title FROM goals WHERE user_id = ? AND status = 'active'`, [userId]);
  if (activeGoals.length >= FAIR_PLAY_CONFIG.maxActiveGoals) {
    throw new Error(
      `FAIR PLAY: puoi avere al massimo ${FAIR_PLAY_CONFIG.maxActiveGoals} obiettivi attivi contemporaneamente. Completane alcuni prima di aggiungerne altri!`
    );
  }
  const normTitle = cleanTitle.toLowerCase();
  if (activeGoals.some((g) => String(g.title || '').trim().toLowerCase() === normTitle)) {
    throw new Error('FAIR PLAY: hai già un obiettivo attivo con questo stesso titolo!');
  }

  const todayKey = getLocalDayKey(new Date(), tzVal);
  const cutoffIso = new Date(Date.now() - 36 * 60 * 60 * 1000).toISOString();
  const completedRecent = await db.all(
    `SELECT title, completed_at, tz_offset_min FROM goals WHERE user_id = ? AND status = 'completed' AND completed_at >= ?`,
    [userId, cutoffIso]
  );
  const dupToday = completedRecent.some((g) => {
    if (String(g.title || '').trim().toLowerCase() !== normTitle) return false;
    const ms = parseDbTimestampMs(g.completed_at);
    const gTz = tzVal !== null ? tzVal : g.tz_offset_min !== null && g.tz_offset_min !== undefined ? Number(g.tz_offset_min) : null;
    return ms > 0 && getLocalDayKey(new Date(ms), gTz) === todayKey;
  });
  if (dupToday) {
    throw new Error('FAIR PLAY: hai già completato questo stesso obiettivo oggi! Evita duplicati per farmare KP.');
  }

  const rewards = calculateGoalRewards(difficulty, timeframe);
  const dueAt = computeDueDate(timeframe, customDueAt, tzVal);

  const info = await db.run(
    `INSERT INTO goals (
      user_id, title, description, category, difficulty, timeframe, recurrence, tz_offset_min,
      reward_points, reward_xp, penalty_points, due_at, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
    [
      userId,
      cleanTitle.slice(0, 120),
      String(description || '').trim().slice(0, 400),
      category,
      difficulty,
      timeframe,
      recurrence,
      tzVal,
      rewards.points,
      rewards.xp,
      rewards.penalty,
      dueAt,
    ]
  );

  return db.get('SELECT * FROM goals WHERE id = ?', [info.lastInsertRowid]);
}

// Auto-respawn recurring habits (daily / weekdays / weekly) when a new cycle starts!
export async function spawnRecurringHabitsForUser(userId) {
  const recurringRows = await db.all(
    `SELECT * FROM goals
     WHERE user_id = ? AND recurrence IS NOT NULL AND recurrence != 'none' AND status != 'active'
     ORDER BY id DESC LIMIT 40`,
    [userId]
  );
  if (!recurringRows.length) return [];

  const activeRows = await db.all(
    `SELECT title, recurrence FROM goals WHERE user_id = ? AND status = 'active'`,
    [userId]
  );
  const activeKeySet = new Set(activeRows.map((a) => `${a.title.toLowerCase()}::${a.recurrence || 'none'}`));
  const seenTemplate = new Set();
  const spawned = [];
  const now = new Date();

  for (const g of recurringRows) {
    const key = `${String(g.title).toLowerCase()}::${g.recurrence}`;
    if (seenTemplate.has(key)) continue;
    seenTemplate.add(key);
    if (activeKeySet.has(key)) continue;

    const tz = g.tz_offset_min !== null && g.tz_offset_min !== undefined ? Number(g.tz_offset_min) : null;
    const todayKey = getLocalDayKey(now, tz);
    const refIso = g.completed_at || g.failed_at || g.created_at;
    const refMs = parseDbTimestampMs(refIso);
    const refDayKey = refMs > 0 ? getLocalDayKey(new Date(refMs), tz) : '';

    let shouldSpawn = false;
    if (g.recurrence === 'daily') {
      shouldSpawn = todayKey > refDayKey;
    } else if (g.recurrence === 'weekdays') {
      const localDate = tz !== null ? new Date(now.getTime() - tz * 60 * 1000) : now;
      const dow = localDate.getUTCDay(); // 0=Sun..6=Sat
      shouldSpawn = dow >= 1 && dow <= 5 && todayKey > refDayKey;
    } else if (g.recurrence === 'weekly') {
      shouldSpawn = refMs > 0 && now.getTime() - refMs >= 7 * 24 * 60 * 60 * 1000;
    }

    if (shouldSpawn) {
      const nextTf = g.recurrence === 'weekly' ? 'week' : 'today';
      const created = await createGoal(userId, {
        title: g.title,
        description: g.description || '',
        category: g.category,
        difficulty: g.difficulty,
        timeframe: nextTf,
        recurrence: g.recurrence,
        tzOffsetMin: tz,
      });
      activeKeySet.add(key);
      spawned.push(created);
    }
  }
  return spawned;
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
  const isFocusVerified = focusMinutes >= 5;
  const tz =
    opts?.tzOffsetMin !== undefined && opts?.tzOffsetMin !== null
      ? Number(opts.tzOffsetMin)
      : goal.tz_offset_min !== null && goal.tz_offset_min !== undefined
        ? Number(goal.tz_offset_min)
        : null;

  // =========================================================================
  // FAIR PLAY SHIELD 1: Minimum Maturation Timer (blocks instant create->complete farming!)
  // Welcome 1st-ever mission & verified Dojo Focus Mode (>=5m) are exempt!
  // =========================================================================
  const isFirstEverGoal = Number(userRow.goals_completed || 0) === 0;
  const minWaitMs = getGoalMinWaitMs(goal.difficulty);
  const createdMs = parseDbTimestampMs(goal.created_at);
  if (!isFirstEverGoal && !isFocusVerified && createdMs > 0) {
    const elapsedMs = Date.now() - createdMs;
    if (elapsedMs < minWaitMs) {
      const minsLeft = Math.max(1, Math.ceil((minWaitMs - elapsedMs) / 60000));
      const diffLabel = (GOAL_DIFFICULTIES[goal.difficulty]?.label || goal.difficulty).toUpperCase();
      const err = new Error(
        `⏳ FAIR PLAY ANTI-FARM: attendi ancora ${minsLeft} min prima di completare una missione ${diffLabel} (oppure usa 📖 FOCUS MODE ≥5m per verificarla!).`
      );
      err.status = 429;
      throw err;
    }
  }

  // =========================================================================
  // FAIR PLAY SHIELD 2: Daily KP Cap & Diminishing Returns (prevents 1-day upgrade farming!)
  // =========================================================================
  const dailyEcon = await getDailyGoalEconomy(userId, tz);

  // Real Consecutive Daily Streak (Duolingo-style!) + 🛡 Streak Shield earned every 7 consecutive days!
  const now = new Date();
  const todayKey = getLocalDayKey(now, tz);
  const yesterdayKey = getLocalDayKey(new Date(now.getTime() - 24 * 60 * 60 * 1000), tz);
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
  let shieldEarned = false;
  if (dayAdvanced && newStreak > 0 && newStreak % 7 === 0 && streakShields < 2) {
    streakShields += 1;
    shieldEarned = true;
  }

  const bestStreak = Math.max(Number(userRow.best_streak), newStreak);
  const streakMultiplier = 1 + Math.min(0.3, (newStreak - 1) * 0.05);
  const baseEarned = Math.round(Number(goal.reward_points) * streakMultiplier);
  const focusBonus = isFocusVerified ? Math.round(baseEarned * 0.2) : 0;
  const rawEarned = baseEarned + focusBonus;

  let earnedPoints = rawEarned;
  let fairPlayCapped = false;
  let fairPlayFatigue = false;
  const epicAlreadyUsed =
    goal.difficulty === 'epic' && dailyEcon.epicCompletedToday >= FAIR_PLAY_CONFIG.dailyMaxEpicGoals;

  if (dailyEcon.cappedOut) {
    earnedPoints = 0;
    fairPlayCapped = true;
  } else if (dailyEcon.inFatigue || epicAlreadyUsed) {
    earnedPoints = Math.min(dailyEcon.remainingHardKp, Math.round(rawEarned * 0.25));
    fairPlayFatigue = true;
  } else if (dailyEcon.kpEarnedToday + rawEarned > dailyEcon.fullCap) {
    const fullPart = dailyEcon.remainingFullKp;
    const overflow = rawEarned - fullPart;
    const reducedOverflow = Math.round(overflow * 0.25);
    earnedPoints = Math.min(dailyEcon.remainingHardKp, fullPart + reducedOverflow);
    fairPlayFatigue = true;
  }

  const earnedXp = Number(goal.reward_xp);

  const nowIso = now.toISOString();
  await db.run(
    `UPDATE goals SET status = 'completed', completed_at = ?, earned_points = ?, focus_verified = ? WHERE id = ?`,
    [nowIso, earnedPoints, isFocusVerified ? 1 : 0, goalId]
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

  const notes = [];
  if (streakMultiplier > 1) notes.push(`+${Math.round((streakMultiplier - 1) * 100)}% Streak`);
  if (focusBonus > 0) notes.push(`🛡 Focus ${focusMinutes}m (+${focusBonus} KP)`);
  if (shieldEarned) notes.push('🛡 SCUDO SALVA-STREAK SBLOCCATO!');
  if (fairPlayCapped) notes.push('⚖ Cap KP giornaliero raggiunto (XP & Streak contati!)');
  else if (fairPlayFatigue) notes.push('⚖ Fatica Fair Play (KP ridotti oltre soglia giornaliera)');
  const bonusNote = notes.length > 0 ? ` (${notes.join(' • ')})` : '';
  await logEvent(
    userId,
    'goal_completed',
    `OBIETTIVO COMPLETATO: ${goal.title}`,
    `+${earnedPoints} KP, +${earnedXp} XP${bonusNote}`,
    earnedPoints,
    { goalId: goal.id, verified: isFocusVerified }
  );

  // NOTE: Friend Pacts are intentionally SEPARATE from personal missions!
  // Each friend checks in directly on the Pact card itself (`POST /api/pacts/:id/checkin`).
  const nextDailyEconomy = await getDailyGoalEconomy(userId, tz);

  return {
    goal: await db.get('SELECT * FROM goals WHERE id = ?', [goalId]),
    earnedPoints,
    rawEarnedPoints: rawEarned,
    focusBonus,
    focusVerified: isFocusVerified,
    fairPlayCapped,
    fairPlayFatigue,
    dailyEconomy: nextDailyEconomy,
    shieldEarned,
    earnedXp,
    streakMultiplier,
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

  // 🛡 Streak Shield protection: preserves consecutive daily streak once if user owns a shield!
  const currentStreak = Number(userRow.streak || 0);
  const currentShields = Number(userRow.streak_shields || 0);
  const shieldUsed = currentStreak > 0 && currentShields > 0;
  const nextStreak = shieldUsed ? currentStreak : 0;
  const nextShields = shieldUsed ? currentShields - 1 : currentShields;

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
      streak = ?,
      streak_shields = ?,
      goals_failed = goals_failed + 1,
      downgrade_count = downgrade_count + ?,
      upgrades_json = ?
    WHERE id = ?`,
    [Math.round(points), penaltyPts, newXp, nextStreak, nextShields, downgrades.length, JSON.stringify(upgrades), userId]
  );

  const newStats = computeFighterStats(userRow.archetype, upgrades);
  const rankDropped = newStats.rank.minPower < prevStats.rank.minPower;

  const reasonLabel = reason === 'expired' ? 'SCADUTO' : 'FALLITO';
  const streakNote = shieldUsed ? `🛡 Scudo usato: Streak ${nextStreak} protetta!` : 'Streak azzerata';
  await logEvent(
    userId,
    downgrades.length > 0 ? 'downgrade' : 'goal_failed',
    `OBIETTIVO ${reasonLabel}: ${goal.title}`,
    downgrades.length > 0
      ? `-${penaltyPts} KP • DOWNGRADE: ${downgrades.map((d) => d.label).join(', ')}`
      : `-${penaltyPts} KP • ${streakNote}`,
    -penaltyPts
  );

  if (reason === 'expired') {
    sendPushToUser(userId, {
      title: downgrades.length > 0 ? '⚠ DOWNGRADE SUBITO!' : '💀 OBIETTIVO SCADUTO!',
      body:
        downgrades.length > 0
          ? `"${goal.title}" è scaduto (-${penaltyPts} KP) • Perso: ${downgrades.map((d) => d.name).join(', ')}`
          : `"${goal.title}" è scaduto (-${penaltyPts} KP • ${streakNote}).`,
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
    shieldUsed,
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

// Global Leaderboard: ONLY real human players (no CPU bots!) + bounded LIMIT 100 + 8s RAM TTL cache
export async function getLeaderboard(sortBy = 'kombatScore', limit = 100) {
  const safeSort = String(sortBy || 'kombatScore');
  const cacheKey = `lb:${safeSort}:${limit}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  const rows = await db.all('SELECT * FROM users WHERE is_bot = 0 ORDER BY total_points_earned DESC LIMIT 250');
  const users = rows.map(serializeUser);

  const sorters = {
    kombatScore: (a, b) => b.kombatScore - a.kombatScore || b.stats.powerLevel - a.stats.powerLevel,
    powerLevel: (a, b) => b.stats.powerLevel - a.stats.powerLevel || b.kombatScore - a.kombatScore,
    pvpWins: (a, b) => b.pvpWins - a.pvpWins || b.stats.powerLevel - a.stats.powerLevel,
    goalsCompleted: (a, b) => b.goalsCompleted - a.goalsCompleted || b.streak - a.streak,
  };

  users.sort(sorters[safeSort] || sorters.kombatScore);
  const result = users.slice(0, limit).map((u, idx) => ({ ...u, position: idx + 1 }));
  return cacheSet(cacheKey, result, 8000);
}

// Arena VS IA sparring list: includes real human ghosts + the 4 arcade CPU sparring bots (15s RAM cache)
export async function getArenaRivals(excludeUserId = null) {
  let allRivals = cacheGet('rivals:all');
  if (!allRivals) {
    const rows = await db.all('SELECT * FROM users ORDER BY is_bot ASC, total_points_earned DESC LIMIT 60');
    allRivals = cacheSet('rivals:all', rows.map(serializeUser), 15000);
  }
  return allRivals.filter((u) => !excludeUserId || u.id !== Number(excludeUserId));
}

export async function getClanFeed(viewerUserId = null, limit = 30) {
  let baseData = cacheGet(`feed:base:${limit}`);
  if (!baseData) {
    const rows = await db.all(
      `SELECT e.id, e.user_id, e.type, e.title, e.details, e.points_delta, e.goal_id, e.verified, e.revoked, e.created_at,
              u.username, u.display_name, u.player_tag, u.archetype, u.active_skin, u.is_bot, u.streak, u.fake_strikes, u.upgrades_json
       FROM events_log e
       JOIN users u ON u.id = e.user_id
       WHERE u.is_bot = 0
       ORDER BY e.id DESC
       LIMIT ?`,
      [limit]
    );

    if (rows.length === 0) {
      baseData = cacheSet(`feed:base:${limit}`, { rows: [], reactions: [], fakeFlags: [] }, 6000);
    } else {
      const eventIds = rows.map((r) => Number(r.id));
      const placeholders = eventIds.map(() => '?').join(', ');
      const [reactions, fakeFlags] = await Promise.all([
        db.all(
          `SELECT event_id, user_id, reaction FROM event_reactions WHERE event_id IN (${placeholders})`,
          eventIds
        ),
        db.all(
          `SELECT event_id, user_id FROM event_fake_flags WHERE event_id IN (${placeholders})`,
          eventIds
        ),
      ]);
      baseData = cacheSet(`feed:base:${limit}`, { rows, reactions, fakeFlags }, 6000);
    }
  }

  const { rows, reactions, fakeFlags = [] } = baseData;
  if (rows.length === 0) return [];

  const byEvent = new Map();
  for (const r of reactions) {
    const eid = Number(r.event_id);
    if (!byEvent.has(eid)) {
      byEvent.set(eid, { respect: 0, shame: 0, myReaction: null, fakeCount: 0, myFakeFlag: false });
    }
    const bucket = byEvent.get(eid);
    if (r.reaction === 'respect') bucket.respect += 1;
    if (r.reaction === 'shame') bucket.shame += 1;
    if (viewerUserId && Number(r.user_id) === Number(viewerUserId)) {
      bucket.myReaction = r.reaction;
    }
  }
  for (const f of fakeFlags) {
    const eid = Number(f.event_id);
    if (!byEvent.has(eid)) {
      byEvent.set(eid, { respect: 0, shame: 0, myReaction: null, fakeCount: 0, myFakeFlag: false });
    }
    const bucket = byEvent.get(eid);
    bucket.fakeCount += 1;
    if (viewerUserId && Number(f.user_id) === Number(viewerUserId)) {
      bucket.myFakeFlag = true;
    }
  }

  return rows.map((row) => {
    const eid = Number(row.id);
    const counts = byEvent.get(eid) || { respect: 0, shame: 0, myReaction: null, fakeCount: 0, myFakeFlag: false };
    const isVerified = Boolean(row.verified);
    return {
      id: eid,
      userId: Number(row.user_id),
      username: row.username,
      displayName: row.display_name,
      playerTag: row.player_tag || `#KG${String(row.user_id || 0).padStart(4, '0')}`,
      archetype: row.archetype,
      activeSkin: row.active_skin || 'default',
      isBot: Boolean(row.is_bot),
      streak: Number(row.streak || 0),
      honorScore: Math.max(0, 100 - Number(row.fake_strikes || 0) * 25),
      upgrades: parseUpgrades(row.upgrades_json),
      type: row.type,
      title: row.title,
      details: row.details,
      points_delta: Number(row.points_delta || 0),
      goalId: row.goal_id ? Number(row.goal_id) : null,
      verified: isVerified,
      revoked: Boolean(row.revoked),
      fakeThreshold: isVerified ? 5 : FAIR_PLAY_CONFIG.clanFakeRevokeThreshold,
      created_at: row.created_at,
      respectCount: counts.respect,
      shameCount: counts.shame,
      myReaction: counts.myReaction,
      fakeCount: counts.fakeCount,
      myFakeFlag: counts.myFakeFlag,
    };
  });
}

// ============================================================================
// CLAN FAIR PLAY TRIBUNAL: Community Audit against Fake / Farmed Goals!
// If >=3 real players flag a completed goal as FAKE (and Fake > Respect),
// KP are clawed back automatically (triggering Downgrade if already spent!)
// ============================================================================
export async function toggleEventFakeFlag(userId, eventId) {
  const ev = await db.get(
    'SELECT id, user_id, type, title, points_delta, goal_id, verified, revoked FROM events_log WHERE id = ?',
    [eventId]
  );
  if (!ev) throw new Error('Evento non trovato.');
  if (ev.type !== 'goal_completed') {
    throw new Error('Puoi segnalare come porchettata solo obiettivi completati.');
  }
  if (Number(ev.user_id) === Number(userId)) {
    throw new Error('Non puoi segnalare il tuo stesso obiettivo.');
  }
  if (ev.revoked) {
    throw new Error('Questo obiettivo è già stato annullato dal Tribunale del Clan!');
  }

  const existing = await db.get(
    'SELECT id FROM event_fake_flags WHERE event_id = ? AND user_id = ?',
    [eventId, userId]
  );
  let myFakeFlag = false;
  if (existing) {
    await db.run('DELETE FROM event_fake_flags WHERE id = ?', [existing.id]);
    myFakeFlag = false;
  } else {
    await db.run('INSERT INTO event_fake_flags (event_id, user_id) VALUES (?, ?)', [eventId, userId]);
    myFakeFlag = true;
  }

  const [flags, reactions] = await Promise.all([
    db.all('SELECT user_id FROM event_fake_flags WHERE event_id = ?', [eventId]),
    db.all("SELECT reaction FROM event_reactions WHERE event_id = ? AND reaction = 'respect'", [eventId]),
  ]);

  const fakeCount = flags.length;
  const respectCount = reactions.length;
  const threshold = ev.verified ? 5 : FAIR_PLAY_CONFIG.clanFakeRevokeThreshold;
  let revoked = false;
  let clawbackKp = 0;

  if (fakeCount >= threshold && fakeCount > respectCount) {
    revoked = true;
    await db.run('UPDATE events_log SET revoked = 1 WHERE id = ?', [eventId]);
    if (ev.goal_id) {
      await db.run('UPDATE goals SET fake_revoked = 1 WHERE id = ?', [ev.goal_id]);
    }
    await db.run('UPDATE users SET fake_strikes = fake_strikes + 1 WHERE id = ?', [ev.user_id]);

    clawbackKp = Math.max(0, Number(ev.points_delta || 0));
    if (clawbackKp > 0) {
      await applyStakeDeduction(
        Number(ev.user_id),
        clawbackKp,
        `⚖ SANZIONE FAIR PLAY (PORCHETTATA): ${String(ev.title || '').replace(/^OBIETTIVO COMPLETATO:\s*/i, '')}`
      );
    }

    sendPushToUser(Number(ev.user_id), {
      title: '⚖ SANZIONE FAIR PLAY DEL CLAN!',
      body: `Il Clan ha segnalato "${ev.title}" come finto: stornati -${clawbackKp} KP!`,
      url: '/',
      tag: `fairplay-${eventId}`,
      urgency: 'high',
    }).catch(() => {});
  } else if (myFakeFlag && fakeCount === 1) {
    sendPushToUser(Number(ev.user_id), {
      title: '🚨 SEGNALAZIONE FAIR PLAY!',
      body: `Un guerriero sospetta che "${ev.title}" sia inventato (${fakeCount}/${threshold}). Usa Focus Mode per verificare!`,
      url: '/',
      tag: `fairplay-warn-${eventId}`,
    }).catch(() => {});
  }

  cacheInvalidatePrefix('feed:');
  cacheInvalidatePrefix('lb:');
  return { eventId, fakeCount, myFakeFlag, revoked, clawbackKp, threshold };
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
  const [creator, challenger, checkinRows] = await Promise.all([
    row.creator_id ? getUserById(row.creator_id) : null,
    row.challenger_id ? getUserById(row.challenger_id) : null,
    db.all(
      `SELECT c.id, c.user_id, c.note, c.created_at, u.display_name
       FROM pact_checkins c
       JOIN users u ON u.id = c.user_id
       WHERE c.pact_id = ?
       ORDER BY c.id DESC
       LIMIT 16`,
      [row.id]
    ),
  ]);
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

  const checkins = checkinRows.map((c) => ({
    id: Number(c.id),
    userId: Number(c.user_id),
    displayName: c.display_name,
    note: c.note || '',
    createdAt: c.created_at,
  }));
  const creatorLastCheckin = checkins.find((c) => c.userId === Number(row.creator_id)) || null;
  const challengerLastCheckin = row.challenger_id
    ? checkins.find((c) => c.userId === Number(row.challenger_id)) || null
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
    creatorLastCheckinAt: creatorLastCheckin?.createdAt || null,
    challengerLastCheckinAt: challengerLastCheckin?.createdAt || null,
    checkins,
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
          activeSkin: creator.activeSkin,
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
          activeSkin: challenger.activeSkin,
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
          activeSkin: challenger.activeSkin,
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

// Direct manual check-in ON THE PACT ITSELF for either of the 2 participants!
// Completely decoupled from regular Quest Log missions!
export async function checkinPact(userId, pactId, rawNote = '') {
  const pact = await db.get('SELECT * FROM friend_pacts WHERE id = ?', [pactId]);
  if (!pact) throw new Error('Patto non trovato.');
  if (pact.status !== 'active' || !pact.challenger_id) {
    throw new Error('Questo Patto non è attivo (deve essere prima accettato dal tuo amico).');
  }

  const isCreator = Number(pact.creator_id) === Number(userId);
  const isChallenger = Number(pact.challenger_id) === Number(userId);
  if (!isCreator && !isChallenger) {
    throw new Error('Non fai parte di questo Patto.');
  }

  const col = isCreator ? 'creator_progress' : 'challenger_progress';
  const currentProg = Number(pact[col] || 0);
  const target = Number(pact.target_goals);
  if (currentProg >= target) {
    throw new Error(`Hai già completato il tuo traguardo (${target}/${target}) per questo Patto!`);
  }

  // Short anti-double-tap / anti-spam cooldown (5 minutes between steps of the same participant)
  const lastCheckin = await db.get(
    'SELECT id, created_at FROM pact_checkins WHERE pact_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1',
    [pact.id, userId]
  );
  if (lastCheckin) {
    const lastMs = parseDbTimestampMs(lastCheckin.created_at);
    if (lastMs > 0 && Date.now() - lastMs < PACT_CHECKIN_COOLDOWN_MS) {
      const waitMin = Math.max(1, Math.ceil((PACT_CHECKIN_COOLDOWN_MS - (Date.now() - lastMs)) / 60000));
      const err = new Error(`Attendi ${waitMin} min prima di segnare un altro punto su questo Patto.`);
      err.status = 429;
      throw err;
    }
  }

  const cleanNote = String(rawNote || '').trim().slice(0, 100);
  const nextVal = currentProg + 1;

  await db.run('INSERT INTO pact_checkins (pact_id, user_id, note) VALUES (?, ?, ?)', [
    pact.id,
    userId,
    cleanNote,
  ]);
  await db.run(`UPDATE friend_pacts SET ${col} = ? WHERE id = ?`, [nextVal, pact.id]);

  const actor = await db.get('SELECT display_name FROM users WHERE id = ?', [userId]);
  const actorName = actor?.display_name || 'Un guerriero';
  const otherId = isCreator ? Number(pact.challenger_id) : Number(pact.creator_id);

  await logEvent(
    userId,
    'pact_checkin',
    `🤝 PATTO +1 (${nextVal}/${target}): ${pact.title}`,
    cleanNote ? `Nota: "${cleanNote}"` : `Punto segnato direttamente sulla sfida tra amici!`,
    0
  );

  if (otherId) {
    sendPushToUser(otherId, {
      title: `🔥 ${actorName} HA SEGNATO +1 NEL PATTO!`,
      body: `"${pact.title}": ora è a ${nextVal}/${target}${cleanNote ? ` ("${cleanNote}")` : ''} — tocca a te!`,
      url: '/',
      tag: `pact-prog-${pact.id}`,
    }).catch(() => {});
  }

  let updatedRow = await db.get('SELECT * FROM friend_pacts WHERE id = ?', [pact.id]);
  let settled = false;
  if (
    updatedRow &&
    Number(updatedRow.creator_progress) >= Number(updatedRow.target_goals) &&
    Number(updatedRow.challenger_progress) >= Number(updatedRow.target_goals)
  ) {
    await settleSinglePact(updatedRow);
    updatedRow = await db.get('SELECT * FROM friend_pacts WHERE id = ?', [pact.id]);
    settled = true;
  }

  return {
    pact: await hydratePactRow(updatedRow),
    settled,
    user: await getUserById(userId),
  };
}

// Undo own last check-in within 10 minutes (accidental tap safety)
export async function undoPactCheckin(userId, pactId) {
  const pact = await db.get('SELECT * FROM friend_pacts WHERE id = ?', [pactId]);
  if (!pact) throw new Error('Patto non trovato.');
  if (pact.status !== 'active') throw new Error('Il Patto non è più attivo.');

  const isCreator = Number(pact.creator_id) === Number(userId);
  const isChallenger = Number(pact.challenger_id) === Number(userId);
  if (!isCreator && !isChallenger) throw new Error('Non fai parte di questo Patto.');

  const last = await db.get(
    'SELECT id, created_at FROM pact_checkins WHERE pact_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1',
    [pact.id, userId]
  );
  if (!last) throw new Error('Nessun punto da annullare.');
  const lastMs = parseDbTimestampMs(last.created_at);
  if (lastMs > 0 && Date.now() - lastMs > PACT_UNDO_GRACE_MS) {
    throw new Error('Puoi annullare un punto solo entro 10 minuti.');
  }

  const col = isCreator ? 'creator_progress' : 'challenger_progress';
  const nextVal = Math.max(0, Number(pact[col] || 0) - 1);
  await db.run('DELETE FROM pact_checkins WHERE id = ?', [last.id]);
  await db.run(`UPDATE friend_pacts SET ${col} = ? WHERE id = ?`, [nextVal, pact.id]);

  const updated = await db.get('SELECT * FROM friend_pacts WHERE id = ?', [pact.id]);
  return { pact: await hydratePactRow(updated) };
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

  // 4. Respawn recurring habits across users with recurring goals
  const recurringUsers = await db.all(
    `SELECT DISTINCT user_id FROM goals WHERE recurrence IS NOT NULL AND recurrence != 'none'`
  );
  for (const row of recurringUsers) {
    await spawnRecurringHabitsForUser(Number(row.user_id)).catch(() => {});
  }

  // 5. Evening Streak-At-Risk nudge (~20:00-21:00 UTC) once per day
  const utcHour = new Date().getUTCHours();
  if (utcHour === 19 || utcHour === 20) {
    const todayIsoKey = getLocalDayKey(new Date(), 0);
    const nudgeSettingKey = `streak_nudge_${todayIsoKey}`;
    const alreadyNudged = await db.get('SELECT value FROM app_settings WHERE key = ?', [nudgeSettingKey]);
    if (!alreadyNudged) {
      await db.run('INSERT INTO app_settings (key, value) VALUES (?, ?)', [nudgeSettingKey, '1']).catch(() => {});
      const atRisk = await db.all(
        `SELECT id, streak FROM users WHERE is_bot = 0 AND streak >= 2 AND (last_goal_day IS NULL OR last_goal_day < ?)`,
        [todayIsoKey]
      );
      for (const u of atRisk) {
        sendPushToUser(Number(u.id), {
          title: `🔥 STREAK ${u.streak} A RISCHIO!`,
          body: 'Completa 1 obiettivo oggi per non perdere la tua striscia di disciplina!',
          url: '/',
          tag: `streak-risk-${todayIsoKey}`,
        }).catch(() => {});
      }
    }
  }
}

// ============================================================================
// DOJO ENDGAME: CHROMATIC SKINS & ARCHETYPE SWITCH
// ============================================================================
export async function selectOrBuySkin(userId, skinId) {
  const skin = FIGHTER_SKINS[skinId];
  if (!skin) throw new Error('Skin non riconosciuta.');

  const userRow = await db.get('SELECT * FROM users WHERE id = ?', [userId]);
  if (!userRow) throw new Error('Utente non trovato.');

  const unlocked = parseUnlockedSkins(userRow.unlocked_skins_json);
  const alreadyOwned = unlocked.includes(skin.id) || skin.cost <= 0;

  if (alreadyOwned) {
    await db.run('UPDATE users SET active_skin = ? WHERE id = ?', [skin.id, userId]);
    return { purchased: false, cost: 0, skin, user: await getUserById(userId) };
  }

  if (Number(userRow.points) < skin.cost) {
    throw new Error(`Servono ${skin.cost} KP (hai solo ${userRow.points} KP). Completa altri obiettivi!`);
  }

  unlocked.push(skin.id);
  await db.run(
    `UPDATE users SET points = points - ?, active_skin = ?, unlocked_skins_json = ? WHERE id = ?`,
    [skin.cost, skin.id, JSON.stringify(unlocked), userId]
  );

  await logEvent(
    userId,
    'upgrade_bought',
    `🎨 SKIN SBLOCCATA: ${skin.name}`,
    `Spesi ${skin.cost} KP • Nuovo stile cromatico equipaggiato!`,
    -skin.cost
  );

  return { purchased: true, cost: skin.cost, skin, user: await getUserById(userId) };
}

export async function switchArchetype(userId, newArchetype) {
  if (!ARCHETYPES[newArchetype]) throw new Error('Scegli un filone di personaggio valido.');

  const userRow = await db.get('SELECT * FROM users WHERE id = ?', [userId]);
  if (!userRow) throw new Error('Utente non trovato.');
  if (userRow.archetype === newArchetype) {
    return { cost: 0, free: true, user: await getUserById(userId) };
  }

  const isFree = canSwitchArchetypeFree(userRow.last_archetype_switch_at);
  const cost = isFree ? 0 : ARCHETYPE_SWITCH_COST;
  if (cost > 0 && Number(userRow.points) < cost) {
    throw new Error(`Servono ${cost} KP per cambiare classe prima di 7 giorni (hai ${userRow.points} KP).`);
  }

  const nowIso = new Date().toISOString();
  await db.run(
    `UPDATE users SET archetype = ?, points = points - ?, last_archetype_switch_at = ? WHERE id = ?`,
    [newArchetype, cost, nowIso, userId]
  );

  await logEvent(
    userId,
    'upgrade_bought',
    `🔄 NUOVA CLASSE: ${ARCHETYPES[newArchetype].name}`,
    isFree ? 'Cambio classe gratuito settimanale (statistiche & gear conservati!)' : `Spesi ${cost} KP • Statistiche & gear conservati!`,
    -cost
  );

  return { cost, free: isFree, user: await getUserById(userId) };
}
