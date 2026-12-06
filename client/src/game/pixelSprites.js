import { ARCHETYPES } from '@shared/constants.js';

// Crisp articulated pixel-art fighter renderer inspired by 90s Mortal Kombat / Street Fighter.
// Every fighter evolves visually based on unlocked upgrades (armor tier, plasma weapon, aura, overdrive, elder mantle).

function px(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export function drawPixelFighter(ctx, fighter, opts = {}) {
  const {
    x = 120,
    y = 140,
    facing = 1,
    scale = 3.2,
    state = 'idle',
    animTick = 0,
    archetype = 'scorch_wraith',
    stats = {},
    upgrades = {},
    freezeTimer = 0,
    burnTimer = 0,
    flashTimer = 0,
  } = fighter;

  const arch = ARCHETYPES[archetype] || ARCHETYPES.scorch_wraith;
  const P = scale; // 1 virtual pixel = P canvas pixels

  const hasWeapon = Boolean(stats?.hasWeapon || upgrades?.neon_weapon > 0);
  const hasAura = Boolean(stats?.hasAura || upgrades?.kombat_aura > 0);
  const hasOverdrive = Boolean(stats?.hasOverdrive || upgrades?.overdrive_mk2 > 0);
  const hasMantle = Boolean(stats?.hasMantle || upgrades?.elder_mantle > 0);
  const armorTier =
    (upgrades?.armor || 0) +
    (upgrades?.vitality || 0) +
    (upgrades?.strength || 0);

  const breathe = state === 'idle' ? Math.sin(animTick * 0.14) * 1.1 : 0;
  const walkCycle = state === 'walk' ? Math.sin(animTick * 0.35) : 0;
  const dizzySway = state === 'dizzy' ? Math.sin(animTick * 0.25) * 3 : 0;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(x + dizzySway * P * 0.5), Math.round(y));

  // Ground shadow
  if (!opts.hideShadow) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(Math.round(-10 * P), Math.round(-2 * P), Math.round(20 * P), Math.round(4 * P));
  }

  ctx.scale(facing, 1);

  // 1. KOMBAT AURA (behind fighter when unlocked!)
  if (hasAura || hasOverdrive) {
    const auraPulse = 0.5 + 0.5 * Math.sin(animTick * 0.22);
    ctx.save();
    ctx.globalAlpha = 0.28 + auraPulse * 0.26;
    const auraColor = hasOverdrive ? '#ffd000' : arch.primaryColor;
    for (let i = 0; i < 9; i++) {
      const phase = (animTick * 0.8 + i * 7) % 28;
      const ax = Math.sin(i * 2.1 + animTick * 0.1) * 9 * P;
      const ay = -phase * P * 1.15 - 2 * P;
      px(ctx, ax - 1.5 * P, ay, 3 * P, 4 * P, i % 2 === 0 ? auraColor : arch.accentColor);
    }
    ctx.globalAlpha = 0.22;
    px(ctx, -10 * P, -31 * P, 20 * P, 30 * P, auraColor);
    ctx.restore();
  }

  // KO state: lying flat on the ground
  if (state === 'ko') {
    px(ctx, -15 * P, -6 * P, 28 * P, 5 * P, arch.darkColor);
    px(ctx, -11 * P, -6 * P, 14 * P, 4 * P, arch.primaryColor);
    px(ctx, -17 * P, -7 * P, 6 * P, 5 * P, arch.skinColor);
    px(ctx, -17 * P, -7 * P, 6 * P, 2 * P, arch.primaryColor);
    ctx.restore();
    return;
  }

  // 2. ELDER GOD MANTLE (billowing neon cape behind body)
  if (hasMantle) {
    const flutter = Math.sin(animTick * 0.2) * 2.2;
    px(ctx, -11 * P - flutter * P * 0.4, -23 * P, 7 * P, 20 * P, arch.secondaryColor);
    px(ctx, -12 * P - flutter * P * 0.7, -14 * P, 5 * P, 12 * P, arch.primaryColor);
    px(ctx, -9 * P, -24 * P, 4 * P, 2 * P, '#ffd000');
  }

  // Hit white flash override
  const bodyDark = flashTimer > 0 && flashTimer % 2 === 0 ? '#ffffff' : arch.darkColor;
  const primary = flashTimer > 0 && flashTimer % 2 === 0 ? '#ffffff' : arch.primaryColor;
  const secondary = flashTimer > 0 && flashTimer % 2 === 0 ? '#ffffff' : arch.secondaryColor;
  const skin = flashTimer > 0 && flashTimer % 2 === 0 ? '#ffffff' : arch.skinColor;
  const accent = arch.accentColor;

  const torsoY = -23 + breathe + (state === 'block' ? 2 : 0) + (state === 'jump' ? -2 : 0);

  // 3. LEGS
  if (state === 'kick') {
    // Planted back leg
    px(ctx, -5 * P, -12 * P, 4 * P, 12 * P, bodyDark);
    px(ctx, -6 * P, -3 * P, 6 * P, 3 * P, primary);
    // High extended front kick!
    px(ctx, 1 * P, (torsoY + 9) * P, 14 * P, 4 * P, bodyDark);
    px(ctx, 12 * P, (torsoY + 8) * P, 5 * P, 5 * P, primary);
    // Neon kick trail
    ctx.save();
    ctx.globalAlpha = 0.7;
    px(ctx, 15 * P, (torsoY + 5) * P, 6 * P, 8 * P, accent);
    ctx.restore();
  } else if (state === 'jump') {
    // Tucked martial jump legs
    px(ctx, -5 * P, -14 * P, 4 * P, 8 * P, bodyDark);
    px(ctx, 1 * P, -16 * P, 5 * P, 7 * P, bodyDark);
    px(ctx, -6 * P, -8 * P, 5 * P, 3 * P, primary);
    px(ctx, 2 * P, -10 * P, 5 * P, 3 * P, primary);
  } else {
    const legShift = walkCycle * 3.5;
    // Back leg
    px(ctx, (-5 - legShift) * P, -12 * P, 4 * P, 11 * P, bodyDark);
    px(ctx, (-6 - legShift) * P, -3 * P, 6 * P, 3 * P, primary);
    // Front leg
    px(ctx, (2 + legShift) * P, -12 * P, 4 * P, 11 * P, bodyDark);
    px(ctx, (2 + legShift) * P, -3 * P, 6 * P, 3 * P, primary);
    // Upgraded knee guards
    if (armorTier >= 3) {
      px(ctx, (-5 - legShift) * P, -8 * P, 4 * P, 2 * P, accent);
      px(ctx, (2 + legShift) * P, -8 * P, 4 * P, 2 * P, accent);
    }
  }

  // 4. TORSO & CLAN TABARD / GI
  px(ctx, -6 * P, torsoY * P, 12 * P, 12 * P, bodyDark);

  if (archetype === 'ryu_dragon') {
    // Martial arts gi (white/cream with crimson belt)
    px(ctx, -6 * P, torsoY * P, 12 * P, 11 * P, secondary);
    px(ctx, -2 * P, torsoY * P, 4 * P, 4 * P, skin); // open collar V
    px(ctx, -6 * P, (torsoY + 9) * P, 12 * P, 2 * P, primary); // crimson belt
    px(ctx, 2 * P, (torsoY + 11) * P, 2 * P, 4 * P, primary); // belt tail
  } else if (archetype === 'raid_volt') {
    // Thunder Shogun tunic (white & glowing electric blue)
    px(ctx, -6 * P, torsoY * P, 12 * P, 11 * P, '#e6f5ff');
    px(ctx, -4 * P, torsoY * P, 8 * P, 10 * P, secondary);
    px(ctx, -1 * P, (torsoY + 2) * P, 2 * P, 7 * P, '#00f0ff'); // lightning stripe
    px(ctx, -6 * P, (torsoY + 9) * P, 12 * P, 2 * P, '#00f0ff');
  } else if (archetype === 'cyber_blade') {
    // Cyber-ninja segmented armor
    px(ctx, -5 * P, torsoY * P, 10 * P, 10 * P, secondary);
    px(ctx, -3 * P, (torsoY + 1) * P, 6 * P, 7 * P, primary);
    px(ctx, -1 * P, (torsoY + 3) * P, 2 * P, 2 * P, accent); // neon core
    px(ctx, -6 * P, (torsoY + 9) * P, 12 * P, 2 * P, accent);
  } else {
    // Classic MK Ninja V-vest (Scorch-Wraith / Zero-Frost)
    px(ctx, -5 * P, torsoY * P, 3 * P, 10 * P, primary);
    px(ctx, 2 * P, torsoY * P, 3 * P, 10 * P, primary);
    px(ctx, -3 * P, (torsoY + 6) * P, 6 * P, 5 * P, primary);
    px(ctx, -2 * P, (torsoY + 10) * P, 4 * P, 5 * P, primary); // loincloth tabard
    px(ctx, -6 * P, (torsoY + 9) * P, 12 * P, 2 * P, secondary);
  }

  // Upgraded shoulder armor & chest emblem
  if (armorTier >= 2) {
    px(ctx, -8 * P, (torsoY - 1) * P, 4 * P, 3 * P, primary);
    px(ctx, 4 * P, (torsoY - 1) * P, 4 * P, 3 * P, primary);
  }
  if (hasOverdrive) {
    const coreColor = animTick % 10 < 5 ? '#ffffff' : '#ffd000';
    px(ctx, -1.5 * P, (torsoY + 3) * P, 3 * P, 3 * P, coreColor);
  }

  // 5. HEAD, MASK, HAT & EYES
  const headY = torsoY - 8;
  px(ctx, -4 * P, headY * P, 8 * P, 8 * P, skin);

  if (archetype === 'raid_volt') {
    // Iconic glowing conical hat!
    px(ctx, -10 * P, (headY + 1) * P, 20 * P, 2 * P, '#dbeafe');
    px(ctx, -7 * P, (headY - 1) * P, 14 * P, 2 * P, '#93c5fd');
    px(ctx, -4 * P, (headY - 3) * P, 8 * P, 2 * P, '#e0f2fe');
    px(ctx, -2 * P, (headY - 4) * P, 4 * P, 1 * P, '#00f0ff');
    // Glowing white-blue eyes under hat shadow
    px(ctx, -4 * P, (headY + 3) * P, 8 * P, 3 * P, '#091126');
    px(ctx, 0 * P, (headY + 4) * P, 2 * P, 1.5 * P, '#00f0ff');
    px(ctx, 3 * P, (headY + 4) * P, 1.5 * P, 1.5 * P, '#ffffff');
  } else if (archetype === 'ryu_dragon') {
    // Dark spiked martial hair + fluttering red headband
    px(ctx, -5 * P, (headY - 2) * P, 10 * P, 3 * P, '#150d1c');
    px(ctx, -4 * P, (headY + 1) * P, 8 * P, 2 * P, primary); // headband
    const flutter = Math.sin(animTick * 0.28) * 1.5;
    px(ctx, -8 * P, (headY + 1 + flutter) * P, 4 * P, 1.5 * P, primary);
    px(ctx, -10 * P, (headY + 2.5 - flutter) * P, 3 * P, 1.5 * P, primary);
    // Determined eyes
    px(ctx, 1 * P, (headY + 3.5) * P, 2 * P, 1.5 * P, '#111');
  } else {
    // Classic MK Ninja hood + mask (Scorch-Wraith / Zero-Frost / Cyber-Blade)
    px(ctx, -4.5 * P, (headY - 1) * P, 9 * P, 3.5 * P, bodyDark);
    px(ctx, -4.5 * P, (headY + 4.5) * P, 9 * P, 3.5 * P, primary); // ninja mask
    // Glowing eyes!
    const eyeGlow = hasOverdrive || archetype === 'scorch_wraith' ? '#ffffff' : accent;
    px(ctx, 0.5 * P, (headY + 3) * P, 2 * P, 1.5 * P, eyeGlow);
    px(ctx, 3 * P, (headY + 3) * P, 1.5 * P, 1.5 * P, eyeGlow);
    if (archetype === 'cyber_blade') {
      // Cyber ponytail & neon visor highlight
      px(ctx, -7 * P, (headY + 1) * P, 3 * P, 5 * P, primary);
      px(ctx, -1 * P, (headY + 2.5) * P, 5.5 * P, 1.5 * P, accent);
    }
  }

  // ELDER GOD CROWN floating above head!
  if (hasMantle) {
    const bob = Math.sin(animTick * 0.16) * 1.2;
    const cy = headY - (archetype === 'raid_volt' ? 8 : 5) + bob;
    px(ctx, -4 * P, cy * P, 8 * P, 2 * P, '#ffd000');
    px(ctx, -4 * P, (cy - 2) * P, 2 * P, 2 * P, '#ffd000');
    px(ctx, -1 * P, (cy - 3) * P, 2 * P, 3 * P, '#fff799');
    px(ctx, 2 * P, (cy - 2) * P, 2 * P, 2 * P, '#ffd000');
  }

  // 6. ARMS & WEAPON
  if (state === 'punch') {
    // Extended glowing punch!
    px(ctx, 2 * P, (torsoY + 2) * P, 13 * P, 3.5 * P, skin);
    px(ctx, 11 * P, (torsoY + 1.5) * P, 4.5 * P, 4.5 * P, primary);
    ctx.save();
    ctx.globalAlpha = 0.75;
    px(ctx, 15 * P, (torsoY + 0.5) * P, 5 * P, 6 * P, accent);
    ctx.restore();
  } else if (state === 'special') {
    // Power cast pose both arms thrust forward + glowing orb
    px(ctx, 2 * P, (torsoY + 1) * P, 10 * P, 3 * P, skin);
    px(ctx, 2 * P, (torsoY + 5) * P, 10 * P, 3 * P, skin);
    px(ctx, 11 * P, (torsoY + 1) * P, 6 * P, 7 * P, primary);
    px(ctx, 12.5 * P, (torsoY + 2.5) * P, 3 * P, 4 * P, '#ffffff');
  } else if (state === 'block') {
    // Crossed defensive forearms + neon energy shield!
    px(ctx, 2 * P, (torsoY + 1) * P, 4 * P, 8 * P, primary);
    ctx.save();
    ctx.globalAlpha = 0.42;
    px(ctx, 7 * P, (torsoY - 5) * P, 3 * P, 24 * P, '#00f0ff');
    px(ctx, 10 * P, (torsoY - 2) * P, 1.5 * P, 18 * P, '#ffffff');
    ctx.restore();
  } else if (state === 'victory') {
    // Both arms raised high in arcade victory!
    px(ctx, -8 * P, (torsoY - 9) * P, 3.5 * P, 10 * P, skin);
    px(ctx, 5 * P, (torsoY - 9) * P, 3.5 * P, 10 * P, skin);
    px(ctx, -8.5 * P, (torsoY - 10) * P, 4.5 * P, 3 * P, primary);
    px(ctx, 4.5 * P, (torsoY - 10) * P, 4.5 * P, 3 * P, primary);
  } else {
    // Martial fighting stance arms
    const armBob = Math.sin(animTick * 0.14 + 1) * 1;
    px(ctx, -8 * P, (torsoY + 2 + armBob) * P, 3 * P, 7 * P, skin);
    px(ctx, 5 * P, (torsoY + 2 - armBob) * P, 5 * P, 3.5 * P, skin);
    px(ctx, 8 * P, (torsoY + 1.5 - armBob) * P, 3.5 * P, 4 * P, primary);

    // 7. UPGRADED PLASMA WEAPON!
    if (hasWeapon) {
      const wy = torsoY + 2 - armBob;
      if (archetype === 'cyber_blade') {
        // Neon battle fan
        px(ctx, 10 * P, (wy - 5) * P, 6 * P, 6 * P, primary);
        px(ctx, 11 * P, (wy - 4) * P, 4 * P, 4 * P, accent);
      } else if (archetype === 'ryu_dragon') {
        // Blazing dragon gauntlets
        px(ctx, 8 * P, (wy - 1) * P, 5 * P, 5 * P, '#ff9500');
        px(ctx, 9 * P, wy * P, 3 * P, 3 * P, '#fff799');
      } else {
        // Tapered glowing plasma katana / kunai with bright white core
        px(ctx, 10 * P, (wy - 14) * P, 1.8 * P, 3 * P, '#ffffff');
        px(ctx, 9.6 * P, (wy - 12) * P, 2.8 * P, 13 * P, accent);
        px(ctx, 10.3 * P, (wy - 12) * P, 1.3 * P, 12 * P, '#ffffff');
        px(ctx, 8.6 * P, (wy + 0.5) * P, 4.8 * P, 1.8 * P, '#ffd000'); // crossguard
        px(ctx, 10 * P, (wy + 2) * P, 2 * P, 3 * P, bodyDark); // handle
      }
    }
  }

  // 8. STATUS OVERLAYS (Frozen ice crystal, Burn flames, Dizzy stars)
  if (freezeTimer > 0) {
    ctx.save();
    ctx.globalAlpha = 0.48;
    px(ctx, -9 * P, -33 * P, 18 * P, 33 * P, '#00f0ff');
    ctx.globalAlpha = 0.7;
    px(ctx, -6 * P, -30 * P, 3 * P, 24 * P, '#ffffff');
    ctx.restore();
  }

  if (burnTimer > 0) {
    for (let i = 0; i < 4; i++) {
      const fx = Math.sin(animTick * 0.4 + i * 1.9) * 6 * P;
      const fy = -((animTick * 1.5 + i * 9) % 28) * P;
      px(ctx, fx, fy, 2.5 * P, 3.5 * P, i % 2 === 0 ? '#ff6d00' : '#ffd000');
    }
  }

  if (state === 'dizzy') {
    for (let i = 0; i < 3; i++) {
      const ang = animTick * 0.16 + (i * Math.PI * 2) / 3;
      const sx = Math.cos(ang) * 7 * P;
      const sy = (headY - 4) * P + Math.sin(ang) * 2 * P;
      px(ctx, sx, sy, 2.5 * P, 2.5 * P, '#ffd000');
    }
  }

  ctx.restore();
}
