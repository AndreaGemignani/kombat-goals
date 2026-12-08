import { getEffectiveArchetypePalette } from '@shared/constants.js';

// ============================================================================
// KOMBAT GOALS — TRUE 16-BIT HIGH-DEFINITION PIXEL FIGHTER & 100x AURA ENGINE
// 3x micro-pixel grid (u = scale / 3, ~118 micro-pixels tall) with V-tapered
// martial arts anatomy, angled combat stance, 3-tone shading, dark arcade
// outlines, sculpted armor/masks/hats/flowing sashes, and blazing jagged
// multi-layer pixel flame + lightning aura (MK II / Street Fighter Alpha style).
// ============================================================================

function hexToRgb(hex) {
  const clean = String(hex || '#ffffff').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function shadeHex(hex, factor) {
  const [r, g, b] = hexToRgb(hex);
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${((1 << 24) + (clamp(r * factor) << 16) + (clamp(g * factor) << 8) + clamp(b * factor)).toString(16).slice(1)}`;
}

function liftHex(hex, amount) {
  const [r, g, b] = hexToRgb(hex);
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const nr = clamp(r + (255 - r) * amount);
  const ng = clamp(g + (255 - g) * amount);
  const nb = clamp(b + (255 - b) * amount);
  return `#${((1 << 24) + (nr << 16) + (ng << 8) + nb).toString(16).slice(1)}`;
}

function makePixelPen(ctx, u) {
  const rect = (gx, gy, gw, gh, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(
      Math.round(gx * u),
      Math.round(gy * u),
      Math.max(1, Math.round(gw * u)),
      Math.max(1, Math.round(gh * u))
    );
  };

  // Sculpted 3-tone shaded pixel block with dark arcade outline + directional specular highlight
  const block = (gx, gy, gw, gh, baseColor, opts = {}) => {
    const {
      outline = '#06020e',
      hi = liftHex(baseColor, 0.36),
      lo = shadeHex(baseColor, 0.58),
      noOutline = false,
    } = opts;
    if (!noOutline) {
      rect(gx - 1, gy - 1, gw + 2, gh + 2, outline);
    }
    rect(gx, gy, gw, gh, baseColor);
    if (gw >= 3 && gh >= 3) {
      rect(gx, gy, gw, 1, hi);
      rect(gx, gy, 1, gh - 1, hi);
      rect(gx + gw - 1, gy + 1, 1, gh - 1, lo);
      rect(gx + 1, gy + gh - 1, gw - 1, 1, lo);
    }
  };

  // Tapered stepped pixel shape (draws horizontal slices with outline + shading for true 16-bit anatomy!)
  const tapered = (slices, baseColor, opts = {}) => {
    const {
      outline = '#06020e',
      hi = liftHex(baseColor, 0.36),
      lo = shadeHex(baseColor, 0.56),
      noOutline = false,
    } = opts;
    if (!noOutline) {
      for (const [sx, sy, sw, sh] of slices) {
        rect(sx - 1, sy - 1, sw + 2, sh + 2, outline);
      }
    }
    for (let i = 0; i < slices.length; i++) {
      const [sx, sy, sw, sh] = slices[i];
      rect(sx, sy, sw, sh, baseColor);
      if (i === 0) rect(sx, sy, sw, 1, hi);
      rect(sx, sy, Math.min(2, sw), sh, hi);
      rect(sx + sw - Math.min(2, sw), sy, Math.min(2, sw), sh, lo);
      if (i === slices.length - 1) rect(sx + 1, sy + sh - 1, sw - 1, 1, lo);
    }
  };

  // Jagged pixel lightning bolt from (x1,y1) -> (x2,y2)
  const bolt = (x1, y1, x2, y2, seed, color, coreColor = '#ffffff') => {
    const segs = 5;
    let px = x1;
    let py = y1;
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      const jitter = i === segs ? 0 : Math.sin(seed * 7.3 + i * 3.9) * 8;
      const nx = x1 + (x2 - x1) * t + jitter;
      const ny = y1 + (y2 - y1) * t;
      const steps = 4;
      for (let s = 0; s <= steps; s++) {
        const st = s / steps;
        const bx = px + (nx - px) * st;
        const by = py + (ny - py) * st;
        rect(bx - 1.5, by - 1.5, 3, 3, color);
        rect(bx - 0.5, by - 0.5, 1.5, 1.5, coreColor);
      }
      px = nx;
      py = ny;
    }
  };

  return { rect, block, tapered, bolt };
}

export function drawPixelFighter(ctx, fighter, opts = {}) {
  const {
    x = 120,
    y = 140,
    facing = 1,
    scale = 3.6,
    state = 'idle',
    animTick = 0,
    archetype = 'scorch_wraith',
    skin = 'default',
    activeSkin = null,
    stats = {},
    upgrades = {},
    freezeTimer = 0,
    burnTimer = 0,
    flashTimer = 0,
  } = fighter;

  const arch = getEffectiveArchetypePalette(archetype, activeSkin || skin || 'default');
  // 3x HIGH-DEFINITION MICRO-PIXEL GRID
  const u = scale / 3;
  const { rect, block, tapered, bolt } = makePixelPen(ctx, u);

  const hasWeapon = Boolean(stats?.hasWeapon || upgrades?.neon_weapon > 0);
  const hasAura = Boolean(stats?.hasAura || upgrades?.kombat_aura > 0);
  const hasOverdrive = Boolean(stats?.hasOverdrive || upgrades?.overdrive_mk2 > 0);
  const hasMantle = Boolean(stats?.hasMantle || upgrades?.elder_mantle > 0);
  const armorTier =
    (upgrades?.armor || 0) +
    (upgrades?.vitality || 0) +
    (upgrades?.strength || 0);

  const heroAura = Boolean(opts.heroAura);
  const intenseAura = heroAura || hasAura || hasOverdrive;
  const auraLevel = (heroAura ? 3 : 1) + (hasAura ? 2 : 0) + (hasOverdrive ? 1 : 0) + (hasMantle ? 1 : 0);

  const isFlash = flashTimer > 0 && flashTimer % 2 === 0;
  const P_MAIN = isFlash ? '#ffffff' : arch.primaryColor;
  const P_HI = isFlash ? '#ffffff' : liftHex(arch.primaryColor, 0.45);
  const P_LO = isFlash ? '#e2e8f0' : shadeHex(arch.primaryColor, 0.52);
  const S_MAIN = isFlash ? '#ffffff' : arch.secondaryColor;
  const S_HI = isFlash ? '#ffffff' : liftHex(arch.secondaryColor, 0.35);
  const S_LO = isFlash ? '#cbd5e1' : shadeHex(arch.secondaryColor, 0.52);
  const DARK = isFlash ? '#f8fafc' : arch.darkColor;
  const DARK_HI = isFlash ? '#ffffff' : liftHex(arch.darkColor, 0.22);
  const SKIN = isFlash ? '#ffffff' : arch.skinColor;
  const SKIN_HI = isFlash ? '#ffffff' : liftHex(arch.skinColor, 0.25);
  const SKIN_LO = isFlash ? '#e2e8f0' : shadeHex(arch.skinColor, 0.68);
  const ACCENT = isFlash ? '#ffffff' : arch.accentColor;
  const OUT = '#05020c';

  const isMeditate = state === 'meditate';
  const floatY = isMeditate ? -18 + Math.sin(animTick * 0.085) * 6.5 : 0;
  const breathe = state === 'idle' ? Math.sin(animTick * 0.14) * 2.2 : 0;
  const walkCycle = state === 'walk' ? Math.sin(animTick * 0.34) : 0;
  const dizzySway = state === 'dizzy' ? Math.sin(animTick * 0.24) * 6 : 0;
  const pulse = 0.5 + 0.5 * Math.sin(animTick * 0.16);
  const auraColor = hasOverdrive ? '#ffd000' : arch.primaryColor;
  const auraAlt = arch.accentColor;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(x + dizzySway * u), Math.round(y));

  // =========================================================================
  // 1. 100x BLAZING MULTI-LAYER PIXEL AURA (BACK LAYERS)
  // =========================================================================
  if (!opts.hideShadow) {
    const shScale = isMeditate ? 0.68 - Math.sin(animTick * 0.085) * 0.08 : 1;
    const sw1 = Math.round(72 * shScale);
    const sw2 = Math.round(56 * shScale);
    rect(-sw1 / 2, -5, sw1, 10, 'rgba(0, 0, 0, 0.65)');
    rect(-sw2 / 2, -8, sw2, 14, 'rgba(0, 0, 0, 0.34)');
  }

  if (isMeditate) {
    // Serene levitating zen rings & warm floating study motes (calm non-aggressive aura!)
    const zenGlow = 72 * u;
    const rad = ctx.createRadialGradient(0, (-62 + floatY) * u, 6 * u, 0, (-62 + floatY) * u, zenGlow);
    rad.addColorStop(0, `${arch.primaryColor}55`);
    rad.addColorStop(0.5, '#00f0ff26');
    rad.addColorStop(1, 'transparent');
    ctx.fillStyle = rad;
    ctx.fillRect(-zenGlow, (-62 + floatY) * u - zenGlow, zenGlow * 2, zenGlow * 2);

    ctx.save();
    const rPulse = 32 + Math.sin(animTick * 0.09) * 5;
    ctx.globalAlpha = 0.55 + pulse * 0.25;
    rect(-rPulse, -4, rPulse * 2, 2, '#00f0ff');
    rect(-(rPulse - 10), 1, (rPulse - 10) * 2, 2, '#ffd000');
    // Rising concentric levitation rings under floating fighter
    for (let ring = 0; ring < 3; ring++) {
      const prog = ((animTick * 0.45 + ring * 16) % 48) / 48;
      const rw = 26 - prog * 10;
      const ry = -4 - prog * 28;
      ctx.globalAlpha = (1 - prog) * 0.55;
      rect(-rw, ry, rw * 2, 2, ring % 2 === 0 ? '#00f0ff' : arch.primaryColor);
    }
    ctx.restore();
  } else if (!opts.minimalAura) {
    // 1A. Massive deep multi-stop atmospheric neon backlight
    const glowR = (heroAura ? 96 : hasAura ? 68 : 48) * u + auraLevel * 4 * u;
    const rad = ctx.createRadialGradient(0, -56 * u, 4 * u, 0, -56 * u, glowR);
    rad.addColorStop(0, `${auraColor}${intenseAura ? 'aa' : '44'}`);
    rad.addColorStop(0.38, `${auraAlt}${intenseAura ? '55' : '1c'}`);
    rad.addColorStop(0.7, `${auraColor}${heroAura ? '24' : '0a'}`);
    rad.addColorStop(1, 'transparent');
    ctx.fillStyle = rad;
    ctx.fillRect(-glowR, -56 * u - glowR, glowR * 2, glowR * 2);

    // 1B. Holographic Energy Ground Vortex + Expanding Shockwave Pulse
    const ringRadius = (heroAura ? 44 : 30) + pulse * 6;
    ctx.save();
    ctx.globalAlpha = intenseAura ? 0.78 + pulse * 0.2 : 0.32 + pulse * 0.16;
    rect(-ringRadius, -4, ringRadius * 2, 2, auraColor);
    rect(-(ringRadius - 9), 1, (ringRadius - 9) * 2, 2, auraAlt);
    rect(-(ringRadius + 9), -2, 6, 2, '#ffffff');
    rect(ringRadius + 3, -2, 6, 2, '#ffffff');
    if (intenseAura) {
      // Expanding shockwave floor ring
      const waveProg = (animTick * 0.85) % 34;
      const waveR = 24 + waveProg;
      ctx.globalAlpha = Math.max(0, (1 - waveProg / 34) * 0.75);
      rect(-waveR, -2, waveR * 2, 2, '#ffffff');
      rect(-(waveR - 4), 2, (waveR - 4) * 2, 1.5, auraAlt);
    }
    ctx.restore();

    // 1C. ROARING JAGGED SUPER-SAIYAN / MK PIXEL FLAME AURA WRAPPING SILHOUETTE!
    if (intenseAura) {
      ctx.save();
      const flameCols = 11;
      for (let i = 0; i < flameCols; i++) {
        const norm = (i / (flameCols - 1)) * 2 - 1; // -1..1 across width
        const centerWeight = 1 - Math.abs(norm) * 0.58;
        const fx = norm * (heroAura ? 42 : 34);
        const wave = Math.sin(animTick * 0.32 + i * 1.35) * 14 + Math.cos(animTick * 0.21 - i * 2.1) * 9;
        const fh = (heroAura ? 104 : 84) * centerWeight + wave;
        const fw = Math.abs(norm) < 0.45 ? 11 : 8;

        // Outer flame tongue (accentColor)
        ctx.globalAlpha = 0.28 + pulse * 0.14;
        rect(fx - fw / 2 - 2, -fh - 6, fw + 4, fh + 4, auraAlt);
        // Tapered jagged pixel flame tip!
        rect(fx - 3, -fh - 14, 6, 8, auraAlt);
        rect(fx - 1.5, -fh - 20, 3, 6, auraColor);

        // Mid blazing layer (primaryColor)
        ctx.globalAlpha = 0.36 + pulse * 0.16;
        rect(fx - fw / 2, -fh + 4, fw, Math.max(8, fh - 6), auraColor);

        // White-hot inner core tongue
        if (i % 2 === 1) {
          ctx.globalAlpha = 0.42;
          rect(fx - 2, -fh + 18, 4, Math.max(6, fh - 22), '#ffffff');
        }
      }

      // Vertical skyward power beams (subtle luminous aura columns)
      for (let k = -2; k <= 2; k++) {
        const colH = (heroAura ? 132 : 102) + Math.sin(animTick * 0.22 + k * 1.7) * 18;
        const colX = k * 14 + Math.sin(animTick * 0.15 + k) * 3;
        ctx.globalAlpha = 0.12 + pulse * 0.08;
        rect(colX - 3, -colH, 6, colH, k % 2 === 0 ? auraColor : auraAlt);
        ctx.globalAlpha = 0.22;
        rect(colX - 1, -colH + 14, 2, colH - 16, '#ffffff');
      }
      ctx.restore();
    }

    // 1D. Soaring Pixel Sparks & Embers (back pass)
    const sparkCount = heroAura ? 36 : hasAura ? 24 : 10;
    ctx.save();
    for (let i = 0; i < sparkCount; i++) {
      const speed = 1.25 + (i % 5) * 0.45;
      const life = (animTick * speed + i * 19) % 126;
      const pct = life / 126;
      const spread = (heroAura ? 48 : hasAura ? 36 : 24) * (1 - pct * 0.28);
      const sx = Math.sin(i * 2.71 + animTick * 0.09) * spread;
      const sy = -6 - life * 1.1;
      const w = pct < 0.35 ? 3 : 2;
      const h = pct < 0.25 ? 10 : pct < 0.65 ? 6 : 3;
      ctx.globalAlpha = Math.max(0, (1 - pct) * (intenseAura ? 0.92 : 0.5));
      const col = i % 4 === 0 ? '#ffffff' : i % 2 === 0 ? auraColor : auraAlt;
      rect(sx - w / 2, sy, w, h, col);
    }

    // 1E. Back-arcing Orbiting Energy Orbs (depth behind fighter)
    if (intenseAura) {
      const orbCount = heroAura ? 6 : 4;
      for (let o = 0; o < orbCount; o++) {
        const ang = animTick * 0.075 + (o * Math.PI * 2) / orbCount;
        if (Math.sin(ang) < 0) {
          const ox = Math.cos(ang) * (heroAura ? 44 : 34);
          const oy = -56 + Math.sin(ang * 2) * 26;
          ctx.globalAlpha = 0.55;
          rect(ox - 2.5, oy - 2.5, 5, 5, auraAlt);
          rect(ox - 1, oy - 1, 2, 2, '#ffffff');
        }
      }
    }
    ctx.restore();
  }

  ctx.scale(facing, 1);

  // =========================================================================
  // KO / KNOCKDOWN STATE — Detailed 16-bit fallen fighter on arena floor!
  // =========================================================================
  if (state === 'ko' || state === 'knockdown') {
    tapered([[-46, -15, 76, 7], [-42, -9, 72, 6]], DARK);
    block(-28, -17, 36, 11, P_MAIN);
    block(-52, -19, 18, 14, SKIN);
    rect(-52, -19, 18, 6, P_MAIN);
    rect(-48, -11, 10, 3, OUT);
    block(24, -14, 17, 10, P_MAIN);
    if (state === 'knockdown') {
      // Impact dust puffs & spinning stun stars when knocked down!
      const sOff = Math.sin(animTick * 0.45) * 6;
      rect(-50 + sOff, -28, 4, 4, '#ffd000');
      rect(-38 - sOff, -30, 4, 4, '#ffffff');
    }
    ctx.restore();
    return;
  }

  // =========================================================================
  // SPECIAL RUSH FULL-BODY POSES: TORPEDO (RAIDEN) & ICE SLIDE (SUB-ZERO)!
  // =========================================================================
  if (state === 'torpedo') {
    // Horizontal flying electric Superman torpedo wrapped in crackling bolts!
    ctx.save();
    ctx.globalAlpha = 0.72;
    rect(-56, -68, 116, 26, '#00f0ff');
    rect(-48, -62, 104, 14, '#ffffff');
    ctx.restore();
    tapered([[-42, -62, 62, 14], [-34, -52, 54, 10]], P_MAIN);
    block(20, -64, 18, 15, SKIN);
    rect(16, -66, 24, 6, '#dbeafe');
    block(34, -62, 22, 11, P_HI);
    bolt(-48, -66, 48, -46, animTick, '#00f0ff', '#ffffff');
    bolt(-36, -44, 52, -66, animTick + 3, '#ffd000', '#ffffff');
    ctx.restore();
    return;
  }

  if (state === 'ice_slide') {
    // Classic Sub-Zero low cryo ice slide with jagged frost spikes trailing behind!
    ctx.save();
    ctx.globalAlpha = 0.82;
    for (let s = 0; s < 5; s++) {
      const sx = -46 + s * 14;
      const sh = 12 + (s % 2) * 8;
      rect(sx, -sh, 9, sh, s % 2 === 0 ? '#00f0ff' : '#aef9ff');
      rect(sx + 2, -sh - 4, 5, 5, '#ffffff');
    }
    ctx.restore();
    tapered([[-28, -28, 34, 12], [-12, -18, 50, 10]], DARK);
    block(-22, -32, 24, 14, P_MAIN);
    block(-36, -44, 16, 15, SKIN);
    rect(-36, -44, 16, 7, P_MAIN);
    block(34, -18, 22, 11, '#00f0ff');
    rect(46, -17, 12, 9, '#ffffff');
    ctx.restore();
    return;
  }

  // =========================================================================
  // 2. ELDER GOD ROYAL CAPE (sculpted billowing 4-tier royal mantle!)
  // =========================================================================
  if (hasMantle) {
    const f1 = Math.sin(animTick * 0.18) * 4;
    const f2 = Math.sin(animTick * 0.18 - 0.85) * 8;
    const f3 = Math.sin(animTick * 0.18 - 1.6) * 11;
    tapered(
      [
        [-28 - f1 * 0.3, -76, 18, 18],
        [-33 - f1 * 0.6, -58, 21, 18],
        [-39 - f2 * 0.8, -40, 24, 18],
        [-44 - f3, -22, 26, 16],
      ],
      S_MAIN
    );
    rect(-43 - f3, -9, 24, 3, '#ffd000');
    rect(-41 - f2, -26, 20, 3, P_MAIN);
    block(-24, -79, 14, 6, '#ffd000');
  }

  const torsoY =
    -75 +
    breathe +
    floatY +
    (state === 'block' ? 12 : 0) +
    (state === 'jump' || state === 'air_kick' || state === 'bicycle' ? -9 : 0) +
    (state === 'hit' || state === 'reeling' ? 4 : 0) +
    (state === 'sweep' ? 24 : 0) +
    (state === 'uppercut' ? -12 : 0);
  const leanX =
    state === 'punch' || state === 'throw'
      ? 6
      : state === 'kick' || state === 'roundhouse'
        ? -6
        : state === 'hit' || state === 'reeling'
          ? -8
          : state === 'dash' || state === 'phase_slash' || state === 'bicycle'
            ? 12
            : state === 'sweep'
              ? -8
              : state === 'uppercut'
                ? 5
                : 0;

  // =========================================================================
  // 3. ATHLETIC WIDE MARTIAL ARTS STANCE — SCULPTED LEGS, KNEEPADS & BOOTS
  // =========================================================================
  if (isMeditate) {
    // Cute floating cross-legged lotus meditation posture!
    const ly = torsoY + 31;
    // Left & right crossed lotus knees
    tapered(
      [
        [-26, ly, 52, 8],
        [-22, ly + 7, 44, 7],
      ],
      DARK
    );
    // Crossed knee guards
    block(-25, ly + 1, 10, 7, P_LO);
    block(15, ly + 1, 10, 7, P_MAIN);
    // Tucked martial boots peeking symmetrically under crossed legs
    block(-16, ly + 9, 14, 7, P_MAIN);
    block(3, ly + 9, 14, 7, P_HI);
    rect(-12, ly + 11, 6, 2, ACCENT);
    rect(7, ly + 11, 6, 2, ACCENT);
  } else if (state === 'sweep') {
    // Classic Mortal Kombat Crouching LOW LEG SWEEP (guard-breaker!)
    // Rear tucked crouched leg
    tapered([[-26, -24, 15, 11], [-24, -13, 14, 10]], DARK);
    block(-24, -8, 16, 7, P_LO);
    // Extended sweeping front leg scraping the floor!
    tapered([[-6, -18, 28, 9], [16, -16, 22, 8]], DARK);
    block(32, -16, 20, 10, P_MAIN);
    rect(46, -15, 6, 8, P_HI);
    // Blazing low crescent floor sweep energy arc!
    ctx.save();
    ctx.globalAlpha = 0.92;
    rect(26, -6, 36, 4, '#ffffff');
    rect(34, -12, 32, 6, ACCENT);
    rect(42, -17, 22, 5, P_MAIN);
    ctx.restore();
  } else if (state === 'air_kick') {
    // Classic MK Flying Dragon Jump Kick!
    tapered([[-20, -54, 14, 11], [-22, -43, 12, 10]], DARK);
    block(-24, -36, 15, 9, P_LO);
    // Extended diagonal flying kick leg!
    tapered([[2, torsoY + 26, 22, 10], [20, torsoY + 32, 18, 10]], DARK);
    block(32, torsoY + 34, 19, 11, P_MAIN);
    rect(45, torsoY + 35, 6, 9, P_HI);
    ctx.save();
    ctx.globalAlpha = 0.88;
    rect(44, torsoY + 26, 18, 5, '#ffffff');
    rect(48, torsoY + 32, 20, 10, ACCENT);
    rect(42, torsoY + 42, 16, 5, P_MAIN);
    ctx.restore();
  } else if (state === 'bicycle') {
    // Liu Kang rapid alternating mid-air flaming bicycle kicks!
    const swap = animTick % 6 < 3 ? 1 : -1;
    tapered([[2, torsoY + 24 + swap * 5, 24, 10], [22, torsoY + 22 + swap * 5, 16, 10]], DARK);
    block(34, torsoY + 20 + swap * 5, 18, 11, P_MAIN);
    tapered([[-16, torsoY + 30 - swap * 5, 22, 10], [4, torsoY + 34 - swap * 5, 18, 10]], DARK);
    block(18, torsoY + 33 - swap * 5, 17, 10, P_LO);
    ctx.save();
    ctx.globalAlpha = 0.85;
    rect(38, torsoY + 14, 24, 10, '#ff6d00');
    rect(44, torsoY + 24, 22, 12, '#ffd000');
    rect(48, torsoY + 20, 14, 8, '#ffffff');
    ctx.restore();
  } else if (state === 'roundhouse') {
    // ICONIC MK SPINNING HIGH ROUNDHOUSE KICK + WIDE NEON CRESCENT!
    tapered([[-22, -40, 12, 13], [-24, -27, 12, 14]], DARK);
    tapered([[-25, -14, 14, 6], [-26, -8, 19, 7]], P_MAIN);
    tapered([[0, torsoY + 14, 24, 11], [20, torsoY + 8, 20, 10]], DARK);
    block(34, torsoY + 3, 22, 13, P_MAIN);
    rect(50, torsoY + 4, 7, 11, '#ffffff');
    ctx.save();
    ctx.globalAlpha = 0.94;
    rect(32, torsoY - 14, 28, 6, '#ffffff');
    rect(44, torsoY - 8, 26, 12, '#ffd000');
    rect(50, torsoY + 4, 24, 16, P_MAIN);
    rect(40, torsoY + 20, 24, 8, ACCENT);
    ctx.restore();
  } else if (state === 'dash' || state === 'phase_slash') {
    // High-speed ninja dash / Cyber Phase Slash stride + motion streaks!
    ctx.save();
    ctx.globalAlpha = state === 'phase_slash' ? 0.88 : 0.55;
    rect(-54, torsoY + 6, 36, 4, state === 'phase_slash' ? '#ff2a85' : ACCENT);
    rect(-64, torsoY + 22, 46, 5, P_MAIN);
    rect(-48, torsoY + 40, 32, 4, '#ffffff');
    if (state === 'phase_slash') {
      // Twin blazing cyber X-slash blades in front!
      rect(24, torsoY - 6, 34, 6, '#ffffff');
      rect(30, torsoY + 4, 38, 10, '#39ff14');
      rect(24, torsoY + 18, 34, 6, '#ff2a85');
    }
    ctx.restore();
    tapered([[-26, -40, 14, 12], [-32, -28, 13, 12], [-36, -16, 12, 10]], DARK);
    block(-38, -9, 18, 7, P_LO);
    tapered([[10, -40, 14, 12], [18, -28, 13, 12], [14, -16, 12, 10]], DARK);
    block(14, -9, 20, 7, P_MAIN);
  } else if (state === 'kick') {
    // Braced planted rear leg (angled!)
    tapered([[-20, -40, 12, 13], [-23, -27, 12, 14]], DARK);
    block(-22, -28, 12, 7, armorTier >= 2 ? P_MAIN : DARK_HI); // knee guard
    tapered([[-24, -14, 14, 6], [-25, -8, 19, 7]], P_MAIN); // sculpted boot
    rect(-25, -3, 19, 3, OUT);

    // Explosive high martial side-kick!
    tapered([[0, torsoY + 25, 22, 11], [18, torsoY + 23, 16, 10]], DARK);
    block(28, torsoY + 21, 20, 13, P_MAIN);
    rect(43, torsoY + 22, 6, 11, P_HI);
    // Razor-sharp curved 16-bit kick energy slash!
    ctx.save();
    ctx.globalAlpha = 0.9;
    rect(38, torsoY + 6, 16, 5, '#ffffff');
    rect(46, torsoY + 11, 18, 9, ACCENT);
    rect(50, torsoY + 20, 16, 14, P_MAIN);
    rect(44, torsoY + 34, 18, 6, ACCENT);
    rect(36, torsoY + 40, 14, 4, '#ffffff');
    ctx.restore();
  } else if (state === 'jump') {
    // Dynamic tucked flying ninja jump
    tapered([[-20, -47, 13, 11], [-23, -36, 12, 10]], DARK);
    block(-25, -28, 16, 9, P_MAIN);
    tapered([[5, -53, 14, 11], [9, -42, 13, 10]], DARK);
    block(9, -34, 17, 9, P_MAIN);
  } else {
    const stride = walkCycle * 11;
    // REAR LEG (braced wide back at an athletic martial angle!)
    tapered(
      [
        [-18 - stride * 0.7, -42, 13, 11],
        [-21 - stride, -31, 12, 11],
        [-23 - stride, -20, 12, 10],
      ],
      DARK
    );
    // Rear knee pad & shin wrap
    block(-22 - stride, -27, 11, 6, armorTier >= 2 ? P_LO : DARK_HI);
    block(-24 - stride, -19, 11, 9, P_LO);
    rect(-24 - stride, -16, 11, 2, ACCENT);
    // Sculpted Rear Boot with sole & shin cuff
    tapered(
      [
        [-24 - stride, -11, 14, 5],
        [-25 - stride, -6, 19, 5],
      ],
      P_MAIN
    );
    rect(-25 - stride, -2, 19, 2, '#0a0414');

    // FRONT LEAD LEG (bent forward in ready MK combat stance!)
    tapered(
      [
        [5 + stride * 0.7, -42, 13, 11],
        [9 + stride, -31, 13, 11],
        [7 + stride, -20, 12, 10],
      ],
      DARK
    );
    // Front armored knee cap & shin guard with specular glint
    block(10 + stride, -28, 12, 7, armorTier >= 1 ? P_MAIN : DARK_HI);
    block(8 + stride, -19, 12, 9, P_MAIN);
    rect(9 + stride, -16, 10, 2, ACCENT);
    // Sculpted Front Martial Boot with angled toe cap
    tapered(
      [
        [7 + stride, -11, 15, 5],
        [7 + stride, -6, 21, 5],
      ],
      P_MAIN
    );
    rect(23 + stride, -6, 5, 4, P_HI);
    rect(7 + stride, -2, 21, 2, '#0a0414');
  }

  // =========================================================================
  // 4. V-TAPERED ATHLETIC TORSO, QUILTED ARMOR / GI / ROBE & FLOWING SASH
  // =========================================================================
  const tx = leanX;
  // Sculpted V-tapered upper body silhouette (wide chest -> athletic waist!)
  tapered(
    [
      [tx - 19, torsoY, 38, 11],
      [tx - 16, torsoY + 11, 32, 11],
      [tx - 13, torsoY + 22, 26, 12],
    ],
    DARK
  );

  if (archetype === 'ryu_dragon') {
    // Classic SF-Alpha Sleeveless Karate Gi — V-tapered white folds, muscular chest & fluttering crimson belt
    tapered(
      [
        [tx - 19, torsoY, 38, 11],
        [tx - 16, torsoY + 11, 32, 11],
        [tx - 14, torsoY + 22, 28, 11],
      ],
      S_MAIN
    );
    // Muscular open V-chest with pec shading
    tapered(
      [
        [tx - 8, torsoY, 16, 7],
        [tx - 5, torsoY + 7, 10, 6],
        [tx - 2, torsoY + 13, 4, 3],
      ],
      SKIN,
      { noOutline: true }
    );
    rect(tx - 6, torsoY + 6, 5, 2, SKIN_LO);
    rect(tx + 1, torsoY + 6, 5, 2, SKIN_LO);
    // Crossed gi collar lapels
    rect(tx - 10, torsoY, 3, 14, S_LO);
    rect(tx + 7, torsoY, 3, 14, S_LO);
    rect(tx - 6, torsoY + 13, 14, 3, S_LO);
    // Tattered gi hem + crimson black-belt knot + 2 fluttering belt tails!
    block(tx - 15, torsoY + 25, 30, 6, P_MAIN);
    block(tx - 2, torsoY + 24, 8, 8, P_HI);
    const tailSwing = Math.sin(animTick * 0.22) * 4;
    tapered(
      [
        [tx + 2, torsoY + 32, 6, 8],
        [tx + 4 + tailSwing * 0.4, torsoY + 40, 5, 8],
      ],
      P_MAIN
    );
    tapered(
      [
        [tx + 8, torsoY + 32, 5, 7],
        [tx + 11 + tailSwing * 0.7, torsoY + 39, 5, 7],
      ],
      P_LO
    );
  } else if (archetype === 'raid_volt') {
    // Thunder Shogun Layered White & Electric Cobalt Battle Robe + Glowing Chest Rune!
    tapered(
      [
        [tx - 19, torsoY, 38, 11],
        [tx - 16, torsoY + 11, 32, 11],
        [tx - 14, torsoY + 22, 28, 11],
      ],
      '#eaf6ff'
    );
    tapered(
      [
        [tx - 13, torsoY + 1, 26, 10],
        [tx - 11, torsoY + 11, 22, 11],
        [tx - 9, torsoY + 22, 18, 9],
      ],
      S_MAIN,
      { noOutline: true }
    );
    // Blazing Lightning Bolt Chest Emblem!
    rect(tx - 1, torsoY + 3, 7, 4, '#00f0ff');
    rect(tx - 5, torsoY + 7, 8, 4, '#ffffff');
    rect(tx - 1, torsoY + 11, 8, 4, '#00f0ff');
    rect(tx - 3, torsoY + 15, 6, 6, '#ffffff');
    // Electric waist sash + flowing armored robe tabard!
    block(tx - 16, torsoY + 25, 32, 6, '#00f0ff');
    rect(tx - 4, torsoY + 25, 8, 6, '#ffffff');
    tapered(
      [
        [tx - 8, torsoY + 31, 16, 8],
        [tx - 6, torsoY + 39, 12, 8],
      ],
      S_MAIN
    );
    rect(tx - 2, torsoY + 33, 4, 12, '#00f0ff');
  } else if (archetype === 'cyber_blade') {
    // Sculpted Cyber-Kunoichi Exosuit with Glowing Neon Reactor & Acid-Green Circuitry!
    tapered(
      [
        [tx - 17, torsoY, 34, 11],
        [tx - 14, torsoY + 11, 28, 11],
        [tx - 12, torsoY + 22, 24, 11],
      ],
      S_MAIN
    );
    tapered(
      [
        [tx - 13, torsoY + 2, 26, 10],
        [tx - 10, torsoY + 12, 20, 11],
      ],
      P_MAIN,
      { noOutline: true }
    );
    // Glowing neon reactor core + chest plate lines
    rect(tx - 12, torsoY + 12, 24, 2, OUT);
    rect(tx - 5, torsoY + 4, 10, 9, OUT);
    rect(tx - 3, torsoY + 6, 6, 5, ACCENT);
    rect(tx - 1, torsoY + 7, 2, 3, '#ffffff');
    // Utility neon belt + tapered hip plate
    block(tx - 15, torsoY + 25, 30, 6, '#140826');
    rect(tx - 12, torsoY + 27, 24, 2, ACCENT);
    tapered([[tx - 7, torsoY + 31, 14, 7], [tx - 5, torsoY + 38, 10, 7]], P_MAIN);
  } else {
    // Iconic MK II Quilted Ninja V-Tabard (SCORCH-WRAITH / ZERO-FROST)
    // Stepped V-harness straps converging cleanly from broad shoulders into waist!
    tapered(
      [
        [tx - 17, torsoY, 11, 9],
        [tx - 14, torsoY + 9, 10, 9],
        [tx - 11, torsoY + 18, 22, 9],
      ],
      P_MAIN
    );
    tapered(
      [
        [tx + 6, torsoY, 11, 9],
        [tx + 4, torsoY + 9, 10, 9],
      ],
      P_MAIN
    );
    // Quilted MK horizontal armor stitch ridges!
    for (let r = 3; r <= 18; r += 5) {
      rect(tx - 16, torsoY + r, 9, 1, P_LO);
      rect(tx + 7, torsoY + r, 9, 1, P_LO);
    }
    // Deep muscular chest V-cut
    rect(tx - 4, torsoY + 1, 8, 15, DARK_HI);
    rect(tx - 1, torsoY + 3, 2, 12, OUT);
    // Ornate sash belt + gold buckle + dramatic tapered hanging ninja tabard!
    block(tx - 15, torsoY + 26, 30, 6, S_MAIN);
    block(tx - 4, torsoY + 25, 8, 8, '#ffd000');
    const tabSwing = Math.sin(animTick * 0.16) * 2;
    tapered(
      [
        [tx - 8, torsoY + 32, 16, 8],
        [tx - 6 + tabSwing * 0.4, torsoY + 40, 12, 9],
      ],
      P_MAIN
    );
    rect(tx - 3 + tabSwing * 0.3, torsoY + 34, 6, 12, P_HI);
  }

  // Sculpted Angled Shoulder Pauldrons (always sculpted on Hero, gets spiked at high Armor Tier!)
  tapered(
    [
      [tx - 26, torsoY - 3, 12, 6],
      [tx - 24, torsoY + 3, 10, 6],
    ],
    P_MAIN
  );
  tapered(
    [
      [tx + 14, torsoY - 3, 12, 6],
      [tx + 14, torsoY + 3, 10, 6],
    ],
    P_MAIN
  );
  if (armorTier >= 3 || heroAura) {
    rect(tx - 28, torsoY - 5, 5, 4, ACCENT);
    rect(tx + 23, torsoY - 5, 5, 4, ACCENT);
  }

  // Overdrive MK-II pulsing neon chest core!
  if (hasOverdrive) {
    const coreCol = animTick % 8 < 4 ? '#ffffff' : '#ffd000';
    rect(tx - 4, torsoY + 8, 8, 8, OUT);
    rect(tx - 3, torsoY + 9, 6, 6, coreCol);
  }

  // =========================================================================
  // 5. SCULPTED 16-BIT HEAD, CONICAL SHOGUN HAT, NINJA MASK & GLOWING EYES
  // =========================================================================
  const headY = torsoY - 25;
  const hx = tx + 1;

  // Muscular neck
  rect(hx - 5, torsoY - 4, 10, 5, SKIN_LO);

  // Tapered sculptural head silhouette (cranium -> jaw!)
  tapered(
    [
      [hx - 11, headY, 22, 14],
      [hx - 10, headY + 14, 20, 6],
      [hx - 7, headY + 20, 14, 3],
    ],
    SKIN
  );

  if (archetype === 'raid_volt') {
    // ICONIC SWEEPING 5-TIER STEPPED CONICAL THUNDER HAT + GLOWING NEON RIM!
    tapered(
      [
        [hx - 5, headY - 16, 10, 4],
        [hx - 13, headY - 12, 26, 4],
        [hx - 23, headY - 8, 46, 5],
        [hx - 35, headY - 3, 70, 6],
      ],
      '#dbeafe'
    );
    // Shaded stepped rings on conical hat + blazing cyan electric brim!
    rect(hx - 23, headY - 4, 46, 2, '#93c5fd');
    rect(hx - 13, headY - 9, 26, 2, '#93c5fd');
    rect(hx - 35, headY + 2, 70, 2, '#00f0ff');
    rect(hx - 4, headY - 17, 8, 3, '#00f0ff');
    // Dramatic pitch-dark shadow under hat + crackling electric eyes + energy flare!
    rect(hx - 11, headY + 5, 22, 11, '#060c20');
    rect(hx + 1, headY + 9, 6, 3, '#00f0ff');
    rect(hx + 2, headY + 9, 3, 2, '#ffffff');
    rect(hx + 8, headY + 9, 4, 3, '#ffffff');
    // Subtle glowing eye energy wisp trailing back
    if (intenseAura) {
      ctx.save();
      ctx.globalAlpha = 0.7;
      rect(hx - 6, headY + 9, 7, 2, '#00f0ff');
      ctx.restore();
    }
    rect(hx - 7, headY + 17, 14, 4, SKIN_LO);
  } else if (archetype === 'ryu_dragon') {
    // Spiky SF-Alpha Martial Hair with 3-tone tufts + Flowing 3-Segment Crimson Headband!
    tapered(
      [
        [hx - 14, headY - 5, 28, 8],
        [hx - 13, headY + 3, 7, 10],
      ],
      '#150c22'
    );
    // Sculpted spiky hair tufts
    block(hx - 12, headY - 10, 6, 6, '#150c22', { hi: '#3a2559' });
    block(hx - 4, headY - 12, 8, 8, '#150c22', { hi: '#3a2559' });
    block(hx + 5, headY - 10, 7, 6, '#150c22', { hi: '#3a2559' });
    // Bold crimson headband + 3-segment dynamic animated fluttering tails!
    block(hx - 12, headY + 1, 25, 5, P_MAIN);
    const fl1 = Math.sin(animTick * 0.24) * 4;
    const fl2 = Math.cos(animTick * 0.24) * 6;
    const fl3 = Math.sin(animTick * 0.24 - 1.2) * 8;
    block(hx - 23, headY + 2 + fl1 * 0.4, 11, 4, P_MAIN);
    block(hx - 32, headY + 5 + fl2 * 0.5, 10, 4, P_LO);
    block(hx - 40, headY + 8 + fl3 * 0.6, 9, 3, P_MAIN);
    // Intense martial brow, eyes & determined jawline
    rect(hx + 1, headY + 8, 10, 2, '#1a0f24');
    rect(hx + 2, headY + 10, 4, 3, '#ffffff');
    rect(hx + 4, headY + 10, 2, 3, '#0b0514');
    rect(hx + 8, headY + 10, 3, 3, '#ffffff');
    rect(hx + 2, headY + 16, 7, 2, SKIN_LO);
    rect(hx + 3, headY + 19, 5, 2, SKIN_HI);
  } else {
    // High-Definition MK Ninja Hood & Sculpted Armored Mask!
    tapered(
      [
        [hx - 10, headY - 5, 20, 4],
        [hx - 13, headY - 1, 26, 9],
      ],
      DARK
    );
    rect(hx - 13, headY + 8, 6, 14, DARK);
    // Sculpted Tapered Ninja Faceplate Mask with Metallic Breather Vents!
    tapered(
      [
        [hx - 11, headY + 12, 23, 6],
        [hx - 9, headY + 18, 19, 5],
      ],
      P_MAIN
    );
    rect(hx + 2, headY + 14, 8, 2, P_LO);
    rect(hx + 3, headY + 17, 7, 2, OUT);
    rect(hx + 4, headY + 20, 5, 2, P_HI);
    // Dramatic shadowed eye visor slit + blazing glowing clan eyes!
    rect(hx - 7, headY + 6, 18, 6, '#10061c');
    const eyeCol = archetype === 'scorch_wraith' ? '#fff799' : archetype === 'zero_frost' ? '#aef9ff' : ACCENT;
    rect(hx + 1, headY + 8, 5, 3, eyeCol);
    rect(hx + 8, headY + 8, 4, 3, '#ffffff');
    // Glowing eye energy trail on intense aura!
    if (intenseAura) {
      ctx.save();
      ctx.globalAlpha = 0.65;
      rect(hx - 5, headY + 8, 6, 2, eyeCol);
      ctx.restore();
    }
    if (archetype === 'cyber_blade') {
      // Glowing cyber-visor + 3-segment swinging magenta ponytail!
      rect(hx - 2, headY + 8, 14, 3, ACCENT);
      rect(hx + 4, headY + 8, 6, 2, '#ffffff');
      const p1 = Math.sin(animTick * 0.22) * 3;
      const p2 = Math.cos(animTick * 0.22) * 5;
      tapered(
        [
          [hx - 22, headY + 2 + p1 * 0.3, 9, 10],
          [hx - 27, headY + 11 + p2 * 0.5, 8, 9],
          [hx - 31, headY + 19 + p2 * 0.8, 6, 7],
        ],
        P_MAIN
      );
    }
  }

  // ELDER GOD FLOATING GOLDEN PIXEL CROWN
  if (hasMantle) {
    const bob = Math.sin(animTick * 0.16) * 3;
    const cy = headY - (archetype === 'raid_volt' ? 25 : 17) + bob;
    block(hx - 12, cy, 24, 6, '#ffd000');
    block(hx - 12, cy - 6, 5, 6, '#ffd000');
    block(hx - 3, cy - 10, 6, 10, '#fff799');
    block(hx + 7, cy - 6, 5, 6, '#ffd000');
    rect(hx - 2, cy + 1, 4, 4, '#ff2a85');
  }

  // =========================================================================
  // 6. SCULPTED ARTICULATED ARMS, GAUNTLETS & 16-BIT PLASMA WEAPONS
  // =========================================================================
  if (isMeditate) {
    // Gently raised arms cradling an OPEN FLOATING ILLUMINATED 16-BIT BOOK!
    const bookBob = Math.sin(animTick * 0.11 + 0.8) * 2.5;
    // Rear & front calm holding arms
    tapered([[tx - 22, torsoY + 9, 9, 11], [tx - 16, torsoY + 18, 12, 8]], SKIN);
    block(tx - 8, torsoY + 17, 10, 8, P_LO);
    tapered([[tx + 10, torsoY + 8, 10, 10], [tx + 15, torsoY + 16, 11, 8]], SKIN);
    block(tx + 21, torsoY + 15, 10, 8, P_MAIN);

    // Floating Open Pixel Tome right in front of the fighter!
    const bx = tx + 16;
    const by = torsoY + 6 + bookBob;
    // Soft golden magical glow around the open book
    ctx.save();
    ctx.globalAlpha = 0.28 + pulse * 0.2;
    rect(bx - 4, by - 5, 36, 26, '#ffd000');
    ctx.globalAlpha = 0.22;
    rect(bx - 1, by - 9, 30, 14, '#00f0ff');
    ctx.restore();

    // Ornate leather cover + gold spine
    block(bx, by + 3, 14, 15, '#4c1d95');
    block(bx + 15, by + 3, 14, 15, '#4c1d95');
    rect(bx + 13, by + 5, 3, 14, '#ffd000');
    // Left open parchment page
    rect(bx + 2, by + 1, 11, 14, '#fffbeb');
    rect(bx + 2, by + 1, 11, 2, '#ffffff');
    // Right open parchment page
    rect(bx + 16, by + 1, 11, 14, '#fef3c7');
    rect(bx + 16, by + 1, 11, 2, '#ffffff');
    // Crisp tiny pixel text lines on both pages
    for (let row = 0; row < 4; row++) {
      rect(bx + 4, by + 4 + row * 3, 7, 1, '#6b21a8');
      rect(bx + 18, by + 4 + row * 3, 7, 1, '#6b21a8');
    }
    // Animated glowing page-turn shimmer every ~90 ticks!
    const flipPhase = animTick % 90;
    if (flipPhase < 18) {
      const pShift = Math.round((flipPhase / 18) * 14);
      rect(bx + 24 - pShift, by - 1, 4, 14, '#ffffff');
      rect(bx + 25 - pShift, by, 2, 12, '#ffd000');
    }
    // Cute floating knowledge sparkles / pixel runes rising from the open pages!
    ctx.save();
    for (let k = 0; k < 5; k++) {
      const kLife = (animTick * 0.6 + k * 14) % 44;
      const kp = kLife / 44;
      const rx = bx + 6 + ((k * 7) % 18) + Math.sin(animTick * 0.08 + k * 2) * 3;
      const ry = by - 2 - kLife * 0.75;
      ctx.globalAlpha = Math.max(0, (1 - kp) * 0.9);
      rect(rx, ry, 3, 3, k % 2 === 0 ? '#ffd000' : '#00f0ff');
      rect(rx + 1, ry + 1, 1, 1, '#ffffff');
    }
    ctx.restore();
  } else if (state === 'uppercut') {
    // ICONIC MORTAL KOMBAT RISING DRAGON UPPERCUT!
    tapered([[tx - 24, torsoY + 10, 10, 12], [tx - 26, torsoY + 21, 10, 9]], SKIN);
    block(tx - 27, torsoY + 22, 11, 9, P_LO);
    // Skyward thrusting uppercut arm + blazing vertical shockwave!
    tapered([[tx + 10, torsoY - 12, 11, 18], [tx + 14, torsoY - 28, 10, 16]], SKIN);
    block(tx + 12, torsoY - 38, 15, 13, P_MAIN);
    rect(tx + 14, torsoY - 37, 11, 4, '#ffffff');
    ctx.save();
    ctx.globalAlpha = 0.9;
    rect(tx + 11, torsoY - 62, 16, 24, P_MAIN);
    rect(tx + 15, torsoY - 72, 9, 34, ACCENT);
    rect(tx + 18, torsoY - 78, 4, 38, '#ffffff');
    ctx.restore();
  } else if (state === 'sweep') {
    // Low braced arm balancing the crouching sweep
    tapered([[tx - 22, torsoY + 10, 10, 12], [tx - 28, torsoY + 20, 10, 12]], SKIN);
    block(tx - 30, torsoY + 28, 11, 9, P_MAIN);
    tapered([[tx + 10, torsoY + 6, 10, 10], [tx + 18, torsoY + 12, 10, 9]], SKIN);
    block(tx + 22, torsoY + 13, 10, 9, P_MAIN);
  } else if (state === 'punch') {
    // Bracing rear martial arm
    tapered([[tx - 25, torsoY + 6, 10, 11], [tx - 27, torsoY + 17, 10, 10]], SKIN);
    block(tx - 28, torsoY + 19, 11, 9, P_MAIN);
    // Explosive straight lead punch + blazing energy shockwave!
    tapered([[tx + 8, torsoY + 5, 16, 10], [tx + 22, torsoY + 4, 14, 9]], SKIN);
    block(tx + 30, torsoY + 2, 14, 14, P_MAIN);
    rect(tx + 38, torsoY + 4, 5, 10, P_HI);
    ctx.save();
    ctx.globalAlpha = 0.9;
    rect(tx + 44, torsoY - 1, 16, 4, '#ffffff');
    rect(tx + 46, torsoY + 4, 22, 9, ACCENT);
    rect(tx + 44, torsoY + 14, 15, 4, P_MAIN);
    ctx.restore();
  } else if (state === 'special') {
    // Dramatic twin-palm Hadouken / Elemental Blast summon pose!
    block(tx + 5, torsoY + 3, 24, 8, SKIN);
    block(tx + 5, torsoY + 15, 24, 8, SKIN);
    block(tx + 22, torsoY + 2, 10, 10, P_MAIN);
    block(tx + 22, torsoY + 14, 10, 10, P_MAIN);
    // Roaring multi-layer energy orb between hands!
    ctx.save();
    rect(tx + 29, torsoY - 2, 24, 28, P_MAIN);
    rect(tx + 33, torsoY + 2, 16, 20, ACCENT);
    rect(tx + 37, torsoY + 6, 8, 12, '#ffffff');
    // Crackling spikes off orb
    rect(tx + 38, torsoY - 8, 4, 6, '#ffffff');
    rect(tx + 38, torsoY + 26, 4, 6, '#ffffff');
    rect(tx + 53, torsoY + 10, 8, 4, '#ffffff');
    ctx.restore();
  } else if (state === 'breaker') {
    // 💥 MK KOMBAT BREAKER! Crossed arms blasting out a blinding golden shockwave ring!
    ctx.save();
    ctx.globalAlpha = 0.42;
    rect(tx - 54, torsoY - 30, 108, 108, '#ffd000');
    ctx.globalAlpha = 0.78;
    rect(tx - 46, torsoY - 22, 92, 5, '#ffffff');
    rect(tx - 46, torsoY + 66, 92, 5, '#ffffff');
    rect(tx - 46, torsoY - 22, 5, 92, '#ffffff');
    rect(tx + 41, torsoY - 22, 5, 92, '#ffffff');
    ctx.restore();
    tapered([[tx - 32, torsoY + 4, 16, 10], [tx - 42, torsoY + 8, 12, 10]], SKIN);
    tapered([[tx + 16, torsoY + 4, 16, 10], [tx + 30, torsoY + 8, 12, 10]], SKIN);
    block(tx - 44, torsoY + 6, 12, 12, '#ffd000');
    block(tx + 32, torsoY + 6, 12, 12, '#ffd000');
  } else if (state === 'throw') {
    // Powerful MK Shoulder Throw / Body Slam pose!
    tapered([[tx - 16, torsoY - 12, 12, 16], [tx + 8, torsoY - 16, 20, 12]], SKIN);
    block(tx + 24, torsoY - 18, 14, 14, '#ffd000');
    tapered([[tx + 10, torsoY + 6, 18, 10], [tx + 24, torsoY + 10, 14, 10]], SKIN);
    block(tx + 32, torsoY + 9, 14, 12, P_MAIN);
  } else if (state === 'reeling') {
    // Scorpion Spear Reeling Stun — arms flung back + burning chest spark!
    tapered([[tx - 30, torsoY - 2, 14, 10], [tx - 38, torsoY + 6, 12, 10]], SKIN);
    tapered([[tx + 10, torsoY + 12, 12, 10], [tx + 18, torsoY + 20, 10, 10]], SKIN);
    rect(tx + 2, torsoY + 6, 10, 10, '#ffd000');
    rect(tx + 4, torsoY + 8, 6, 6, '#ffffff');
  } else if (state === 'block') {
    // Braced defensive forearm + segmented holographic neon barrier!
    block(tx + 5, torsoY + 3, 13, 25, P_MAIN);
    ctx.save();
    ctx.globalAlpha = 0.48;
    rect(tx + 21, torsoY - 16, 10, 76, '#00f0ff');
    ctx.globalAlpha = 0.9;
    rect(tx + 24, torsoY - 12, 3, 68, '#ffffff');
    for (let sy = torsoY - 8; sy <= torsoY + 48; sy += 14) {
      rect(tx + 20, sy, 12, 2, '#aef9ff');
    }
    ctx.restore();
  } else if (state === 'victory') {
    // Heroic raised fists triumph + roaring sky pillar!
    ctx.save();
    ctx.globalAlpha = 0.24;
    rect(tx - 28, -165, 56, 165, P_MAIN);
    ctx.globalAlpha = 0.38;
    rect(tx - 10, -165, 20, 165, '#ffffff');
    ctx.restore();

    tapered([[tx - 25, torsoY - 26, 10, 15], [tx - 22, torsoY - 11, 10, 15]], SKIN);
    tapered([[tx + 15, torsoY - 26, 10, 15], [tx + 12, torsoY - 11, 10, 15]], SKIN);
    block(tx - 27, torsoY - 32, 13, 10, P_MAIN);
    block(tx + 14, torsoY - 32, 13, 10, P_MAIN);
  } else {
    // Iconic Angled Martial Arts Guard Stance (bent arms + glowing fists!)
    const armBob = Math.sin(animTick * 0.14 + 1) * 2.2;
    // Back upper arm + angled forearm + rear gauntlet
    tapered([[tx - 26, torsoY + 5 + armBob, 10, 12], [tx - 28, torsoY + 16 + armBob, 10, 10]], SKIN);
    block(tx - 29, torsoY + 19 + armBob, 12, 10, P_MAIN);
    rect(tx - 28, torsoY + 21 + armBob, 4, 6, P_HI);

    // Front muscular lead arm angled forward into fighting guard!
    tapered([[tx + 12, torsoY + 5 - armBob, 11, 10], [tx + 20, torsoY + 3 - armBob, 11, 10]], SKIN);
    block(tx + 23, torsoY + 1 - armBob, 12, 12, P_MAIN);
    rect(tx + 30, torsoY + 3 - armBob, 4, 8, P_HI);

    // Subtle elemental fist glow when Hero Aura / Overdrive is active!
    if (intenseAura && !hasWeapon) {
      ctx.save();
      ctx.globalAlpha = 0.72;
      const fPulse = animTick % 12 < 6 ? 1 : 0;
      rect(tx + 26 - fPulse, torsoY - 2 - armBob, 10 + fPulse * 2, 3, ACCENT);
      rect(tx + 35, torsoY + 3 - armBob, 4, 6, '#ffffff');
      ctx.restore();
    }

    // 7. 16-BIT UPGRADED PLASMA WEAPON!
    if (hasWeapon) {
      const wy = torsoY + 2 - armBob;
      if (archetype === 'cyber_blade') {
        block(tx + 29, wy - 18, 20, 20, P_MAIN);
        rect(tx + 32, wy - 16, 15, 15, ACCENT);
        rect(tx + 37, wy - 13, 8, 8, '#ffffff');
        rect(tx + 29, wy + 2, 6, 8, '#ffd000');
      } else if (archetype === 'ryu_dragon') {
        block(tx + 22, wy - 4, 17, 17, '#ff6d00');
        rect(tx + 25, wy - 1, 11, 11, '#ffd000');
        rect(tx + 28, wy + 2, 5, 5, '#ffffff');
      } else if (archetype === 'raid_volt') {
        block(tx + 30, wy - 40, 6, 62, '#00f0ff');
        rect(tx + 32, wy - 40, 2, 62, '#ffffff');
        block(tx + 27, wy - 44, 12, 7, '#ffd000');
      } else {
        // Gleaming Stepped Energy Katana / Cryo Blade!
        block(tx + 28, wy - 3, 10, 5, '#ffd000');
        block(tx + 30, wy - 40, 6, 37, ACCENT);
        rect(tx + 32, wy - 40, 2, 36, '#ffffff');
        rect(tx + 32, wy - 45, 3, 6, '#ffffff');
      }
    }
  }

  // =========================================================================
  // 8. 100x FOREGROUND CRACKLING LIGHTNING, ORBITING SHARDS & STATUS FX!
  // =========================================================================
  if (!opts.minimalAura && intenseAura && !isMeditate) {
    ctx.save();
    // Foreground orbiting neon spirit shards (passing in front of fighter!)
    const orbCount = heroAura ? 6 : 4;
    for (let o = 0; o < orbCount; o++) {
      const ang = animTick * 0.075 + (o * Math.PI * 2) / orbCount;
      if (Math.sin(ang) >= 0) {
        const ox = Math.cos(ang) * (heroAura ? 44 : 34);
        const oy = -56 + Math.sin(ang * 2) * 26;
        ctx.globalAlpha = 0.85;
        rect(ox - 3, oy - 3, 6, 6, o % 2 === 0 ? auraColor : auraAlt);
        rect(ox - 1.5, oy - 1.5, 3, 3, '#ffffff');
      }
    }

    // Multi-segment crackling pixel lightning arcs around the hero!
    const arcStep = Math.floor(animTick / 4);
    ctx.globalAlpha = 0.85;
    if (heroAura || archetype === 'raid_volt' || hasOverdrive) {
      const side1 = arcStep % 2 === 0 ? 1 : -1;
      bolt(
        side1 * 24,
        -88 + ((arcStep * 13) % 24),
        side1 * 44,
        -42 + ((arcStep * 19) % 26),
        arcStep,
        auraAlt,
        '#ffffff'
      );
      if (heroAura) {
        bolt(
          -side1 * 28,
          -30 - ((arcStep * 17) % 34),
          -side1 * 42,
          -78 - ((arcStep * 11) % 22),
          arcStep + 5,
          auraColor,
          '#ffffff'
        );
      }
    }
    ctx.restore();
  }

  // Freeze Ice Block FX
  if (freezeTimer > 0) {
    ctx.save();
    ctx.globalAlpha = 0.52;
    rect(-28, -110, 56, 112, '#00f0ff');
    ctx.globalAlpha = 0.9;
    rect(-28, -110, 56, 4, '#ffffff');
    rect(-28, -110, 4, 112, '#aef9ff');
    rect(24, -110, 4, 112, '#0077ff');
    ctx.restore();
  }

  // Burn Flames FX
  if (burnTimer > 0) {
    for (let i = 0; i < 8; i++) {
      const fx = -20 + ((i * 15 + animTick * 2) % 40);
      const fy = -16 - ((animTick * 3 + i * 19) % 80);
      rect(fx, fy, 4, 7, i % 2 === 0 ? '#ff6d00' : '#ffd000');
      rect(fx + 1, fy + 2, 2, 3, '#ffffff');
    }
  }

  ctx.restore();
}
