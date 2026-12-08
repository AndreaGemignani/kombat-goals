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
  const startPtRef = useRef(null);
  const firedRef = useRef(false);
  const DURATION = 340;

  const stopHold = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    startPtRef.current = null;
    setHolding(false);
    setProgress(0);
  };

  useEffect(() => () => stopHold(), []);

  const beginHold = (e) => {
    if (disabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Do NOT preventDefault on touch pointerdown so iOS vertical scrolling across the button still works smoothly!
    if (e.pointerType === 'mouse') e.preventDefault();
    firedRef.current = false;
    startPtRef.current = { x: e.clientX, y: e.clientY };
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

  const moveHold = (e) => {
    if (!holding || !startPtRef.current) return;
    const dx = Math.abs(e.clientX - startPtRef.current.x);
    const dy = Math.abs(e.clientY - startPtRef.current.y);
    // Cancel cleanly if the user started scrolling vertically
    if (dy > 12 || dx > 20) {
      stopHold();
    }
  };

  const endHold = () => {
    if (!firedRef.current && holding) {
      stopHold();
    }
  };

  return (
    <button
      type="button"
      disabled={disabled}
      className={`btn-arcade btn-green btn-sm hold-finish-btn ${holding ? 'is-holding' : ''} ${className}`}
      style={{
        position: 'relative',
        overflow: 'hidden',
        touchAction: 'pan-y',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
        ...style,
      }}
      onPointerDown={beginHold}
      onPointerMove={moveHold}
      onPointerUp={endHold}
      onPointerLeave={endHold}
      onPointerCancel={endHold}
      onContextMenu={(e) => e.preventDefault()}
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
