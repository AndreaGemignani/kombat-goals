import { ARENA_STAGES, ARCHETYPES, getEffectiveArchetypePalette } from '@shared/constants.js';
import {
  ARENA_H,
  ARENA_W,
  FPS,
  GROUND_Y,
  LEFT_BOUND,
  RIGHT_BOUND,
  WORLD_W,
} from '@shared/combatCore.js';
import { drawPixelFighter } from './pixelSprites.js';

export class ArenaFxState {
  constructor() {
    this.particles = [];
    this.floatingTexts = [];
    this.afterimages = [];
    this.shockwaves = [];
    this.floorMarks = [];
    this.shake = 0;
    this.flashAlpha = 0;
    this.flashColor = '#ffffff';
    this.toastyTimer = 0;
    this.drainHp = [1, 1]; // normalized delayed damage bars for P1 & P2
  }

  spawnShockwave(x, y, color = '#ffd000', maxRadius = 68) {
    if (this.shockwaves.length > 6) this.shockwaves.shift();
    this.shockwaves.push({ x, y, r: 10, maxR: maxRadius, color, life: 18, maxLife: 18 });
  }

  spawnFloorMark(x, color = '#991b1b') {
    if (this.floorMarks.length > 14) this.floorMarks.shift();
    this.floorMarks.push({
      x: x + (Math.random() - 0.5) * 28,
      w: 8 + Math.floor(Math.random() * 14),
      color,
      life: 240,
      maxLife: 240,
    });
  }

  triggerFlash(color = '#ffffff', alpha = 0.34) {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
  }

  spawnHitParticles(x, y, color, count = 14, speed = 5.5) {
    // Hard particle cap (<= 85) keeps mobile GPUs locked at 60 FPS even during Fatalities!
    const room = Math.max(0, 85 - this.particles.length);
    const n = Math.min(count, room);
    for (let i = 0; i < n; i++) {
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
      life: 52,
      maxLife: 52,
    });
  }

  spawnAfterimage(x, y, facing, archetype, color) {
    this.afterimages.push({
      x,
      y,
      facing,
      archetype,
      color,
      life: 14,
      maxLife: 14,
    });
  }

  processEvents(events = [], sfx = null) {
    for (const ev of events) {
      if (ev.type === 'hit') {
        // Classic MK neon-crimson impact splatter + elemental hit sparks!
        this.spawnHitParticles(
          ev.x,
          ev.y,
          ev.blocked ? '#00f0ff' : ev.shatter ? '#aef9ff' : ev.color,
          ev.heavy ? 22 : 12,
          ev.heavy ? 7.8 : 4.8
        );
        if (!ev.blocked) {
          // Subtle retro MK crimson impact sparks + fading floor drop!
          this.spawnHitParticles(ev.x, ev.y, ev.shatter ? '#00f0ff' : '#ff1e3c', ev.heavy ? 9 : 4, 6.2);
          if (ev.heavy || ev.crit) {
            this.spawnFloorMark(ev.x, ev.shatter ? '#00f0ff' : '#dc2626');
            this.spawnShockwave(ev.x, ev.y, ev.shatter ? '#00f0ff' : ev.crit ? '#ffd000' : ev.color, ev.heavy ? 64 : 44);
          }
          if (ev.callout === 'UPPERCUT!' || ev.shatter || ev.callout === 'ROUNDHOUSE!') {
            this.triggerFlash(ev.shatter ? '#00f0ff' : '#ffd000', 0.24);
          }
        }
        this.shake = Math.max(this.shake, ev.heavy || ev.crit ? 11 : 4.5);
        const label = ev.blocked ? `BLOCK -${ev.damage}` : ev.crit ? `CRIT! -${ev.damage}` : `-${ev.damage}`;
        this.addFloatingText(
          ev.x,
          ev.y - 16,
          label,
          ev.blocked ? '#00f0ff' : ev.crit ? '#ffd000' : '#ff2a85',
          ev.crit ? 1.28 : 1
        );
        if (ev.callout) {
          this.addFloatingText(ev.x, ev.y - 46, ev.callout, '#ffd000', 1.22);
        } else if (ev.combo >= 2) {
          const praise = ev.combo >= 5 ? 'BRUTAL!' : ev.combo >= 4 ? 'SUPERB!' : '';
          this.addFloatingText(
            ev.x,
            ev.y - 44,
            `${ev.combo} HIT COMBO!${praise ? ` ${praise}` : ''}`,
            ev.combo >= 4 ? '#ffd000' : '#39ff14',
            ev.combo >= 4 ? 1.25 : 1.15
          );
        }
        if (sfx) {
          if (ev.blocked) sfx.block();
          else if (ev.shatter) sfx.iceShatter?.();
          else if (ev.callout === 'UPPERCUT!') sfx.uppercut?.();
          else if (ev.callout === 'ROUNDHOUSE!') sfx.roundhouse?.();
          else if (ev.callout === 'BODY SLAM!') sfx.slam?.();
          else if (ev.callout === 'SWEEP!' || ev.callout === 'GUARD BREAK!') sfx.sweep?.();
          else if (ev.heavy) sfx.kick();
          else sfx.punch();
          if (ev.combo === 4) sfx.announce?.('impressive');
          else if (ev.combo === 6) sfx.announce?.('superb');
        }
      } else if (ev.type === 'toasty') {
        this.toastyTimer = 85;
        if (sfx) {
          sfx.toasty?.();
        }
      } else if (ev.type === 'breaker') {
        this.shake = 16;
        this.triggerFlash('#ffd000', 0.42);
        this.spawnShockwave(ev.x, ev.y, '#ffd000', 110);
        this.spawnHitParticles(ev.x, ev.y, '#ffd000', 26, 9.5);
        this.addFloatingText(ev.x, ev.y - 54, '💥 KOMBAT BREAKER!', '#ffd000', 1.3);
        if (sfx) {
          sfx.breaker?.();
          sfx.announce?.('breaker');
        }
      } else if (ev.type === 'throw' || ev.type === 'slam') {
        this.shake = Math.max(this.shake, ev.type === 'throw' ? 12 : 7);
        this.spawnShockwave(ev.x, GROUND_Y - 6, '#ffd000', 54);
        this.spawnHitParticles(ev.x, GROUND_Y - 10, '#cbd5e1', 12, 5.2);
        if (sfx && ev.type === 'throw') sfx.slam?.();
      } else if (ev.type === 'roundhouse') {
        this.spawnHitParticles(ev.x, ev.y, '#ffd000', 10, 5.4);
        if (sfx) sfx.roundhouse?.();
      } else if (ev.type === 'dash') {
        const arch = ARCHETYPES[ev.archetype] || ARCHETYPES.scorch_wraith;
        this.spawnAfterimage(ev.x, ev.y, ev.facing, ev.archetype, arch.primaryColor);
        this.spawnHitParticles(ev.x, ev.y - 26, arch.accentColor || '#00f0ff', 7, 3.6);
        if (sfx) sfx.dash?.();
      } else if (ev.type === 'sweep') {
        if (sfx) sfx.sweep?.();
      } else if (ev.type === 'uppercut') {
        this.spawnHitParticles(ev.x, ev.y, '#ffd000', 14, 5.8);
        if (sfx) sfx.uppercut?.();
      } else if (ev.type === 'status') {
        this.addFloatingText(ev.x, ev.y - 26, ev.status, ev.color, 1.08);
        if (ev.status === 'GET OVER HERE!' && sfx) {
          sfx.announce?.('get_over_here');
        }
      } else if (ev.type === 'special') {
        this.spawnHitParticles(ev.x, ev.y, ev.color, 18, 5.2);
        this.spawnShockwave(ev.x, ev.y, ev.color, 58);
        this.addFloatingText(ev.x, ev.y - 52, ev.name, ev.color, 0.98);
        if (sfx) {
          if (ev.subtype === 'hellport' || ev.subtype === 'phase_slash') sfx.teleport?.();
          else sfx.special();
        }
      } else if (ev.type === 'round_start') {
        if (sfx) {
          const cue = ev.round >= 3 ? 'final' : ev.round === 2 ? 'round2' : 'round1';
          sfx.announce?.(cue);
        }
      } else if (ev.type === 'fight') {
        this.shake = 8;
        this.triggerFlash('#ffd000', 0.2);
        if (sfx) {
          sfx.fightGong();
          sfx.announce?.('fight');
        }
      } else if (ev.type === 'finish_him') {
        this.shake = 13;
        this.triggerFlash('#ff1e3c', 0.3);
        if (sfx) {
          sfx.finishHim();
          sfx.announce?.('finish_him');
        }
      } else if (ev.type === 'fatality') {
        this.shake = 24;
        this.triggerFlash('#ff1e3c', 0.55);
        this.spawnShockwave(ev.x, ev.y, ev.color || '#ff1e3c', 130);
        this.spawnHitParticles(ev.x, ev.y, ev.color || '#ff1e3c', 55, 11.5);
        this.spawnHitParticles(ev.x, ev.y, '#ffd000', 30, 9);
        if (sfx) {
          sfx.fatality();
          sfx.announce?.('fatality');
        }
      } else if (ev.type === 'ko' || ev.type === 'match_end') {
        this.shake = 12;
        if (sfx) {
          sfx.victory();
          if (ev.flawless) sfx.announce?.('flawless');
          else if (!ev.fatality) sfx.announce?.('ko');
        }
      }
    }
  }

  step() {
    if (this.shake > 0) this.shake = Math.max(0, this.shake - 0.85);
    if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - 0.032);
    if (this.toastyTimer > 0) this.toastyTimer -= 1;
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
    this.afterimages = this.afterimages.filter((a) => {
      a.life -= 1;
      return a.life > 0;
    });
    this.shockwaves = this.shockwaves.filter((s) => {
      s.life -= 1;
      s.r = s.maxR * (1 - s.life / s.maxLife);
      return s.life > 0;
    });
    this.floorMarks = this.floorMarks.filter((m) => {
      m.life -= 1;
      return m.life > 0;
    });
  }
}

function drawStageBackground(ctx, stageId, tick, camX, darkenForFatality = false) {
  const stage = ARENA_STAGES.find((s) => s.id === stageId) || ARENA_STAGES[0];

  // 1. Sky gradient (viewport space)
  const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  sky.addColorStop(0, darkenForFatality ? '#030108' : stage.skyTop);
  sky.addColorStop(1, darkenForFatality ? '#14030c' : stage.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, ARENA_W, GROUND_Y);

  // 2. Slow Parallax Pixel Stars (0.18x camera)
  const starOffset = camX * 0.18;
  ctx.fillStyle = 'rgba(255,255,255,0.48)';
  for (let i = 0; i < 48; i++) {
    const sx = ((i * 97 + 23) % (ARENA_W + 240)) - starOffset * 0.5;
    const sy = (i * 41 + 17) % 165;
    const twinkle = (tick + i * 7) % 40 < 28 ? 2 : 1;
    ctx.fillRect(Math.round(sx), sy, twinkle, twinkle);
  }

  // 3. Mid-depth Parallax Landmarks + Full World Stage Layer
  const farShift = Math.round(camX * 0.42);

  if (stage.id === 'neon_pit') {
    // Giant pixelated neon blood-gold moon (0.2x parallax)
    const mx = Math.round(ARENA_W / 2 - (camX - (WORLD_W - ARENA_W) / 2) * 0.22);
    const my = 122;
    ctx.fillStyle = darkenForFatality ? '#5c071b' : '#ff2a85';
    ctx.fillRect(mx - 48, my - 48, 96, 96);
    ctx.fillStyle = darkenForFatality ? '#8f0a25' : '#ffd000';
    ctx.fillRect(mx - 39, my - 39, 78, 78);
    ctx.fillStyle = stage.skyBottom;
    for (let s = 0; s < 5; s++) {
      ctx.fillRect(mx - 48, my + 4 + s * 9, 96, 3);
    }

    // Panoramic distant cyber skyline silhouettes across full world!
    const towers = [30, 105, 190, 270, 360, 480, 595, 690, 785, 895, 995, 1090, 1185];
    towers.forEach((tx, idx) => {
      const drawX = tx - farShift;
      if (drawX < -70 || drawX > ARENA_W + 70) return;
      const h = 76 + ((idx * 37) % 96);
      ctx.fillStyle = '#0e0620';
      ctx.fillRect(drawX, GROUND_Y - 50 - h, 48, h + 50);
      ctx.fillStyle = idx % 2 === 0 ? '#00f0ff66' : '#ff2a8566';
      for (let wy = GROUND_Y - 44 - h; wy < GROUND_Y - 56; wy += 12) {
        ctx.fillRect(drawX + 8, wy, 8, 5);
        ctx.fillRect(drawX + 28, wy, 8, 5);
      }
    });

    // World-space Bridge pillars & neon rails (1.0x camera)
    ctx.save();
    ctx.translate(-Math.round(camX), 0);
    ctx.fillStyle = '#1c1033';
    ctx.fillRect(0, GROUND_Y - 26, WORLD_W, 26);
    ctx.fillStyle = '#00f0ff';
    ctx.fillRect(0, GROUND_Y - 26, WORLD_W, 3);
    for (let bx = 30; bx < WORLD_W; bx += 96) {
      ctx.fillStyle = '#2c184d';
      ctx.fillRect(bx, GROUND_Y - 56, 16, 56);
      ctx.fillStyle = (tick + bx) % 40 < 20 ? '#ff2a85' : '#ffd000';
      ctx.fillRect(bx + 4, GROUND_Y - 51, 8, 8);
    }
    ctx.restore();
  } else if (stage.id === 'cyber_dojo') {
    // Panoramic Glowing Neon Torii Temple Gates (mid-parallax)
    ctx.save();
    ctx.translate(-farShift, 0);
    [220, 780].forEach((gx) => {
      ctx.fillStyle = '#0c1f33';
      ctx.fillRect(gx, 120, 22, GROUND_Y - 120);
      ctx.fillRect(gx + 340, 120, 22, GROUND_Y - 120);
      ctx.fillRect(gx - 30, 114, 422, 18);
      ctx.fillRect(gx - 10, 146, 382, 12);
      ctx.fillStyle = '#00f0ff';
      ctx.fillRect(gx - 30, 114, 422, 4);
      ctx.fillRect(gx, 132, 4, GROUND_Y - 132);
      ctx.fillRect(gx + 358, 132, 4, GROUND_Y - 132);
    });
    ctx.restore();

    // World-space floating holographic lanterns
    ctx.save();
    ctx.translate(-Math.round(camX), 0);
    [240, 460, 680, 900, 1120].forEach((lx, i) => {
      const bob = Math.sin(tick * 0.06 + i) * 4;
      ctx.fillStyle = '#091a2e';
      ctx.fillRect(lx - 18, 175 + bob, 36, 46);
      ctx.strokeStyle = i % 2 === 1 ? '#39ff14' : '#00f0ff';
      ctx.lineWidth = 2;
      ctx.strokeRect(lx - 18, 175 + bob, 36, 46);
      ctx.fillStyle = i % 2 === 1 ? '#39ff14' : '#00f0ff';
      ctx.fillRect(lx - 8, 190 + bob, 16, 4);
      ctx.fillRect(lx - 4, 200 + bob, 8, 12);
    });
    ctx.restore();
  } else {
    // Nether Forge — Volcanic lava & runic obsidian pillars across panoramic stage
    const lavaGlow = 0.65 + 0.35 * Math.sin(tick * 0.09);
    ctx.fillStyle = `rgba(255, 80, 0, ${lavaGlow * 0.45})`;
    ctx.fillRect(0, GROUND_Y - 64, ARENA_W, 64);

    ctx.save();
    ctx.translate(-farShift, 0);
    [90, 290, 510, 740, 960, 1180].forEach((px, i) => {
      ctx.fillStyle = '#1b090c';
      ctx.fillRect(px, 92, 36, GROUND_Y - 92);
      ctx.fillStyle = i % 2 === 0 ? '#ff6d00' : '#ffd000';
      for (let ry = 118; ry < GROUND_Y - 40; ry += 32) {
        ctx.fillRect(px + 13, ry, 10, 12);
      }
    });
    ctx.restore();

    ctx.save();
    ctx.translate(-Math.round(camX), 0);
    for (let lx = 0; lx < WORLD_W; lx += 24) {
      const h = 8 + Math.sin(tick * 0.1 + lx * 0.05) * 4;
      ctx.fillStyle = '#ff3d00';
      ctx.fillRect(lx, GROUND_Y - h, 24, h);
      ctx.fillStyle = '#ffd000';
      ctx.fillRect(lx + 4, GROUND_Y - h, 10, 3);
    }
    ctx.restore();
  }

  // 4. Perspective Scrolling Arcade Floor + Neon Grid (World Space!)
  ctx.fillStyle = stage.floorColor;
  ctx.fillRect(0, GROUND_Y, ARENA_W, ARENA_H - GROUND_Y);

  ctx.fillStyle = stage.gridColor;
  ctx.fillRect(0, GROUND_Y, ARENA_W, 3);

  ctx.save();
  ctx.strokeStyle = `${stage.gridColor}55`;
  ctx.lineWidth = 2;
  // Horizontal floor depth lines
  for (let fy = GROUND_Y + 14; fy < ARENA_H; fy += 16) {
    ctx.beginPath();
    ctx.moveTo(0, fy);
    ctx.lineTo(ARENA_W, fy);
    ctx.stroke();
  }
  // Scrolling perspective vertical rays tied to world X!
  const vanishX = ARENA_W / 2;
  for (let wx = 0; wx <= WORLD_W; wx += 72) {
    const sx = wx - camX;
    if (sx < -160 || sx > ARENA_W + 160) continue;
    const bottomX = vanishX + (sx - vanishX) * 2.15;
    ctx.beginPath();
    ctx.moveTo(sx, GROUND_Y);
    ctx.lineTo(bottomX, ARENA_H);
    ctx.stroke();
  }

  // Glowing Arena Corner Boundary Markers (LEFT_BOUND & RIGHT_BOUND)
  ctx.translate(-Math.round(camX), 0);
  [LEFT_BOUND - 24, RIGHT_BOUND + 12].forEach((bx) => {
    ctx.fillStyle = '#ff2a85';
    ctx.fillRect(bx, GROUND_Y - 120, 10, 120);
    ctx.fillStyle = '#ffd000';
    ctx.fillRect(bx + 3, GROUND_Y - 116, 4, 112);
  });
  ctx.restore();
}

function drawProjectiles(ctx, projectiles, tick) {
  for (const p of projectiles) {
    ctx.save();
    if (p.subtype === 'thunder_bolt') {
      if (p.delay > 0) {
        ctx.globalAlpha = 0.45 + 0.35 * Math.sin(tick * 0.8);
        ctx.fillStyle = '#00f0ff';
        ctx.fillRect(p.x - 16, GROUND_Y - 12, 32, 12);
        ctx.fillRect(p.x - 2, 70, 4, GROUND_Y - 70);
      } else {
        // Pure layered pixel strokes (avoids slow mobile shadowBlur software rasterization!)
        ctx.beginPath();
        ctx.moveTo(p.x, 40);
        for (let y = 70; y <= GROUND_Y; y += 34) {
          const jitter = Math.sin(tick * 2.1 + y) * 18;
          ctx.lineTo(p.x + jitter, y);
        }
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.45)';
        ctx.lineWidth = p.overdrive ? 20 : 14;
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = p.overdrive ? 8 : 5;
        ctx.stroke();
        ctx.fillStyle = '#00f0ff';
        ctx.fillRect(p.x - p.radius, GROUND_Y - 18, p.radius * 2, 18);
      }
    } else if (p.subtype === 'fire_spear') {
      ctx.strokeStyle = '#ffbe0b';
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.moveTo(p.originX || p.x - 80, p.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.setLineDash([]);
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
  const barW = 340;
  const barH = 22;
  const topY = 26;

  // Smooth delayed damage bar
  const p1Pct = Math.max(0, f1.hp / f1.maxHp);
  const p2Pct = Math.max(0, f2.hp / f2.maxHp);
  fx.drainHp[0] += (p1Pct - fx.drainHp[0]) * 0.08;
  fx.drainHp[1] += (p2Pct - fx.drainHp[1]) * 0.08;

  const drawFighterBar = (fighter, pct, drainPct, isLeft) => {
    const x = isLeft ? 28 : ARENA_W - 28 - barW;
    const arch = getEffectiveArchetypePalette(fighter.archetype, fighter.skin);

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

    // Active HP fill (green -> gold -> neon red w/ MK Danger pulse below 22% HP!)
    const hpW = Math.round(barW * pct);
    const dangerPulse = pct > 0 && pct <= 0.22 && match.tick % 14 < 7;
    const hpColor = pct > 0.5 ? '#39ff14' : pct > 0.25 ? '#ffd000' : dangerPulse ? '#ffffff' : '#ff1e3c';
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
    const superW = 240;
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
  ctx.fillRect(ARENA_W / 2 - 34, 14, 68, 42);
  ctx.strokeStyle = '#ff2a85';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(ARENA_W / 2 - 34, 14, 68, 42);

  ctx.font = 'bold 20px "Press Start 2P", monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = secs <= 15 ? '#ff1e3c' : '#ffd000';
  ctx.fillText(String(secs).padStart(2, '0'), ARENA_W / 2, 44);

  // Subtle Mini Stage Radar Bar under timer (shows fighter positions on the 1360px stage!)
  const radW = 104;
  const radX = ARENA_W / 2 - radW / 2;
  const radY = 60;
  ctx.fillStyle = 'rgba(8, 4, 18, 0.72)';
  ctx.fillRect(radX, radY, radW, 5);
  const p1Dot = radX + Math.round(((f1.x - LEFT_BOUND) / (RIGHT_BOUND - LEFT_BOUND)) * (radW - 6));
  const p2Dot = radX + Math.round(((f2.x - LEFT_BOUND) / (RIGHT_BOUND - LEFT_BOUND)) * (radW - 6));
  ctx.fillStyle = '#00f0ff';
  ctx.fillRect(p1Dot, radY, 6, 5);
  ctx.fillStyle = '#ff2a85';
  ctx.fillRect(p2Dot, radY, 6, 5);

  if (match.balanced) {
    ctx.font = 'bold 8px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#00f0ff';
    ctx.fillText('⚖ SKILL MATCH', ARENA_W / 2, 78);
  }

  // Center Arcade Banners (ROUND 1 / FIGHT! / FINISH HIM! / FATALITY!)
  if (match.bannerText) {
    ctx.save();
    ctx.textAlign = 'center';
    const isDanger = match.phase === 'finish_him' || match.phase === 'fatality_fx';
    const pulse = isDanger ? 1 + Math.sin(match.tick * 0.35) * 0.06 : 1;
    ctx.translate(ARENA_W / 2, 175);
    ctx.scale(pulse, pulse);

    ctx.font = 'bold 36px "Press Start 2P", monospace';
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
  const camX =
    typeof match.cameraX === 'number'
      ? Math.max(0, Math.min(WORLD_W - ARENA_W, match.cameraX))
      : Math.round((WORLD_W - ARENA_W) / 2);

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Screen shake
  if (fx.shake > 0.4) {
    const sx = (Math.random() - 0.5) * fx.shake * 2;
    const sy = (Math.random() - 0.5) * fx.shake * 1.5;
    ctx.translate(Math.round(sx), Math.round(sy));
  }

  const isFatality = match.phase === 'fatality_fx';
  drawStageBackground(ctx, match.stage, match.tick, camX, isFatality);

  // WORLD SPACE ENTITIES (shifted by -camX!)
  ctx.save();
  ctx.translate(-Math.round(camX), 0);

  // Subtle fading MK impact marks on floor
  for (const m of fx.floorMarks) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.55, (m.life / m.maxLife) * 0.65);
    ctx.fillStyle = m.color;
    ctx.fillRect(Math.round(m.x - m.w / 2), GROUND_Y + 3, m.w, 4);
    ctx.restore();
  }

  // UNIQUE CINEMATIC CLAN FATALITY SEQUENCES (5 distinct MK finishers!)
  if (isFatality) {
    const victim = match.fighters[match.fatalityVictimSide === 1 ? 0 : 1];
    const winner = match.fighters[match.fatalityVictimSide === 1 ? 1 : 0];
    const tick = match.tick;
    ctx.save();
    if (winner.archetype === 'scorch_wraith') {
      // INFERNO OBLITERATION — Giant Hellfire Flame Breath Stream + Blazing Skull Pillar!
      const beamX1 = winner.x + winner.facing * 24;
      const beamX2 = victim.x;
      const minX = Math.min(beamX1, beamX2);
      const span = Math.abs(beamX2 - beamX1);
      ctx.globalAlpha = 0.78 + 0.2 * Math.sin(tick * 0.7);
      ctx.fillStyle = '#ff2a00';
      ctx.fillRect(minX, GROUND_Y - 102, span, 44);
      ctx.fillStyle = '#ffd000';
      ctx.fillRect(minX, GROUND_Y - 90, span, 20);
      ctx.fillStyle = '#ff6d00';
      ctx.fillRect(victim.x - 48, 0, 96, GROUND_Y);
      ctx.fillStyle = '#fff799';
      ctx.fillRect(victim.x - 18, 30, 36, GROUND_Y - 30);
    } else if (winner.archetype === 'zero_frost') {
      // ABSOLUTE ZERO SHATTER — Towering Diamond Cryo Monolith + Shattering Ice Beams!
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = '#0066ff';
      ctx.fillRect(victim.x - 52, GROUND_Y - 185, 104, 185);
      ctx.fillStyle = '#00f0ff';
      ctx.fillRect(victim.x - 36, GROUND_Y - 175, 72, 175);
      ctx.fillStyle = '#ffffff';
      for (let s = 0; s < 6; s++) {
        const ang = tick * 0.14 + s * 1.05;
        ctx.fillRect(victim.x + Math.cos(ang) * 62 - 6, GROUND_Y - 88 + Math.sin(ang) * 62 - 6, 12, 12);
      }
    } else if (winner.archetype === 'raid_volt') {
      // ELDER STORM OVERLOAD — 4 Converging Sky Lightning Bolts + Blinding X-Ray Flash!
      for (let b = -1; b <= 2; b++) {
        const bx = victim.x + (b - 0.5) * 28;
        ctx.beginPath();
        ctx.moveTo(bx, 0);
        for (let y = 30; y <= GROUND_Y; y += 32) {
          ctx.lineTo(victim.x + Math.sin(tick * 1.9 + y + b) * 22, y);
        }
        ctx.strokeStyle = b % 2 === 0 ? '#00f0ff' : '#ffd000';
        ctx.lineWidth = 10;
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 4;
        ctx.stroke();
      }
    } else if (winner.archetype === 'ryu_dragon') {
      // NINE DRAGONS ASCENSION — Giant Pixel Emerald-Gold Arcade Dragon Descending in Flames!
      const bob = Math.sin(tick * 0.35) * 14;
      ctx.fillStyle = '#ff1e42';
      ctx.fillRect(victim.x - 56, 20, 112, GROUND_Y - 20);
      ctx.fillStyle = '#39ff14';
      ctx.fillRect(victim.x - 44, 72 + bob, 88, 66);
      ctx.fillStyle = '#ffd000';
      ctx.fillRect(victim.x - 32, 86 + bob, 20, 14);
      ctx.fillRect(victim.x + 12, 86 + bob, 20, 14);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(victim.x - 24, 118 + bob, 48, 12);
    } else {
      // CYBER-BLADE HYPER BLADE VORTEX — Spinning Neon Blade Cyclone + Twin X-Slash!
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = '#ff2a85';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(victim.x - 78, GROUND_Y - 150);
      ctx.lineTo(victim.x + 78, GROUND_Y - 10);
      ctx.moveTo(victim.x + 78, GROUND_Y - 150);
      ctx.lineTo(victim.x - 78, GROUND_Y - 10);
      ctx.stroke();
      ctx.strokeStyle = '#39ff14';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(victim.x - 10, GROUND_Y - 90, 20, 20);
    }
    ctx.restore();
  }

  // Draw Visible Blazing Scorpion Chain when a fighter is REELING ("GET OVER HERE!")
  const [cf1, cf2] = match.fighters;
  if (cf1.state === 'reeling' || cf2.state === 'reeling') {
    const victim = cf1.state === 'reeling' ? cf1 : cf2;
    const puller = victim === cf1 ? cf2 : cf1;
    ctx.save();
    ctx.strokeStyle = '#ff6d00';
    ctx.lineWidth = 6;
    ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.moveTo(puller.x + puller.facing * 26, puller.y - 62);
    ctx.lineTo(victim.x, victim.y - 62);
    ctx.stroke();
    ctx.strokeStyle = '#ffd000';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Expanding MK Impact Shockwaves (Uppercut / Breaker / Slam / Ice Shatter!)
  for (const sw of fx.shockwaves) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, (sw.life / sw.maxLife) * 0.85);
    ctx.strokeStyle = sw.color;
    ctx.lineWidth = 4;
    ctx.strokeRect(Math.round(sw.x - sw.r), Math.round(sw.y - sw.r * 0.65), Math.round(sw.r * 2), Math.round(sw.r * 1.3));
    ctx.restore();
  }

  // Draw Dash Neon Afterimages!
  for (const ghost of fx.afterimages) {
    ctx.save();
    ctx.globalAlpha = Math.max(0.08, (ghost.life / ghost.maxLife) * 0.42);
    drawPixelFighter(
      ctx,
      {
        x: ghost.x,
        y: ghost.y,
        facing: ghost.facing,
        scale: 4.35,
        state: 'dash',
        animTick: 0,
        archetype: ghost.archetype,
        upgrades: {},
        stats: {},
      },
      { minimalAura: true, hideShadow: true }
    );
    ctx.restore();
  }

  // Draw fighters (3x high-definition 16-bit sprites!)
  for (const fighter of match.fighters) {
    drawPixelFighter(
      ctx,
      { ...fighter, scale: 4.35 },
      { heroAura: Boolean(fighter.stats?.hasAura || fighter.stats?.hasOverdrive) }
    );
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

  // Draw floating damage / combo / move callouts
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

  ctx.restore(); // end world camera shift
  ctx.restore(); // end screen shake

  // Impact Flash Overlay (Uppercuts, Kombat Breakers, Ice Shatter, Fatalities!)
  if (fx.flashAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = fx.flashAlpha;
    ctx.fillStyle = fx.flashColor || '#ffffff';
    ctx.fillRect(0, 0, ARENA_W, ARENA_H);
    ctx.restore();
  }

  // ICONIC MORTAL KOMBAT "TOASTY!" PIXEL POP-UP CAMEO (Bottom-Right Corner!)
  if (fx.toastyTimer > 0) {
    const slide = fx.toastyTimer > 72 ? (85 - fx.toastyTimer) / 13 : fx.toastyTimer < 14 ? fx.toastyTimer / 14 : 1;
    const tx = Math.round(ARENA_W - 118 * slide);
    const ty = ARENA_H - 96;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    // Retro Arcade Frame + Grinning 16-bit Sound Designer Silhouette
    ctx.fillStyle = '#090414';
    ctx.fillRect(tx, ty, 114, 92);
    ctx.strokeStyle = '#ffd000';
    ctx.lineWidth = 3;
    ctx.strokeRect(tx, ty, 114, 92);
    // Pixel Face + Sunglasses + Grin
    ctx.fillStyle = '#e0a97d';
    ctx.fillRect(tx + 34, ty + 24, 46, 46);
    ctx.fillStyle = '#1e1b4b';
    ctx.fillRect(tx + 30, ty + 16, 54, 14);
    ctx.fillStyle = '#00f0ff';
    ctx.fillRect(tx + 38, ty + 36, 16, 8);
    ctx.fillRect(tx + 60, ty + 36, 16, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(tx + 44, ty + 54, 26, 7);
    ctx.fillStyle = '#ff2a85';
    ctx.fillRect(tx + 24, ty + 70, 66, 20);
    // "TOASTY!" Speech Banner
    ctx.font = 'bold 12px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#05020c';
    ctx.strokeText('TOASTY!', tx + 57, ty - 8);
    ctx.fillStyle = '#ffd000';
    ctx.fillText('TOASTY!', tx + 57, ty - 8);
    ctx.restore();
  }

  // Draw Mortal Kombat HUD overlay outside camera & hit-shake so names/HP bars never clip!
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  drawHud(ctx, match, fx, lang);
  ctx.restore();
}
