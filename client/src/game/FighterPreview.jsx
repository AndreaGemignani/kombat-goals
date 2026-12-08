import React, { useEffect, useRef } from 'react';
import { getEffectiveArchetypePalette } from '@shared/constants.js';
import { drawPixelFighter } from './pixelSprites.js';

export default function FighterPreview({
  archetype = 'scorch_wraith',
  skin = 'default',
  upgrades = {},
  stats = {},
  pose = 'idle',
  width = 160,
  height = 170,
  scale = 3.2,
  facing = 1,
  showPedestal = true,
  heroAura = false,
  minimalAura = false,
  className = '',
  style = undefined,
}) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let rafId;
    let tick = 0;

    const render = () => {
      tick += 1;
      ctx.clearRect(0, 0, width, height);
      ctx.imageSmoothingEnabled = false;

      const arch = getEffectiveArchetypePalette(archetype, skin);

      // Subtle radial glow behind fighter (boosted dramatically on Hero Stage!)
      const cx = width / 2;
      const floorY = showPedestal ? height - 16 : height - 6;
      const grad = ctx.createRadialGradient(cx, floorY - height * 0.38, 6, cx, floorY - height * 0.38, width * (heroAura ? 0.6 : 0.5));
      grad.addColorStop(0, `${arch.primaryColor}${heroAura ? '55' : '30'}`);
      grad.addColorStop(0.55, `${arch.accentColor}${heroAura ? '24' : '10'}`);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      if (showPedestal) {
        // Multi-tiered Neon Arcade Pedestal Platform + Hero Energy Floor Ring
        const pedW = Math.min(width * 0.72, 232);
        if (heroAura) {
          const pulse = 0.5 + 0.5 * Math.sin(tick * 0.14);
          ctx.save();
          ctx.globalAlpha = 0.34 + pulse * 0.28;
          ctx.fillStyle = arch.primaryColor;
          ctx.fillRect(cx - pedW * 0.65, floorY - 8, pedW * 1.3, 4);
          ctx.fillStyle = arch.accentColor;
          ctx.fillRect(cx - pedW * 0.58, floorY + 9, pedW * 1.16, 3);
          ctx.restore();
        }
        ctx.fillStyle = '#1b1138';
        ctx.fillRect(cx - pedW / 2, floorY - 4, pedW, 14);
        ctx.fillStyle = arch.primaryColor;
        ctx.fillRect(cx - pedW / 2, floorY - 5, pedW, 3);
        ctx.fillStyle = arch.accentColor;
        ctx.fillRect(cx - pedW / 2 + 10, floorY + 8, pedW - 20, 2);
        ctx.fillStyle = '#090414';
        ctx.fillRect(cx - pedW / 2 + 8, floorY + 1, pedW - 16, 5);
      }

      drawPixelFighter(
        ctx,
        {
          x: cx,
          y: floorY - 2,
          facing,
          scale,
          state: pose,
          animTick: tick,
          archetype,
          skin,
          upgrades,
          stats,
        },
        { heroAura, minimalAura }
      );

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [archetype, skin, upgrades, stats, pose, width, height, scale, facing, showPedestal, heroAura, minimalAura]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className={className}
      style={{
        display: 'block',
        margin: '0 auto',
        imageRendering: 'pixelated',
        maxWidth: '100%',
        ...style,
      }}
    />
  );
}
