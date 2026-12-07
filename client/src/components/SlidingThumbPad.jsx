import React, { useRef, useState } from 'react';
import { triggerHaptic } from '../lib/useIsMobile.js';

// Smooth continuous sliding thumb pad for mobile fighting (slide left <-> right seamlessly,
// slide UP to jump, slide DOWN to block — never lose control while thumb stays down!)
export default function SlidingThumbPad({ onMoveChange, onJump, hintLabel = 'SLIDE', rotated90 = false }) {
  const baseRef = useRef(null);
  const pointerIdRef = useRef(null);
  const jumpArmedRef = useRef(true);
  const lastMoveRef = useRef({ left: false, right: false, block: false });

  const [active, setActive] = useState(false);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [dirState, setDirState] = useState({ left: false, right: false, up: false, block: false });

  const MAX_RADIUS = 44;

  const emitIfChanged = (left, right, block) => {
    const prev = lastMoveRef.current;
    if (prev.left !== left || prev.right !== right || prev.block !== block) {
      lastMoveRef.current = { left, right, block };
      onMoveChange({ left, right, block });
    }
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
    const block = dy > 24 && Math.abs(dx) < 34;

    if (up && jumpArmedRef.current) {
      jumpArmedRef.current = false;
      triggerHaptic(12);
      onJump?.();
    } else if (dy > -12) {
      jumpArmedRef.current = true;
    }

    setDirState({ left, right, up, block });
    emitIfChanged(left && !block, right && !block, block);
  };

  const handlePointerDown = (e) => {
    e.preventDefault();
    if (pointerIdRef.current !== null) return;
    pointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture?.(e.pointerId);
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
    pointerIdRef.current = null;
    jumpArmedRef.current = true;
    setActive(false);
    setKnob({ x: 0, y: 0 });
    setDirState({ left: false, right: false, up: false, block: false });
    emitIfChanged(false, false, false);
  };

  return (
    <div
      ref={baseRef}
      className={`m-slide-pad ${active ? 'is-active' : ''} ${dirState.block ? 'is-block' : ''}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={releasePad}
      onPointerCancel={releasePad}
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
