import React, { useEffect, useRef, useState } from 'react';
import { triggerHaptic } from '../lib/useIsMobile.js';
import { sfx } from '../lib/sound.js';

// Press-and-hold arcade "FINISH GOAL!" button (340ms charge bar fill + haptics, with keyboard click fallback)
export default function HoldFinishButton({
  label,
  chargingLabel,
  disabled = false,
  onComplete,
  style = {},
  className = '',
}) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const rafRef = useRef(null);
  const startRef = useRef(0);
  const firedRef = useRef(false);
  const DURATION = 340;

  const stopHold = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    setHolding(false);
    setProgress(0);
  };

  useEffect(() => () => stopHold(), []);

  const beginHold = (e) => {
    if (disabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    firedRef.current = false;
    setHolding(true);
    triggerHaptic(10);
    startRef.current = performance.now();

    const tick = (now) => {
      const pct = Math.min(1, (now - startRef.current) / DURATION);
      setProgress(pct);
      if (pct >= 1) {
        firedRef.current = true;
        stopHold();
        triggerHaptic(28);
        onComplete?.();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  const endHold = () => {
    if (!firedRef.current && holding) {
      // If user tapped very quickly (< 200ms) still allow completion cleanly on release?
      // Hold feels awesome when intentional; if released early, snap back with tiny click hint!
      stopHold();
    }
  };

  return (
    <button
      type="button"
      disabled={disabled}
      className={`btn-arcade btn-green btn-sm hold-finish-btn ${holding ? 'is-holding' : ''} ${className}`}
      style={{ position: 'relative', overflow: 'hidden', touchAction: 'none', userSelect: 'none', ...style }}
      onPointerDown={beginHold}
      onPointerUp={endHold}
      onPointerLeave={endHold}
      onPointerCancel={endHold}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
          e.preventDefault();
          sfx.click();
          onComplete?.();
        }
      }}
    >
      <span
        className="hold-finish-fill"
        style={{
          width: `${Math.round(progress * 100)}%`,
        }}
      />
      <span style={{ position: 'relative', zIndex: 2 }}>
        {holding ? chargingLabel || label : label}
      </span>
    </button>
  );
}
