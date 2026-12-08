import { ARCHETYPES, computeBalancedStats, computeFighterStats } from './constants.js';

// ============================================================================
// KOMBAT GOALS — TRUE MORTAL KOMBAT ARCADE 3.0 COMBAT ENGINE
// - 1360px panoramic stage + dynamic camera + MK round pacing
// - Authentic MK Moveset:
//     * 3-Hit Jab -> Cross -> Uppercut chain + INSTANT Down+Punch MK UPPERCUT!
//     * 2-Hit Kick -> MK ROUNDHOUSE SPIN KICK (launches across stage!)
//     * Down+Kick LOW LEG SWEEP (guard-break + ground knockdown!)
//     * Flying Air Kick + Juggle Physics (floatier air hitstun with gravity scaling!)
//     * Smart GRAB / BREAKER (Close = Unblockable MK Shoulder Throw/Slam;
//       While hit/frozen with >=35% meter = 💥 KOMBAT BREAKER shockwave!)
//     * 2 ICONIC SPECIALS PER CLAN:
//         1. Neutral Special (Spear w/ real "GET OVER HERE!" reel-in stun,
//            Cryo Freeze w/ Ice Shatter bonus, Thunder Strike, Dragon Wave, Fan Lift juggle)
//         2. Down + Special (Scorpion Hellport behind enemy, Sub-Zero Ice Slide low,
//            Raiden Electric Torpedo fly, Liu Kang 4-Hit Bicycle Kick, Kitana Phase Slash!)
//     * First Hit bonus + "TOASTY!" easter egg + Unique Clan Fatalities!
// ============================================================================

export const ARENA_W = 900;
export const ARENA_H = 420;
export const WORLD_W = 1360;
export const GROUND_Y = 354;
export const LEFT_BOUND = 64;
export const RIGHT_BOUND = WORLD_W - 64;
export const MAX_FIGHTER_SPAN = ARENA_W - 140; // keeps both fighters framed inside camera
export const FPS = 60;

const START_P1_X = Math.round(WORLD_W / 2 - 195); // 485
const START_P2_X = Math.round(WORLD_W / 2 + 195); // 875
const INITIAL_CAMERA_X = Math.round((WORLD_W - ARENA_W) / 2); // 230

export function createFighterState(side, profile, opts = {}) {
  const archetype = ARCHETYPES[profile.archetype] ? profile.archetype : 'scorch_wraith';
  const stats = opts.balanced
    ? computeBalancedStats(archetype, profile.upgrades || {})
    : profile.stats || computeFighterStats(archetype, profile.upgrades || {});
  // Authentic Mortal Kombat arcade round pacing (~1.95x base HP in combat)
  const maxHp = Math.max(205, Math.round(stats.hp * 1.95));

  return {
    side,
    id: profile.id || null,
    name: String(profile.displayName || profile.username || `PLAYER ${side}`).toUpperCase(),
    archetype,
    skin: profile.activeSkin || profile.skin || 'default',
    upgrades: profile.upgrades || {},
    stats,
    x: side === 1 ? START_P1_X : START_P2_X,
    y: GROUND_Y,
    vx: 0,
    vy: 0,
    facing: side === 1 ? 1 : -1,
    onGround: true,
    hp: maxHp,
    maxHp,
    superMeter: 40,
    state: 'idle',
    stateTimer: 0,
    attackHitApplied: false,
    multiHitCount: 0,
    comboCount: 0,
    comboTimer: 0,
    juggleCount: 0,
    punchStep: 0,
    punchChainTimer: 0,
    kickStep: 0,
    kickChainTimer: 0,
    dashCooldown: 0,
    invulnTimer: 0,
    freezeTimer: 0,
    burnTimer: 0,
    burnTick: 0,
    roundsWon: 0,
    animTick: 0,
    flashTimer: 0,
  };
}

export function createMatchState(p1Profile, p2Profile, stage = 'neon_pit', opts = {}) {
  const balanced = Boolean(opts.balanced);
  return {
    stage,
    balanced,
    round: 1,
    maxRoundsToWin: 2,
    phase: 'intro', // intro | fighting | finish_him | fatality_fx | round_over | match_over
    phaseTimer: 95,
    roundTimer: 99 * FPS,
    cameraX: INITIAL_CAMERA_X,
    bannerText: 'ROUND 1',
    subBannerText: balanced ? '⚖ SKILL MATCH!' : 'GET READY!',
    hitstop: 0,
    firstHitAwarded: false,
    fatalityExecuted: false,
    fatalityVictimSide: null,
    winnerSide: null,
    tick: 0,
    fighters: [
      createFighterState(1, p1Profile, { balanced }),
      createFighterState(2, p2Profile, { balanced }),
    ],
    projectiles: [],
    pendingEvents: [{ type: 'round_start', round: 1 }],
  };
}

export function resetRound(match) {
  const [f1, f2] = match.fighters;
  const resetF = (f, side) => {
    f.x = side === 1 ? START_P1_X : START_P2_X;
    f.y = GROUND_Y;
    f.vx = 0;
    f.vy = 0;
    f.facing = side === 1 ? 1 : -1;
    f.onGround = true;
    f.hp = f.maxHp;
    f.superMeter = Math.min(100, Math.max(40, f.superMeter + 22));
    f.state = 'idle';
    f.stateTimer = 0;
    f.attackHitApplied = false;
    f.multiHitCount = 0;
    f.comboCount = 0;
    f.comboTimer = 0;
    f.juggleCount = 0;
    f.punchStep = 0;
    f.punchChainTimer = 0;
    f.kickStep = 0;
    f.kickChainTimer = 0;
    f.dashCooldown = 0;
    f.invulnTimer = 0;
    f.freezeTimer = 0;
    f.burnTimer = 0;
    f.burnTick = 0;
    f.flashTimer = 0;
  };
  resetF(f1, 1);
  resetF(f2, 2);
  match.projectiles = [];
  match.cameraX = INITIAL_CAMERA_X;
  match.phase = 'intro';
  match.phaseTimer = 95;
  match.roundTimer = 99 * FPS;
  match.firstHitAwarded = false;
  match.bannerText = match.round >= 3 ? 'FINAL ROUND' : `ROUND ${match.round}`;
  match.subBannerText = 'GET READY!';
  match.pendingEvents.push({ type: 'round_start', round: match.round });
}

function updateCamera(match) {
  const [f1, f2] = match.fighters;
  const midX = (f1.x + f2.x) / 2;
  const target = Math.max(0, Math.min(WORLD_W - ARENA_W, midX - ARENA_W / 2));
  if (typeof match.cameraX !== 'number' || Number.isNaN(match.cameraX)) {
    match.cameraX = target;
  } else {
    match.cameraX += (target - match.cameraX) * 0.16;
  }
}

function applyDamage(match, attacker, defender, rawDamage, opts = {}) {
  const {
    isSpecial = false,
    heavy = false,
    color = '#ff2a85',
    unblockable = false,
    knockback = 7,
    launchVy = 0,
    knockdown = false,
    callout = null,
    hitstun = null,
    effect = null,
    toasty = false,
  } = opts;

  if (defender.invulnTimer > 0 && !unblockable) return false;

  const isBlocking =
    !unblockable &&
    defender.state === 'block' &&
    defender.freezeTimer <= 0 &&
    defender.state !== 'reeling';

  const wasFrozen = defender.freezeTimer > 0;
  let iceShatter = false;
  if (wasFrozen && effect !== 'freeze') {
    defender.freezeTimer = 0;
    iceShatter = true;
  }

  // Combo scaling prevents 100%-0% unfair touch-of-death while still rewarding stylish combos!
  const comboScale = Math.max(0.55, 1 - attacker.comboCount * 0.08);
  const critRoll = Math.random() < attacker.stats.critChance;
  let dmg = rawDamage * comboScale * (critRoll && !isBlocking ? 1.38 : 1.0) * (iceShatter ? 1.25 : 1.0);

  // Defense mitigation
  dmg *= 1 - defender.stats.damageReduction * 0.85;
  if (isBlocking) {
    dmg *= isSpecial ? 0.16 : 0.2;
  }

  dmg = Math.max(2, Math.round(dmg));
  defender.hp = Math.max(0, defender.hp - dmg);
  defender.flashTimer = heavy ? 10 : 7;

  // Super meter gains
  const spiritGainMult = 1 + (attacker.stats.spc - 10) * 0.03;
  attacker.superMeter = Math.min(100, attacker.superMeter + (isBlocking ? 4.5 : 10) * spiritGainMult);
  defender.superMeter = Math.min(100, defender.superMeter + (isBlocking ? 7.5 : 13.5));

  // First Hit of Round bonus (classic Mortal Kombat!)
  let firstHit = false;
  if (!isBlocking && !match.firstHitAwarded && match.phase === 'fighting') {
    match.firstHitAwarded = true;
    firstHit = true;
    attacker.superMeter = Math.min(100, attacker.superMeter + 15);
    match.pendingEvents.push({
      type: 'status',
      status: 'FIRST HIT! +15⚡',
      x: attacker.x,
      y: attacker.y - 106,
      color: '#ffd000',
    });
  }

  if (!isBlocking) {
    if (effect === 'reel') {
      // SCORPION "GET OVER HERE!" — reels enemy straight in front of attacker STUNNED!
      defender.state = 'reeling';
      defender.stateTimer = 46;
      defender.vx = 0;
      defender.vy = 0;
      defender.onGround = true;
      defender.y = GROUND_Y;
      defender.burnTimer = attacker.stats.hasOverdrive ? 150 : 95;
      defender.burnTick = 32;
      defender.juggleCount = 0;
      match.hitstop = 6;
    } else if (knockdown) {
      defender.state = 'knockdown';
      defender.stateTimer = 34;
      defender.vx = attacker.facing * knockback;
      if (launchVy < 0) {
        defender.vy = launchVy;
        defender.onGround = false;
      } else if (defender.onGround) {
        defender.vy = -5.2;
        defender.onGround = false;
      }
      defender.juggleCount = 0;
      match.hitstop = heavy ? 7 : 5;
    } else {
      defender.state = 'hit';
      const airborne = !defender.onGround || launchVy < 0;
      if (airborne) {
        defender.juggleCount += 1;
      } else {
        defender.juggleCount = 0;
      }
      // After 3 air-juggle hits, cleanly knock down so infinite air juggles are impossible
      if (defender.juggleCount >= 4) {
        defender.state = 'knockdown';
        defender.stateTimer = 32;
        defender.vx = attacker.facing * Math.max(9.5, knockback);
        defender.vy = -3.8;
        defender.juggleCount = 0;
      } else {
        defender.stateTimer = hitstun || (heavy ? 22 : 14);
        defender.vx = attacker.facing * knockback;
        if (launchVy < 0) {
          defender.vy = launchVy;
          defender.onGround = false;
        } else if (!defender.onGround) {
          // Keep opponent popped up nicely during mid-air MK juggle!
          defender.vy = Math.min(defender.vy, -6.2);
        } else if (heavy && defender.onGround) {
          defender.vy = -5.8;
          defender.onGround = false;
        }
      }
      match.hitstop = heavy || critRoll || iceShatter ? 6 : 3;
    }

    attacker.comboCount += 1;
    attacker.comboTimer = 108;
  } else {
    defender.vx = attacker.facing * (knockback * 0.42);
    match.hitstop = 2;
  }

  const finalCallout = !isBlocking
    ? iceShatter
      ? 'ICE SHATTER!'
      : callout
    : null;

  match.pendingEvents.push({
    type: 'hit',
    x: defender.x,
    y: defender.y - 62,
    damage: dmg,
    crit: (critRoll || iceShatter) && !isBlocking,
    blocked: isBlocking,
    heavy: heavy || isSpecial || iceShatter,
    shatter: iceShatter,
    color: iceShatter ? '#00f0ff' : color,
    combo: !isBlocking ? attacker.comboCount : 0,
    attackerSide: attacker.side,
    callout: finalCallout,
    firstHit,
  });

  // Iconic MK "TOASTY!" easter egg on massive Uppercuts or 4+ Hit Combos!
  if (!isBlocking && (toasty || attacker.comboCount === 4 || attacker.comboCount === 6)) {
    match.pendingEvents.push({
      type: 'toasty',
      combo: attacker.comboCount,
      side: attacker.side,
    });
  }

  // Special status effects when not blocked
  if (!isBlocking && effect === 'freeze') {
    defender.freezeTimer = attacker.stats.hasOverdrive ? 105 : 78;
    defender.vx = 0;
    match.pendingEvents.push({
      type: 'status',
      status: 'FROZEN!',
      x: defender.x,
      y: defender.y - 98,
      color: '#00f0ff',
    });
  }
  if (!isBlocking && effect === 'reel') {
    match.pendingEvents.push({
      type: 'status',
      status: 'GET OVER HERE!',
      x: defender.x,
      y: defender.y - 102,
      color: '#ffbe0b',
    });
  }

  // Check KO / Finish Him
  if (defender.hp <= 0) {
    handleFighterDefeated(match, attacker, defender);
  }
  return true;
}

function handleFighterDefeated(match, winner, loser) {
  const isMatchPoint = winner.roundsWon + 1 >= match.maxRoundsToWin;
  if (isMatchPoint && match.phase === 'fighting') {
    // Enter Mortal Kombat FINISH HIM phase!
    loser.hp = 1;
    loser.state = 'dizzy';
    loser.stateTimer = 260;
    loser.freezeTimer = 0;
    loser.burnTimer = 0;
    loser.vx = 0;
    loser.vy = 0;
    loser.y = GROUND_Y;
    loser.onGround = true;
    match.phase = 'finish_him';
    match.phaseTimer = 240;
    match.fatalityVictimSide = loser.side;
    match.bannerText = 'FINISH HIM!';
    match.subBannerText = 'PREMI SPECIALE PER FATALITY!';
    match.pendingEvents.push({ type: 'finish_him', winnerSide: winner.side, loserSide: loser.side });
  } else {
    finishRoundNow(match, winner, loser, false);
  }
}

function finishRoundNow(match, winner, loser, wasFatality) {
  loser.hp = 0;
  loser.state = 'ko';
  loser.stateTimer = 999;
  loser.vx = winner.facing * 10.5;
  loser.vy = -8.2;
  loser.onGround = false;
  winner.roundsWon += 1;
  winner.state = 'victory';
  winner.stateTimer = 200;
  match.projectiles = [];

  if (wasFatality) {
    match.fatalityExecuted = true;
    match.phase = 'fatality_fx';
    match.phaseTimer = 145;
    const arch = ARCHETYPES[winner.archetype] || ARCHETYPES.scorch_wraith;
    match.bannerText = 'FATALITY!';
    match.subBannerText = `${winner.name}: ${arch.fatalityName}`;
    match.pendingEvents.push({
      type: 'fatality',
      archetype: winner.archetype,
      winnerSide: winner.side,
      x: loser.x,
      y: loser.y - 54,
      color: arch.primaryColor,
    });
  } else if (winner.roundsWon >= match.maxRoundsToWin) {
    match.phase = 'match_over';
    match.phaseTimer = 0;
    match.winnerSide = winner.side;
    match.bannerText = `${winner.name} WINS!`;
    match.subBannerText = winner.hp === winner.maxHp ? 'FLAWLESS VICTORY!' : 'K.O. VICTORY!';
    match.pendingEvents.push({
      type: 'match_end',
      winnerSide: winner.side,
      fatality: false,
      flawless: winner.hp === winner.maxHp,
    });
  } else {
    match.phase = 'round_over';
    match.phaseTimer = 105;
    match.bannerText = `${winner.name} WINS`;
    match.subBannerText = winner.hp === winner.maxHp ? 'FLAWLESS VICTORY!' : `ROUND ${match.round} COMPLETE`;
    match.pendingEvents.push({
      type: 'ko',
      winnerSide: winner.side,
      flawless: winner.hp === winner.maxHp,
    });
  }
}

// Execute Iconic 2nd Clan Signature Move (Down + Special!) — Authentic Mortal Kombat!
function spawnSignatureSpecial2(match, fighter, opponent) {
  const arch = ARCHETYPES[fighter.archetype] || ARCHETYPES.scorch_wraith;
  const cost = 35;
  if (fighter.superMeter < cost) return false;

  const isOverdrive = fighter.superMeter >= 95 || fighter.stats.hasOverdrive;
  fighter.superMeter = Math.max(0, fighter.superMeter - cost);
  fighter.attackHitApplied = false;
  fighter.multiHitCount = 0;

  if (fighter.archetype === 'scorch_wraith') {
    // SCORPION HELLPORT PUNCH — vanishes in flames and teleports BEHIND the opponent!
    const behindX = Math.max(
      LEFT_BOUND + 12,
      Math.min(RIGHT_BOUND - 12, opponent.x - opponent.facing * 72)
    );
    match.pendingEvents.push({
      type: 'special',
      subtype: 'hellport',
      side: fighter.side,
      x: fighter.x,
      y: fighter.y - 58,
      color: '#ff6d00',
      name: 'HELLPORT!',
      overdrive: isOverdrive,
    });
    fighter.x = behindX;
    fighter.y = Math.min(GROUND_Y, opponent.y);
    fighter.facing = opponent.x >= fighter.x ? 1 : -1;
    fighter.state = 'uppercut';
    fighter.stateTimer = 22;
    fighter.invulnTimer = 10;
    fighter.vx = fighter.facing * 6.5;
    return true;
  }

  if (fighter.archetype === 'zero_frost') {
    // SUB-ZERO CRYO ICE SLIDE — blazing low frost slide that breaks standing guard!
    fighter.state = 'ice_slide';
    fighter.stateTimer = 24;
    fighter.vx = fighter.facing * (isOverdrive ? 15.2 : 13.4);
    match.pendingEvents.push({
      type: 'special',
      subtype: 'ice_slide',
      side: fighter.side,
      x: fighter.x,
      y: fighter.y - 24,
      color: '#00f0ff',
      name: 'CRYO SLIDE!',
      overdrive: isOverdrive,
    });
    return true;
  }

  if (fighter.archetype === 'raid_volt') {
    // RAIDEN ELECTRIC TORPEDO FLY — rockets across screen tackling enemy to the corner!
    fighter.state = 'torpedo';
    fighter.stateTimer = 26;
    fighter.vx = fighter.facing * (isOverdrive ? 15.8 : 14.0);
    fighter.vy = -1.2;
    fighter.onGround = false;
    fighter.invulnTimer = 8;
    match.pendingEvents.push({
      type: 'special',
      subtype: 'torpedo',
      side: fighter.side,
      x: fighter.x,
      y: fighter.y - 58,
      color: '#00f0ff',
      name: 'ELECTRIC FLY!',
      overdrive: isOverdrive,
    });
    return true;
  }

  if (fighter.archetype === 'ryu_dragon') {
    // LIU KANG 4-HIT BICYCLE KICK — iconic rapid flying flaming kick barrage!
    fighter.state = 'bicycle';
    fighter.stateTimer = 30;
    fighter.vx = fighter.facing * (isOverdrive ? 10.6 : 9.2);
    fighter.vy = -2.2;
    fighter.onGround = false;
    match.pendingEvents.push({
      type: 'special',
      subtype: 'bicycle',
      side: fighter.side,
      x: fighter.x,
      y: fighter.y - 54,
      color: '#ff1e42',
      name: 'BICYCLE KICK!',
      overdrive: isOverdrive,
    });
    return true;
  }

  // CYBER-BLADE (Kitana / Cyrax): CYBER PHASE SLASH — tele-dash slice through enemy!
  fighter.state = 'phase_slash';
  fighter.stateTimer = 22;
  fighter.vx = fighter.facing * (isOverdrive ? 15.5 : 13.8);
  fighter.invulnTimer = 11;
  match.pendingEvents.push({
    type: 'special',
    subtype: 'phase_slash',
    side: fighter.side,
    x: fighter.x,
    y: fighter.y - 56,
    color: arch.primaryColor,
    name: 'PHASE SLASH!',
    overdrive: isOverdrive,
  });
  return true;
}

function spawnSpecial(match, fighter, opponent, wantsSecond = false) {
  if (wantsSecond) {
    return spawnSignatureSpecial2(match, fighter, opponent);
  }
  const arch = ARCHETYPES[fighter.archetype] || ARCHETYPES.scorch_wraith;
  const cost = 35;
  if (fighter.superMeter < cost) return false;

  const isOverdrive = fighter.superMeter >= 95 || fighter.stats.hasOverdrive;
  fighter.superMeter = Math.max(0, fighter.superMeter - cost);
  fighter.state = 'special';
  fighter.stateTimer = 22;
  fighter.vx = 0;

  const baseDmg = (13.5 + fighter.stats.atk * 0.68) * fighter.stats.specialPower * (isOverdrive ? 1.24 : 1.0);
  const stype = arch.specialType;

  match.pendingEvents.push({
    type: 'special',
    subtype: stype,
    side: fighter.side,
    x: fighter.x,
    y: fighter.y - 58,
    color: arch.primaryColor,
    name: arch.specialName,
    overdrive: isOverdrive,
  });

  if (stype === 'thunder_bolt') {
    match.projectiles.push({
      id: `${match.tick}_${fighter.side}_bolt`,
      ownerSide: fighter.side,
      subtype: 'thunder_bolt',
      x: opponent.x,
      y: GROUND_Y,
      vx: 0,
      radius: isOverdrive ? 50 : 38,
      damage: baseDmg * 1.08,
      color: arch.primaryColor,
      accent: arch.secondaryColor,
      delay: 13,
      life: 32,
      hit: false,
      overdrive: isOverdrive,
    });
    if (isOverdrive) {
      match.projectiles.push({
        id: `${match.tick}_${fighter.side}_bolt2`,
        ownerSide: fighter.side,
        subtype: 'thunder_bolt',
        x: Math.max(LEFT_BOUND + 30, Math.min(RIGHT_BOUND - 30, opponent.x + fighter.facing * 75)),
        y: GROUND_Y,
        vx: 0,
        radius: 38,
        damage: baseDmg * 0.65,
        color: '#00f0ff',
        accent: '#ffffff',
        delay: 23,
        life: 40,
        hit: false,
        overdrive: true,
      });
    }
  } else if (stype === 'neon_fans') {
    const count = isOverdrive ? 2 : 1;
    for (let i = 0; i < count; i++) {
      match.projectiles.push({
        id: `${match.tick}_${fighter.side}_fan_${i}`,
        ownerSide: fighter.side,
        subtype: 'neon_fans',
        x: fighter.x + fighter.facing * (34 + i * 24),
        y: fighter.y - (58 + i * 16),
        vx: fighter.facing * (11.2 + i * 1.2),
        radius: 23,
        damage: baseDmg * (count === 2 ? 0.66 : 1.0),
        color: arch.primaryColor,
        accent: arch.accentColor,
        delay: 0,
        life: 74,
        hit: false,
        overdrive: isOverdrive,
      });
    }
  } else {
    const speedMap = {
      fire_spear: 13.4,
      ice_freeze: 9.8,
      dragon_wave: 12.2,
    };
    match.projectiles.push({
      id: `${match.tick}_${fighter.side}_${stype}`,
      ownerSide: fighter.side,
      subtype: stype,
      originX: fighter.x,
      x: fighter.x + fighter.facing * 36,
      y: fighter.y - 58,
      vx: fighter.facing * (speedMap[stype] || 10.5),
      radius: isOverdrive ? 26 : 21,
      damage: baseDmg,
      color: arch.primaryColor,
      accent: arch.secondaryColor,
      delay: 0,
      life: 78,
      hit: false,
      overdrive: isOverdrive,
    });
  }

  return true;
}

export function stepMatch(match, input1 = {}, input2 = {}) {
  match.pendingEvents = [];
  match.tick += 1;

  if (match.phase === 'match_over') {
    updateCamera(match);
    return match.pendingEvents;
  }

  if (match.hitstop > 0) {
    match.hitstop -= 1;
    return match.pendingEvents;
  }

  const [f1, f2] = match.fighters;
  const inputs = [input1 || {}, input2 || {}];

  // Phase management
  if (match.phase === 'intro') {
    if (match.tick === 1 && match.round === 1) {
      match.pendingEvents.push({ type: 'round_start', round: 1 });
    }
    match.phaseTimer -= 1;
    if (match.phaseTimer === 30) {
      match.bannerText = 'FIGHT!';
      match.subBannerText = '';
      match.pendingEvents.push({ type: 'fight' });
    }
    if (match.phaseTimer <= 0) {
      match.phase = 'fighting';
      match.bannerText = '';
      match.subBannerText = '';
    }
    f1.animTick += 1;
    f2.animTick += 1;
    updateCamera(match);
    return match.pendingEvents;
  }

  if (match.phase === 'fatality_fx') {
    match.phaseTimer -= 1;
    f1.animTick += 1;
    f2.animTick += 1;
    if (match.phaseTimer <= 0) {
      const winner = f1.roundsWon >= match.maxRoundsToWin ? f1 : f2;
      match.phase = 'match_over';
      match.winnerSide = winner.side;
      match.bannerText = `${winner.name} WINS!`;
      match.subBannerText = 'FATALITY! FLAWLESS DOMINANCE!';
      match.pendingEvents.push({
        type: 'match_end',
        winnerSide: winner.side,
        fatality: true,
        flawless: winner.hp === winner.maxHp,
      });
    }
    updateCamera(match);
    return match.pendingEvents;
  }

  if (match.phase === 'round_over') {
    match.phaseTimer -= 1;
    for (const f of match.fighters) {
      f.animTick += 1;
      if (!f.onGround) {
        f.vy += 0.65;
        f.y += f.vy;
        f.x = Math.max(LEFT_BOUND, Math.min(RIGHT_BOUND, f.x + f.vx));
        if (f.y >= GROUND_Y) {
          f.y = GROUND_Y;
          f.vy = 0;
          f.vx = 0;
          f.onGround = true;
        }
      }
    }
    updateCamera(match);
    if (match.phaseTimer <= 0) {
      match.round += 1;
      resetRound(match);
    }
    return match.pendingEvents;
  }

  // Fighting OR Finish Him phase!
  if (match.phase === 'fighting') {
    match.roundTimer = Math.max(0, match.roundTimer - 1);
    if (match.roundTimer === 0) {
      const p1Pct = f1.hp / f1.maxHp;
      const p2Pct = f2.hp / f2.maxHp;
      const winner = p1Pct >= p2Pct ? f1 : f2;
      const loser = winner === f1 ? f2 : f1;
      finishRoundNow(match, winner, loser, false);
      return match.pendingEvents;
    }
  } else if (match.phase === 'finish_him') {
    match.phaseTimer -= 1;
    if (match.phaseTimer <= 0) {
      const loser = match.fatalityVictimSide === 1 ? f1 : f2;
      const winner = loser === f1 ? f2 : f1;
      finishRoundNow(match, winner, loser, false);
      return match.pendingEvents;
    }
  }

  // Fighter step & controls
  for (let i = 0; i < 2; i++) {
    const f = match.fighters[i];
    const opp = match.fighters[1 - i];
    const inp = inputs[i];
    f.animTick += 1;
    if (f.flashTimer > 0) f.flashTimer -= 1;
    if (f.dashCooldown > 0) f.dashCooldown -= 1;
    if (f.invulnTimer > 0) f.invulnTimer -= 1;
    if (f.punchChainTimer > 0) {
      f.punchChainTimer -= 1;
      if (f.punchChainTimer === 0) f.punchStep = 0;
    }
    if (f.kickChainTimer > 0) {
      f.kickChainTimer -= 1;
      if (f.kickChainTimer === 0) f.kickStep = 0;
    }
    if (f.comboTimer > 0) {
      f.comboTimer -= 1;
      if (f.comboTimer === 0) f.comboCount = 0;
    }

    // Burn DoT
    if (f.burnTimer > 0 && match.phase === 'fighting') {
      f.burnTimer -= 1;
      f.burnTick -= 1;
      if (f.burnTick <= 0) {
        f.burnTick = 32;
        const burnDmg = Math.max(2, Math.round(opp.stats.atk * 0.2));
        f.hp = Math.max(1, f.hp - burnDmg);
        match.pendingEvents.push({
          type: 'hit',
          x: f.x,
          y: f.y - 70,
          damage: burnDmg,
          crit: false,
          blocked: false,
          heavy: false,
          color: '#ff6d00',
          combo: 0,
          attackerSide: opp.side,
        });
      }
    }

    // Passive super meter regen from spirit stat
    if (match.phase === 'fighting') {
      f.superMeter = Math.min(100, f.superMeter + 0.038 + f.stats.spc * 0.0024);
    }

    // =========================================================================
    // 💥 MK KOMBAT BREAKER! Press Grab (or Punch+Kick) while hit/frozen with >=35% Meter!
    // =========================================================================
    const wantsBreaker = Boolean(inp.grab || (inp.punch && inp.kick));
    if (
      match.phase === 'fighting' &&
      wantsBreaker &&
      f.superMeter >= 35 &&
      (f.state === 'hit' || f.state === 'reeling' || f.freezeTimer > 0)
    ) {
      f.superMeter = Math.max(0, f.superMeter - 35);
      f.freezeTimer = 0;
      f.state = 'breaker';
      f.stateTimer = 18;
      f.invulnTimer = 22;
      f.juggleCount = 0;
      f.vx = 0;
      f.vy = Math.min(0, f.vy);

      const pushDir = opp.x >= f.x ? 1 : -1;
      opp.state = 'hit';
      opp.stateTimer = 22;
      opp.vx = pushDir * 14.5;
      opp.vy = -6.2;
      opp.onGround = false;
      opp.comboCount = 0;
      match.hitstop = 8;

      match.pendingEvents.push({
        type: 'breaker',
        side: f.side,
        x: f.x,
        y: f.y - 60,
        color: '#ffd000',
      });
      continue;
    }

    // Dizzy skips controls
    if (f.state === 'dizzy') {
      f.vx *= 0.8;
      continue;
    }

    // SCORPION SPEAR REEL-IN ("GET OVER HERE!"): smoothly pulls victim right in front of attacker!
    if (f.state === 'reeling') {
      const targetX = Math.max(
        LEFT_BOUND + 12,
        Math.min(RIGHT_BOUND - 12, opp.x + opp.facing * 72)
      );
      f.x += (targetX - f.x) * 0.24;
      f.vx = 0;
      f.stateTimer -= 1;
      if (f.stateTimer <= 0) {
        f.state = 'idle';
      }
      continue;
    }

    // Frozen skips controls
    if (f.freezeTimer > 0) {
      f.freezeTimer -= 1;
      f.vx *= 0.8;
      continue;
    }

    // Knockdown recovery -> brief wakeup i-frames!
    if (f.state === 'knockdown') {
      f.vx *= 0.84;
      f.stateTimer -= 1;
      if (f.stateTimer <= 0 && f.onGround) {
        f.state = 'idle';
        f.invulnTimer = 14;
      }
      continue;
    }

    if (f.stateTimer > 0) {
      f.stateTimer -= 1;
      if (f.stateTimer === 0 && !['ko', 'victory', 'dizzy'].includes(f.state)) {
        f.state = f.onGround ? 'idle' : 'jump';
        f.attackHitApplied = false;
        f.multiHitCount = 0;
      }
    }

    const canAct = f.state === 'idle' || f.state === 'walk' || f.state === 'jump' || f.state === 'block';
    const canPunchCancel = f.state === 'punch' && f.stateTimer <= 6 && f.punchStep < 2 && inp.punch;
    const canKickCancel = f.state === 'kick' && f.stateTimer <= 6 && f.kickStep < 1 && inp.kick;

    if (canAct) {
      f.facing = opp.x >= f.x ? 1 : -1;
    }

    if (
      (canAct || canPunchCancel || canKickCancel) &&
      (match.phase === 'fighting' || (match.phase === 'finish_him' && f.side !== match.fatalityVictimSide))
    ) {
      const wantsDown = Boolean(inp.down || inp.block);

      // 1. Special move (or Fatality during FINISH HIM! Down+Special = 2nd Clan Signature Move!)
      if (inp.special && f.onGround && canAct) {
        if (match.phase === 'finish_him') {
          finishRoundNow(match, f, opp, true);
          return match.pendingEvents;
        }
        if (spawnSpecial(match, f, opp, wantsDown)) {
          continue;
        }
      }

      // 2. MK SHOULDER THROW / BODY SLAM (Grab button OR Punch+Kick close-range!)
      const wantsThrow = Boolean(inp.grab || (inp.punch && inp.kick));
      if (wantsThrow && f.onGround && canAct && match.phase === 'fighting') {
        const absDist = Math.abs(opp.x - f.x);
        if (absDist <= 104 && opp.onGround && opp.state !== 'knockdown' && opp.invulnTimer <= 0) {
          f.state = 'throw';
          f.stateTimer = 24;
          f.vx = 0;
          // Flip opponent overhead and SLAM onto the floor behind/opposite side!
          const slamX = Math.max(
            LEFT_BOUND + 24,
            Math.min(RIGHT_BOUND - 24, f.x + f.facing * 95)
          );
          opp.x = slamX;
          opp.facing = -f.facing;
          match.pendingEvents.push({
            type: 'throw',
            side: f.side,
            x: slamX,
            y: GROUND_Y - 12,
          });
          applyDamage(match, f, opp, f.stats.atk * 1.12, {
            heavy: true,
            unblockable: true,
            knockdown: true,
            knockback: 8.5,
            launchVy: -7.5,
            callout: 'BODY SLAM!',
            color: '#ffd000',
          });
          if (match.phase !== 'fighting') return match.pendingEvents;
          continue;
        }
      }

      // 3. Quick Dash / Backdash (double-flick or Shift)
      const dashDir = inp.dash === -1 || inp.dash === 1 ? inp.dash : 0;
      if (dashDir !== 0 && f.onGround && f.dashCooldown <= 0 && canAct) {
        f.state = 'dash';
        f.stateTimer = 11;
        f.dashCooldown = 24;
        f.invulnTimer = 8; // dodge i-frames through projectiles!
        f.vx = dashDir * Math.max(12.6, f.stats.moveSpeed * 2.5);
        match.pendingEvents.push({
          type: 'dash',
          side: f.side,
          x: f.x,
          y: f.y,
          facing: f.facing,
          archetype: f.archetype,
        });
        continue;
      }

      // 4. Airborne Flying Dragon Jump Kick!
      if (!f.onGround && (inp.kick || inp.punch) && f.state === 'jump') {
        f.state = 'air_kick';
        f.stateTimer = 19;
        f.attackHitApplied = false;
        f.vx = f.facing * Math.max(5.5, f.stats.moveSpeed * 1.2);
        continue;
      }

      // 5. CLASSIC MK INSTANT CROUCH UPPERCUT (Down + Punch!)
      if (inp.punch && wantsDown && f.onGround && canAct) {
        if (match.phase === 'finish_him' && Math.abs(f.x - opp.x) < 125) {
          finishRoundNow(match, f, opp, false);
          return match.pendingEvents;
        }
        f.state = 'uppercut';
        f.stateTimer = 24;
        f.attackHitApplied = false;
        f.punchStep = 0;
        f.punchChainTimer = 0;
        f.vx = f.facing * 3.8;
        match.pendingEvents.push({ type: 'uppercut', side: f.side, x: f.x, y: f.y - 60 });
        continue;
      }

      // 6. Grounded Low Leg Sweep (Down + Kick — Guard Breaker + Knockdown!)
      if (inp.kick && wantsDown && f.onGround && canAct) {
        if (match.phase === 'finish_him' && Math.abs(f.x - opp.x) < 135) {
          finishRoundNow(match, f, opp, false);
          return match.pendingEvents;
        }
        f.state = 'sweep';
        f.stateTimer = 23;
        f.attackHitApplied = false;
        f.kickStep = 0;
        f.kickChainTimer = 0;
        f.vx = f.facing * 4.6;
        match.pendingEvents.push({ type: 'sweep', side: f.side, x: f.x, y: f.y });
        continue;
      }

      // 7. 2-Hit Kick -> MK ROUNDHOUSE SPIN KICK!
      if (inp.kick && (canAct || canKickCancel)) {
        if (match.phase === 'finish_him' && Math.abs(f.x - opp.x) < 125) {
          finishRoundNow(match, f, opp, false);
          return match.pendingEvents;
        }
        const nextKick = f.kickChainTimer > 0 ? 1 : 0;
        f.kickStep = nextKick;
        f.kickChainTimer = 32;
        f.attackHitApplied = false;
        if (nextKick === 1) {
          f.state = 'roundhouse';
          f.stateTimer = 22;
          f.kickStep = 0;
          f.kickChainTimer = 0;
          if (f.onGround) f.vx = f.facing * 4.2;
          match.pendingEvents.push({ type: 'roundhouse', side: f.side, x: f.x, y: f.y - 58 });
        } else {
          f.state = 'kick';
          f.stateTimer = 18;
          if (f.onGround) f.vx = f.facing * 2.8;
        }
      } else if (inp.punch) {
        if (match.phase === 'finish_him' && Math.abs(f.x - opp.x) < 115) {
          finishRoundNow(match, f, opp, false);
          return match.pendingEvents;
        }
        const nextStep = f.punchChainTimer > 0 ? Math.min(2, f.punchStep + 1) : 0;
        f.punchStep = nextStep;
        f.punchChainTimer = 32;
        f.attackHitApplied = false;
        if (nextStep === 2) {
          // 3rd Hit Auto-Combo: CLASSIC MK RISING UPPERCUT LAUNCHER!
          f.state = 'uppercut';
          f.stateTimer = 23;
          f.punchStep = 0;
          f.punchChainTimer = 0;
          if (f.onGround) f.vx = f.facing * 3.8;
          match.pendingEvents.push({ type: 'uppercut', side: f.side, x: f.x, y: f.y - 60 });
        } else {
          f.state = 'punch';
          f.stateTimer = nextStep === 1 ? 15 : 13;
          if (f.onGround) f.vx = f.facing * (nextStep === 1 ? 2.6 : 1.7);
        }
      } else if (inp.block && f.onGround) {
        f.state = 'block';
        f.vx = 0;
      } else if (canAct) {
        if (f.state === 'block') f.state = 'idle';
        const spd = f.stats.moveSpeed * 1.18;
        if (inp.left && !inp.right) {
          f.vx = -spd;
          if (f.onGround) f.state = 'walk';
        } else if (inp.right && !inp.left) {
          f.vx = spd;
          if (f.onGround) f.state = 'walk';
        } else {
          f.vx *= 0.66;
          if (Math.abs(f.vx) < 0.3) f.vx = 0;
          if (f.onGround) f.state = 'idle';
        }

        if (inp.jump && f.onGround) {
          f.vy = -14.2;
          f.onGround = false;
          f.state = 'jump';
        }
      }
    } else if (f.state === 'hit') {
      f.vx *= 0.87;
    } else if (f.state === 'dash' || f.state === 'ice_slide' || f.state === 'phase_slash') {
      f.vx *= 0.92;
    } else if (f.state === 'torpedo' || f.state === 'bicycle') {
      f.vx *= 0.96;
      f.vy *= 0.85;
    } else if (
      f.state === 'punch' ||
      f.state === 'kick' ||
      f.state === 'roundhouse' ||
      f.state === 'sweep' ||
      f.state === 'uppercut'
    ) {
      f.vx *= 0.82;
    }
  }

  // Physics integration + world bounds (with floaty MK air-juggle gravity!)
  for (const f of match.fighters) {
    f.x += f.vx;
    if (!f.onGround) {
      const gravity =
        f.state === 'torpedo' || f.state === 'bicycle'
          ? 0.12
          : f.state === 'hit' && f.juggleCount > 0 && f.juggleCount < 4
            ? 0.54
            : 0.72;
      f.vy += gravity;
      f.y += f.vy;
      if (f.y >= GROUND_Y) {
        f.y = GROUND_Y;
        f.vy = 0;
        f.onGround = true;
        f.juggleCount = 0;
        if (f.state === 'jump' || f.state === 'air_kick') {
          f.state = 'idle';
          f.stateTimer = 0;
          f.attackHitApplied = false;
        } else if (f.state === 'knockdown') {
          match.pendingEvents.push({ type: 'slam', x: f.x, y: GROUND_Y });
        }
      }
    }
    f.x = Math.max(LEFT_BOUND, Math.min(RIGHT_BOUND, f.x));
  }

  // Prevent overlapping bodies (except during Phase Slash / Teleport pass-through!)
  const ignorePush =
    f1.state === 'phase_slash' || f2.state === 'phase_slash' || f1.state === 'throw' || f2.state === 'throw';
  const minSep = 54;
  const dx = f2.x - f1.x;
  if (!ignorePush && Math.abs(dx) < minSep && Math.abs(f1.y - f2.y) < 70) {
    const push = (minSep - Math.abs(dx)) / 2;
    const dir = dx >= 0 ? 1 : -1;
    f1.x = Math.max(LEFT_BOUND, f1.x - dir * push);
    f2.x = Math.min(RIGHT_BOUND, f2.x + dir * push);
  }

  // Keep fighters within viewable camera span so neither can walk off-screen!
  const span = Math.abs(f2.x - f1.x);
  if (span > MAX_FIGHTER_SPAN) {
    const excess = (span - MAX_FIGHTER_SPAN) / 2;
    const dir = f2.x >= f1.x ? 1 : -1;
    f1.x = Math.max(LEFT_BOUND, Math.min(RIGHT_BOUND, f1.x + dir * excess));
    f2.x = Math.max(LEFT_BOUND, Math.min(RIGHT_BOUND, f2.x - dir * excess));
  }

  updateCamera(match);

  // Melee & Rush Special Hitboxes (punch, kick, roundhouse, uppercut, sweep, air_kick, ice_slide, torpedo, bicycle, phase_slash)
  if (match.phase === 'fighting') {
    for (let i = 0; i < 2; i++) {
      const atk = match.fighters[i];
      const def = match.fighters[1 - i];

      // Multi-hit Liu Kang BICYCLE KICK (hits every 6 frames up to 4 hits!)
      if (atk.state === 'bicycle' && atk.multiHitCount < 4 && atk.stateTimer % 6 === 0) {
        const distX = (def.x - atk.x) * atk.facing;
        const distY = Math.abs(def.y - atk.y);
        if (distX > -28 && distX <= 102 && distY < 96) {
          atk.multiHitCount += 1;
          const isFinal = atk.multiHitCount === 4;
          const arch = ARCHETYPES[atk.archetype] || ARCHETYPES.ryu_dragon;
          applyDamage(match, atk, def, atk.stats.atk * (isFinal ? 0.56 : 0.38) * atk.stats.specialPower, {
            isSpecial: true,
            heavy: isFinal,
            color: arch.primaryColor,
            knockback: isFinal ? 12.5 : 4.5,
            launchVy: isFinal ? -8.4 : -2.2,
            knockdown: isFinal,
            callout: isFinal ? 'BICYCLE KICK!' : null,
            hitstun: 16,
          });
          if (match.phase !== 'fighting') return match.pendingEvents;
        }
        continue;
      }

      const isMelee =
        atk.state === 'punch' ||
        atk.state === 'kick' ||
        atk.state === 'roundhouse' ||
        atk.state === 'uppercut' ||
        atk.state === 'sweep' ||
        atk.state === 'air_kick' ||
        atk.state === 'ice_slide' ||
        atk.state === 'torpedo' ||
        atk.state === 'phase_slash';

      if (isMelee && !atk.attackHitApplied) {
        let activeWindow = false;
        let reach = 88;
        let dmgMult = 0.64;
        let heavy = false;
        let unblockable = false;
        let knockdown = false;
        let knockback = 5.5;
        let launchVy = 0;
        let callout = null;
        let maxYDiff = 82;
        let toasty = false;
        let isSpecial = false;

        if (atk.state === 'punch') {
          activeWindow = atk.stateTimer <= 10 && atk.stateTimer >= 4;
          reach = 88;
          dmgMult = atk.punchStep === 1 ? 0.78 : 0.62;
          knockback = atk.punchStep === 1 ? 6.2 : 4.5;
        } else if (atk.state === 'uppercut') {
          activeWindow = atk.stateTimer <= 18 && atk.stateTimer >= 7;
          reach = 98;
          dmgMult = 1.32;
          heavy = true;
          knockback = 12.2;
          launchVy = -12.6; // TRUE MK SKY-HIGH UPPERCUT LAUNCHER!
          callout = 'UPPERCUT!';
          maxYDiff = 124;
          toasty = true;
        } else if (atk.state === 'kick') {
          activeWindow = atk.stateTimer <= 14 && atk.stateTimer >= 6;
          reach = 110;
          dmgMult = 0.94;
          heavy = false;
          knockback = 7.8;
        } else if (atk.state === 'roundhouse') {
          activeWindow = atk.stateTimer <= 16 && atk.stateTimer >= 6;
          reach = 118;
          dmgMult = 1.22;
          heavy = true;
          knockdown = true;
          knockback = 14.8; // Sends enemy flying across the arena!
          launchVy = -6.8;
          callout = 'ROUNDHOUSE!';
          maxYDiff = 98;
        } else if (atk.state === 'sweep') {
          activeWindow = atk.stateTimer <= 16 && atk.stateTimer >= 6;
          reach = 116;
          dmgMult = 0.88;
          heavy = true;
          unblockable = true; // LOW SWEEP BREAKS HIGH BLOCK!
          knockdown = true; // TRIPS ENEMY TO FLOOR!
          knockback = 6.2;
          launchVy = -4.2;
          callout = def.state === 'block' ? 'GUARD BREAK!' : 'SWEEP!';
          maxYDiff = 48; // jumping avoids sweep!
        } else if (atk.state === 'air_kick') {
          activeWindow = atk.stateTimer <= 16 && atk.stateTimer >= 4;
          reach = 108;
          dmgMult = 0.96;
          heavy = true;
          knockback = 9.2;
          callout = 'AIR STRIKE!';
          maxYDiff = 104;
        } else if (atk.state === 'ice_slide') {
          activeWindow = atk.stateTimer <= 21 && atk.stateTimer >= 4;
          reach = 106;
          dmgMult = 1.05 * atk.stats.specialPower;
          heavy = true;
          unblockable = true; // Low ice slide breaks standing block!
          knockback = 6.5;
          launchVy = -10.4; // Pops enemy up for juggle!
          callout = 'CRYO SLIDE!';
          maxYDiff = 52;
          isSpecial = true;
        } else if (atk.state === 'torpedo') {
          activeWindow = atk.stateTimer <= 23 && atk.stateTimer >= 4;
          reach = 102;
          dmgMult = 1.18 * atk.stats.specialPower;
          heavy = true;
          knockdown = true;
          knockback = 16.5;
          launchVy = -6.2;
          callout = 'ELECTRIC FLY!';
          maxYDiff = 96;
          isSpecial = true;
        } else if (atk.state === 'phase_slash') {
          activeWindow = atk.stateTimer <= 19 && atk.stateTimer >= 4;
          reach = 104;
          dmgMult = 1.12 * atk.stats.specialPower;
          heavy = true;
          knockback = 8.4;
          launchVy = -9.5;
          callout = 'PHASE SLASH!';
          maxYDiff = 94;
          isSpecial = true;
        }

        if (activeWindow) {
          const distX = (def.x - atk.x) * atk.facing;
          const distY = Math.abs(def.y - atk.y);
          const minDistX = atk.state === 'phase_slash' || atk.state === 'torpedo' ? -40 : -16;
          if (distX > minDistX && distX <= reach && distY < maxYDiff) {
            atk.attackHitApplied = true;
            const arch = ARCHETYPES[atk.archetype] || ARCHETYPES.scorch_wraith;
            applyDamage(match, atk, def, atk.stats.atk * dmgMult, {
              isSpecial,
              heavy,
              unblockable,
              knockdown,
              color: arch.primaryColor,
              knockback,
              launchVy,
              callout,
              toasty,
              hitstun: atk.state === 'uppercut' ? 28 : atk.state === 'sweep' ? 22 : null,
            });
            if (match.phase !== 'fighting') return match.pendingEvents;
          }
        }
      }
    }
  }

  // Projectiles update & collisions
  const remainingProj = [];
  for (const p of match.projectiles) {
    p.life -= 1;
    if (p.life <= 0) continue;

    if (p.delay > 0) {
      p.delay -= 1;
      remainingProj.push(p);
      continue;
    }

    p.x += p.vx;
    if (p.x < LEFT_BOUND - 60 || p.x > RIGHT_BOUND + 60) continue;

    const attacker = p.ownerSide === 1 ? f1 : f2;
    const defender = p.ownerSide === 1 ? f2 : f1;

    if (!p.hit && match.phase === 'fighting' && defender.invulnTimer <= 0 && defender.state !== 'knockdown') {
      const hitX = Math.abs(p.x - defender.x) < p.radius + 26;
      const hitY = p.subtype === 'thunder_bolt' ? true : Math.abs(p.y - (defender.y - 54)) < p.radius + 44;

      if (hitX && hitY) {
        p.hit = true;
        const effect =
          p.subtype === 'ice_freeze' ? 'freeze' : p.subtype === 'fire_spear' ? 'reel' : null;
        const launchVy = p.subtype === 'neon_fans' ? -10.4 : p.subtype === 'thunder_bolt' ? -7.5 : 0;
        const callout = p.subtype === 'neon_fans' ? 'FAN LIFT!' : null;
        applyDamage(match, attacker, defender, p.damage, {
          isSpecial: true,
          heavy: true,
          color: p.color,
          knockback: p.subtype === 'fire_spear' ? 0 : 10.5,
          launchVy,
          callout,
          effect,
        });
        if (match.phase !== 'fighting') return match.pendingEvents;
        if (p.subtype !== 'thunder_bolt') continue;
      }
    }

    remainingProj.push(p);
  }
  match.projectiles = remainingProj;

  return match.pendingEvents;
}

// Smart MK Arcade AI opponent for solo sparring vs Rival Ghosts & CPU Bots
export function computeAiInput(match, aiSide = 2, difficulty = 'warrior') {
  const me = match.fighters[aiSide - 1];
  const opp = match.fighters[aiSide === 1 ? 1 : 0];
  const dist = opp.x - me.x;
  const absDist = Math.abs(dist);
  const dirToOpp = dist >= 0 ? 1 : -1;
  const inp = {
    left: false,
    right: false,
    jump: false,
    block: false,
    down: false,
    dash: 0,
    punch: false,
    kick: false,
    special: false,
    grab: false,
  };

  if (match.phase === 'finish_him' && match.fatalityVictimSide !== aiSide) {
    if (absDist > 160) {
      inp.left = dist < 0;
      inp.right = dist > 0;
    } else if (Math.random() < 0.08) {
      inp.special = true;
    }
    return inp;
  }

  if (match.phase !== 'fighting') return inp;

  const aggression = difficulty === 'master' ? 0.155 : difficulty === 'warrior' ? 0.095 : 0.05;
  const blockSkill = difficulty === 'master' ? 0.66 : difficulty === 'warrior' ? 0.4 : 0.18;

  // Use Kombat Breaker when getting comboed by player!
  if (
    (me.state === 'hit' || me.freezeTimer > 0) &&
    me.superMeter >= 45 &&
    opp.comboCount >= 2 &&
    Math.random() < blockSkill * 0.22
  ) {
    inp.grab = true;
    return inp;
  }

  // Airborne follow-up kick!
  if (!me.onGround && absDist < 140 && Math.random() < 0.22) {
    inp.kick = true;
    return inp;
  }

  // Anti-air MK Uppercut if opponent jumps in close!
  if (!opp.onGround && absDist < 102 && me.onGround && Math.random() < blockSkill * 0.28) {
    inp.down = true;
    inp.punch = true;
    return inp;
  }

  // Dodge or dash through incoming projectiles
  const incoming = match.projectiles.find(
    (p) => p.ownerSide !== aiSide && Math.abs(p.x - me.x) < 150
  );
  if (incoming) {
    if (me.dashCooldown <= 0 && Math.random() < blockSkill * 0.36 && me.onGround) {
      inp.dash = dirToOpp;
      return inp;
    }
    if (incoming.subtype !== 'thunder_bolt' && Math.random() < blockSkill * 0.44 && me.onGround) {
      inp.jump = true;
      return inp;
    }
    if (Math.random() < blockSkill) {
      inp.block = true;
      return inp;
    }
  }

  // Block melee if opponent is attacking close
  if (
    absDist < 116 &&
    (opp.state === 'punch' || opp.state === 'kick' || opp.state === 'roundhouse' || opp.state === 'uppercut') &&
    Math.random() < blockSkill
  ) {
    inp.block = true;
    return inp;
  }

  // Throw OR Low Sweep if player is camping in Block!
  if (absDist < 108 && opp.state === 'block' && me.onGround && Math.random() < aggression * 1.55) {
    if (absDist < 94 && Math.random() < 0.5) {
      inp.grab = true;
    } else {
      inp.down = true;
      inp.kick = true;
    }
    return inp;
  }

  // Continue 3-hit Punch -> Uppercut OR 2-hit Kick -> Roundhouse combo!
  if (me.punchChainTimer > 12 && absDist < 98 && Math.random() < aggression * 4.0) {
    inp.punch = true;
    return inp;
  }
  if (me.kickChainTimer > 12 && absDist < 114 && Math.random() < aggression * 3.4) {
    inp.kick = true;
    return inp;
  }

  // Punish stunned/frozen/reeling opponent with instant Uppercut or Special!
  if ((opp.state === 'reeling' || opp.freezeTimer > 0) && absDist < 105 && Math.random() < aggression * 3.2) {
    inp.down = true;
    inp.punch = true;
    return inp;
  }

  // Special move (both Neutral Special & 2nd Clan Signature Special!)
  if (me.superMeter >= 40 && absDist > 125 && absDist < 540 && Math.random() < aggression * 0.48) {
    inp.special = true;
    if (Math.random() < 0.45) inp.down = true; // Mix in Hellport / Ice Slide / Torpedo / Bicycle / Phase Slash!
    return inp;
  }

  // Close range attacks (punch combos, roundhouse kicks, uppercut, sweep)
  if (absDist < 104) {
    if (Math.random() < aggression) {
      const roll = Math.random();
      if (roll < 0.44) inp.punch = true;
      else if (roll < 0.72) inp.kick = true;
      else if (roll < 0.86) {
        inp.down = true;
        inp.kick = true;
      } else {
        inp.down = true;
        inp.punch = true;
      }
      return inp;
    }
    if (me.dashCooldown <= 0 && Math.random() < 0.014) {
      inp.dash = -dirToOpp;
      return inp;
    }
    if (Math.sin(match.tick * 0.07) > 0.55) {
      inp.left = dist > 0;
      inp.right = dist < 0;
    }
    return inp;
  }

  // Approach opponent (use forward dash across wide stage!)
  if (absDist >= 104) {
    if (absDist > 260 && me.dashCooldown <= 0 && me.onGround && Math.random() < aggression * 0.35) {
      inp.dash = dirToOpp;
      return inp;
    }
    inp.left = dist < 0;
    inp.right = dist > 0;
    if (absDist < 230 && Math.random() < 0.018 && me.onGround) {
      inp.jump = true;
    }
  }

  return inp;
}
