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
  isMobile = false,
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
        {!isMobile && (
          <div>
            <span className="pixel-badge" style={{ color: '#ffd000', fontSize: '0.45rem' }}>
              BLOCCO 2 • 20 MIN • RICHIAMO ATTIVO + SRS
            </span>
            <h3 className="ru-block-title">Chunk — Giorno {dayObj.day}</h3>
            <p className="ru-muted">
              Prima di premere &ldquo;Rivela&rdquo;, prova SEMPRE a dirlo <strong style={{ color: '#fff' }}>ad alta voce</strong>!
            </p>
          </div>
        )}

        <div className="ru-seg-row" style={isMobile ? { width: '100%' } : undefined}>
          <button
            type="button"
            className={`m-seg-btn ${tab === 'today' ? 'active-gold' : ''}`}
            style={isMobile ? { flex: 1 } : undefined}
            onClick={() => switchTab('today')}
          >
            OGGI ({todayCards.length})
          </button>
          <button
            type="button"
            className={`m-seg-btn ${tab === 'review' ? 'active-pink' : ''}`}
            style={isMobile ? { flex: 1 } : undefined}
            onClick={() => switchTab('review')}
          >
            SRS ({dueReviewCards.length})
          </button>
          <button
            type="button"
            className={`m-seg-btn ${tab === 'list' ? 'active-cyan' : ''}`}
            style={isMobile ? { flex: 1 } : undefined}
            onClick={() => switchTab('list')}
          >
            LISTA
          </button>
        </div>
      </div>

      {tab === 'list' ? (
        <div className="ru-chunk-list">
          {todayCards.map((c, idx) => (
            <div key={c.id} className="ru-card ru-chunk-row">
              <div className="ru-chunk-main">
                <span className="font-arcade glow-gold" style={{ fontSize: '0.46rem', flexShrink: 0, marginTop: 2 }}>
                  #{idx + 1}
                </span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="ru-chunk-it">{c.it}</div>
                  <PhoneticDisplay ipa={c.ipa} itPhon={c.itPhon} displayMode={displayMode} />
                  {!isMobile && <div className="ru-chunk-pattern">Schema: {c.pattern}</div>}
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
          <div className="font-arcade glow-green" style={{ fontSize: '0.72rem', marginBottom: 6 }}>
            ✓ MAZZO COMPLETATO!
          </div>
          <p className="ru-muted" style={{ maxWidth: 380, margin: '0 auto 12px' }}>
            {tab === 'today'
              ? 'Tutti i chunk di oggi fatti! Ripeti o passa allo Shadowing.'
              : `Nessuna carta in scadenza fino al Giorno ${dayObj.day}!`}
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
              ↻ RIPETI
            </button>
            <button type="button" className="btn-arcade btn-green btn-sm" onClick={onComplete}>
              SHADOWING →
            </button>
          </div>
        </div>
      ) : (
        <div className="ru-card ru-flashcard">
          <div className="ru-flashcard-meta">
            <span className="font-arcade glow-cyan" style={{ fontSize: '0.46rem' }}>
              {cardIndex + 1}/{activeDeck.length}
              {tab === 'review' ? ` • G${currentCard.day}` : ''}
            </span>
            <span className="pixel-badge" style={{ color: '#c084fc', fontSize: '0.4rem', padding: '2px 5px' }}>
              {currentCard.pattern}
            </span>
          </div>

          <div className="ru-flashcard-front">
            <div className="ru-muted" style={{ fontSize: '0.64rem', marginBottom: 4 }}>
              🗣 Dillo in russo ad alta voce:
            </div>
            <div className="ru-flashcard-it">{currentCard.it}</div>
            {!revealed && (
              <div className="ru-reveal-actions">
                <button
                  type="button"
                  className="btn-arcade btn-gold"
                  style={{ flex: 1.4 }}
                  onClick={() => handleRevealAndPlay(currentCard)}
                >
                  👁 RIVELA &amp; ASCOLTA
                </button>
                <button
                  type="button"
                  className="btn-arcade btn-sm"
                  style={{ flex: 0.7 }}
                  onClick={() =>
                    playRussianAudio(chunkAudioPath(currentCard.id, voicePref), playbackRate, currentCard.ru).catch(
                      () => {}
                    )
                  }
                >
                  🔊 AUDIO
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

              <div className="ru-voice-row" style={{ justifyContent: 'center', margin: '8px 0' }}>
                <button
                  type="button"
                  className="ru-audio-btn"
                  onClick={() =>
                    playRussianAudio(chunkAudioPath(currentCard.id, 'f'), playbackRate, currentCard.ru).catch(() => {})
                  }
                >
                  {isMobile ? '🔊 F' : '🔊 Svetlana (F)'}
                </button>
                <button
                  type="button"
                  className="ru-audio-btn is-alt"
                  onClick={() =>
                    playRussianAudio(chunkAudioPath(currentCard.id, 'm'), playbackRate, currentCard.ru).catch(() => {})
                  }
                >
                  {isMobile ? '🔊 M' : '🔊 Dmitry (M)'}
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

              <div className="ru-srs-grid" style={{ marginTop: 9 }}>
                <button type="button" className="ru-srs-btn is-again" onClick={() => handleRate(1)}>
                  <strong>{isMobile ? 'NO' : 'DI NUOVO'}</strong>
                  <span>10m</span>
                </button>
                <button type="button" className="ru-srs-btn is-hard" onClick={() => handleRate(2)}>
                  <strong>{isMobile ? 'DURO' : 'DIFFICILE'}</strong>
                  <span>6–12h</span>
                </button>
                <button type="button" className="ru-srs-btn is-good" onClick={() => handleRate(3)}>
                  <strong>BENE</strong>
                  <span>1g</span>
                </button>
                <button type="button" className="ru-srs-btn is-easy" onClick={() => handleRate(4)}>
                  <strong>{isMobile ? 'EASY' : 'FACILE'}</strong>
                  <span>2g+</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="ru-block-footer">
        <button type="button" className="btn-arcade btn-green btn-sm" onClick={onComplete}>
          ✓ FATTO → SHADOWING
        </button>
      </div>
    </div>
  );
}
