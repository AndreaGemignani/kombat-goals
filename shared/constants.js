// Shared game configuration & deterministic formulas for KOMBAT GOALS

export const ARCHETYPES = {
  scorch_wraith: {
    id: 'scorch_wraith',
    name: 'SCORCH-WRAITH',
    title: 'Ninja Infernale',
    clan: 'Clan Shirai Neon',
    inspiredBy: 'Stile Scorpion (MK)',
    tagline: 'GET OVER HERE! Brucia la procrastinazione.',
    primaryColor: '#ffbe0b',
    secondaryColor: '#ff2a00',
    accentColor: '#ff6d00',
    skinColor: '#e0a97d',
    darkColor: '#1a120b',
    specialName: 'HELLFIRE SPEAR',
    specialDesc: 'Lancia una catena di fuoco che infligge danno + bruciatura!',
    specialType: 'fire_spear',
    fatalityName: 'INFERNO OBLITERATION',
    baseStats: { hp: 120, atk: 16, def: 10, spd: 12, spc: 14 },
    innateBonus: '+3 ATTACCO • Effetto Bruciatura',
  },
  zero_frost: {
    id: 'zero_frost',
    name: 'ZERO-FROST',
    title: 'Shinobi Criogenico',
    clan: 'Clan Lin Cryo',
    inspiredBy: 'Stile Sub-Zero (MK)',
    tagline: 'Disciplina glaciale. Nessuna distrazione.',
    primaryColor: '#00f0ff',
    secondaryColor: '#0066ff',
    accentColor: '#aef9ff',
    skinColor: '#e3b590',
    darkColor: '#091526',
    specialName: 'CRYO FREEZE',
    specialDesc: 'Sfera di ghiaccio che congela e blocca il rivale!',
    specialType: 'ice_freeze',
    fatalityName: 'ABSOLUTE ZERO SHATTER',
    baseStats: { hp: 130, atk: 13, def: 15, spd: 11, spc: 13 },
    innateBonus: '+4 DIFESA • Congelamento Nemico',
  },
  raid_volt: {
    id: 'raid_volt',
    name: 'RAID-VOLT',
    title: 'Shogun del Tuono',
    clan: 'Ordine del Fulmine',
    inspiredBy: 'Stile Raiden (MK)',
    tagline: 'Colpisci i tuoi obiettivi alla velocità del fulmine.',
    primaryColor: '#e0f7ff',
    secondaryColor: '#3b82f6',
    accentColor: '#7dd3fc',
    skinColor: '#d9ad8b',
    darkColor: '#111833',
    specialName: 'THUNDER STRIKE',
    specialDesc: 'Scarica un fulmine dal cielo direttamente sul nemico!',
    specialType: 'thunder_bolt',
    fatalityName: 'ELDER STORM OVERLOAD',
    baseStats: { hp: 120, atk: 14, def: 11, spd: 13, spc: 17 },
    innateBonus: '+4 SPIRITO • Fulmine a Lungo Raggio',
  },
  ryu_dragon: {
    id: 'ryu_dragon',
    name: 'RYU-DRAGON',
    title: 'Monaco del Drago',
    clan: 'Tempio Shaolin Neon',
    inspiredBy: 'Stile Liu Kang / Ryu',
    tagline: 'Allenamento quotidiano. Combo inarrestabili.',
    primaryColor: '#ff1e42',
    secondaryColor: '#ffffff',
    accentColor: '#ff9500',
    skinColor: '#dfb086',
    darkColor: '#1c0f16',
    specialName: 'DRAGON WAVE',
    specialDesc: 'Scaglia un\'onda drago rapidissima ad alto critico!',
    specialType: 'dragon_wave',
    fatalityName: 'NINE DRAGONS ASCENSION',
    baseStats: { hp: 122, atk: 15, def: 11, spd: 16, spc: 13 },
    innateBonus: '+4 VELOCITÀ • Alta Probabilità Critico',
  },
  cyber_blade: {
    id: 'cyber_blade',
    name: 'CYBER-BLADE',
    title: 'Assassina Sintetica',
    clan: 'Sindacato Neon',
    inspiredBy: 'Stile Kitana / Cyrax',
    tagline: 'Precisione chirurgica su ogni traguardo.',
    primaryColor: '#ff2a85',
    secondaryColor: '#a855f7',
    accentColor: '#39ff14',
    skinColor: '#e2b291',
    darkColor: '#1b0b26',
    specialName: 'NEON FAN SLASH',
    specialDesc: 'Lancia lame boomerang neon multi-hit devastanti!',
    specialType: 'neon_fans',
    fatalityName: 'HYPER BLADE VORTEX',
    baseStats: { hp: 128, atk: 14, def: 12, spd: 15, spc: 14 },
    innateBonus: '+HP & CRITICO • Doppia Lama Multi-Hit',
  },
};

export const ARCHETYPE_LIST = Object.values(ARCHETYPES);

export const GOAL_CATEGORIES = {
  studio: { id: 'studio', label: 'STUDIO', icon: '📚', color: '#00f0ff' },
  lavoro: { id: 'lavoro', label: 'LAVORO', icon: '💻', color: '#a855f7' },
  fitness: { id: 'fitness', label: 'FITNESS', icon: '💪', color: '#39ff14' },
  personale: { id: 'personale', label: 'PERSONALE', icon: '⚡', color: '#ffd000' },
  creativita: { id: 'creativita', label: 'CREATIVITÀ', icon: '🎨', color: '#ff2a85' },
};

export const GOAL_DIFFICULTIES = {
  easy: {
    id: 'easy',
    label: 'FACILE',
    arcadeRank: 'APPRENTICE',
    basePoints: 50,
    baseXp: 25,
    penaltyPoints: 35,
    color: '#39ff14',
  },
  medium: {
    id: 'medium',
    label: 'MEDIA',
    arcadeRank: 'WARRIOR',
    basePoints: 120,
    baseXp: 60,
    penaltyPoints: 80,
    color: '#00f0ff',
  },
  hard: {
    id: 'hard',
    label: 'DIFFICILE',
    arcadeRank: 'MASTER',
    basePoints: 260,
    baseXp: 130,
    penaltyPoints: 160,
    color: '#ffd000',
  },
  epic: {
    id: 'epic',
    label: 'EPICA',
    arcadeRank: 'ELDER BOSS',
    basePoints: 550,
    baseXp: 280,
    penaltyPoints: 300,
    color: '#ff2a85',
  },
};

export const GOAL_TIMEFRAMES = {
  today: {
    id: 'today',
    label: 'OGGI',
    short: '24H',
    multiplier: 1.0,
    desc: 'Entro le 23:59 di oggi',
  },
  tomorrow: {
    id: 'tomorrow',
    label: 'DOMANI',
    short: '48H',
    multiplier: 1.05,
    desc: 'Entro le 23:59 di domani',
  },
  week: {
    id: 'week',
    label: 'SETTIMANA',
    short: '7 GG',
    multiplier: 1.25,
    desc: 'Obiettivo settimanale (+25% KP)',
  },
  month: {
    id: 'month',
    label: 'MESE',
    short: '30 GG',
    multiplier: 1.5,
    desc: 'Obiettivo mensile (+50% KP)',
  },
  custom: {
    id: 'custom',
    label: 'DATA CUSTOM',
    short: 'CUSTOM',
    multiplier: 1.15,
    desc: 'Scegli una scadenza precisa',
  },
};

export const FAIR_PLAY_CONFIG = {
  // Minimum real-life maturation time (minutes) after creating a goal before it can be completed
  // (Prevents instant-create -> instant-complete KP farming; 1st welcome goal or verified Focus Mode bypasses!)
  minWaitMinutes: {
    easy: 10,
    medium: 20,
    hard: 45,
    epic: 120,
  },
  // Daily KP Economy Cap (prevents spamming 20 fake goals in one day to max out upgrades)
  dailyFullKpCap: 650,
  dailyHardKpCap: 800,
  dailyMaxFullGoals: 6,
  dailyMaxEpicGoals: 1,
  maxActiveGoals: 12,
  minTitleLength: 4,
  // Clan Fair Play Tribunal: 3 independent reports from real players claw back fake KP & trigger downgrade!
  clanFakeRevokeThreshold: 3,
};

export function getGoalMinWaitMs(difficultyId) {
  const mins = FAIR_PLAY_CONFIG.minWaitMinutes[difficultyId] ?? FAIR_PLAY_CONFIG.minWaitMinutes.medium;
  return mins * 60 * 1000;
}

export function calculateGoalRewards(difficultyId, timeframeId) {
  const diff = GOAL_DIFFICULTIES[difficultyId] || GOAL_DIFFICULTIES.medium;
  const tf = GOAL_TIMEFRAMES[timeframeId] || GOAL_TIMEFRAMES.today;
  return {
    points: Math.round(diff.basePoints * tf.multiplier),
    xp: Math.round(diff.baseXp * tf.multiplier),
    penalty: Math.round(diff.penaltyPoints * (tf.multiplier > 1.2 ? 1.15 : 1.0)),
  };
}

// Stat upgrades (tiered 0 -> 10)
export const STAT_UPGRADES = [
  {
    id: 'vitality',
    name: 'VITALITÀ NEON',
    statLabel: 'HP MAX',
    icon: '♥',
    color: '#39ff14',
    maxLevel: 10,
    baseCost: 60,
    costStep: 50,
    costGrowth: 1.18,
    bonusPerLevel: '+24 HP Max',
    desc: 'Aumenta la salute massima del tuo combattente in Arena.',
  },
  {
    id: 'strength',
    name: 'FORZA KOMBAT',
    statLabel: 'ATTACCO',
    icon: '⚔',
    color: '#ff2a55',
    maxLevel: 10,
    baseCost: 70,
    costStep: 55,
    costGrowth: 1.2,
    bonusPerLevel: '+3.5 Danno Base',
    desc: 'Pugni, calci e combo colpiscono molto più duro.',
  },
  {
    id: 'armor',
    name: 'ARMATURA CYBER',
    statLabel: 'DIFESA',
    icon: '🛡',
    color: '#00f0ff',
    maxLevel: 10,
    baseCost: 65,
    costStep: 50,
    costGrowth: 1.18,
    bonusPerLevel: '+3% Riduzione Danno',
    desc: 'Assorbe i colpi nemici e potenzia la parata.',
  },
  {
    id: 'agility',
    name: 'RIFLESSI ARCADE',
    statLabel: 'VELOCITÀ & CRIT',
    icon: '⚡',
    color: '#ffd000',
    maxLevel: 10,
    baseCost: 80,
    costStep: 60,
    costGrowth: 1.2,
    bonusPerLevel: '+4% Speed & +3% Crit',
    desc: 'Movimenti più rapidi e colpi critici letali.',
  },
  {
    id: 'spirit',
    name: 'SPIRITO SPECIALE',
    statLabel: 'POTERE SPECIAL',
    icon: '🔥',
    color: '#c026d3',
    maxLevel: 10,
    baseCost: 90,
    costStep: 65,
    costGrowth: 1.22,
    bonusPerLevel: '+10% Special & Carica',
    desc: 'Ricarica più in fretta la barra Super e potenzia la mossa del clan.',
  },
];

// Special cosmetic + power gear unlocks (binary 0 or 1, can be downgraded on heavy failure!)
export const GEAR_UPGRADES = [
  {
    id: 'neon_weapon',
    name: 'ARMA AL PLASMA',
    tier: 1,
    cost: 180,
    icon: '🗡',
    color: '#00f0ff',
    visualTag: 'Arma Neon Visibile',
    desc: '+6 ATTACCO e sblocca l\'arma energetica luminosa sullo sprite del guerriero.',
    bonus: { atk: 6, hp: 0, def: 0, spd: 1, spc: 2 },
  },
  {
    id: 'kombat_aura',
    name: 'AURA DI COMBATTIMENTO',
    tier: 2,
    cost: 320,
    icon: '✦',
    color: '#ff2a85',
    visualTag: 'Aura Particellare',
    desc: '+25 HP, +5 SPIRITO e avvolge il personaggio in un\'aura neon animata.',
    bonus: { atk: 2, hp: 25, def: 2, spd: 2, spc: 5 },
  },
  {
    id: 'overdrive_mk2',
    name: 'MOSSA SPECIALE MK-II',
    tier: 3,
    cost: 500,
    icon: '💥',
    color: '#ffd000',
    visualTag: 'Overdrive Potenziato',
    desc: '+10 SPIRITO, +4 ATTACCO e potenzia la mossa speciale (doppia potenza & FX!).',
    bonus: { atk: 4, hp: 15, def: 1, spd: 2, spc: 10 },
  },
  {
    id: 'elder_mantle',
    name: 'MANTELLO ELDER GOD',
    tier: 4,
    cost: 850,
    icon: '👑',
    color: '#39ff14',
    visualTag: 'Corona & Mantello',
    desc: '+60 HP, +8 ATTACCO, +5 DIFESA, +5 VELOCITÀ + Corona & Mantello Leggendario!',
    bonus: { atk: 8, hp: 60, def: 5, spd: 5, spc: 6 },
  },
];

export const DEFAULT_UPGRADES = {
  vitality: 0,
  strength: 0,
  armor: 0,
  agility: 0,
  spirit: 0,
  neon_weapon: 0,
  kombat_aura: 0,
  overdrive_mk2: 0,
  elder_mantle: 0,
};

export function getStatUpgradeCost(upgradeId, currentLevel) {
  const cfg = STAT_UPGRADES.find((u) => u.id === upgradeId);
  if (!cfg) return null;
  if (currentLevel >= cfg.maxLevel) return null;
  return Math.round((cfg.baseCost + currentLevel * cfg.costStep) * Math.pow(cfg.costGrowth, currentLevel));
}

export function getUpgradeRefundValue(upgradeId, level) {
  const statCfg = STAT_UPGRADES.find((u) => u.id === upgradeId);
  if (statCfg) {
    const prevLevel = Math.max(0, level - 1);
    const cost = getStatUpgradeCost(upgradeId, prevLevel) || statCfg.baseCost;
    return Math.round(cost * 0.75);
  }
  const gearCfg = GEAR_UPGRADES.find((g) => g.id === upgradeId);
  if (gearCfg) {
    return Math.round(gearCfg.cost * 0.75);
  }
  return 60;
}

export const RANK_TIERS = [
  { id: 'initiate', name: 'INITIATE', minPower: 0, color: '#94a3b8', badge: 'I' },
  { id: 'kombatant', name: 'KOMBATANT', minPower: 470, color: '#39ff14', badge: 'II' },
  { id: 'warrior', name: 'WARRIOR', minPower: 540, color: '#00f0ff', badge: 'III' },
  { id: 'champion', name: 'CHAMPION', minPower: 640, color: '#a855f7', badge: 'IV' },
  { id: 'master', name: 'MASTER', minPower: 780, color: '#ffd000', badge: 'V' },
  { id: 'grandmaster', name: 'GRANDMASTER', minPower: 950, color: '#ff6d00', badge: 'VI' },
  { id: 'elder_god', name: 'ELDER GOD', minPower: 1150, color: '#ff2a85', badge: 'Ω' },
];

export function computeFighterStats(archetypeId, upgradesObj = {}) {
  const arch = ARCHETYPES[archetypeId] || ARCHETYPES.scorch_wraith;
  const up = { ...DEFAULT_UPGRADES, ...(upgradesObj || {}) };

  let hp = arch.baseStats.hp + up.vitality * 24;
  let atk = arch.baseStats.atk + up.strength * 3.5;
  let def = arch.baseStats.def + up.armor * 3;
  let spd = arch.baseStats.spd + up.agility * 2.5;
  let spc = arch.baseStats.spc + up.spirit * 3.5;

  for (const gear of GEAR_UPGRADES) {
    if (up[gear.id] > 0) {
      hp += gear.bonus.hp;
      atk += gear.bonus.atk;
      def += gear.bonus.def;
      spd += gear.bonus.spd;
      spc += gear.bonus.spc;
    }
  }

  const critChance = Math.min(0.45, 0.06 + up.agility * 0.03 + (up.elder_mantle ? 0.05 : 0) + (archetypeId === 'ryu_dragon' || archetypeId === 'cyber_blade' ? 0.04 : 0));
  const damageReduction = Math.min(0.48, 0.04 + (def - 8) * 0.012);
  const moveSpeed = Math.min(9.5, 4.3 + (spd - 10) * 0.14);
  const specialPower = 1 + (spc - 10) * 0.045 + (up.overdrive_mk2 ? 0.35 : 0);

  const totalStatLevels = up.vitality + up.strength + up.armor + up.agility + up.spirit;
  const totalGearCount = (up.neon_weapon ? 1 : 0) + (up.kombat_aura ? 1 : 0) + (up.overdrive_mk2 ? 1 : 0) + (up.elder_mantle ? 1 : 0);

  const powerLevel = Math.round(
    hp * 0.65 +
    atk * 7.5 +
    def * 6.5 +
    spd * 6.0 +
    spc * 7.0 +
    totalGearCount * 35
  );

  let rank = RANK_TIERS[0];
  for (const tier of RANK_TIERS) {
    if (powerLevel >= tier.minPower) rank = tier;
  }

  return {
    hp: Math.round(hp),
    atk: Math.round(atk * 10) / 10,
    def: Math.round(def),
    spd: Math.round(spd * 10) / 10,
    spc: Math.round(spc * 10) / 10,
    critChance,
    damageReduction,
    moveSpeed,
    specialPower,
    powerLevel,
    totalStatLevels,
    totalGearCount,
    rank,
    hasWeapon: up.neon_weapon > 0,
    hasAura: up.kombat_aura > 0,
    hasOverdrive: up.overdrive_mk2 > 0,
    hasMantle: up.elder_mantle > 0,
  };
}

export const ARENA_STAGES = [
  {
    id: 'neon_pit',
    name: 'THE NEON PIT',
    subtitle: 'Ponte Sospeso — Settore 9',
    skyTop: '#070312',
    skyBottom: '#2b0938',
    accent: '#ff2a85',
    floorColor: '#1b1030',
    gridColor: '#00f0ff',
  },
  {
    id: 'cyber_dojo',
    name: 'CYBER DOJO',
    subtitle: 'Tempio della Disciplina',
    skyTop: '#040d1a',
    skyBottom: '#0a2b3c',
    accent: '#00f0ff',
    floorColor: '#111b2b',
    gridColor: '#39ff14',
  },
  {
    id: 'nether_forge',
    name: 'NETHER FORGE',
    subtitle: 'Fucina degli Obiettivi',
    skyTop: '#160404',
    skyBottom: '#420c14',
    accent: '#ff6d00',
    floorColor: '#240f12',
    gridColor: '#ffd000',
  },
];

// Recurring Habit Schedules
export const GOAL_RECURRENCES = {
  none: { id: 'none', label: 'UNA VOLTA', short: '1×', enLabel: 'ONE-TIME' },
  daily: { id: 'daily', label: 'OGNI GIORNO', short: '🔁 1G', enLabel: 'DAILY' },
  weekdays: { id: 'weekdays', label: 'LUN–VEN', short: '🔁 L-V', enLabel: 'MON–FRI' },
  weekly: { id: 'weekly', label: 'SETTIMANALE', short: '🔁 7G', enLabel: 'WEEKLY' },
};

// Unlockable Chromatic Skins (Endgame Dojo Customization — applied on EVERY sprite, Arena & Story Card!)
export const FIGHTER_SKINS = {
  default: {
    id: 'default',
    name: 'CLAN ORIGINALE',
    enName: 'ORIGINAL CLAN',
    icon: '⚔',
    cost: 0,
    badgeColor: '#00f0ff',
    palette: null, // uses archetype's native colors
  },
  blood_moon: {
    id: 'blood_moon',
    name: 'BLOOD MOON',
    enName: 'BLOOD MOON',
    icon: '🌙',
    cost: 220,
    badgeColor: '#ff1e3c',
    palette: {
      primaryColor: '#ff1e3c',
      secondaryColor: '#991b1b',
      accentColor: '#ff6d00',
      darkColor: '#1b040b',
    },
  },
  emerald_ghost: {
    id: 'emerald_ghost',
    name: 'EMERALD GHOST',
    enName: 'EMERALD GHOST',
    icon: '💚',
    cost: 260,
    badgeColor: '#39ff14',
    palette: {
      primaryColor: '#39ff14',
      secondaryColor: '#059669',
      accentColor: '#a7f3d0',
      darkColor: '#041a0d',
    },
  },
  cyber_gold: {
    id: 'cyber_gold',
    name: 'CYBER GOLD',
    enName: 'CYBER GOLD',
    icon: '👑',
    cost: 300,
    badgeColor: '#ffd000',
    palette: {
      primaryColor: '#ffd000',
      secondaryColor: '#d97706',
      accentColor: '#fffbeb',
      darkColor: '#1c1304',
    },
  },
  shadow_neon: {
    id: 'shadow_neon',
    name: 'SHADOW NEON',
    enName: 'SHADOW NEON',
    icon: '🌑',
    cost: 340,
    badgeColor: '#c084fc',
    palette: {
      primaryColor: '#c084fc',
      secondaryColor: '#6d28d9',
      accentColor: '#00f0ff',
      darkColor: '#0b041c',
    },
  },
};

export const FIGHTER_SKIN_LIST = Object.values(FIGHTER_SKINS);
export const ARCHETYPE_SWITCH_COST = 100;
export const ARCHETYPE_FREE_SWITCH_DAYS = 7;

export function getEffectiveArchetypePalette(archetypeId, skinId = 'default') {
  const arch = ARCHETYPES[archetypeId] || ARCHETYPES.scorch_wraith;
  const skin = FIGHTER_SKINS[skinId];
  if (!skin || !skin.palette) return arch;
  return { ...arch, ...skin.palette };
}

// Equalized tournament stats for "⚖ SKILL MATCH" balanced battles (keeps unique Clan Specials & visual style!)
export function computeBalancedStats(archetypeId, upgradesObj = {}) {
  const real = computeFighterStats(archetypeId, upgradesObj);
  return {
    ...real,
    hp: 220,
    atk: 26,
    def: 20,
    spd: 20,
    spc: 24,
    critChance: 0.14,
    damageReduction: 0.16,
    moveSpeed: 5.7,
    specialPower: 1.55,
    powerLevel: 650,
    balanced: true,
  };
}

// Monthly Arcade Seasons (auto-rotating every calendar month!)
const MONTH_NAMES_IT = [
  'GENNAIO', 'FEBBRAIO', 'MARZO', 'APRILE', 'MAGGIO', 'GIUGNO',
  'LUGLIO', 'AGOSTO', 'SETTEMBRE', 'OTTOBRE', 'NOVEMBRE', 'DICEMBRE',
];
const MONTH_NAMES_EN = [
  'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
  'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
];

export function getCurrentSeasonInfo(now = new Date()) {
  const year = now.getUTCFullYear();
  const monthIdx = now.getUTCMonth(); // 0-11
  // Season 1 launched in Dec 2026 (base offset so Season number grows monthly cleanly)
  const seasonNumber = Math.max(1, (year - 2026) * 12 + (monthIdx - 11) + 1);
  const nextMonthStart = new Date(Date.UTC(year, monthIdx + 1, 1, 0, 0, 0));
  const daysLeft = Math.max(1, Math.ceil((nextMonthStart.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)));
  return {
    number: seasonNumber,
    monthIt: MONTH_NAMES_IT[monthIdx],
    monthEn: MONTH_NAMES_EN[monthIdx],
    daysLeft,
  };
}

// Deterministic Collection Badges shown on Fighter Profile & Dojo!
export function computeUserBadges(user) {
  if (!user) return [];
  const badges = [];
  const goals = Number(user.goalsCompleted || 0);
  const bestStreak = Number(user.bestStreak || user.streak || 0);
  const pvpWins = Number(user.pvpWins || 0);
  const power = Number(user.stats?.powerLevel || 0);
  const shields = Number(user.streakShields || 0);
  const skins = Array.isArray(user.unlockedSkins) ? user.unlockedSkins.length : 1;

  if (goals >= 1) badges.push({ id: 'first_blood', icon: '🎯', labelIt: 'PRIMA MISSIONE', labelEn: 'FIRST GOAL', color: '#39ff14' });
  if (goals >= 10) badges.push({ id: 'veteran', icon: '💪', labelIt: 'VETERANO 10+', labelEn: 'VETERAN 10+', color: '#00f0ff' });
  if (bestStreak >= 7) badges.push({ id: 'streak7', icon: '🔥', labelIt: 'STREAK 7GG', labelEn: '7D STREAK', color: '#ff6d00' });
  if (pvpWins >= 1) badges.push({ id: 'gladiator', icon: '⚔', labelIt: 'VINCITORE PVP', labelEn: 'PVP WINNER', color: '#ff2a85' });
  if (power >= 780) badges.push({ id: 'master', icon: '👑', labelIt: 'MASTER RANK', labelEn: 'MASTER RANK', color: '#ffd000' });
  if (skins >= 2) badges.push({ id: 'stylist', icon: '🎨', labelIt: 'SKIN HUNTER', labelEn: 'SKIN HUNTER', color: '#c084fc' });
  if (shields > 0) badges.push({ id: 'shielded', icon: '🛡', labelIt: `SCUDO ×${shields}`, labelEn: `SHIELD ×${shields}`, color: '#38bdf8' });
  return badges;
}
