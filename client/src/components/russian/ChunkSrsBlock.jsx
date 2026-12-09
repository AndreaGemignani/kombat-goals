import React, { useMemo, useState } from 'react';
import { ALL_CHUNKS } from '@shared/russian/curriculum.js';
import { sfx } from '../../lib/sound.js';
import { triggerHaptic } from '../../lib/useIsMobile.js';
import { chunkAudioPath, playRussianAudio } from './russianAudio.js';
import { isCardDue, reviewCard } from './russianSrs.js';
import PhoneticDisplay from './PhoneticDisplay.jsx';

export default function ChunkSrsBlock({
  dayObj,
  displayMode,
  voicePref,
  playbackRate,
  srsStore,
  onUpdateSrs,
  onComplete,
}) {
  const [tab, setTab] = useState('today'); // today | review | list
  const [cardIndex, setCardIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [sessionDone, setSessionDone] = useState(false);

  const todayCards = dayObj.chunks;

  const dueReviewCards = useMemo(
    () => ALL_CHUNKS.filter((c) => c.day <= dayObj.day && isCardDue(srsStore, c.id)),
    [dayObj.day, srsStore]
  );

  const activeDeck = tab === 'today' ? todayCards : dueReviewCards;
  const currentCard = activeDeck[cardIndex] || null;

  function switchTab(nextTab) {
    sfx.click();
    setTab(nextTab);
    setCardIndex(0);
    setRevealed(false);
    setSessionDone(false);
  }

  function handleRevealAndPlay(card) {
    sfx.click();
    setRevealed(true);
    playRussianAudio(chunkAudioPath(card.id, voicePref), playbackRate, card.ru).catch(() => {});
  }

  function handleRate(rating) {
    if (!currentCard) return;
    if (rating >= 3) {
      sfx.coin();
      triggerHaptic(14);
    } else {
      sfx.click();
      triggerHaptic(10);
    }
    const updated = reviewCard(srsStore, currentCard.id, rating);
    onUpdateSrs(updated);
    setRevealed(false);

    if (tab === 'today') {
      if (cardIndex + 1 < todayCards.length) {
        setCardIndex(cardIndex + 1);
      } else {
        setSessionDone(true);
      }
    } else {
      if (dueReviewCards.length <= 1) {
        setSessionDone(true);
      } else {
        setCardIndex(0);
      }
    }
  }

  return (
    <div className="ru-block-panel">
      <div className="ru-block-head">
        <div>
          <span className="pixel-badge" style={{ color: '#ffd000', fontSize: '0.45rem' }}>
            BLOCCO 2 • 20 MIN • RICHIAMO ATTIVO + SRS
          </span>
          <h3 className="ru-block-title">Chunk ad alta frequenza — Giorno {dayObj.day}</h3>
          <p className="ru-muted">
            Testing Effect: prima di premere &ldquo;Rivela&rdquo;, prova SEMPRE a dirlo{' '}
            <strong style={{ color: '#fff' }}>ad alta voce</strong>!
          </p>
        </div>

        <div className="ru-seg-row">
          <button
            type="button"
            className={`m-seg-btn ${tab === 'today' ? 'active-gold' : ''}`}
            onClick={() => switchTab('today')}
          >
            📚 OGGI ({todayCards.length})
          </button>
          <button
            type="button"
            className={`m-seg-btn ${tab === 'review' ? 'active-pink' : ''}`}
            onClick={() => switchTab('review')}
          >
            🔁 SRS ({dueReviewCards.length})
          </button>
          <button
            type="button"
            className={`m-seg-btn ${tab === 'list' ? 'active-cyan' : ''}`}
            onClick={() => switchTab('list')}
          >
            📋 ELENCO
          </button>
        </div>
      </div>

      {tab === 'list' ? (
        <div className="ru-chunk-list">
          {todayCards.map((c, idx) => (
            <div key={c.id} className="ru-card ru-chunk-row">
              <div className="ru-chunk-main">
                <span className="font-arcade glow-gold" style={{ fontSize: '0.52rem', flexShrink: 0 }}>
                  #{idx + 1}
                </span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="ru-chunk-it">{c.it}</div>
                  <PhoneticDisplay ipa={c.ipa} itPhon={c.itPhon} displayMode={displayMode} />
                  <div className="ru-chunk-pattern">Schema: {c.pattern}</div>
                </div>
              </div>
              <div className="ru-voice-row" style={{ flexShrink: 0 }}>
                <button
                  type="button"
                  className="ru-audio-btn"
                  onClick={() => playRussianAudio(chunkAudioPath(c.id, 'f'), playbackRate, c.ru).catch(() => {})}
                >
                  🔊 F
                </button>
                <button
                  type="button"
                  className="ru-audio-btn is-alt"
                  onClick={() => playRussianAudio(chunkAudioPath(c.id, 'm'), playbackRate, c.ru).catch(() => {})}
                >
                  🔊 M
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : sessionDone || !currentCard ? (
        <div className="ru-card ru-empty-done">
          <div className="font-arcade glow-green" style={{ fontSize: '0.78rem', marginBottom: 8 }}>
            ✓ SESSIONE COMPLETATA!
          </div>
          <p className="ru-muted" style={{ maxWidth: 420, margin: '0 auto 14px' }}>
            {tab === 'today'
              ? 'Hai passato tutti i chunk di oggi! Puoi ripetere il mazzo oppure passare allo Shadowing.'
              : `Nessuna carta in scadenza fino al Giorno ${dayObj.day}! Ottimo ritmo.`}
          </p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-arcade btn-sm"
              onClick={() => {
                sfx.click();
                setCardIndex(0);
                setRevealed(false);
                setSessionDone(false);
              }}
            >
              ↻ RIPETI MAZZO
            </button>
            <button type="button" className="btn-arcade btn-green btn-sm" onClick={onComplete}>
              PASSA A SHADOWING →
            </button>
          </div>
        </div>
      ) : (
        <div className="ru-card ru-flashcard">
          <div className="ru-flashcard-meta">
            <span className="font-arcade glow-cyan" style={{ fontSize: '0.48rem' }}>
              CARTA {cardIndex + 1} / {activeDeck.length}
              {tab === 'review' ? ` • G${currentCard.day}` : ''}
            </span>
            <span className="pixel-badge" style={{ color: '#c084fc', fontSize: '0.44rem' }}>
              {currentCard.pattern}
            </span>
          </div>

          <div className="ru-flashcard-front">
            <div className="ru-muted" style={{ fontSize: '0.7rem', marginBottom: 6 }}>
              Come lo diresti in russo ad alta voce?
            </div>
            <div className="ru-flashcard-it">{currentCard.it}</div>
            {!revealed && (
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap', marginTop: 14 }}>
                <button
                  type="button"
                  className="btn-arcade btn-sm"
                  onClick={() =>
                    playRussianAudio(chunkAudioPath(currentCard.id, voicePref), playbackRate, currentCard.ru).catch(
                      () => {}
                    )
                  }
                >
                  🔊 AIUTO AUDIO
                </button>
                <button
                  type="button"
                  className="btn-arcade btn-gold"
                  onClick={() => handleRevealAndPlay(currentCard)}
                >
                  👁 RIVELA &amp; ASCOLTA
                </button>
              </div>
            )}
          </div>

          {revealed && (
            <div className="ru-flashcard-back">
              <PhoneticDisplay
                ipa={currentCard.ipa}
                itPhon={currentCard.itPhon}
                displayMode={displayMode}
                large
              />

              <div className="ru-voice-row" style={{ justifyContent: 'center', margin: '10px 0' }}>
                <button
                  type="button"
                  className="ru-audio-btn"
                  onClick={() =>
                    playRussianAudio(chunkAudioPath(currentCard.id, 'f'), playbackRate, currentCard.ru).catch(() => {})
                  }
                >
                  🔊 Svetlana (F)
                </button>
                <button
                  type="button"
                  className="ru-audio-btn is-alt"
                  onClick={() =>
                    playRussianAudio(chunkAudioPath(currentCard.id, 'm'), playbackRate, currentCard.ru).catch(() => {})
                  }
                >
                  🔊 Dmitry (M)
                </button>
                <button
                  type="button"
                  className="ru-audio-btn"
                  style={{ borderColor: '#ffd000', color: '#ffd000' }}
                  onClick={() =>
                    playRussianAudio(chunkAudioPath(currentCard.id, voicePref), 0.75, currentCard.ru).catch(() => {})
                  }
                >
                  🐢 0.75×
                </button>
              </div>

              <div className="ru-tip-box">✦ {currentCard.tip}</div>

              <div style={{ fontSize: '0.7rem', color: '#cbd5e1', textAlign: 'center', margin: '10px 0 8px' }}>
                Ripetilo 2 volte ad alta voce, poi valuta quanto ti è venuto naturale:
              </div>
              <div className="ru-srs-grid">
                <button type="button" className="ru-srs-btn is-again" onClick={() => handleRate(1)}>
                  <strong>DI NUOVO</strong>
                  <span>Tra 10m</span>
                </button>
                <button type="button" className="ru-srs-btn is-hard" onClick={() => handleRate(2)}>
                  <strong>DIFFICILE</strong>
                  <span>6–12h</span>
                </button>
                <button type="button" className="ru-srs-btn is-good" onClick={() => handleRate(3)}>
                  <strong>BENE</strong>
                  <span>Domani</span>
                </button>
                <button type="button" className="ru-srs-btn is-easy" onClick={() => handleRate(4)}>
                  <strong>FACILE</strong>
                  <span>2+ giorni</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="ru-block-footer">
        <button type="button" className="btn-arcade btn-green" onClick={onComplete}>
          ✓ COMPLETA BLOCCO 2 → SHADOWING
        </button>
      </div>
    </div>
  );
}
