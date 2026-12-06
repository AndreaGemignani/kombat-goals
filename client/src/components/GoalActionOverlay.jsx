import React, { useEffect } from 'react';
import FighterPreview from '../game/FighterPreview.jsx';

// Full-screen 1.25s Arcade Celebration (FLAWLESS DISCIPLINE!) or Crimson CRT Glitch (DOWNGRADE!)
export default function GoalActionOverlay({ fx, user, onDone }) {
  useEffect(() => {
    if (!fx) return undefined;
    const timer = setTimeout(() => onDone?.(), 1350);
    return () => clearTimeout(timer);
  }, [fx, onDone]);

  if (!fx || !user) return null;

  const isWin = fx.kind === 'complete';

  return (
    <div
      className={`m-action-fx-overlay ${isWin ? 'fx-win' : 'fx-fail'}`}
      onClick={onDone}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Escape' && onDone?.()}
    >
      {/* Animated Neon Sparks / Flying Coins */}
      <div className="m-fx-sparks" aria-hidden="true">
        {Array.from({ length: 14 }).map((_, i) => (
          <span
            key={i}
            className="m-fx-spark"
            style={{
              left: `${8 + ((i * 73) % 84)}%`,
              top: `${14 + ((i * 47) % 68)}%`,
              background: isWin
                ? i % 3 === 0
                  ? '#ffd000'
                  : i % 3 === 1
                    ? '#39ff14'
                    : '#00f0ff'
                : i % 2 === 0
                  ? '#ff1e3c'
                  : '#ff6d00',
              animationDelay: `${(i % 5) * 60}ms`,
            }}
          />
        ))}
      </div>

      <div className={`m-fx-card arcade-panel ${isWin ? 'arcade-panel-gold' : 'arcade-panel-red shake-alert'}`}>
        <div
          className="font-arcade"
          style={{
            fontSize: '0.88rem',
            color: isWin ? '#ffd000' : '#ff1e3c',
            textShadow: isWin ? '0 0 14px rgba(255,208,0,0.85)' : '0 0 16px rgba(255,30,60,0.9)',
            marginBottom: 8,
          }}
        >
          {fx.banner}
        </div>

        <FighterPreview
          archetype={user.archetype}
          upgrades={user.upgrades}
          stats={user.stats}
          width={196}
          height={176}
          scale={3.65}
          pose={isWin ? 'victory' : 'dizzy'}
          heroAura={isWin}
        />

        <div
          className="font-arcade"
          style={{
            fontSize: '0.82rem',
            color: isWin ? '#39ff14' : '#ff1e3c',
            marginTop: 8,
          }}
        >
          {fx.deltaText}
        </div>

        {fx.subText && (
          <div style={{ fontSize: '0.72rem', color: '#f8fafc', marginTop: 6, lineHeight: 1.4 }}>
            {fx.subText}
          </div>
        )}
      </div>
    </div>
  );
}
