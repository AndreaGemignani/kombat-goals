import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ARCHETYPES } from '@shared/constants.js';
import { useI18n } from '../lib/i18n.jsx';
import { sfx } from '../lib/sound.js';
import { triggerHaptic } from '../lib/useIsMobile.js';
import FighterPreview from '../game/FighterPreview.jsx';

const PRESET_MINUTES = [15, 25, 45, 60];

function formatMMSS(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function FocusModeModal({ user, goal, onCompleteGoal, onClose }) {
  const { t, localizeArchetype } = useI18n();
  const [selectedMinutes, setSelectedMinutes] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(true);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [finishing, setFinishing] = useState(false);
  const [sessionFinished, setSessionFinished] = useState(false);

  const startedAtRef = useRef(Date.now());
  const arch = localizeArchetype(ARCHETYPES[user.archetype] || ARCHETYPES.scorch_wraith);

  // Accurate wall-clock tick so switching tabs / screen lock doesn't freeze timer!
  useEffect(() => {
    if (!running || sessionFinished) return undefined;
    startedAtRef.current = Date.now();
    const initialLeft = secondsLeft;
    const initialElapsed = elapsedSeconds;

    const timer = setInterval(() => {
      const deltaSec = Math.floor((Date.now() - startedAtRef.current) / 1000);
      const nextLeft = Math.max(0, initialLeft - deltaSec);
      const nextElapsed = initialElapsed + deltaSec;
      setSecondsLeft(nextLeft);
      setElapsedSeconds(nextElapsed);
      if (nextLeft <= 0) {
        setRunning(false);
        setSessionFinished(true);
        sfx.goalComplete();
        triggerHaptic(35);
      }
    }, 500);

    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, sessionFinished, selectedMinutes]);

  const selectPreset = (mins) => {
    sfx.click();
    triggerHaptic(10);
    setSelectedMinutes(mins);
    setSecondsLeft(mins * 60);
    setElapsedSeconds(0);
    setSessionFinished(false);
    setRunning(true);
  };

  const totalSec = selectedMinutes * 60;
  const pct = useMemo(
    () => Math.max(0, Math.min(100, Math.round(((totalSec - secondsLeft) / Math.max(1, totalSec)) * 100))),
    [totalSec, secondsLeft]
  );

  const focusedMinutes = Math.floor(elapsedSeconds / 60);
  const hasBonus = focusedMinutes >= 5 || sessionFinished;
  const bonusKpPreview = goal ? Math.max(5, Math.round(goal.reward_points * 0.2)) : 0;

  const handleFinish = async () => {
    if (!goal || finishing) return;
    setFinishing(true);
    try {
      const minsToCredit = sessionFinished ? Math.max(selectedMinutes, focusedMinutes) : focusedMinutes;
      await onCompleteGoal(goal, { focusMinutes: minsToCredit });
      onClose();
    } finally {
      setFinishing(false);
    }
  };

  const modal = (
    <div className="focus-modal-overlay">
      <div className="focus-modal-card arcade-panel arcade-panel-cyan">
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <div className="font-arcade glow-cyan" style={{ fontSize: '0.62rem' }}>
            {t.mFocusTitle}
          </div>
          <button
            type="button"
            className="btn-arcade btn-red btn-sm"
            style={{ padding: '5px 9px', fontSize: '0.48rem' }}
            onClick={() => {
              sfx.click();
              onClose();
            }}
          >
            {t.close}
          </button>
        </div>

        {/* Active Goal Banner */}
        {goal && (
          <div
            style={{
              background: '#080412',
              border: '1.5px solid var(--neon-gold)',
              padding: '8px 10px',
              marginBottom: 10,
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#fff' }}>{goal.title}</div>
            <div style={{ fontSize: '0.62rem', color: '#cbd5e1', marginTop: 3 }}>
              <span className="glow-green">+{goal.reward_points} KP</span>
              {' • '}
              <span className="glow-gold">
                {t.mFocusBonusHint(bonusKpPreview)}
              </span>
            </div>
          </div>
        )}

        {/* Levitating Book-Reading 16-bit Pixel Warrior Sanctuary */}
        <div className="focus-sanctuary-stage">
          <div className="focus-stars-bg" aria-hidden="true" />
          <div style={{ position: 'relative', zIndex: 2, textAlign: 'center' }}>
            <div className="pixel-badge" style={{ color: arch.primaryColor, fontSize: '0.46rem', marginBottom: 2 }}>
              📖 {t.mFocusStudyingTag(user.displayName)}
            </div>
            <FighterPreview
              archetype={user.archetype}
              skin={user.activeSkin || 'default'}
              upgrades={user.upgrades}
              stats={user.stats}
              pose="meditate"
              width={250}
              height={220}
              scale={4.5}
              showPedestal
            />
          </div>
        </div>

        {/* Countdown Clock & Progress Bar */}
        <div style={{ textAlign: 'center', margin: '10px 0 8px' }}>
          <div
            className="font-arcade"
            style={{
              fontSize: '1.75rem',
              letterSpacing: '2px',
              color: sessionFinished ? '#39ff14' : running ? '#00f0ff' : '#ffd000',
              textShadow: sessionFinished
                ? '0 0 14px rgba(57,255,20,0.65)'
                : '0 0 14px rgba(0,240,255,0.55)',
            }}
          >
            {sessionFinished ? '✓ FOCUS!' : formatMMSS(secondsLeft)}
          </div>
          <div style={{ fontSize: '0.62rem', color: '#94a3b8', marginTop: 4 }}>
            {hasBonus ? (
              <span className="glow-green">{t.mFocusBonusUnlocked(bonusKpPreview)}</span>
            ) : (
              t.mFocusBonusNeed5m(Math.max(1, 5 - focusedMinutes))
            )}
          </div>
        </div>

        <div className="stat-bar-track" style={{ height: 10, marginBottom: 10 }}>
          <div
            className="stat-bar-fill"
            style={{
              width: `${pct}%`,
              background: sessionFinished
                ? 'linear-gradient(90deg, #39ff14, #00f0ff)'
                : 'linear-gradient(90deg, #00f0ff, #ffd000)',
            }}
          />
        </div>

        {/* Preset Duration Chips */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginBottom: 12 }}>
          {PRESET_MINUTES.map((mins) => (
            <button
              key={mins}
              type="button"
              className={`m-seg-btn ${selectedMinutes === mins ? 'active-cyan' : ''}`}
              style={{ padding: '7px 4px', fontSize: '0.5rem' }}
              onClick={() => selectPreset(mins)}
            >
              {mins} MIN
            </button>
          ))}
        </div>

        {/* Action Buttons */}
        <div style={{ display: 'grid', gridTemplateColumns: goal ? '1fr 1.4fr' : '1fr', gap: 8 }}>
          {!sessionFinished && (
            <button
              type="button"
              className={`btn-arcade btn-sm ${running ? '' : 'btn-gold'}`}
              style={{ padding: '11px 8px', fontSize: '0.52rem' }}
              onClick={() => {
                sfx.click();
                setRunning((v) => !v);
              }}
            >
              {running ? t.mFocusPauseBtn : t.mFocusResumeBtn}
            </button>
          )}
          {goal && (
            <button
              type="button"
              className={`btn-arcade btn-sm ${hasBonus ? 'btn-green' : 'btn-gold'}`}
              style={{ padding: '11px 8px', fontSize: '0.52rem', gridColumn: sessionFinished ? '1 / -1' : undefined }}
              disabled={finishing}
              onClick={handleFinish}
            >
              {finishing
                ? t.savingBtn
                : hasBonus
                  ? t.mFocusCompleteBonusBtn(bonusKpPreview)
                  : t.mFocusCompleteNowBtn}
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
