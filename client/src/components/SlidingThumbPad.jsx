import React, { useRef, useState } from 'react';
import { triggerHaptic } from '../lib/useIsMobile.js';

// Smooth continuous sliding thumb pad for mobile fighting:
// - Slide Left/Right to walk; quick double-flick Left/Right to DASH / BACKDASH!
// - Slide UP to jump (tap Punch/Kick in air for Flying Air Kick!)
// - Slide DOWN to block (or hold Down + tap Kick for Low Leg Sweep guard-break!)
export default function SlidingThumbPad({
  onMoveChange,
  onJump,
  onDash,
  hintLabel = 'SLIDE',
  rotated90 = false,
}) {
  const baseRef = useRef(null);
  const pointerIdRef = useRef(null);
  const jumpArmedRef = useRef(true);
  const lastMoveRef = useRef({ left: false, right: false, block: false, down: false });
  const lastFlickRef = useRef({ dir: 0, time: 0 });
  const prevHorizRef = useRef(0);

  const [active, setActive] = useState(false);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [dirState, setDirState] = useState({ left: false, right: false, up: false, block: false });

  const MAX_RADIUS = 44;

  const emitIfChanged = (left, right, block, down) => {
    const prev = lastMoveRef.current;
    if (
      prev.left !== left ||
      prev.right !== right ||
      prev.block !== block ||
      prev.down !== down
    ) {
      lastMoveRef.current = { left, right, block, down };
      onMoveChange({ left, right, block, down });
    }
  };

  const checkDoubleFlickDash = (horizDir) => {
    // Only trigger when transitioning from neutral -> left/right
    if (horizDir !== 0 && prevHorizRef.current === 0) {
      const now = Date.now();
      const prev = lastFlickRef.current;
      if (prev.dir === horizDir && now - prev.time < 320) {
        lastFlickRef.current = { dir: 0, time: 0 };
        triggerHaptic(14);
        onDash?.(horizDir);
      } else {
        lastFlickRef.current = { dir: horizDir, time: now };
      }
    }
    prevHorizRef.current = horizDir;
  };

  const updateFromClientPoint = (clientX, clientY) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const rawX = clientX - cx;
    const rawY = clientY - cy;
    // Exact inverse 90deg clockwise rotation when Virtual Landscape CSS transform is active on portrait iPhone!
    let dx = rotated90 ? rawY : rawX;
    let dy = rotated90 ? -rawX : rawY;

    const dist = Math.hypot(dx, dy);
    if (dist > MAX_RADIUS) {
      const scale = MAX_RADIUS / dist;
      dx *= scale;
      dy *= scale;
    }

    setKnob({ x: dx, y: dy });

    const left = dx < -13;
    const right = dx > 13;
    const up = dy < -26;
    const down = dy > 22;
    const block = down && Math.abs(dx) < 34;

    const horizDir = left && !block ? -1 : right && !block ? 1 : 0;
    checkDoubleFlickDash(horizDir);

    if (up && jumpArmedRef.current) {
      jumpArmedRef.current = false;
      triggerHaptic(12);
      onJump?.();
    } else if (dy > -12) {
      jumpArmedRef.current = true;
    }

    setDirState({ left, right, up, block: down });
    emitIfChanged(left && !block, right && !block, block, down);
  };

  const handlePointerDown = (e) => {
    e.preventDefault();
    if (pointerIdRef.current !== null) return;
    pointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {}
    setActive(true);
    triggerHaptic(8);
    updateFromClientPoint(e.clientX, e.clientY);
  };

  const handlePointerMove = (e) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    updateFromClientPoint(e.clientX, e.clientY);
  };

  const releasePad = (e) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}
    pointerIdRef.current = null;
    jumpArmedRef.current = true;
    prevHorizRef.current = 0;
    setActive(false);
    setKnob({ x: 0, y: 0 });
    setDirState({ left: false, right: false, up: false, block: false });
    emitIfChanged(false, false, false, false);
  };

  return (
    <div
      ref={baseRef}
      className={`m-slide-pad ${active ? 'is-active' : ''} ${dirState.block ? 'is-block' : ''}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={releasePad}
      onPointerCancel={releasePad}
      onLostPointerCapture={releasePad}
      onContextMenu={(e) => e.preventDefault()}
      role="application"
      aria-label="Arcade Movement Pad"
    >
      {/* Directional neon guides */}
      <span className={`m-pad-guide guide-up ${dirState.up ? 'lit' : ''}`}>▲</span>
      <span className={`m-pad-guide guide-left ${dirState.left ? 'lit' : ''}`}>◀</span>
      <span className={`m-pad-guide guide-right ${dirState.right ? 'lit' : ''}`}>▶</span>
      <span className={`m-pad-guide guide-down ${dirState.block ? 'lit' : ''}`}>🛡</span>

      {/* Floating Smooth Thumb Knob */}
      <div
        className={`m-slide-knob ${active ? 'lit' : ''} ${dirState.block ? 'block' : ''}`}
        style={{
          transform: `translate3d(${Math.round(knob.x)}px, ${Math.round(knob.y)}px, 0)`,
        }}
      >
        {!active && <span className="m-slide-knob-hint">{hintLabel}</span>}
      </div>
    </div>
  );
}
