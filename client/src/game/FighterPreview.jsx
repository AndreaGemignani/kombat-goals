import React, { useEffect, useRef } from 'react';
import { ARCHETYPES } from '@shared/constants.js';
import { drawPixelFighter } from './pixelSprites.js';

export default function FighterPreview({
  archetype = 'scorch_wraith',
  upgrades = {},
  stats = {},
  pose = 'idle',
  width = 160,
  height = 170,
  scale = 3.2,
  facing = 1,
  showPedestal = true,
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

      const arch = ARCHETYPES[archetype] || ARCHETYPES.scorch_wraith;

      // Subtle radial glow behind fighter
      const cx = width / 2;
      const floorY = showPedestal ? height - 20 : height - 6;
      const grad = ctx.createRadialGradient(cx, floorY - 52, 8, cx, floorY - 52, width * 0.52);
      grad.addColorStop(0, `${arch.primaryColor}33`);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      if (showPedestal) {
        // Neon arcade pedestal platform
        ctx.fillStyle = '#1b1138';
        ctx.fillRect(cx - 48, floorY - 4, 96, 12);
        ctx.fillStyle = arch.primaryColor;
        ctx.fillRect(cx - 48, floorY - 4, 96, 3);
        ctx.fillStyle = '#090414';
        ctx.fillRect(cx - 42, floorY + 2, 84, 5);
      }

      drawPixelFighter(ctx, {
        x: cx,
        y: floorY - 2,
        facing,
        scale,
        state: pose,
        animTick: tick,
        archetype,
        upgrades,
        stats,
      });

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [archetype, upgrades, stats, pose, width, height, scale, facing, showPedestal]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      style={{
        display: 'block',
        margin: '0 auto',
        imageRendering: 'pixelated',
        maxWidth: '100%',
      }}
    />
  );
}
