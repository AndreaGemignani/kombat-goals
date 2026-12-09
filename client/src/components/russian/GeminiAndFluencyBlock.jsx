import React, { useEffect, useRef, useState } from 'react';
import { GEMINI_GEM_INSTRUCTION, buildDailyGeminiPrompt } from '@shared/russian/curriculum.js';
import { sfx } from '../../lib/sound.js';
import { triggerHaptic } from '../../lib/useIsMobile.js';

const ROUNDS = [
  { short: '4 MIN', label: 'ROUND 1 • 4 MIN', desc: 'Esplora idee', seconds: 240 },
  { short: '3 MIN', label: 'ROUND 2 • 3 MIN', desc: 'Più compatto', seconds: 180 },
  { short: '2 MIN', label: 'ROUND 3 • 2 MIN', desc: 'Max fluidità!', seconds: 120 },
];

export default function GeminiAndFluencyBlock({ dayObj, isMobile = false, onComplete, onNotify }) {
  const [copiedGem, setCopiedGem] = useState(false);
  const [copiedDaily, setCopiedDaily] = useState(false);
  const [showDailyPrompt, setShowDailyPrompt] = useState(!isMobile);
  const [showGemFull, setShowGemFull] = useState(false);

  const [roundIdx, setRoundIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(ROUNDS[0].seconds);
  const [running, setRunning] = useState(false);
  const timerRef = useRef(null);

  const dailyPrompt = buildDailyGeminiPrompt(dayObj);

  useEffect(() => {
    if (!running) return;
    timerRef.current = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timerRef.current);
          setRunning(false);
          sfx.fightGong();
          triggerHaptic(30);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timerRef.current);
  }, [running]);

  function selectRound(idx) {
    sfx.click();
    setRunning(false);
    setRoundIdx(idx);
    setSecondsLeft(ROUNDS[idx].seconds);
  }

  async function copyText(text, setFlag, label) {
    sfx.coin();
    triggerHaptic(14);
    try {
      await navigator.clipboard.writeText(text);
      setFlag(true);
      setTimeout(() => setFlag(false), 2200);
      onNotify?.({ tone: 'cyan', title: '📋 COPIATO!', body: label });
    } catch {
      onNotify?.({ tone: 'red', title: 'ERRORE', body: 'Copia il testo manualmente.' });
    }
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="ru-block-panel">
      {/* 1. Daily Gemini Live Prompt */}
      <div className="ru-card" style={{ borderColor: 'rgba(0, 240, 255, 0.5)' }}>
        <div className="ru-card-head-row">
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="font-arcade glow-cyan" style={{ fontSize: '0.5rem', marginBottom: 3 }}>
              💬 1. GEMINI LIVE — GIORNO {dayObj.day}
            </div>
            <p className="ru-muted">
              Copia, incolla nel tuo Gem e parla a voce su <strong>Gemini Live</strong>!
            </p>
          </div>
          <div style={{ display: 'flex', gap: 5, width: isMobile ? '100%' : 'auto' }}>
            <button
              type="button"
              className="btn-arcade btn-gold btn-sm"
              style={isMobile ? { flex: 1 } : undefined}
              onClick={() => copyText(dailyPrompt, setCopiedDaily, `Prompt Giorno ${dayObj.day} copiato!`)}
            >
              {copiedDaily ? '✓ COPIATO!' : `📋 COPIA PROMPT G${dayObj.day}`}
            </button>
            <button
              type="button"
              className="btn-arcade btn-sm"
              style={{ padding: '6px 8px' }}
              onClick={() => {
                sfx.click();
                setShowDailyPrompt((v) => !v);
              }}
            >
              {showDailyPrompt ? '▲' : '👁'}
            </button>
          </div>
        </div>
        {showDailyPrompt && <pre className="ru-prompt-pre">{dailyPrompt}</pre>}
      </div>

      {/* 2. One-Time Gem Setup */}
      <div className="ru-card">
        <div className="ru-card-head-row" style={{ marginBottom: showGemFull ? 8 : 0 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="font-arcade glow-gold" style={{ fontSize: '0.48rem', marginBottom: 3 }}>
              ✦ GEM &ldquo;TUTOR RUSSO A1&rdquo; (UNA TANTUM)
            </div>
            <p className="ru-muted">
              Su <strong>gemini.google.com → Nuovo Gem</strong> (solo Giorno 1).
            </p>
          </div>
          <div style={{ display: 'flex', gap: 5, width: isMobile ? '100%' : 'auto' }}>
            <button
              type="button"
              className="btn-arcade btn-pink btn-sm"
              style={isMobile ? { flex: 1 } : undefined}
              onClick={() =>
                copyText(GEMINI_GEM_INSTRUCTION, setCopiedGem, 'Istruzioni Gem "Tutor Russo A1" copiate!')
              }
            >
              {copiedGem ? '✓ COPIATE!' : '📋 COPIA GEM'}
            </button>
            <button
              type="button"
              className="btn-arcade btn-sm"
              style={{ padding: '6px 8px' }}
              onClick={() => {
                sfx.click();
                setShowGemFull((v) => !v);
              }}
            >
              {showGemFull ? '▲' : '👁'}
            </button>
          </div>
        </div>
        {showGemFull && <pre className="ru-prompt-pre">{GEMINI_GEM_INSTRUCTION}</pre>}
      </div>

      {/* 3. Paul Nation 4/3/2 Fluency Timer */}
      <div className="ru-card" style={{ borderColor: 'rgba(255, 208, 0, 0.5)' }}>
        <div className="font-arcade glow-gold" style={{ fontSize: '0.5rem', marginBottom: 5 }}>
          ⏱ 2. FLUIDITÀ 4 / 3 / 2
        </div>

        <div className="ru-tip-box" style={{ marginBottom: 8 }}>
          <strong>Tema:</strong> {dayObj.fluencyPrompt}
        </div>

        <div className="ru-round-pills">
          {ROUNDS.map((r, idx) => (
            <button
              key={r.label}
              type="button"
              className={`m-seg-btn ${roundIdx === idx ? 'active-gold' : ''}`}
              style={{ padding: '6px 4px', fontSize: '0.44rem' }}
              onClick={() => selectRound(idx)}
            >
              <div>{isMobile ? r.short : r.label}</div>
              {!isMobile && (
                <div style={{ fontSize: '0.54rem', opacity: 0.85, fontFamily: 'var(--font-pixel)' }}>{r.desc}</div>
              )}
            </button>
          ))}
        </div>

        <div className="ru-timer-box">
          <div className={`font-arcade ru-timer-digits ${secondsLeft === 0 ? 'glow-green' : 'glow-cyan'}`}>
            {mm}:{ss}
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
            <button
              type="button"
              className={`btn-arcade btn-sm ${running ? 'btn-red' : 'btn-green'}`}
              onClick={() => {
                sfx.click();
                setRunning((r) => !r);
              }}
              disabled={secondsLeft === 0}
            >
              {running ? '⏸ PAUSA' : '▶ AVVIA'}
            </button>
            <button type="button" className="btn-arcade btn-sm" onClick={() => selectRound(roundIdx)}>
              ↻ RESET
            </button>
          </div>
        </div>
      </div>

      <div className="ru-block-footer">
        <button type="button" className="btn-arcade btn-green btn-sm" onClick={onComplete}>
          ✓ FATTO → DEBRIEF &amp; IPA
        </button>
      </div>
    </div>
  );
}
