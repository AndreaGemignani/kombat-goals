import React, { useState } from 'react';
import { HVPT_GROUPS } from '@shared/russian/hvptPairs.js';
import { sfx } from '../../lib/sound.js';
import { triggerHaptic } from '../../lib/useIsMobile.js';
import { hvptAudioPath, playRussianAudio } from './russianAudio.js';
import PhoneticDisplay from './PhoneticDisplay.jsx';

export default function HvptBlock({ dayObj, displayMode, playbackRate, isMobile = false, onComplete }) {
  const group = HVPT_GROUPS.find((g) => g.id === dayObj.hvptGroupId) || HVPT_GROUPS[0];
  const [mode, setMode] = useState('explore'); // explore | quiz
  const [quizItem, setQuizItem] = useState(null);
  const [quizFeedback, setQuizFeedback] = useState(null);
  const [stats, setStats] = useState({ correct: 0, total: 0 });

  function startQuizRound() {
    const pair = group.pairs[Math.floor(Math.random() * group.pairs.length)];
    const side = Math.random() < 0.5 ? 'a' : 'b';
    const voice = Math.random() < 0.5 ? 'f' : 'm';
    const item = { pair, side, voice };
    setQuizItem(item);
    setQuizFeedback(null);
    playRussianAudio(hvptAudioPath(pair.id, side, voice), playbackRate, pair[side].ru).catch(() => {});
  }

  function answerQuiz(chosenSide) {
    if (!quizItem || quizFeedback) return;
    const isCorrect = chosenSide === quizItem.side;
    if (isCorrect) {
      sfx.coin();
      triggerHaptic(14);
    } else {
      sfx.downgrade();
      triggerHaptic(22);
    }
    setQuizFeedback({ isCorrect, chosenSide });
    setStats((prev) => ({
      correct: prev.correct + (isCorrect ? 1 : 0),
      total: prev.total + 1,
    }));
  }

  return (
    <div className="ru-block-panel">
      <div className="ru-block-head">
        <div style={{ minWidth: 0, flex: 1 }}>
          {!isMobile && (
            <span className="pixel-badge" style={{ color: '#00f0ff', fontSize: '0.45rem' }}>
              BLOCCO 1 • 5 MIN • HVPT
            </span>
          )}
          <h3 className="ru-block-title">{group.title}</h3>
          {!isMobile && <p className="ru-muted">{group.goal}</p>}
        </div>

        <div className="ru-seg-row">
          <button
            type="button"
            className={`m-seg-btn ${mode === 'explore' ? 'active-cyan' : ''}`}
            onClick={() => {
              sfx.click();
              setMode('explore');
            }}
          >
            🎧 ESPLORA
          </button>
          <button
            type="button"
            className={`m-seg-btn ${mode === 'quiz' ? 'active-pink' : ''}`}
            onClick={() => {
              sfx.click();
              setMode('quiz');
              if (!quizItem) startQuizRound();
            }}
          >
            👂 QUIZ
          </button>
        </div>
      </div>

      {mode === 'explore' ? (
        <div className="ru-hvpt-grid">
          {group.pairs.map((pair) => (
            <div key={pair.id} className="ru-card">
              <div className="ru-hvpt-sides">
                {['a', 'b'].map((side) => {
                  const item = pair[side];
                  return (
                    <div key={side} className="ru-hvpt-side">
                      <div className="ru-meaning">{item.meaning}</div>
                      <PhoneticDisplay ipa={item.ipa} itPhon={item.itPhon} displayMode={displayMode} />
                      <div className="ru-voice-row">
                        <button
                          type="button"
                          className="ru-audio-btn"
                          onClick={() =>
                            playRussianAudio(hvptAudioPath(pair.id, side, 'f'), playbackRate, item.ru).catch(() => {})
                          }
                        >
                          {isMobile ? '🔊 F' : '🔊 Svetlana (F)'}
                        </button>
                        <button
                          type="button"
                          className="ru-audio-btn is-alt"
                          onClick={() =>
                            playRussianAudio(hvptAudioPath(pair.id, side, 'm'), playbackRate, item.ru).catch(() => {})
                          }
                        >
                          {isMobile ? '🔊 M' : '🔊 Dmitry (M)'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="ru-tip-box">✦ {pair.note}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="ru-card ru-quiz-card">
          <div className="ru-quiz-topbar">
            <span>
              Precisione:{' '}
              <strong className="glow-green">
                {stats.total > 0 ? `${Math.round((stats.correct / stats.total) * 100)}%` : '—'}
              </strong>{' '}
              ({stats.correct}/{stats.total})
            </span>
            <span className="ru-muted">{isMobile ? 'F/M random' : 'Voce casuale (Svetlana / Dmitry)'}</span>
          </div>

          {quizItem && (
            <div className="ru-quiz-body">
              <button
                type="button"
                className="btn-arcade btn-gold"
                style={{ width: '100%', maxWidth: 320 }}
                onClick={() =>
                  playRussianAudio(
                    hvptAudioPath(quizItem.pair.id, quizItem.side, quizItem.voice),
                    playbackRate,
                    quizItem.pair[quizItem.side].ru
                  ).catch(() => {})
                }
              >
                🔊 ASCOLTA ({quizItem.voice === 'f' ? 'F' : 'M'})
              </button>

              <div className="ru-quiz-choices">
                {['a', 'b'].map((side) => {
                  const item = quizItem.pair[side];
                  let cls = 'ru-quiz-choice';
                  if (quizFeedback) {
                    if (side === quizItem.side) cls += ' is-correct';
                    else if (side === quizFeedback.chosenSide) cls += ' is-wrong';
                  }
                  return (
                    <button key={side} type="button" className={cls} onClick={() => answerQuiz(side)}>
                      <span className="ru-choice-meaning">{item.meaning}</span>
                      {displayMode !== 'audio' && (
                        <span className="ru-choice-phon">
                          {displayMode === 'ipa' ? item.ipa : item.itPhon}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {quizFeedback && (
                <div className={`ru-feedback ${quizFeedback.isCorrect ? 'is-ok' : 'is-err'}`}>
                  {quizFeedback.isCorrect ? (
                    <>✓ Esatto! Ripetila 2 volte ad alta voce.</>
                  ) : (
                    <>
                      ✕ Era <strong>{quizItem.pair[quizItem.side].meaning}</strong> (
                      {displayMode === 'it'
                        ? quizItem.pair[quizItem.side].itPhon
                        : quizItem.pair[quizItem.side].ipa}
                      ). {quizItem.pair.note}
                    </>
                  )}
                </div>
              )}

              <button type="button" className="btn-arcade btn-sm" onClick={startQuizRound}>
                🔀 PROSSIMA
              </button>
            </div>
          )}
        </div>
      )}

      <div className="ru-block-footer">
        <button type="button" className="btn-arcade btn-green btn-sm" onClick={onComplete}>
          ✓ FATTO → CHUNK SRS
        </button>
      </div>
    </div>
  );
}
