import { ARENA_STAGES, ARCHETYPES } from '@shared/constants.js';
import { ARENA_H, ARENA_W, FPS, GROUND_Y } from '@shared/combatCore.js';
import { drawPixelFighter } from './pixelSprites.js';

export class ArenaFxState {
  constructor() {
    this.particles = [];
    this.floatingTexts = [];
    this.shake = 0;
    this.drainHp = [1, 1]; // normalized delayed damage bars for P1 & P2
  }

  spawnHitParticles(x, y, color, count = 14, speed = 5.5) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.5 + Math.random() * speed;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 1.5,
        size: 3 + Math.floor(Math.random() * 4),
        color: i % 3 === 0 ? '#ffffff' : color,
        life: 18 + Math.floor(Math.random() * 18),
        maxLife: 36,
      });
    }
  }

  addFloatingText(x, y, text, color = '#ffd000', scale = 1) {
    this.floatingTexts.push({
      x,
      y,
      text,
      color,
      scale,
      life: 48,
      maxLife: 48,
    });
  }

  processEvents(events = [], sfx = null) {
    for (const ev of events) {
      if (ev.type === 'hit') {
        this.spawnHitParticles(ev.x, ev.y, ev.blocked ? '#00f0ff' : ev.color, ev.heavy ? 20 : 11, ev.heavy ? 7 : 4.8);
        this.shake = Math.max(this.shake, ev.heavy || ev.crit ? 9 : 4);
        const label = ev.blocked ? `BLOCK -${ev.damage}` : ev.crit ? `CRIT! -${ev.damage}` : `-${ev.damage}`;
        this.addFloatingText(
          ev.x,
          ev.y - 16,
          label,
          ev.blocked ? '#00f0ff' : ev.crit ? '#ffd000' : '#ff2a85',
          ev.crit ? 1.25 : 1
        );
        if (ev.combo >= 2) {
          this.addFloatingText(ev.x, ev.y - 42, `${ev.combo} HIT COMBO!`, '#39ff14', 1.15);
        }
        if (sfx) {
          if (ev.blocked) sfx.block();
          else if (ev.heavy) sfx.kick();
          else sfx.punch();
        }
      } else if (ev.type === 'status') {
        this.addFloatingText(ev.x, ev.y - 26, ev.status, ev.color, 1.05);
      } else if (ev.type === 'special') {
        this.spawnHitParticles(ev.x, ev.y, ev.color, 16, 4.5);
        this.addFloatingText(ev.x, ev.y - 52, ev.name, ev.color, 0.95);
        if (sfx) sfx.special();
      } else if (ev.type === 'fight') {
        this.shake = 7;
        if (sfx) sfx.fightGong();
      } else if (ev.type === 'finish_him') {
        this.shake = 12;
        if (sfx) sfx.finishHim();
      } else if (ev.type === 'fatality') {
        this.shake = 22;
        this.spawnHitParticles(ev.x, ev.y, ev.color || '#ff1e3c', 55, 11);
        this.spawnHitParticles(ev.x, ev.y, '#ffd000', 30, 9);
        if (sfx) sfx.fatality();
      } else if (ev.type === 'ko' || ev.type === 'match_end') {
        this.shake = 12;
        if (sfx) sfx.victory();
      }
    }
  }

  step() {
    if (this.shake > 0) this.shake = Math.max(0, this.shake - 0.85);
    this.particles = this.particles.filter((p) => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.25;
      p.life -= 1;
      return p.life > 0;
    });
    this.floatingTexts = this.floatingTexts.filter((t) => {
      t.y -= 1.05;
      t.life -= 1;
      return t.life > 0;
    });
  }
}

function drawStageBackground(ctx, stageId, tick, darkenForFatality = false) {
  const stage = ARENA_STAGES.find((s) => s.id === stageId) || ARENA_STAGES[0];

  // Sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  sky.addColorStop(0, darkenForFatality ? '#030108' : stage.skyTop);
  sky.addColorStop(1, darkenForFatality ? '#14030c' : stage.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, ARENA_W, GROUND_Y);

  // Pixel stars
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  for (let i = 0; i < 34; i++) {
    const sx = (i * 97 + 23) % ARENA_W;
    const sy = (i * 41 + 17) % 160;
    const twinkle = (tick + i * 7) % 40 < 28 ? 2 : 1;
    ctx.fillRect(sx, sy, twinkle, twinkle);
  }

  if (stage.id === 'neon_pit') {
    // Giant pixelated neon blood-gold moon
    const mx = 400;
    const my = 125;
    ctx.fillStyle = darkenForFatality ? '#5c071b' : '#ff2a85';
    ctx.fillRect(mx - 44, my - 44, 88, 88);
    ctx.fillStyle = darkenForFatality ? '#8f0a25' : '#ffd000';
    ctx.fillRect(mx - 36, my - 36, 72, 72);
    // Synthwave horizontal stripes across moon
    ctx.fillStyle = stage.skyBottom;
    for (let s = 0; s < 5; s++) {
      ctx.fillRect(mx - 44, my + 4 + s * 9, 88, 3);
    }

    // Distant cyber skyline silhouettes
    const towers = [40, 110, 185, 250, 520, 600, 680, 745];
    towers.forEach((tx, idx) => {
      const h = 80 + ((idx * 37) % 90);
      ctx.fillStyle = '#0e0620';
      ctx.fillRect(tx, GROUND_Y - 50 - h, 46, h + 50);
      ctx.fillStyle = idx % 2 === 0 ? '#00f0ff66' : '#ff2a8566';
      for (let wy = GROUND_Y - 44 - h; wy < GROUND_Y - 56; wy += 12) {
        ctx.fillRect(tx + 8, wy, 8, 5);
        ctx.fillRect(tx + 26, wy, 8, 5);
      }
    });

    // Bridge pillars & neon rails
    ctx.fillStyle = '#1c1033';
    ctx.fillRect(0, GROUND_Y - 26, ARENA_W, 26);
    ctx.fillStyle = '#00f0ff';
    ctx.fillRect(0, GROUND_Y - 26, ARENA_W, 3);
    for (let bx = 30; bx < ARENA_W; bx += 95) {
      ctx.fillStyle = '#2c184d';
      ctx.fillRect(bx, GROUND_Y - 54, 16, 54);
      ctx.fillStyle = (tick + bx) % 40 < 20 ? '#ff2a85' : '#ffd000';
      ctx.fillRect(bx + 4, GROUND_Y - 50, 8, 8);
    }
  } else if (stage.id === 'cyber_dojo') {
    // Glowing Neon Torii Temple Gate
    ctx.fillStyle = '#0c1f33';
    ctx.fillRect(140, 120, 22, GROUND_Y - 120);
    ctx.fillRect(638, 120, 22, GROUND_Y - 120);
    ctx.fillRect(105, 115, 590, 18);
    ctx.fillRect(128, 148, 544, 12);
    ctx.fillStyle = '#00f0ff';
    ctx.fillRect(105, 115, 590, 4);
    ctx.fillRect(140, 133, 4, GROUND_Y - 133);
    ctx.fillRect(656, 133, 4, GROUND_Y - 133);

    // Floating holographic lantern panels
    [250, 400, 550].forEach((lx, i) => {
      const bob = Math.sin(tick * 0.06 + i) * 4;
      ctx.fillStyle = '#091a2e';
      ctx.fillRect(lx - 18, 175 + bob, 36, 46);
      ctx.strokeStyle = i === 1 ? '#39ff14' : '#00f0ff';
      ctx.lineWidth = 2;
      ctx.strokeRect(lx - 18, 175 + bob, 36, 46);
      ctx.fillStyle = i === 1 ? '#39ff14' : '#00f0ff';
      ctx.fillRect(lx - 8, 190 + bob, 16, 4);
      ctx.fillRect(lx - 4, 200 + bob, 8, 12);
    });
  } else {
    // Nether Forge — Volcanic lava & runic obsidian pillars
    const lavaGlow = 0.65 + 0.35 * Math.sin(tick * 0.09);
    ctx.fillStyle = `rgba(255, 80, 0, ${lavaGlow * 0.45})`;
    ctx.fillRect(0, GROUND_Y - 64, ARENA_W, 64);

    // Pillars with glowing runes
    [90, 260, 520, 690].forEach((px, i) => {
      ctx.fillStyle = '#1b090c';
      ctx.fillRect(px, 95, 34, GROUND_Y - 95);
      ctx.fillStyle = i % 2 === 0 ? '#ff6d00' : '#ffd000';
      for (let ry = 120; ry < GROUND_Y - 40; ry += 32) {
        ctx.fillRect(px + 12, ry, 10, 12);
      }
    });

    // Animated lava surface behind arena floor
    for (let lx = 0; lx < ARENA_W; lx += 24) {
      const h = 8 + Math.sin(tick * 0.1 + lx * 0.05) * 4;
      ctx.fillStyle = '#ff3d00';
      ctx.fillRect(lx, GROUND_Y - h, 24, h);
      ctx.fillStyle = '#ffd000';
      ctx.fillRect(lx + 4, GROUND_Y - h, 10, 3);
    }
  }

  // Perspective Arcade Floor + Neon Grid
  ctx.fillStyle = stage.floorColor;
  ctx.fillRect(0, GROUND_Y, ARENA_W, ARENA_H - GROUND_Y);

  // Horizon bright line
  ctx.fillStyle = stage.gridColor;
  ctx.fillRect(0, GROUND_Y, ARENA_W, 3);

  ctx.save();
  ctx.strokeStyle = `${stage.gridColor}55`;
  ctx.lineWidth = 2;
  // Horizontal floor lines
  for (let fy = GROUND_Y + 14; fy < ARENA_H; fy += 16) {
    ctx.beginPath();
    ctx.moveTo(0, fy);
    ctx.lineTo(ARENA_W, fy);
    ctx.stroke();
  }
  // Perspective vertical rays
  for (let i = -8; i <= 8; i++) {
    ctx.beginPath();
    ctx.moveTo(ARENA_W / 2 + i * 50, GROUND_Y);
    ctx.lineTo(ARENA_W / 2 + i * 115, ARENA_H);
    ctx.stroke();
  }
  ctx.restore();
}

function drawProjectiles(ctx, projectiles, tick) {
  for (const p of projectiles) {
    ctx.save();
    if (p.subtype === 'thunder_bolt') {
      if (p.delay > 0) {
        // Telegraph warning zone
        ctx.globalAlpha = 0.45 + 0.35 * Math.sin(tick * 0.8);
        ctx.fillStyle = '#00f0ff';
        ctx.fillRect(p.x - 16, GROUND_Y - 12, 32, 12);
        ctx.fillRect(p.x - 2, 70, 4, GROUND_Y - 70);
      } else {
        // Jagged neon lightning bolt from the heavens!
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = p.overdrive ? 10 : 6;
        ctx.shadowColor = '#00f0ff';
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.moveTo(p.x, 40);
        for (let y = 70; y <= GROUND_Y; y += 34) {
          const jitter = Math.sin(tick * 2.1 + y) * 18;
          ctx.lineTo(p.x + jitter, y);
        }
        ctx.stroke();
        ctx.fillStyle = '#00f0ff';
        ctx.fillRect(p.x - p.radius, GROUND_Y - 18, p.radius * 2, 18);
      }
    } else if (p.subtype === 'fire_spear') {
      // Glowing chain connecting caster origin to spearhead!
      ctx.strokeStyle = '#ffbe0b';
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.moveTo(p.originX || p.x - 80, p.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.setLineDash([]);
      // Blazing spearhead
      ctx.fillStyle = '#ff2a00';
      ctx.fillRect(p.x - 14, p.y - 9, 28, 18);
      ctx.fillStyle = '#ffd000';
      ctx.fillRect(p.x - 8, p.y - 5, 18, 10);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(p.x - 2, p.y - 2, 10, 4);
    } else if (p.subtype === 'ice_freeze') {
      ctx.fillStyle = '#0066ff';
      ctx.fillRect(p.x - 18, p.y - 18, 36, 36);
      ctx.fillStyle = '#00f0ff';
      ctx.fillRect(p.x - 12, p.y - 12, 24, 24);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(p.x - 5, p.y - 5, 10, 10);
    } else if (p.subtype === 'neon_fans') {
      ctx.translate(p.x, p.y);
      ctx.rotate(tick * 0.45);
      ctx.fillStyle = p.color;
      ctx.fillRect(-16, -6, 32, 12);
      ctx.fillStyle = p.accent;
      ctx.fillRect(-6, -16, 12, 32);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-4, -4, 8, 8);
    } else {
      // dragon_wave
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 20, p.y - 14, 40, 28);
      ctx.fillStyle = '#ff9500';
      ctx.fillRect(p.x - 14, p.y - 9, 28, 18);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(p.x - 6, p.y - 5, 14, 10);
    }
    ctx.restore();
  }
}

function drawHud(ctx, match, fx, lang = 'it') {
  const [f1, f2] = match.fighters;
  const barW = 300;
  const barH = 22;
  const topY = 26;

  // Smooth delayed damage bar
  const p1Pct = Math.max(0, f1.hp / f1.maxHp);
  const p2Pct = Math.max(0, f2.hp / f2.maxHp);
  fx.drainHp[0] += (p1Pct - fx.drainHp[0]) * 0.08;
  fx.drainHp[1] += (p2Pct - fx.drainHp[1]) * 0.08;

  const drawFighterBar = (fighter, pct, drainPct, isLeft) => {
    const x = isLeft ? 28 : ARENA_W - 28 - barW;
    const arch = ARCHETYPES[fighter.archetype] || ARCHETYPES.scorch_wraith;

    // Name & Rank
    ctx.font = 'bold 12px "Press Start 2P", monospace';
    ctx.textAlign = isLeft ? 'left' : 'right';
    ctx.fillStyle = '#04020a';
    ctx.fillText(fighter.name, isLeft ? x + 2 : x + barW + 2, topY - 6);
    ctx.fillStyle = arch.primaryColor;
    ctx.fillText(fighter.name, isLeft ? x : x + barW, topY - 8);

    // HP Bar Frame
    ctx.fillStyle = '#090414';
    ctx.fillRect(x - 2, topY - 2, barW + 4, barH + 4);
    ctx.strokeStyle = '#ffd000';
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 2, topY - 2, barW + 4, barH + 4);

    // Delayed drain bar (blood red)
    const drainW = Math.round(barW * Math.max(pct, drainPct));
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(isLeft ? x : x + (barW - drainW), topY, drainW, barH);

    // Active HP fill (green -> gold -> neon red)
    const hpW = Math.round(barW * pct);
    const hpColor = pct > 0.5 ? '#39ff14' : pct > 0.25 ? '#ffd000' : '#ff1e3c';
    ctx.fillStyle = hpColor;
    ctx.fillRect(isLeft ? x : x + (barW - hpW), topY, hpW, barH);

    // Top highlight shine
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(isLeft ? x : x + (barW - hpW), topY, hpW, 5);

    // HP numeric overlay
    ctx.font = 'bold 9px "Press Start 2P", monospace';
    ctx.textAlign = isLeft ? 'left' : 'right';
    ctx.fillStyle = '#05020d';
    ctx.fillText(`${Math.ceil(fighter.hp)}/${fighter.maxHp}`, isLeft ? x + 6 : x + barW - 6, topY + 15);

    // Super Meter below HP
    const superY = topY + barH + 7;
    const superW = 210;
    const sx = isLeft ? x : x + (barW - superW);
    const superReady = fighter.superMeter >= 35;
    ctx.fillStyle = '#090414';
    ctx.fillRect(sx, superY, superW, 9);
    ctx.strokeStyle = superReady ? '#00f0ff' : '#36235e';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(sx, superY, superW, 9);

    const fillW = Math.round((superW * fighter.superMeter) / 100);
    ctx.fillStyle = fighter.superMeter >= 95 ? '#ffd000' : superReady ? '#00f0ff' : '#6366f1';
    ctx.fillRect(isLeft ? sx : sx + (superW - fillW), superY, fillW, 9);

    // Round Victory Medallions
    const orbY = superY + 4;
    for (let r = 0; r < 2; r++) {
      const ox = isLeft ? sx + superW + 14 + r * 18 : sx - 14 - r * 18;
      const won = fighter.roundsWon > r;
      ctx.fillStyle = won ? '#ffd000' : '#1b1136';
      ctx.fillRect(ox - 6, orbY - 5, 12, 12);
      ctx.strokeStyle = won ? '#ff2a85' : '#4c357d';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(ox - 6, orbY - 5, 12, 12);
    }

    // Active Combo Counter
    if (fighter.comboCount >= 2) {
      ctx.font = 'bold 12px "Press Start 2P", monospace';
      ctx.textAlign = isLeft ? 'left' : 'right';
      ctx.fillStyle = '#ffd000';
      ctx.fillText(`${fighter.comboCount} HITS!`, isLeft ? x : x + barW, superY + 30);
    }
  };

  drawFighterBar(f1, p1Pct, fx.drainHp[0], true);
  drawFighterBar(f2, p2Pct, fx.drainHp[1], false);

  // Center Timer Box
  const secs = Math.ceil(match.roundTimer / FPS);
  ctx.fillStyle = '#090414';
  ctx.fillRect(ARENA_W / 2 - 32, 14, 64, 42);
  ctx.strokeStyle = '#ff2a85';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(ARENA_W / 2 - 32, 14, 64, 42);

  ctx.font = 'bold 20px "Press Start 2P", monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = secs <= 15 ? '#ff1e3c' : '#ffd000';
  ctx.fillText(String(secs).padStart(2, '0'), ARENA_W / 2, 44);

  // Center Arcade Banners (ROUND 1 / FIGHT! / FINISH HIM! / FATALITY!)
  if (match.bannerText) {
    ctx.save();
    ctx.textAlign = 'center';
    const isDanger = match.phase === 'finish_him' || match.phase === 'fatality_fx';
    const pulse = isDanger ? 1 + Math.sin(match.tick * 0.35) * 0.06 : 1;
    ctx.translate(ARENA_W / 2, 175);
    ctx.scale(pulse, pulse);

    ctx.font = 'bold 34px "Press Start 2P", monospace';
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#090212';
    ctx.strokeText(match.bannerText, 0, 0);
    ctx.fillStyle = isDanger ? '#ff1e3c' : '#ffd000';
    ctx.fillText(match.bannerText, 0, 0);

    if (match.subBannerText) {
      const displaySubBanner =
        lang === 'en' && match.subBannerText === 'PREMI SPECIALE PER FATALITY!'
          ? 'PRESS SPECIAL FOR FATALITY!'
          : match.subBannerText;
      ctx.font = 'bold 12px "Press Start 2P", monospace';
      ctx.lineWidth = 4;
      ctx.strokeText(displaySubBanner, 0, 30);
      ctx.fillStyle = isDanger ? '#ffd000' : '#00f0ff';
      ctx.fillText(displaySubBanner, 0, 30);
    }
    ctx.restore();
  }
}

export function renderArenaFrame(ctx, match, fx, lang = 'it') {
  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Screen shake
  if (fx.shake > 0.4) {
    const sx = (Math.random() - 0.5) * fx.shake * 2;
    const sy = (Math.random() - 0.5) * fx.shake * 1.5;
    ctx.translate(Math.round(sx), Math.round(sy));
  }

  const isFatality = match.phase === 'fatality_fx';
  drawStageBackground(ctx, match.stage, match.tick, isFatality);

  // Cinematic vertical neon laser pillar during Fatality!
  if (isFatality) {
    const victim = match.fighters[match.fatalityVictimSide === 1 ? 0 : 1];
    ctx.save();
    ctx.globalAlpha = 0.5 + 0.35 * Math.sin(match.tick * 0.6);
    ctx.fillStyle = '#ff1e3c';
    ctx.fillRect(victim.x - 42, 0, 84, GROUND_Y);
    ctx.fillStyle = '#ffd000';
    ctx.fillRect(victim.x - 16, 0, 32, GROUND_Y);
    ctx.restore();
  }

  // Draw fighters (3x high-definition 16-bit sprites, larger & punchier in combat!)
  for (const fighter of match.fighters) {
    drawPixelFighter(ctx, { ...fighter, scale: 4.35 }, { heroAura: Boolean(fighter.stats?.hasAura || fighter.stats?.hasOverdrive) });
  }

  // Draw special projectiles
  drawProjectiles(ctx, match.projectiles, match.tick);

  // Draw pixel particles
  for (const p of fx.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    ctx.restore();
  }

  // Draw floating damage / combo texts
  for (const t of fx.floatingTexts) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, t.life / 18);
    ctx.font = `bold ${Math.round(11 * t.scale)}px "Press Start 2P", monospace`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#06020d';
    ctx.strokeText(t.text, Math.round(t.x), Math.round(t.y));
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, Math.round(t.x), Math.round(t.y));
    ctx.restore();
  }

  ctx.restore();

  // Draw Mortal Kombat HUD overlay outside camera hit-shake so names/HP bars never clip!
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  drawHud(ctx, match, fx, lang);
  ctx.restore();
}
