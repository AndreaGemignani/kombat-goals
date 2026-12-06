import { ARCHETYPES, computeFighterStats } from './constants.js';

export const ARENA_W = 800;
export const ARENA_H = 420;
export const GROUND_Y = 354;
export const LEFT_BOUND = 58;
export const RIGHT_BOUND = 742;
export const FPS = 60;

export function createFighterState(side, profile) {
  const archetype = ARCHETYPES[profile.archetype] ? profile.archetype : 'scorch_wraith';
  const stats = profile.stats || computeFighterStats(archetype, profile.upgrades || {});
  const maxHp = Math.max(100, Math.round(stats.hp));

  return {
    side,
    id: profile.id || null,
    name: String(profile.displayName || profile.username || `PLAYER ${side}`).toUpperCase(),
    archetype,
    upgrades: profile.upgrades || {},
    stats,
    x: side === 1 ? 210 : ARENA_W - 210,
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
    freezeTimer: 0,
    burnTimer: 0,
    burnTick: 0,
    roundsWon: 0,
    animTick: 0,
    flashTimer: 0,
  };
}

export function createMatchState(p1Profile, p2Profile, stage = 'neon_pit') {
  return {
    stage,
    round: 1,
    maxRoundsToWin: 2,
    phase: 'intro', // intro | fighting | finish_him | fatality_fx | round_over | match_over
    phaseTimer: 95,
    roundTimer: 99 * FPS,
    bannerText: 'ROUND 1',
    subBannerText: 'GET READY!',
    hitstop: 0,
    fatalityExecuted: false,
    fatalityVictimSide: null,
    winnerSide: null,
    tick: 0,
    fighters: [createFighterState(1, p1Profile), createFighterState(2, p2Profile)],
    projectiles: [],
    pendingEvents: [],
  };
}

export function resetRound(match) {
  const [f1, f2] = match.fighters;
  const resetF = (f, side) => {
    f.x = side === 1 ? 210 : ARENA_W - 210;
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
    f.freezeTimer = 0;
    f.burnTimer = 0;
    f.burnTick = 0;
    f.flashTimer = 0;
  };
  resetF(f1, 1);
  resetF(f2, 2);
  match.projectiles = [];
  match.phase = 'intro';
  match.phaseTimer = 95;
  match.roundTimer = 99 * FPS;
  match.bannerText = match.round >= 3 ? 'FINAL ROUND' : `ROUND ${match.round}`;
  match.subBannerText = 'GET READY!';
  match.pendingEvents.push({ type: 'round_start', round: match.round });
}

function applyDamage(match, attacker, defender, rawDamage, opts = {}) {
  const { isSpecial = false, heavy = false, color = '#ff2a85', unblockable = false, knockback = 7 } = opts;

  const isBlocking = !unblockable && defender.state === 'block' && defender.freezeTimer <= 0;
  const critRoll = Math.random() < attacker.stats.critChance;
  let dmg = rawDamage * (critRoll && !isBlocking ? 1.45 : 1.0);

  // Defense mitigation
  dmg *= 1 - defender.stats.damageReduction * 0.85;
  if (isBlocking) {
    dmg *= 0.24;
  }

  dmg = Math.max(2, Math.round(dmg));
  defender.hp = Math.max(0, defender.hp - dmg);
  defender.flashTimer = 8;

  // Super meter gains
  const spiritGainMult = 1 + (attacker.stats.spc - 10) * 0.03;
  attacker.superMeter = Math.min(100, attacker.superMeter + (isBlocking ? 5 : 11) * spiritGainMult);
  defender.superMeter = Math.min(100, defender.superMeter + (isBlocking ? 8 : 13));

  if (!isBlocking) {
    defender.state = 'hit';
    defender.stateTimer = heavy ? 18 : 12;
    defender.vx = attacker.facing * knockback;
    if (heavy && defender.onGround) {
      defender.vy = -5.2;
      defender.onGround = false;
    }
    attacker.comboCount += 1;
    attacker.comboTimer = 95;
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
  });

  // Special status effects when not blocked
  if (!isBlocking && opts.effect === 'freeze') {
    defender.freezeTimer = attacker.stats.hasOverdrive ? 100 : 72;
    match.pendingEvents.push({ type: 'status', status: 'FROZEN!', x: defender.x, y: defender.y - 95, color: '#00f0ff' });
  }
  if (!isBlocking && opts.effect === 'burn') {
    defender.burnTimer = attacker.stats.hasOverdrive ? 180 : 120;
    defender.burnTick = 30;
    // Scorpion spear pull!
    defender.vx = -attacker.facing * 9.5;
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
  loser.vx = winner.facing * 8;
  loser.vy = -6;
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
    match.pendingEvents.push({ type: 'ko', winnerSide: winner.side });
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

  const baseDmg = (14 + fighter.stats.atk * 0.72) * fighter.stats.specialPower * (isOverdrive ? 1.25 : 1.0);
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
    // Raiden-style sky lightning targeting opponent's current X!
    match.projectiles.push({
      id: `${match.tick}_${fighter.side}_bolt`,
      ownerSide: fighter.side,
      subtype: 'thunder_bolt',
      x: opponent.x,
      y: GROUND_Y,
      vx: 0,
      radius: isOverdrive ? 46 : 34,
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
        x: Math.max(LEFT_BOUND + 30, Math.min(RIGHT_BOUND - 30, opponent.x + fighter.facing * 70)),
        y: GROUND_Y,
        vx: 0,
        radius: 34,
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
    // Multi-hit boomerang fan blades
    const count = isOverdrive ? 2 : 1;
    for (let i = 0; i < count; i++) {
      match.projectiles.push({
        id: `${match.tick}_${fighter.side}_fan_${i}`,
        ownerSide: fighter.side,
        subtype: 'neon_fans',
        x: fighter.x + fighter.facing * (34 + i * 24),
        y: fighter.y - (58 + i * 16),
        vx: fighter.facing * (9.5 + i * 1.2),
        radius: 22,
        damage: baseDmg * (count === 2 ? 0.68 : 1.0),
        color: arch.primaryColor,
        accent: arch.accentColor,
        delay: 0,
        life: 62,
        hit: false,
        overdrive: isOverdrive,
      });
    }
  } else {
    // fire_spear | ice_freeze | dragon_wave
    const speedMap = {
      fire_spear: 11.5,
      ice_freeze: 8.6,
      dragon_wave: 11.0,
    };
    match.projectiles.push({
      id: `${match.tick}_${fighter.side}_${stype}`,
      ownerSide: fighter.side,
      subtype: stype,
      originX: fighter.x,
      x: fighter.x + fighter.facing * 36,
      y: fighter.y - 58,
      vx: fighter.facing * (speedMap[stype] || 9.5),
      radius: isOverdrive ? 26 : 20,
      damage: baseDmg,
      color: arch.primaryColor,
      accent: arch.secondaryColor,
      delay: 0,
      life: 68,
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
      // Time over! Higher HP% wins the round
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

  // Auto-face each other when neutral on ground
  for (let i = 0; i < 2; i++) {
    const f = match.fighters[i];
    const opp = match.fighters[1 - i];
    const inp = inputs[i];
    f.animTick += 1;
    if (f.flashTimer > 0) f.flashTimer -= 1;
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
      f.superMeter = Math.min(100, f.superMeter + 0.03 + f.stats.spc * 0.002);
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
    if (canAct) {
      f.facing = opp.x >= f.x ? 1 : -1;
    }

    if (canAct && (match.phase === 'fighting' || (match.phase === 'finish_him' && f.side !== match.fatalityVictimSide))) {
      // Special move (or Fatality during FINISH HIM!)
      if (inp.special && f.onGround) {
        if (match.phase === 'finish_him') {
          finishRoundNow(match, f, opp, true);
          return match.pendingEvents;
        }
        if (spawnSpecial(match, f, opp)) {
          continue;
        }
      }

      if (inp.kick) {
        if (match.phase === 'finish_him' && Math.abs(f.x - opp.x) < 120) {
          finishRoundNow(match, f, opp, false);
          return match.pendingEvents;
        }
        f.state = 'kick';
        f.stateTimer = 20;
        f.attackHitApplied = false;
        if (f.onGround) f.vx = f.facing * 2.2;
      } else if (inp.punch) {
        if (match.phase === 'finish_him' && Math.abs(f.x - opp.x) < 110) {
          finishRoundNow(match, f, opp, false);
          return match.pendingEvents;
        }
        f.state = 'punch';
        f.stateTimer = 14;
        f.attackHitApplied = false;
        if (f.onGround) f.vx = f.facing * 1.4;
      } else if (inp.block && f.onGround) {
        f.state = 'block';
        f.vx = 0;
      } else {
        if (f.state === 'block') f.state = 'idle';
        const spd = f.stats.moveSpeed;
        if (inp.left && !inp.right) {
          f.vx = -spd;
          if (f.onGround) f.state = 'walk';
        } else if (inp.right && !inp.left) {
          f.vx = spd;
          if (f.onGround) f.state = 'walk';
        } else {
          f.vx *= 0.65;
          if (Math.abs(f.vx) < 0.3) f.vx = 0;
          if (f.onGround) f.state = 'idle';
        }

        if (inp.jump && f.onGround) {
          f.vy = -13.6;
          f.onGround = false;
          f.state = 'jump';
        }
      }
    } else if (f.state === 'hit') {
      f.vx *= 0.84;
    } else if (f.state === 'punch' || f.state === 'kick') {
      f.vx *= 0.82;
    }
  }

  // Physics integration + fighter-to-fighter pushbox separation
  for (const f of match.fighters) {
    f.x += f.vx;
    if (!f.onGround) {
      f.vy += 0.72;
      f.y += f.vy;
      if (f.y >= GROUND_Y) {
        f.y = GROUND_Y;
        f.vy = 0;
        f.onGround = true;
        if (f.state === 'jump') f.state = 'idle';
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

  // Melee hitboxes
  if (match.phase === 'fighting') {
    for (let i = 0; i < 2; i++) {
      const atk = match.fighters[i];
      const def = match.fighters[1 - i];
      if ((atk.state === 'punch' || atk.state === 'kick') && !atk.attackHitApplied) {
        const activeWindow = atk.state === 'punch' ? atk.stateTimer <= 10 && atk.stateTimer >= 5 : atk.stateTimer <= 14 && atk.stateTimer >= 7;
        if (activeWindow) {
          const reach = atk.state === 'kick' ? 104 : 84;
          const distX = (def.x - atk.x) * atk.facing;
          const distY = Math.abs(def.y - atk.y);
          if (distX > -12 && distX <= reach && distY < 76) {
            atk.attackHitApplied = true;
            const arch = ARCHETYPES[atk.archetype] || ARCHETYPES.scorch_wraith;
            const dmg = atk.state === 'kick' ? atk.stats.atk * 1.15 : atk.stats.atk * 0.78;
            applyDamage(match, atk, def, dmg, {
              heavy: atk.state === 'kick',
              color: arch.primaryColor,
              knockback: atk.state === 'kick' ? 9.5 : 5.5,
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
    if (p.x < LEFT_BOUND - 40 || p.x > RIGHT_BOUND + 40) continue;

    const attacker = p.ownerSide === 1 ? f1 : f2;
    const defender = p.ownerSide === 1 ? f2 : f1;

    if (!p.hit && match.phase === 'fighting') {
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
        if (p.subtype !== 'thunder_bolt') continue; // projectile consumed on hit
      }
    }

    remainingProj.push(p);
  }
  match.projectiles = remainingProj;

  return match.pendingEvents;
}

// Smart arcade AI opponent for solo sparring vs Leaderboard Rival Ghosts
export function computeAiInput(match, aiSide = 2, difficulty = 'warrior') {
  const me = match.fighters[aiSide - 1];
  const opp = match.fighters[aiSide === 1 ? 1 : 0];
  const dist = opp.x - me.x;
  const absDist = Math.abs(dist);
  const inp = { left: false, right: false, jump: false, block: false, punch: false, kick: false, special: false };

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

  const aggression = difficulty === 'master' ? 0.14 : difficulty === 'warrior' ? 0.085 : 0.045;
  const blockSkill = difficulty === 'master' ? 0.65 : difficulty === 'warrior' ? 0.38 : 0.15;

  // Dodge or block incoming projectiles
  const incoming = match.projectiles.find(
    (p) => p.ownerSide !== aiSide && Math.abs(p.x - me.x) < 130
  );
  if (incoming) {
    if (incoming.subtype !== 'thunder_bolt' && Math.random() < blockSkill * 0.45 && me.onGround) {
      inp.jump = true;
      return inp;
    }
    if (Math.random() < blockSkill) {
      inp.block = true;
      return inp;
    }
  }

  // Block melee if opponent is attacking close
  if (absDist < 105 && (opp.state === 'punch' || opp.state === 'kick') && Math.random() < blockSkill) {
    inp.block = true;
    return inp;
  }

  // Special move at mid/long range when meter ready
  if (me.superMeter >= 40 && absDist > 130 && absDist < 520 && Math.random() < aggression * 0.45) {
    inp.special = true;
    return inp;
  }

  // Close range attacks
  if (absDist < 94) {
    if (Math.random() < aggression) {
      if (Math.random() < 0.55) inp.punch = true;
      else inp.kick = true;
      return inp;
    }
    // Slight spacing dance
    if (Math.sin(match.tick * 0.07) > 0.55) {
      inp.left = dist > 0;
      inp.right = dist < 0;
    }
    return inp;
  }

  // Approach opponent
  if (absDist >= 94) {
    inp.left = dist < 0;
    inp.right = dist > 0;
    if (absDist < 220 && Math.random() < 0.014 && me.onGround) {
      inp.jump = true;
    }
  }

  return inp;
}
