import React, { useState } from 'react';
import { IPA_SYMBOLS } from '@shared/russian/ipaReference.js';
import { sfx } from '../../lib/sound.js';
import { ipaAudioPath, playRussianAudio } from './russianAudio.js';

const CATEGORIES = [
  { id: 'prosodia', label: 'Accento & Palatalizzazione' },
  { id: 'vocale_tonica', label: 'Vocali toniche' },
  { id: 'vocale_ridotta', label: 'Vocali ridotte (Akan’e)' },
  { id: 'consonante_speciale', label: 'Consonanti speciali' },
  { id: 'consonante_base', label: 'Consonanti base' },
];

export default function DebriefIpaBlock({ dayObj, notes, onUpdateNote, onComplete }) {
  const [activeCat, setActiveCat] = useState('prosodia');
  const dayKey = `day_${dayObj.day}`;
  const noteVal = notes[dayKey] || '';

  const filteredSymbols = IPA_SYMBOLS.filter((s) => s.category === activeCat);

  return (
    <div className="ru-block-panel">
      <div className="ru-block-head">
        <div>
          <span className="pixel-badge" style={{ color: '#39ff14', fontSize: '0.45rem' }}>
            BLOCCO 5 • 5 MIN • CONSOLIDAMENTO
          </span>
          <h3 className="ru-block-title">Debrief Giorno {dayObj.day} &amp; Tavola IPA</h3>
          <p className="ru-muted">
            Segna le 2–3 frasi su cui ti sei bloccato con Gemini Live (salvate in cloud sul tuo profilo!) e ripassa i
            36 suoni chiave del russo.
          </p>
        </div>
      </div>

      <div className="ru-card">
        <div className="font-arcade glow-gold" style={{ fontSize: '0.5rem', marginBottom: 7 }}>
          📝 APPUNTI RAPIDI GIORNO {dayObj.day} (SYNC AUTOMATICO)
        </div>
        <textarea
          className="arcade-textarea"
          rows={3}
          placeholder="Es: bloccato su 'потому что' [pətɐˈmu ʂtə]; confondo ancora 'ы' con 'и' in 'ты'; domani riascoltare dialogo 2..."
          value={noteVal}
          onChange={(e) => onUpdateNote(dayKey, e.target.value)}
        />
      </div>

      <div className="ru-card">
        <div className="font-arcade glow-cyan" style={{ fontSize: '0.52rem', marginBottom: 4 }}>
          🔊 TAVOLA IPA DEL RUSSO (36 SUONI CON AUDIO MADRELINGUA)
        </div>
        <p className="ru-muted" style={{ marginBottom: 10 }}>
          Tocca qualsiasi scheda per sentire il suono in una parola reale russa.
        </p>

        <div className="ru-cat-strip">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`m-seg-btn ${activeCat === c.id ? 'active-cyan' : ''}`}
              style={{ padding: '6px 9px', fontSize: '0.46rem', flexShrink: 0 }}
              onClick={() => {
                sfx.click();
                setActiveCat(c.id);
              }}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="ru-ipa-grid">
          {filteredSymbols.map((sym) => (
            <button
              key={sym.symbol}
              type="button"
              className="ru-ipa-tile"
              onClick={() =>
                playRussianAudio(ipaAudioPath(sym.audioId), 0.9, sym.exampleRu).catch(() => {})
              }
            >
              <div className="ru-ipa-tile-top">
                <span className="ru-ipa-tile-sym">{sym.symbol}</span>
                <span style={{ fontSize: '0.78rem', color: '#00f0ff' }}>🔊</span>
              </div>
              <div className="ru-ipa-tile-name">{sym.name}</div>
              <div className="ru-ipa-tile-short">{sym.shortIt}</div>
              <div className="ru-ipa-tile-tip">{sym.tip}</div>
              <div className="ru-ipa-tile-ex">
                <strong style={{ color: '#ffd000' }}>{sym.exampleIpa}</strong> · {sym.exampleIt}
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="ru-block-footer">
        <button type="button" className="btn-arcade btn-gold" onClick={onComplete}>
          🏆 COMPLETA GIORNO {dayObj.day} ✓
        </button>
      </div>
    </div>
  );
}
