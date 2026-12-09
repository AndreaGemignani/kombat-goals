import React, { useEffect, useRef, useState } from 'react';
import { sfx } from '../../lib/sound.js';
import { dialogueLineAudioPath, playRussianAudio, stopRussianAudio } from './russianAudio.js';
import PhoneticDisplay from './PhoneticDisplay.jsx';

export default function ShadowingBlock({ dayObj, displayMode, playbackRate, isMobile = false, onComplete }) {
  const [selectedDlgIdx, setSelectedDlgIdx] = useState(0);
  const [activeLineIdx, setActiveLineIdx] = useState(-1);
  const [isPlayingAll, setIsPlayingAll] = useState(false);
  const [pauseMs, setPauseMs] = useState(1400);
  const [loopLineIdx, setLoopLineIdx] = useState(-1);

  const [isRecording, setIsRecording] = useState(false);
  const [recordedUrl, setRecordedUrl] = useState(null);
  const [micError, setMicError] = useState('');
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const cancelPlaybackRef = useRef(false);

  const dlg = dayObj.dialogues[selectedDlgIdx] || dayObj.dialogues[0];

  useEffect(() => {
    return () => {
      cancelPlaybackRef.current = true;
      stopRussianAudio();
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    };
  }, [recordedUrl]);

  useEffect(() => {
    cancelPlaybackRef.current = true;
    stopRussianAudio();
    setIsPlayingAll(false);
    setLoopLineIdx(-1);
    setActiveLineIdx(-1);
  }, [dayObj.day, selectedDlgIdx]);

  function stopAllPlayback() {
    cancelPlaybackRef.current = true;
    stopRussianAudio();
    setIsPlayingAll(false);
    setLoopLineIdx(-1);
    setActiveLineIdx(-1);
  }

  async function playFullDialogue() {
    stopAllPlayback();
    cancelPlaybackRef.current = false;
    setIsPlayingAll(true);

    for (let i = 0; i < dlg.lines.length; i++) {
      if (cancelPlaybackRef.current) break;
      setActiveLineIdx(i);
      try {
        await playRussianAudio(dialogueLineAudioPath(dlg.id, i), playbackRate, dlg.lines[i].ru);
      } catch {
        break;
      }
      if (cancelPlaybackRef.current) break;
      if (i < dlg.lines.length - 1 && pauseMs > 0) {
        await new Promise((r) => setTimeout(r, pauseMs));
      }
    }

    if (!cancelPlaybackRef.current) {
      setIsPlayingAll(false);
      setActiveLineIdx(-1);
    }
  }

  async function toggleLoopLine(idx) {
    if (loopLineIdx === idx) {
      stopAllPlayback();
      return;
    }
    stopAllPlayback();
    cancelPlaybackRef.current = false;
    setLoopLineIdx(idx);
    setActiveLineIdx(idx);

    while (!cancelPlaybackRef.current) {
      try {
        await playRussianAudio(dialogueLineAudioPath(dlg.id, idx), playbackRate, dlg.lines[idx].ru);
      } catch {
        break;
      }
      if (cancelPlaybackRef.current) break;
      await new Promise((r) => setTimeout(r, Math.max(800, pauseMs)));
    }
  }

  async function startRecording() {
    setMicError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        if (recordedUrl) URL.revokeObjectURL(recordedUrl);
        setRecordedUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setIsRecording(true);
    } catch {
      setMicError('Microfono non accessibile o permesso negato.');
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  }

  return (
    <div className="ru-block-panel">
      <div className="ru-block-head">
        {!isMobile && (
          <div>
            <span className="pixel-badge" style={{ color: '#ff2a85', fontSize: '0.45rem' }}>
              BLOCCO 3 • 10 MIN • SHADOWING
            </span>
            <h3 className="ru-block-title">Shadowing — Giorno {dayObj.day}</h3>
            <p className="ru-muted">
              Ascolta il dialogo, poi ripeti <strong style={{ color: '#fff' }}>ad alta voce</strong> subito dopo ogni battuta.
            </p>
          </div>
        )}

        <div className="ru-seg-row" style={isMobile ? { width: '100%' } : undefined}>
          {dayObj.dialogues.map((d, idx) => (
            <button
              key={d.id}
              type="button"
              className={`m-seg-btn ${selectedDlgIdx === idx ? 'active-pink' : ''}`}
              style={isMobile ? { flex: 1 } : undefined}
              onClick={() => {
                sfx.click();
                setSelectedDlgIdx(idx);
              }}
            >
              DIALOGO {idx + 1}
            </button>
          ))}
        </div>
      </div>

      <div className="ru-card">
        <div style={{ fontWeight: 700, color: '#ffd000', fontSize: isMobile ? '0.78rem' : '0.86rem', marginBottom: 2 }}>
          {dlg.title}
        </div>
        <div className="ru-muted" style={{ marginBottom: 8 }}>
          {dlg.context}
        </div>

        <div className="ru-shadow-toolbar">
          <div style={{ display: 'flex', gap: 6, width: isMobile ? '100%' : 'auto' }}>
            {!isPlayingAll ? (
              <button
                type="button"
                className="btn-arcade btn-gold btn-sm"
                style={isMobile ? { flex: 1.3 } : undefined}
                onClick={playFullDialogue}
              >
                ▶ PLAY ({playbackRate}×)
              </button>
            ) : (
              <button
                type="button"
                className="btn-arcade btn-red btn-sm"
                style={isMobile ? { flex: 1.3 } : undefined}
                onClick={stopAllPlayback}
              >
                ■ STOP
              </button>
            )}

            {!isRecording ? (
              <button
                type="button"
                className="btn-arcade btn-sm"
                style={isMobile ? { flex: 0.9 } : undefined}
                onClick={startRecording}
              >
                🎙 REC
              </button>
            ) : (
              <button
                type="button"
                className="btn-arcade btn-red btn-sm"
                style={isMobile ? { flex: 0.9 } : undefined}
                onClick={stopRecording}
              >
                ⏹ STOP
              </button>
            )}
          </div>

          <label className="ru-pause-control" style={isMobile ? { width: '100%' } : undefined}>
            <span>
              Pausa: <strong style={{ color: '#00f0ff' }}>{(pauseMs / 1000).toFixed(1)}s</strong>
            </span>
            <input
              type="range"
              min="300"
              max="3500"
              step="100"
              value={pauseMs}
              onChange={(e) => setPauseMs(Number(e.target.value))}
            />
          </label>

          {recordedUrl && <audio controls src={recordedUrl} className="ru-mini-recorder" />}
        </div>
        {micError && <div style={{ marginTop: 6, fontSize: '0.66rem', color: '#fda4af' }}>⚠ {micError}</div>}
      </div>

      <div className="ru-dialogue-lines">
        {dlg.lines.map((line, idx) => {
          const isActive = activeLineIdx === idx;
          const isLooping = loopLineIdx === idx;
          const isSpeakerA = line.speaker === 'A';
          return (
            <div
              key={idx}
              className={`ru-card ru-dialogue-line ${isActive ? 'is-active' : ''} ${isSpeakerA ? 'is-a' : 'is-b'}`}
            >
              <div className="ru-dialogue-top">
                <span
                  className="pixel-badge"
                  style={{ color: isSpeakerA ? '#00f0ff' : '#ff2a85', fontSize: '0.42rem', padding: '2px 5px' }}
                >
                  {isSpeakerA ? 'DMITRY' : 'SVETLANA'}
                </span>
                <div className="ru-voice-row">
                  <button
                    type="button"
                    className="ru-audio-btn"
                    onClick={() => {
                      stopAllPlayback();
                      setActiveLineIdx(idx);
                      playRussianAudio(dialogueLineAudioPath(dlg.id, idx), playbackRate, line.ru).finally(() =>
                        setActiveLineIdx(-1)
                      );
                    }}
                  >
                    🔊
                  </button>
                  <button
                    type="button"
                    className={`ru-audio-btn ${isLooping ? 'is-loop' : 'is-alt'}`}
                    onClick={() => toggleLoopLine(idx)}
                  >
                    🔁{isLooping ? ' ON' : ''}
                  </button>
                </div>
              </div>

              <div className="ru-dialogue-it">{line.it}</div>
              <PhoneticDisplay ipa={line.ipa} itPhon={line.itPhon} displayMode={displayMode} />
            </div>
          );
        })}
      </div>

      <div className="ru-block-footer">
        <button type="button" className="btn-arcade btn-green btn-sm" onClick={onComplete}>
          ✓ FATTO → GEMINI LIVE
        </button>
      </div>
    </div>
  );
}
