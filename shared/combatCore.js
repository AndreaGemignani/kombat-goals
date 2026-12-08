import { ARCHETYPES, computeBalancedStats, computeFighterStats } from './constants.js';

// KOMBAT GOALS — MK Arcade Combat 2.0 Engine
// Wider 1360px scrollable stage + dynamic smooth camera + 3-hit Uppercut combo
// + Down+Kick Low Leg Sweep (guard-break) + Flying Air Kick + Dash/Backdash!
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
  // Longer, authentic Mortal Kombat arcade round pacing (~1.85x base HP in combat)
  const maxHp = Math.max(190, Math.round(stats.hp * 1.85));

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
    superMeter: 35,
    state: 'idle',
    stateTimer: 0,
    attackHitApplied: false,
    comboCount: 0,
    comboTimer: 0,
    punchStep: 0,
    punchChainTimer: 0,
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
    f.superMeter = Math.min(100, Math.max(35, f.superMeter + 20));
    f.state = 'idle';
    f.stateTimer = 0;
    f.attackHitApplied = false;
    f.comboCount = 0;
    f.comboTimer = 0;
    f.punchStep = 0;
    f.punchChainTimer = 0;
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
    match.cameraX += (target - match.cameraX) * 0.14;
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
    callout = null,
    hitstun = null,
  } = opts;

  const isBlocking = !unblockable && defender.state === 'block' && defender.freezeTimer <= 0;
  const critRoll = Math.random() < attacker.stats.critChance;
  let dmg = rawDamage * (critRoll && !isBlocking ? 1.4 : 1.0);

  // Defense mitigation
  dmg *= 1 - defender.stats.damageReduction * 0.85;
  if (isBlocking) {
    dmg *= 0.22;
  }

  dmg = Math.max(2, Math.round(dmg));
  defender.hp = Math.max(0, defender.hp - dmg);
  defender.flashTimer = 8;

  // Super meter gains
  const spiritGainMult = 1 + (attacker.stats.spc - 10) * 0.03;
  attacker.superMeter = Math.min(100, attacker.superMeter + (isBlocking ? 4.5 : 9.5) * spiritGainMult);
  defender.superMeter = Math.min(100, defender.superMeter + (isBlocking ? 7 : 12));

  if (!isBlocking) {
    defender.state = 'hit';
    defender.stateTimer = hitstun || (heavy ? 19 : 12);
    defender.vx = attacker.facing * knockback;
    if (launchVy < 0) {
      defender.vy = launchVy;
      defender.onGround = false;
    } else if (heavy && defender.onGround) {
      defender.vy = -5.4;
      defender.onGround = false;
    }
    attacker.comboCount += 1;
    attacker.comboTimer = 98;
    match.hitstop = heavy || critRoll ? 5 : 3;
  } else {
    defender.vx = attacker.facing * (knockback * 0.45);
    match.hitstop = 2;
  }

  match.pendingEvents.push({
    type: 'hit',
    x: defender.x,
    y: defender.y - 62,
    damage: dmg,
    crit: critRoll && !isBlocking,
    blocked: isBlocking,
    heavy: heavy || isSpecial,
    color,
    combo: !isBlocking ? attacker.comboCount : 0,
    attackerSide: attacker.side,
    callout: !isBlocking ? callout : null,
  });

  // Special status effects when not blocked
  if (!isBlocking && opts.effect === 'freeze') {
    defender.freezeTimer = attacker.stats.hasOverdrive ? 95 : 68;
    match.pendingEvents.push({ type: 'status', status: 'FROZEN!', x: defender.x, y: defender.y - 95, color: '#00f0ff' });
  }
  if (!isBlocking && opts.effect === 'burn') {
    defender.burnTimer = attacker.stats.hasOverdrive ? 170 : 115;
    defender.burnTick = 30;
    // Scorpion spear pull!
    defender.vx = -attacker.facing * 10.5;
    match.pendingEvents.push({ type: 'status', status: 'GET OVER HERE!', x: defender.x, y: defender.y - 95, color: '#ff6d00' });
  }

  // Check KO / Finish Him
  if (defender.hp <= 0) {
    handleFighterDefeated(match, attacker, defender);
  }
}

function handleFighterDefeated(match, winner, loser) {
  const isMatchPoint = winner.roundsWon + 1 >= match.maxRoundsToWin;
  if (isMatchPoint && match.phase === 'fighting') {
    // Enter Mortal Kombat FINISH HIM phase!
    loser.hp = 1;
    loser.state = 'dizzy';
    loser.stateTimer = 250;
    loser.freezeTimer = 0;
    loser.burnTimer = 0;
    loser.vx = 0;
    match.phase = 'finish_him';
    match.phaseTimer = 230;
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
  loser.vx = winner.facing * 9;
  loser.vy = -6.8;
  loser.onGround = false;
  winner.roundsWon += 1;
  winner.state = 'victory';
  winner.stateTimer = 180;
  match.projectiles = [];

  if (wasFatality) {
    match.fatalityExecuted = true;
    match.phase = 'fatality_fx';
    match.phaseTimer = 115;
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

function spawnSpecial(match, fighter, opponent) {
  const arch = ARCHETYPES[fighter.archetype] || ARCHETYPES.scorch_wraith;
  const cost = 35;
  if (fighter.superMeter < cost) return false;

  const isOverdrive = fighter.superMeter >= 95 || fighter.stats.hasOverdrive;
  fighter.superMeter = Math.max(0, fighter.superMeter - cost);
  fighter.state = 'special';
  fighter.stateTimer = 22;
  fighter.vx = 0;

  const baseDmg = (13 + fighter.stats.atk * 0.66) * fighter.stats.specialPower * (isOverdrive ? 1.24 : 1.0);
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
      radius: isOverdrive ? 48 : 36,
      damage: baseDmg * 1.05,
      color: arch.primaryColor,
      accent: arch.secondaryColor,
      delay: 14,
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
        radius: 36,
        damage: baseDmg * 0.65,
        color: '#00f0ff',
        accent: '#ffffff',
        delay: 24,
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
        vx: fighter.facing * (10.5 + i * 1.2),
        radius: 22,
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
      fire_spear: 12.2,
      ice_freeze: 9.2,
      dragon_wave: 11.6,
    };
    match.projectiles.push({
      id: `${match.tick}_${fighter.side}_${stype}`,
      ownerSide: fighter.side,
      subtype: stype,
      originX: fighter.x,
      x: fighter.x + fighter.facing * 36,
      y: fighter.y - 58,
      vx: fighter.facing * (speedMap[stype] || 10.2),
      radius: isOverdrive ? 26 : 20,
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
        const burnDmg = Math.max(2, Math.round(opp.stats.atk * 0.22));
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

    // Passive tiny super meter regen from spirit stat
    if (match.phase === 'fighting') {
      f.superMeter = Math.min(100, f.superMeter + 0.032 + f.stats.spc * 0.0022);
    }

    // Frozen or Dizzy skips controls
    if (f.state === 'dizzy') {
      f.vx *= 0.8;
      continue;
    }

    if (f.freezeTimer > 0) {
      f.freezeTimer -= 1;
      f.vx *= 0.8;
      continue;
    }

    if (f.stateTimer > 0) {
      f.stateTimer -= 1;
      if (f.stateTimer === 0 && !['ko', 'victory', 'dizzy'].includes(f.state)) {
        f.state = f.onGround ? 'idle' : 'jump';
        f.attackHitApplied = false;
      }
    }

    const canAct = f.state === 'idle' || f.state === 'walk' || f.state === 'jump' || f.state === 'block';
    // Allow snappy punch->punch->uppercut chain cancel near end of punch recovery!
    const canPunchCancel = f.state === 'punch' && f.stateTimer <= 5 && f.punchStep < 2 && inp.punch;

    if (canAct) {
      f.facing = opp.x >= f.x ? 1 : -1;
    }

    if (
      (canAct || canPunchCancel) &&
      (match.phase === 'fighting' || (match.phase === 'finish_him' && f.side !== match.fatalityVictimSide))
    ) {
      const wantsDown = Boolean(inp.down || inp.block);

      // Special move (or Fatality during FINISH HIM!)
      if (inp.special && f.onGround && canAct) {
        if (match.phase === 'finish_him') {
          finishRoundNow(match, f, opp, true);
          return match.pendingEvents;
        }
        if (spawnSpecial(match, f, opp)) {
          continue;
        }
      }

      // Quick Dash / Backdash (double-flick or Shift)
      const dashDir = inp.dash === -1 || inp.dash === 1 ? inp.dash : 0;
      if (dashDir !== 0 && f.onGround && f.dashCooldown <= 0 && canAct) {
        f.state = 'dash';
        f.stateTimer = 11;
        f.dashCooldown = 26;
        f.invulnTimer = 8; // brief dodge i-frames through projectiles!
        f.vx = dashDir * Math.max(12.2, f.stats.moveSpeed * 2.45);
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

      // Airborne Flying Dragon Jump Kick!
      if (!f.onGround && (inp.kick || inp.punch) && f.state === 'jump') {
        f.state = 'air_kick';
        f.stateTimer = 18;
        f.attackHitApplied = false;
        f.vx = f.facing * Math.max(5.0, f.stats.moveSpeed * 1.15);
        continue;
      }

      // Grounded Low Leg Sweep (Down/Block + Kick — Guard Breaker!)
      if (inp.kick && wantsDown && f.onGround && canAct) {
        if (match.phase === 'finish_him' && Math.abs(f.x - opp.x) < 130) {
          finishRoundNow(match, f, opp, false);
          return match.pendingEvents;
        }
        f.state = 'sweep';
        f.stateTimer = 22;
        f.attackHitApplied = false;
        f.vx = f.facing * 4.2;
        match.pendingEvents.push({ type: 'sweep', side: f.side, x: f.x, y: f.y });
        continue;
      }

      if (inp.kick && canAct) {
        if (match.phase === 'finish_him' && Math.abs(f.x - opp.x) < 120) {
          finishRoundNow(match, f, opp, false);
          return match.pendingEvents;
        }
        f.state = 'kick';
        f.stateTimer = 19;
        f.attackHitApplied = false;
        if (f.onGround) f.vx = f.facing * 2.6;
      } else if (inp.punch) {
        if (match.phase === 'finish_him' && Math.abs(f.x - opp.x) < 115) {
          finishRoundNow(match, f, opp, false);
          return match.pendingEvents;
        }
        const nextStep = f.punchChainTimer > 0 ? Math.min(2, f.punchStep + 1) : 0;
        f.punchStep = nextStep;
        f.punchChainTimer = 30;
        f.attackHitApplied = false;
        if (nextStep === 2) {
          // 3rd Hit Auto-Combo: CLASSIC MK RISING UPPERCUT LAUNCHER!
          f.state = 'uppercut';
          f.stateTimer = 22;
          f.punchStep = 0;
          f.punchChainTimer = 0;
          if (f.onGround) f.vx = f.facing * 3.4;
          match.pendingEvents.push({ type: 'uppercut', side: f.side, x: f.x, y: f.y - 60 });
        } else {
          f.state = 'punch';
          f.stateTimer = nextStep === 1 ? 15 : 13;
          if (f.onGround) f.vx = f.facing * (nextStep === 1 ? 2.4 : 1.5);
        }
      } else if (inp.block && f.onGround) {
        f.state = 'block';
        f.vx = 0;
      } else if (canAct) {
        if (f.state === 'block') f.state = 'idle';
        // Slightly snappier horizontal movement for the wider 1360px stage!
        const spd = f.stats.moveSpeed * 1.15;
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
          f.vy = -14.0;
          f.onGround = false;
          f.state = 'jump';
        }
      }
    } else if (f.state === 'hit') {
      f.vx *= 0.85;
    } else if (f.state === 'dash') {
      f.vx *= 0.9;
    } else if (
      f.state === 'punch' ||
      f.state === 'kick' ||
      f.state === 'sweep' ||
      f.state === 'uppercut'
    ) {
      f.vx *= 0.82;
    }
  }

  // Physics integration + world bounds
  for (const f of match.fighters) {
    f.x += f.vx;
    if (!f.onGround) {
      f.vy += 0.72;
      f.y += f.vy;
      if (f.y >= GROUND_Y) {
        f.y = GROUND_Y;
        f.vy = 0;
        f.onGround = true;
        if (f.state === 'jump' || f.state === 'air_kick') {
          f.state = 'idle';
          f.stateTimer = 0;
          f.attackHitApplied = false;
        }
      }
    }
    f.x = Math.max(LEFT_BOUND, Math.min(RIGHT_BOUND, f.x));
  }

  // Prevent overlapping bodies
  const minSep = 54;
  const dx = f2.x - f1.x;
  if (Math.abs(dx) < minSep && Math.abs(f1.y - f2.y) < 70) {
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

  // Melee hitboxes (punch, kick, uppercut, sweep, air_kick)
  if (match.phase === 'fighting') {
    for (let i = 0; i < 2; i++) {
      const atk = match.fighters[i];
      const def = match.fighters[1 - i];
      const isMelee =
        atk.state === 'punch' ||
        atk.state === 'kick' ||
        atk.state === 'uppercut' ||
        atk.state === 'sweep' ||
        atk.state === 'air_kick';

      if (isMelee && !atk.attackHitApplied) {
        let activeWindow = false;
        let reach = 86;
        let dmgMult = 0.64;
        let heavy = false;
        let unblockable = false;
        let knockback = 5.5;
        let launchVy = 0;
        let callout = null;
        let maxYDiff = 78;

        if (atk.state === 'punch') {
          activeWindow = atk.stateTimer <= 10 && atk.stateTimer >= 5;
          reach = 86;
          dmgMult = atk.punchStep === 1 ? 0.78 : 0.62;
          knockback = atk.punchStep === 1 ? 6.2 : 4.5;
        } else if (atk.state === 'uppercut') {
          activeWindow = atk.stateTimer <= 17 && atk.stateTimer >= 8;
          reach = 96;
          dmgMult = 1.24;
          heavy = true;
          knockback = 11.2;
          launchVy = -9.6;
          callout = 'UPPERCUT!';
          maxYDiff = 110;
        } else if (atk.state === 'kick') {
          activeWindow = atk.stateTimer <= 14 && atk.stateTimer >= 7;
          reach = 108;
          dmgMult = 0.96;
          heavy = true;
          knockback = 9.5;
        } else if (atk.state === 'sweep') {
          activeWindow = atk.stateTimer <= 15 && atk.stateTimer >= 6;
          reach = 114;
          dmgMult = 0.86;
          heavy = true;
          unblockable = true; // LOW SWEEP BREAKS HIGH BLOCK!
          knockback = 7.2;
          launchVy = -4.2;
          callout = def.state === 'block' ? 'GUARD BREAK!' : 'SWEEP!';
          maxYDiff = 46; // hits grounded targets (jumping avoids sweep!)
        } else if (atk.state === 'air_kick') {
          activeWindow = atk.stateTimer <= 15 && atk.stateTimer >= 4;
          reach = 104;
          dmgMult = 0.92;
          heavy = true;
          knockback = 8.4;
          callout = 'AIR STRIKE!';
          maxYDiff = 98;
        }

        if (activeWindow) {
          const distX = (def.x - atk.x) * atk.facing;
          const distY = Math.abs(def.y - atk.y);
          if (distX > -14 && distX <= reach && distY < maxYDiff) {
            atk.attackHitApplied = true;
            const arch = ARCHETYPES[atk.archetype] || ARCHETYPES.scorch_wraith;
            applyDamage(match, atk, def, atk.stats.atk * dmgMult, {
              heavy,
              unblockable,
              color: arch.primaryColor,
              knockback,
              launchVy,
              callout,
              hitstun: atk.state === 'sweep' ? 22 : atk.state === 'uppercut' ? 24 : null,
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

    if (!p.hit && match.phase === 'fighting' && defender.invulnTimer <= 0) {
      const hitX = Math.abs(p.x - defender.x) < p.radius + 26;
      const hitY = p.subtype === 'thunder_bolt' ? true : Math.abs(p.y - (defender.y - 54)) < p.radius + 44;

      if (hitX && hitY) {
        p.hit = true;
        const effect = p.subtype === 'ice_freeze' ? 'freeze' : p.subtype === 'fire_spear' ? 'burn' : null;
        applyDamage(match, attacker, defender, p.damage, {
          isSpecial: true,
          heavy: true,
          color: p.color,
          knockback: p.subtype === 'fire_spear' ? -4 : 10,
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

  const aggression = difficulty === 'master' ? 0.145 : difficulty === 'warrior' ? 0.09 : 0.048;
  const blockSkill = difficulty === 'master' ? 0.64 : difficulty === 'warrior' ? 0.38 : 0.16;

  // Airborne follow-up kick!
  if (!me.onGround && absDist < 135 && Math.random() < 0.18) {
    inp.kick = true;
    return inp;
  }

  // Dodge or dash through incoming projectiles
  const incoming = match.projectiles.find(
    (p) => p.ownerSide !== aiSide && Math.abs(p.x - me.x) < 145
  );
  if (incoming) {
    if (me.dashCooldown <= 0 && Math.random() < blockSkill * 0.38 && me.onGround) {
      inp.dash = dirToOpp;
      return inp;
    }
    if (incoming.subtype !== 'thunder_bolt' && Math.random() < blockSkill * 0.42 && me.onGround) {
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
    absDist < 112 &&
    (opp.state === 'punch' || opp.state === 'kick' || opp.state === 'uppercut') &&
    Math.random() < blockSkill
  ) {
    inp.block = true;
    return inp;
  }

  // Counter-sweep if player is camping in Block!
  if (absDist < 114 && opp.state === 'block' && me.onGround && Math.random() < aggression * 1.45) {
    inp.down = true;
    inp.kick = true;
    return inp;
  }

  // Continue 3-hit Punch -> Uppercut combo if already chaining!
  if (me.punchChainTimer > 12 && absDist < 98 && Math.random() < aggression * 3.8) {
    inp.punch = true;
    return inp;
  }

  // Special move at mid/long range when meter ready
  if (me.superMeter >= 40 && absDist > 140 && absDist < 580 && Math.random() < aggression * 0.44) {
    inp.special = true;
    return inp;
  }

  // Close range attacks (punch combos, kicks, occasional sweep)
  if (absDist < 100) {
    if (Math.random() < aggression) {
      const roll = Math.random();
      if (roll < 0.54) inp.punch = true;
      else if (roll < 0.82) inp.kick = true;
      else {
        inp.down = true;
        inp.kick = true;
      }
      return inp;
    }
    // Tactical backdash or spacing dance
    if (me.dashCooldown <= 0 && Math.random() < 0.012) {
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
  if (absDist >= 100) {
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
