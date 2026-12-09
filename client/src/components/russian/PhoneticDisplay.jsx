import React, { useState } from 'react';
import { tokenizeIpa } from '@shared/russian/ipaReference.js';
import { ipaAudioPath, playRussianAudio } from './russianAudio.js';

/**
 * Displays Russian pronunciation in the chosen audio-first mode:
 * - "audio": hidden text (pure auditory training)
 * - "ipa": interactive clickable IPA tokens (tap any symbol for explanation + native audio)
 * - "it": simplified Italian phonetic parachute
 * Cyrillic is intentionally never displayed.
 */
export default function PhoneticDisplay({ ipa, itPhon, displayMode, large = false }) {
  const [selectedSymbol, setSelectedSymbol] = useState(null);

  if (displayMode === 'audio') {
    return (
      <div className="ru-phonetic-hidden">
        🎧 Modalità Solo Audio attiva — affidati all&apos;orecchio (cambia in alto per IPA o Fonetica IT)
      </div>
    );
  }

  if (displayMode === 'it') {
    return <div className={`ru-phonetic-it ${large ? 'is-large' : ''}`}>{itPhon}</div>;
  }

  const tokens = tokenizeIpa(ipa);

  return (
    <div className="ru-ipa-wrap">
      <div className={`ru-ipa-line ${large ? 'is-large' : ''}`}>
        {tokens.map((tok, idx) => {
          if (!tok.info) {
            return (
              <span key={idx} className="ru-ipa-plain">
                {tok.text}
              </span>
            );
          }
          const isSpecial =
            tok.info.category === 'consonante_speciale' ||
            tok.info.category === 'vocale_ridotta' ||
            tok.info.category === 'prosodia' ||
            tok.info.symbol === 'ɨ';
          return (
            <button
              key={idx}
              type="button"
              className={`ru-ipa-token ${isSpecial ? 'is-special' : ''}`}
              title={`${tok.info.name}: ${tok.info.shortIt}`}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedSymbol(tok.info);
                if (tok.info.audioId) {
                  playRussianAudio(ipaAudioPath(tok.info.audioId), 0.9, tok.info.exampleRu).catch(() => {});
                }
              }}
            >
              {tok.text}
            </button>
          );
        })}
      </div>

      {selectedSymbol && (
        <div className="ru-ipa-popover" onClick={(e) => e.stopPropagation()}>
          <div className="ru-ipa-popover-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="ru-ipa-badge">{selectedSymbol.symbol}</span>
              <strong style={{ color: '#fff', fontSize: '0.78rem' }}>{selectedSymbol.name}</strong>
            </div>
            <button
              type="button"
              className="btn-arcade btn-red btn-sm"
              style={{ padding: '3px 7px', fontSize: '0.45rem' }}
              onClick={() => setSelectedSymbol(null)}
            >
              ✕
            </button>
          </div>
          <div style={{ fontSize: '0.74rem', color: '#00f0ff', fontWeight: 700, marginBottom: 4 }}>
            {selectedSymbol.shortIt}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#cbd5e1', lineHeight: 1.45, marginBottom: 8 }}>
            {selectedSymbol.tip}
          </div>
          <div className="ru-ipa-popover-ex">
            <span>
              Esempio: <strong style={{ color: '#ffd000' }}>{selectedSymbol.exampleIpa}</strong> —{' '}
              {selectedSymbol.exampleIt}
            </span>
            <button
              type="button"
              className="btn-arcade btn-sm"
              style={{ padding: '4px 8px', fontSize: '0.46rem' }}
              onClick={() =>
                playRussianAudio(ipaAudioPath(selectedSymbol.audioId), 0.85, selectedSymbol.exampleRu).catch(() => {})
              }
            >
              🔊 RIASCOLTA
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
