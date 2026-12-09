import React, { useState } from 'react';
import { IPA_SYMBOLS } from '@shared/russian/ipaReference.js';
import { sfx } from '../../lib/sound.js';
import { ipaAudioPath, playRussianAudio } from './russianAudio.js';

const CATEGORIES = [
  { id: 'prosodia', short: 'Accento', label: 'Accento & Palatalizzazione' },
  { id: 'vocale_tonica', short: 'Toniche', label: 'Vocali toniche' },
  { id: 'vocale_ridotta', short: 'Ridotte', label: 'Vocali ridotte (Akan’e)' },
  { id: 'consonante_speciale', short: 'Speciali', label: 'Consonanti speciali' },
  { id: 'consonante_base', short: 'Base', label: 'Consonanti base' },
];

export default function DebriefIpaBlock({ dayObj, notes, isMobile = false, onUpdateNote, onComplete }) {
  const [activeCat, setActiveCat] = useState('prosodia');
  const [expandedSym, setExpandedSym] = useState(null);
  const dayKey = `day_${dayObj.day}`;
  const noteVal = notes[dayKey] || '';

  const filteredSymbols = IPA_SYMBOLS.filter((s) => s.category === activeCat);

  return (
    <div className="ru-block-panel">
      <div className="ru-card">
        <div className="font-arcade glow-gold" style={{ fontSize: '0.48rem', marginBottom: 6 }}>
          📝 APPUNTI G{dayObj.day} (☁ AUTO-SYNC)
        </div>
        <textarea
          className="arcade-textarea"
          rows={isMobile ? 2 : 3}
          style={isMobile ? { padding: '7px 8px', fontSize: '0.72rem' } : undefined}
          placeholder="Segna le 2-3 frasi su cui ti sei bloccato oggi..."
          value={noteVal}
          onChange={(e) => onUpdateNote(dayKey, e.target.value)}
        />
      </div>

      <div className="ru-card">
        <div className="font-arcade glow-cyan" style={{ fontSize: '0.48rem', marginBottom: 6 }}>
          🔊 TAVOLA IPA (36 SUONI • TOCCA PER AUDIO)
        </div>

        <div className="ru-cat-strip">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`m-seg-btn ${activeCat === c.id ? 'active-cyan' : ''}`}
              style={{ padding: '5px 8px', fontSize: '0.44rem', flexShrink: 0 }}
              onClick={() => {
                sfx.click();
                setActiveCat(c.id);
                setExpandedSym(null);
              }}
            >
              {isMobile ? c.short : c.label}
            </button>
          ))}
        </div>

        <div className="ru-ipa-grid">
          {filteredSymbols.map((sym) => {
            const isOpen = expandedSym === sym.symbol;
            return (
              <button
                key={sym.symbol}
                type="button"
                className={`ru-ipa-tile ${isOpen ? 'is-open' : ''}`}
                onClick={() => {
                  if (isMobile) setExpandedSym(isOpen ? null : sym.symbol);
                  playRussianAudio(ipaAudioPath(sym.audioId), 0.9, sym.exampleRu).catch(() => {});
                }}
              >
                <div className="ru-ipa-tile-top">
                  <span className="ru-ipa-tile-sym">{sym.symbol}</span>
                  <span style={{ fontSize: '0.72rem', color: '#00f0ff' }}>🔊</span>
                </div>
                <div className="ru-ipa-tile-name">{sym.name}</div>
                <div className="ru-ipa-tile-short">{sym.shortIt}</div>
                {(!isMobile || isOpen) && <div className="ru-ipa-tile-tip">{sym.tip}</div>}
                <div className="ru-ipa-tile-ex">
                  <strong style={{ color: '#ffd000' }}>{sym.exampleIpa}</strong> · {sym.exampleIt}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="ru-block-footer">
        <button type="button" className="btn-arcade btn-gold btn-sm" onClick={onComplete}>
          🏆 COMPLETA GIORNO {dayObj.day} ✓
        </button>
      </div>
    </div>
  );
}
