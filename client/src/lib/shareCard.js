import { getEffectiveArchetypePalette } from '@shared/constants.js';
import { drawPixelFighter } from '../game/pixelSprites.js';

// Pure client-side 9:16 (1080x1920) Retro Neon Story Card Generator
// Ready for Instagram Stories / TikTok / WhatsApp Status — zero server cost, zero referral KP!

function wrapText(ctx, text, maxWidth) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawNeonBox(ctx, x, y, w, h, borderColor = '#00f0ff', fillColor = 'rgba(10, 5, 24, 0.92)') {
  ctx.save();
  ctx.fillStyle = fillColor;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 6;
  ctx.strokeRect(x, y, w, h);
  // Inner subtle highlight
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 8, y + 8, w - 16, h - 16);
  ctx.restore();
}

export async function generateStoryCardBlob({
  kind = 'profile', // 'profile' | 'victory' | 'goal' | 'pact'
  user,
  opponent = null,
  headline = '',
  subheadline = '',
  badges = [],
  fatality = false,
  lang = 'it',
}) {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  const arch = getEffectiveArchetypePalette(user?.archetype, user?.activeSkin || user?.skin);
  const accent = fatality ? '#ff1e3c' : kind === 'pact' ? '#ffd000' : arch.primaryColor;

  // 1. Deep 90s Synthwave Sky Gradient
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#05020e');
  sky.addColorStop(0.45, fatality ? '#2a0514' : '#160934');
  sky.addColorStop(0.76, fatality ? '#44091e' : '#260d4c');
  sky.addColorStop(1, '#070312');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // 2. Pixel Starfield
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 65; i++) {
    const sx = (i * 173 + 41) % W;
    const sy = (i * 97 + 29) % 1080;
    const sz = i % 3 === 0 ? 5 : 3;
    ctx.fillRect(sx, sy, sz, sz);
  }

  // 3. Giant Retro Sun / Moon behind Fighter
  const sunX = W / 2;
  const sunY = 760;
  const sunRad = ctx.createRadialGradient(sunX, sunY, 40, sunX, sunY, 360);
  sunRad.addColorStop(0, `${accent}70`);
  sunRad.addColorStop(0.55, `${arch.accentColor}26`);
  sunRad.addColorStop(1, 'transparent');
  ctx.fillStyle = sunRad;
  ctx.fillRect(sunX - 380, sunY - 380, 760, 760);

  ctx.save();
  ctx.fillStyle = fatality ? '#991b1b' : '#ff2a85';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 210, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = fatality ? '#ff1e3c' : '#ffd000';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 182, 0, Math.PI * 2);
  ctx.fill();
  // Synthwave stripes across moon
  ctx.fillStyle = fatality ? '#2a0514' : '#160934';
  for (let s = 0; s < 7; s++) {
    ctx.fillRect(sunX - 220, sunY + 25 + s * 28, 440, 8 + s);
  }
  ctx.restore();

  // 4. Perspective Neon Floor Grid
  const floorY = 1135;
  ctx.fillStyle = '#0c051c';
  ctx.fillRect(0, floorY, W, H - floorY);
  ctx.fillStyle = accent;
  ctx.fillRect(0, floorY, W, 6);

  ctx.save();
  ctx.strokeStyle = `${accent}44`;
  ctx.lineWidth = 3;
  for (let fy = floorY + 34; fy < H; fy += 48) {
    ctx.beginPath();
    ctx.moveTo(0, fy);
    ctx.lineTo(W, fy);
    ctx.stroke();
  }
  for (let i = -8; i <= 8; i++) {
    ctx.beginPath();
    ctx.moveTo(W / 2 + i * 74, floorY);
    ctx.lineTo(W / 2 + i * 210, H);
    ctx.stroke();
  }
  ctx.restore();

  // 5. Outer Arcade Cabinet Frame
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.strokeRect(30, 30, W - 60, H - 60);
  ctx.strokeStyle = '#00f0ff';
  ctx.lineWidth = 3;
  ctx.strokeRect(46, 46, W - 92, H - 92);

  // 6. Top Brand Header
  ctx.textAlign = 'center';
  ctx.font = 'bold 54px "Press Start 2P", monospace';
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#05020c';
  ctx.strokeText('KOMBAT GOALS', W / 2, 168);
  ctx.fillStyle = '#ffd000';
  ctx.fillText('KOMBAT GOALS', W / 2, 168);

  ctx.font = 'bold 22px "Press Start 2P", monospace';
  ctx.fillStyle = '#00f0ff';
  ctx.fillText(
    lang === 'en' ? 'DISCIPLINE • 16-BIT PVP ARENA' : 'DISCIPLINA • ARENA PVP 16-BIT',
    W / 2,
    218
  );

  // 7. Kind Banner (VICTORY / GOAL / PACT / WARRIOR CARD)
  const bannerLabel =
    headline ||
    (kind === 'victory'
      ? fatality
        ? '💀 FATALITY VICTORY!'
        : '🏆 ARENA VICTORY!'
      : kind === 'goal'
        ? '⚡ MISSION COMPLETE!'
        : kind === 'pact'
          ? '🤝 PATTO TRA AMICI'
          : '🔥 WARRIOR CARD');

  drawNeonBox(ctx, 90, 265, W - 180, 128, accent, 'rgba(9, 4, 20, 0.92)');
  ctx.font = 'bold 34px "Press Start 2P", monospace';
  ctx.fillStyle = fatality ? '#ff1e3c' : '#ffd000';
  const bannerLines = wrapText(ctx, bannerLabel.toUpperCase(), W - 240).slice(0, 2);
  bannerLines.forEach((line, idx) => {
    const yOff = bannerLines.length === 1 ? 344 : 322 + idx * 42;
    ctx.fillText(line, W / 2, yOff);
  });

  // 8. Hero Fighter(s) Center Stage!
  if (kind === 'victory' && opponent) {
    // Face-off render (winner larger & victorious on left, opponent KO/dizzy on right!)
    drawPixelFighter(
      ctx,
      {
        x: W * 0.34,
        y: floorY - 8,
        facing: 1,
        scale: 12.2,
        state: 'victory',
        animTick: 18,
        archetype: user?.archetype || 'scorch_wraith',
        skin: user?.activeSkin || user?.skin || 'default',
        upgrades: user?.upgrades || {},
        stats: user?.stats || {},
      },
      { heroAura: true }
    );
    drawPixelFighter(
      ctx,
      {
        x: W * 0.72,
        y: floorY - 8,
        facing: -1,
        scale: 9.8,
        state: 'dizzy',
        animTick: 8,
        archetype: opponent?.archetype || 'zero_frost',
        skin: opponent?.activeSkin || opponent?.skin || 'default',
        upgrades: opponent?.upgrades || {},
        stats: opponent?.stats || {},
      },
      { minimalAura: true }
    );
    ctx.font = 'bold 54px "Press Start 2P", monospace';
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#06020e';
    ctx.strokeText('VS', W / 2 + 18, floorY - 220);
    ctx.fillStyle = '#ff2a85';
    ctx.fillText('VS', W / 2 + 18, floorY - 220);
  } else {
    // Huge centerpiece Hero Fighter!
    drawPixelFighter(
      ctx,
      {
        x: W / 2,
        y: floorY - 12,
        facing: 1,
        scale: 14.2,
        state: kind === 'goal' ? 'victory' : kind === 'pact' ? 'special' : 'idle',
        animTick: 24,
        archetype: user?.archetype || 'scorch_wraith',
        skin: user?.activeSkin || user?.skin || 'default',
        upgrades: user?.upgrades || {},
        stats: user?.stats || {},
      },
      { heroAura: true }
    );
  }

  // 9. Identity + Subheadline + Stat Cards Box
  drawNeonBox(ctx, 84, 1185, W - 168, 510, '#00f0ff', 'rgba(8, 4, 20, 0.94)');

  const nameText = String(user?.displayName || user?.username || 'WARRIOR').toUpperCase();
  ctx.font = 'bold 40px "Press Start 2P", monospace';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(nameText.slice(0, 16), W / 2, 1265);

  const rankBadge = user?.stats?.rank ? `${user.stats.rank.badge} ${user.stats.rank.name}` : arch.name;
  ctx.font = 'bold 22px "Press Start 2P", monospace';
  ctx.fillStyle = user?.stats?.rank?.color || arch.primaryColor;
  ctx.fillText(`${rankBadge}${user?.playerTag ? `  •  ${user.playerTag}` : ''}`, W / 2, 1318);

  if (subheadline) {
    ctx.font = 'bold 24px monospace';
    ctx.fillStyle = '#e2e8f0';
    const subLines = wrapText(ctx, subheadline, W - 240).slice(0, 2);
    subLines.forEach((line, idx) => {
      ctx.fillText(line, W / 2, 1384 + idx * 36);
    });
  }

  // 3 Highlight Stat Pills
  const pills =
    badges.length > 0
      ? badges.slice(0, 3)
      : [
          { label: 'POWER', value: `⚡ ${user?.stats?.powerLevel || 100}`, color: '#00f0ff' },
          { label: 'STREAK', value: `🔥 ${user?.streak || 0}`, color: '#39ff14' },
          {
            label: lang === 'en' ? 'GOALS' : 'OBIETTIVI',
            value: `✓ ${user?.goalsCompleted || 0}`,
            color: '#ffd000',
          },
        ];

  const pillGap = 24;
  const pillW = Math.floor((W - 240 - pillGap * (pills.length - 1)) / pills.length);
  const pillY = 1485;
  pills.forEach((p, idx) => {
    const px = 120 + idx * (pillW + pillGap);
    drawNeonBox(ctx, px, pillY, pillW, 160, p.color || '#ffd000', '#060312');
    ctx.font = 'bold 18px "Press Start 2P", monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(String(p.label || '').slice(0, 12), px + pillW / 2, pillY + 56);
    ctx.font = 'bold 30px "Press Start 2P", monospace';
    ctx.fillStyle = p.color || '#ffffff';
    ctx.fillText(String(p.value || '').slice(0, 12), px + pillW / 2, pillY + 118);
  });

  // 10. Clean Non-Spammy Footer Watermark (NO referral gift!)
  ctx.font = 'bold 22px "Press Start 2P", monospace';
  ctx.fillStyle = '#ffd000';
  ctx.fillText('kombat-goals.onrender.com', W / 2, 1785);
  ctx.font = '18px monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(
    lang === 'en'
      ? 'Real goals power up your fighter. Miss a deadline = Downgrade.'
      : 'Gli obiettivi reali potenziano il tuo guerriero. Se molli = Downgrade.',
    W / 2,
    1832
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Impossibile generare la card immagine.'));
    }, 'image/png');
  });
}

export async function shareStoryCard(options) {
  const blob = await generateStoryCardBlob(options);
  const safeName = String(options?.user?.username || 'warrior').replace(/[^a-z0-9_-]/gi, '');
  const filename = `kombat-goals-${options.kind || 'card'}-${safeName}.png`;
  const file = new File([blob], filename, { type: 'image/png' });

  const shareText =
    options.shareText ||
    (options.lang === 'en'
      ? 'My KOMBAT GOALS warrior! Real-life discipline -> 16-bit PvP Arena.'
      : 'Il mio guerriero su KOMBAT GOALS! Disciplina reale -> Arena PvP 16-bit.');

  if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({
        title: 'KOMBAT GOALS',
        text: shareText,
        files: [file],
      });
      return { method: 'share' };
    } catch (err) {
      if (err?.name === 'AbortError') return { method: 'cancelled' };
      // fall through to download
    }
  }

  // Fallback: direct PNG download
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return { method: 'download' };
}
