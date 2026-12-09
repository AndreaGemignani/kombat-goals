import React, { useEffect, useRef, useState } from 'react';
import { GEMINI_GEM_INSTRUCTION, buildDailyGeminiPrompt } from '@shared/russian/curriculum.js';
import { sfx } from '../../lib/sound.js';
import { triggerHaptic } from '../../lib/useIsMobile.js';

const ROUNDS = [
  { label: 'ROUND 1 • 4 MIN', desc: 'Esplora le idee', seconds: 240 },
  { label: 'ROUND 2 • 3 MIN', desc: 'Più compatto', seconds: 180 },
  { label: 'ROUND 3 • 2 MIN', desc: 'Massima fluidità!', seconds: 120 },
];

export default function GeminiAndFluencyBlock({ dayObj, onComplete, onNotify }) {
  const [copiedGem, setCopiedGem] = useState(false);
  const [copiedDaily, setCopiedDaily] = useState(false);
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
      onNotify?.({ tone: 'red', title: 'ERRORE', body: 'Seleziona e copia il testo manualmente.' });
    }
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="ru-block-panel">
      <div className="ru-block-head">
        <div>
          <span className="pixel-badge" style={{ color: '#00f0ff', fontSize: '0.45rem' }}>
            BLOCCO 4 • 20 MIN • OUTPUT REALE
          </span>
          <h3 className="ru-block-title">Conversazione Gemini Live + Tecnica 4/3/2</h3>
          <p className="ru-muted">
            Metti subito in pratica i chunk studiati oggi parlando a voce su{' '}
            <strong style={{ color: '#fff' }}>Gemini Live</strong>.
          </p>
        </div>
      </div>

      {/* 1. Daily Gemini Live Prompt */}
      <div className="ru-card" style={{ borderColor: 'rgba(0, 240, 255, 0.5)' }}>
        <div className="ru-card-head-row">
          <div>
            <div className="font-arcade glow-cyan" style={{ fontSize: '0.54rem', marginBottom: 4 }}>
              💬 1. PROMPT GEMINI LIVE — GIORNO {dayObj.day}
            </div>
            <p className="ru-muted">
              Apri il tuo Gem nell&apos;app Gemini, incolla questo prompt e avvia subito <strong>Gemini Live</strong> a
              voce!
            </p>
          </div>
          <button
            type="button"
            className="btn-arcade btn-gold btn-sm"
            onClick={() => copyText(dailyPrompt, setCopiedDaily, `Prompt Giorno ${dayObj.day} pronto da incollare!`)}
          >
            {copiedDaily ? '✓ COPIATO!' : `📋 COPIA PROMPT G${dayObj.day}`}
          </button>
        </div>
        <pre className="ru-prompt-pre">{dailyPrompt}</pre>
      </div>

      {/* 2. One-Time Gem Setup */}
      <div className="ru-card">
        <div className="ru-card-head-row">
          <div>
            <div className="font-arcade glow-gold" style={{ fontSize: '0.52rem', marginBottom: 4 }}>
              ✦ SETUP UNA TANTUM: GEM &ldquo;TUTOR RUSSO A1&rdquo;
            </div>
            <p className="ru-muted">
              Solo il Giorno 1 su <strong>gemini.google.com → Esplora Gem → Nuovo Gem</strong>: mantiene ritmo lento,
              frasi corte e correzione audio-nativa.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-arcade btn-sm"
              onClick={() => {
                sfx.click();
                setShowGemFull((v) => !v);
              }}
            >
              {showGemFull ? 'NASCONDI' : 'MOSTRA'}
            </button>
            <button
              type="button"
              className="btn-arcade btn-pink btn-sm"
              onClick={() =>
                copyText(GEMINI_GEM_INSTRUCTION, setCopiedGem, 'Istruzioni Gem "Tutor Russo A1" copiate!')
              }
            >
              {copiedGem ? '✓ COPIATE!' : '📋 COPIA GEM'}
            </button>
          </div>
        </div>
        {showGemFull && <pre className="ru-prompt-pre">{GEMINI_GEM_INSTRUCTION}</pre>}
      </div>

      {/* 3. Paul Nation 4/3/2 Fluency Timer */}
      <div className="ru-card" style={{ borderColor: 'rgba(255, 208, 0, 0.5)' }}>
        <div className="font-arcade glow-gold" style={{ fontSize: '0.54rem', marginBottom: 4 }}>
          ⏱ 2. ALLENAMENTO FLUIDITÀ 4/3/2 (PAUL NATION)
        </div>
        <p className="ru-muted" style={{ marginBottom: 10 }}>
          Parla ad alta voce in russo per 4 min, ripeti lo stesso discorso in 3 min, poi in 2 min (Giorni 1–3: puoi
          fare 1m → 45s → 30s).
        </p>

        <div className="ru-tip-box" style={{ marginBottom: 10 }}>
          <strong>Tema di oggi:</strong> {dayObj.fluencyPrompt}
        </div>

        <div className="ru-round-pills">
          {ROUNDS.map((r, idx) => (
            <button
              key={r.label}
              type="button"
              className={`m-seg-btn ${roundIdx === idx ? 'active-gold' : ''}`}
              style={{ padding: '7px 6px', fontSize: '0.44rem' }}
              onClick={() => selectRound(idx)}
            >
              <div>{r.label}</div>
              <div style={{ fontSize: '0.54rem', opacity: 0.85, fontFamily: 'var(--font-pixel)' }}>{r.desc}</div>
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
        <button type="button" className="btn-arcade btn-green" onClick={onComplete}>
          ✓ COMPLETA BLOCCO 4 → DEBRIEF &amp; IPA
        </button>
      </div>
    </div>
  );
}
