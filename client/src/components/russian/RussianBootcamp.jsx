import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ALL_CHUNKS, CURRICULUM_DAYS } from '@shared/russian/curriculum.js';
import { apiRequest } from '../../lib/api.js';
import { sfx } from '../../lib/sound.js';
import { triggerHaptic, useIsMobile } from '../../lib/useIsMobile.js';
import FighterPreview from '../../game/FighterPreview.jsx';
import { stopRussianAudio } from './russianAudio.js';
import {
  fetchCloudRussianState,
  loadLocalRussianState,
  saveCloudRussianState,
  saveLocalRussianState,
} from './russianSrs.js';
import HvptBlock from './HvptBlock.jsx';
import ChunkSrsBlock from './ChunkSrsBlock.jsx';
import ShadowingBlock from './ShadowingBlock.jsx';
import GeminiAndFluencyBlock from './GeminiAndFluencyBlock.jsx';
import DebriefIpaBlock from './DebriefIpaBlock.jsx';
import '../../styles/russian.css';

const BLOCKS = [
  { id: 'hvpt', short: 'HVPT', label: '1. Suoni HVPT', time: '5m', icon: '👂' },
  { id: 'chunks', short: 'SRS', label: '2. Chunk SRS', time: '20m', icon: '📚' },
  { id: 'shadowing', short: 'SHAD', label: '3. Shadowing', time: '10m', icon: '🎙' },
  { id: 'gemini', short: 'LIVE', label: '4. Gemini & 4/3/2', time: '20m', icon: '💬' },
  { id: 'debrief', short: 'IPA', label: '5. Debrief & IPA', time: '5m', icon: '🔊' },
];

const MODE_LABELS = { audio: 'Audio', ipa: 'IPA', it: 'IT' };
const VOICE_LABELS = { auto: 'M+F', f: 'F', m: 'M' };

export default function RussianBootcamp({
  currentUser,
  goals = [],
  onGoalCreated,
  onNotify,
}) {
  const isMobile = useIsMobile();
  const initialState = useMemo(() => loadLocalRussianState(currentUser?.id), [currentUser?.id]);

  const [selectedDay, setSelectedDay] = useState(initialState.selectedDay || 1);
  const [activeBlock, setActiveBlock] = useState('hvpt');
  const [displayMode, setDisplayMode] = useState(initialState.displayMode || 'ipa');
  const [voicePref, setVoicePref] = useState(initialState.voicePref || 'auto');
  const [playbackRate, setPlaybackRate] = useState(initialState.playbackRate || 0.9);
  const [srsStore, setSrsStore] = useState(initialState.srsStore || {});
  const [progress, setProgress] = useState(initialState.progress || {});
  const [notes, setNotes] = useState(initialState.notes || {});
  const [cloudSynced, setCloudSynced] = useState(false);
  const [creatingMission, setCreatingMission] = useState(false);
  const [showMobileControls, setShowMobileControls] = useState(false);

  const cloudSyncTimerRef = useRef(null);
  const scrollAreaRef = useRef(null);

  // Pull cloud progress on mount so phone & PC stay synced automatically
  useEffect(() => {
    let alive = true;
    fetchCloudRussianState().then((cloud) => {
      if (!alive) return;
      if (!cloud) return;
      const localSrsCount = Object.keys(initialState.srsStore || {}).length;
      const cloudSrsCount = Object.keys(cloud.srsStore || {}).length;
      const localProgCount = Object.keys(initialState.progress || {}).length;
      const cloudProgCount = Object.keys(cloud.progress || {}).length;
      if (cloudSrsCount >= localSrsCount && cloudProgCount >= localProgCount) {
        setSelectedDay(cloud.selectedDay || 1);
        setDisplayMode(cloud.displayMode || 'ipa');
        setVoicePref(cloud.voicePref || 'auto');
        setPlaybackRate(cloud.playbackRate || 0.9);
        setSrsStore(cloud.srsStore || {});
        setProgress(cloud.progress || {});
        setNotes(cloud.notes || {});
        saveLocalRussianState(currentUser?.id, cloud);
      }
      setCloudSynced(true);
    });
    return () => {
      alive = false;
      clearTimeout(cloudSyncTimerRef.current);
      stopRussianAudio();
    };
  }, [currentUser?.id]);

  useEffect(() => {
    stopRussianAudio();
    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollTop = 0;
    }
  }, [selectedDay, activeBlock]);

  const persistState = (patch) => {
    const next = {
      selectedDay,
      displayMode,
      voicePref,
      playbackRate,
      srsStore,
      progress,
      notes,
      ...patch,
    };
    saveLocalRussianState(currentUser?.id, next);
    clearTimeout(cloudSyncTimerRef.current);
    cloudSyncTimerRef.current = setTimeout(() => {
      saveCloudRussianState(next).then(() => setCloudSynced(true));
    }, 650);
  };

  const dayObj = CURRICULUM_DAYS.find((d) => d.day === selectedDay) || CURRICULUM_DAYS[0];
  const dayProg = progress[`day_${selectedDay}`] || {};

  const reviewedCount = Object.keys(srsStore).length;
  const totalChunks = ALL_CHUNKS.length;
  const completedDaysCount = CURRICULUM_DAYS.filter((d) => {
    const dp = progress[`day_${d.day}`] || {};
    return BLOCKS.every((b) => dp[b.id]);
  }).length;

  const dayMissionTitle = `🎧 Russo 14G — Giorno ${dayObj.day}: ${dayObj.title}`.slice(0, 118);
  const existingDayGoal = useMemo(
    () =>
      goals.find(
        (g) =>
          g.status === 'active' &&
          String(g.title || '').toLowerCase().includes(`russo 14g — giorno ${dayObj.day}`)
      ) || null,
    [goals, dayObj.day]
  );

  const handleAddDayMission = async () => {
    if (creatingMission || existingDayGoal) return;
    setCreatingMission(true);
    try {
      const res = await apiRequest('/goals', {
        method: 'POST',
        body: {
          title: dayMissionTitle,
          description: `Completa i 5 blocchi audio del Giorno ${dayObj.day} (${dayObj.goal})`,
          category: 'studio',
          difficulty: 'medium',
          timeframe: 'today',
          tzOffsetMin: new Date().getTimezoneOffset(),
        },
      });
      sfx.coin();
      triggerHaptic(18);
      onGoalCreated?.(res.goal);
      onNotify?.({
        tone: 'green',
        title: '🎯 MISSIONE RUSSO CREATA!',
        body: `"${res.goal.title}" (+${res.goal.reward_points} KP al completamento)!`,
      });
    } catch (err) {
      sfx.downgrade();
      onNotify?.({ tone: 'red', title: 'ERRORE', body: err.message });
    } finally {
      setCreatingMission(false);
    }
  };

  const markBlockComplete = (blockId, nextBlockId) => {
    const nextProg = {
      ...progress,
      [`day_${selectedDay}`]: {
        ...dayProg,
        [blockId]: true,
      },
    };
    setProgress(nextProg);
    sfx.goalComplete();
    triggerHaptic(22);

    const allFiveDone = BLOCKS.every((b) => nextProg[`day_${selectedDay}`]?.[b.id]);
    let nextDayVal = selectedDay;
    if (!nextBlockId && selectedDay < 14) {
      nextDayVal = selectedDay + 1;
      setSelectedDay(nextDayVal);
      setActiveBlock('hvpt');
    } else if (nextBlockId) {
      setActiveBlock(nextBlockId);
    }

    persistState({ progress: nextProg, selectedDay: nextDayVal });

    if (allFiveDone && !nextBlockId) {
      onNotify?.({
        tone: 'gold',
        title: `🏆 GIORNO ${selectedDay} COMPLETATO!`,
        body: existingDayGoal
          ? 'Riscatta i +120 KP nella tab Quest per potenziare il guerriero!'
          : 'Ottimo lavoro! Passa al giorno successivo.',
      });
    }
  };

  const handleUpdateSrs = (nextSrs) => {
    setSrsStore(nextSrs);
    persistState({ srsStore: nextSrs });
  };

  const handleUpdateNote = (key, value) => {
    const nextNotes = { ...notes, [key]: value };
    setNotes(nextNotes);
    persistState({ notes: nextNotes });
  };

  const handleSetDisplayMode = (mode) => {
    sfx.click();
    setDisplayMode(mode);
    persistState({ displayMode: mode });
  };

  const handleSetVoicePref = (v) => {
    sfx.click();
    setVoicePref(v);
    persistState({ voicePref: v });
  };

  const handleSetPlaybackRate = (r) => {
    sfx.click();
    setPlaybackRate(r);
    persistState({ playbackRate: r });
  };

  const handleSelectDay = (dayNum) => {
    sfx.click();
    setSelectedDay(dayNum);
    setActiveBlock('hvpt');
    persistState({ selectedDay: dayNum });
  };

  const controlsBar = (
    <div className="ru-controls-grid">
      <div className="ru-ctrl-group">
        <span className="ru-ctrl-label">TESTO</span>
        <div className="ru-ctrl-seg">
          {[
            ['audio', 'Audio'],
            ['ipa', 'IPA'],
            ['it', 'Fon. IT'],
          ].map(([m, lbl]) => (
            <button
              key={m}
              type="button"
              className={`m-seg-btn ${displayMode === m ? 'active-cyan' : ''}`}
              onClick={() => handleSetDisplayMode(m)}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="ru-ctrl-group">
        <span className="ru-ctrl-label">🔊 VOCE</span>
        <div className="ru-ctrl-seg">
          {[
            ['auto', 'M+F'],
            ['f', 'F'],
            ['m', 'M'],
          ].map(([v, lbl]) => (
            <button
              key={v}
              type="button"
              className={`m-seg-btn ${voicePref === v ? 'active-pink' : ''}`}
              onClick={() => handleSetVoicePref(v)}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="ru-ctrl-group">
        <span className="ru-ctrl-label">⚡ SPEED</span>
        <div className="ru-ctrl-seg">
          {[0.75, 0.9, 1.0].map((r) => (
            <button
              key={r}
              type="button"
              className={`m-seg-btn ${playbackRate === r ? 'active-gold' : ''}`}
              onClick={() => handleSetPlaybackRate(r)}
            >
              {r}×
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  const blockTabsEl = (
    <div className="ru-block-tabs">
      {BLOCKS.map((b) => {
        const isDone = Boolean(dayProg[b.id]);
        const isActive = activeBlock === b.id;
        return (
          <button
            key={b.id}
            type="button"
            className={`ru-block-tab ${isActive ? 'is-active' : ''} ${isDone ? 'is-done' : ''}`}
            onClick={() => {
              sfx.click();
              setActiveBlock(b.id);
            }}
          >
            <span className="ru-block-tab-icon">{b.icon}</span>
            <span className="ru-block-tab-lbl">{isMobile ? b.short : b.label}</span>
            <span className="ru-block-time">{isDone ? '✓' : b.time}</span>
          </button>
        );
      })}
    </div>
  );

  const activeBlockContent = (
    <div className="ru-stage">
      {activeBlock === 'hvpt' && (
        <HvptBlock
          dayObj={dayObj}
          displayMode={displayMode}
          playbackRate={playbackRate}
          isMobile={isMobile}
          onComplete={() => markBlockComplete('hvpt', 'chunks')}
        />
      )}
      {activeBlock === 'chunks' && (
        <ChunkSrsBlock
          dayObj={dayObj}
          displayMode={displayMode}
          voicePref={voicePref}
          playbackRate={playbackRate}
          srsStore={srsStore}
          isMobile={isMobile}
          onUpdateSrs={handleUpdateSrs}
          onComplete={() => markBlockComplete('chunks', 'shadowing')}
        />
      )}
      {activeBlock === 'shadowing' && (
        <ShadowingBlock
          dayObj={dayObj}
          displayMode={displayMode}
          playbackRate={playbackRate}
          isMobile={isMobile}
          onComplete={() => markBlockComplete('shadowing', 'gemini')}
        />
      )}
      {activeBlock === 'gemini' && (
        <GeminiAndFluencyBlock
          dayObj={dayObj}
          isMobile={isMobile}
          onComplete={() => markBlockComplete('gemini', 'debrief')}
          onNotify={onNotify}
        />
      )}
      {activeBlock === 'debrief' && (
        <DebriefIpaBlock
          dayObj={dayObj}
          notes={notes}
          isMobile={isMobile}
          onUpdateNote={handleUpdateNote}
          onComplete={() => markBlockComplete('debrief', null)}
        />
      )}
    </div>
  );

  // =========================================================================
  // ULTRA-COMPACT SMARTPHONE LAYOUT (maximizes content space, zero text bloat!)
  // =========================================================================
  if (isMobile) {
    return (
      <div className="ru-mobile-root">
        {/* Sticky Slim Top Deck: Day Strip + 1-Line Summary/Controls + 5-Block Tabs */}
        <div className="ru-mobile-sticky-deck">
          <div className="ru-mobile-day-strip">
            {CURRICULUM_DAYS.map((d) => {
              const dp = progress[`day_${d.day}`] || {};
              const doneCount = BLOCKS.filter((b) => dp[b.id]).length;
              const isFull = doneCount === BLOCKS.length;
              return (
                <button
                  key={d.day}
                  type="button"
                  className={`ru-day-chip ${d.day === selectedDay ? 'is-active' : ''} ${isFull ? 'is-done' : ''}`}
                  onClick={() => handleSelectDay(d.day)}
                >
                  <span className="font-arcade" style={{ fontSize: '0.44rem' }}>
                    G{d.day}
                  </span>
                  <span className="ru-day-chip-sub">{isFull ? '✓' : `${doneCount}/5`}</span>
                </button>
              );
            })}
          </div>

          <div className="ru-mobile-compact-bar">
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="ru-mobile-day-line">
                <span className="font-arcade glow-cyan" style={{ fontSize: '0.5rem', flexShrink: 0 }}>
                  G{dayObj.day}
                </span>
                <span className="ru-mobile-day-title">{dayObj.title}</span>
              </div>
              <div className="ru-mobile-meta-line">
                <span>
                  {reviewedCount}/{totalChunks} chunk
                </span>
                <span>•</span>
                <span>{completedDaysCount}/14g</span>
                {cloudSynced && <span style={{ color: '#00f0ff' }}>• ☁</span>}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
              <button
                type="button"
                className={`ru-mini-pill ${showMobileControls ? 'is-open' : ''}`}
                onClick={() => {
                  sfx.click();
                  setShowMobileControls((v) => !v);
                }}
              >
                ⚙ {MODE_LABELS[displayMode]}·{VOICE_LABELS[voicePref]}·{playbackRate}×
              </button>
              <button
                type="button"
                className={`btn-arcade btn-sm ${existingDayGoal ? 'btn-green' : 'btn-gold'}`}
                style={{ padding: '5px 7px', fontSize: '0.4rem' }}
                disabled={creatingMission || Boolean(existingDayGoal)}
                onClick={handleAddDayMission}
                title="Aggiungi giorno alle Missioni KP"
              >
                {existingDayGoal ? '✓ KP' : '+120 KP'}
              </button>
            </div>
          </div>

          {showMobileControls && (
            <div className="ru-mobile-controls-drawer">
              <div className="ru-mobile-goal-note">{dayObj.goal}</div>
              {controlsBar}
            </div>
          )}

          <div style={{ padding: '5px 7px 6px' }}>{blockTabsEl}</div>
        </div>

        <div ref={scrollAreaRef} className="m-scroll-area ru-mobile-scroll">
          {activeBlockContent}
        </div>
      </div>
    );
  }

  // =========================================================================
  // DESKTOP LAYOUT (Matches Kombat Goals arcade sidebar + content grid!)
  // =========================================================================
  const desktopHeader = (
    <div className="ru-hero-header arcade-panel arcade-panel-cyan">
      <div className="ru-hero-top">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
          {currentUser && (
            <div className="ru-fighter-badge">
              <FighterPreview
                archetype={currentUser.archetype}
                skin={currentUser.activeSkin || 'default'}
                upgrades={currentUser.upgrades}
                width={38}
                height={40}
                scale={0.86}
                showPedestal={false}
                minimalAura
              />
            </div>
          )}
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span className="pixel-badge" style={{ color: '#ffd000', fontSize: '0.44rem' }}>
                {dayObj.phase}
              </span>
              <span className="pixel-badge" style={{ color: '#39ff14', fontSize: '0.42rem' }}>
                {reviewedCount}/{totalChunks} CHUNK • {completedDaysCount}/14G
              </span>
              {cloudSynced && <span style={{ fontSize: '0.54rem', color: '#00f0ff' }}>☁ SYNC</span>}
            </div>
            <h2 className="font-arcade glow-cyan ru-day-heading">
              G{dayObj.day}: {dayObj.title}
            </h2>
            <div className="ru-muted">{dayObj.goal}</div>
          </div>
        </div>

        <button
          type="button"
          className={`btn-arcade btn-sm ${existingDayGoal ? 'btn-green' : 'btn-gold'}`}
          style={{ flexShrink: 0, fontSize: '0.48rem', padding: '7px 10px' }}
          disabled={creatingMission || Boolean(existingDayGoal)}
          onClick={handleAddDayMission}
        >
          {existingDayGoal
            ? '✓ IN MISSIONI (+120 KP)'
            : creatingMission
              ? 'SALVO...'
              : '+ 🎯 MISSIONE (+120 KP)'}
        </button>
      </div>

      {controlsBar}
    </div>
  );

  return (
    <div className="ru-desktop-grid">
      <aside className="arcade-panel arcade-panel-pink ru-sidebar">
        <div style={{ marginBottom: 12 }}>
          <div className="font-arcade glow-gold" style={{ fontSize: '0.72rem', marginBottom: 4 }}>
            🎧 RUSSO ORALE 14G
          </div>
          <div style={{ fontSize: '0.68rem', color: '#cbd5e1' }}>Audio-First • Zero Scrittura</div>
        </div>

        <div className="ru-global-stat">
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.66rem', marginBottom: 5 }}>
            <span style={{ color: '#94a3b8' }}>Chunk praticati</span>
            <strong className="glow-green">
              {reviewedCount} / {totalChunks}
            </strong>
          </div>
          <div className="stat-bar-track" style={{ height: 8 }}>
            <div
              className="stat-bar-fill"
              style={{
                width: `${Math.min(100, Math.round((reviewedCount / Math.max(1, totalChunks)) * 100))}%`,
                background: 'linear-gradient(90deg, #00f0ff, #39ff14)',
              }}
            />
          </div>
        </div>

        <nav className="ru-day-list" aria-label="Piano 14 giorni">
          {CURRICULUM_DAYS.map((d) => {
            const dp = progress[`day_${d.day}`] || {};
            const doneCount = BLOCKS.filter((b) => dp[b.id]).length;
            const isFull = doneCount === BLOCKS.length;
            return (
              <button
                key={d.day}
                type="button"
                className={`ru-day-btn ${d.day === selectedDay ? 'is-active' : ''} ${isFull ? 'is-done' : ''}`}
                onClick={() => handleSelectDay(d.day)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                  <span
                    className="font-arcade"
                    style={{ fontSize: '0.5rem', color: d.day === selectedDay ? '#ffd000' : '#00f0ff' }}
                  >
                    GIORNO {d.day}
                  </span>
                  <span style={{ fontSize: '0.6rem', color: isFull ? '#39ff14' : '#94a3b8' }}>
                    {doneCount}/5 {isFull ? '✓' : ''}
                  </span>
                </div>
                <div className="ru-day-btn-title">{d.title}</div>
              </button>
            );
          })}
        </nav>
      </aside>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
        {desktopHeader}
        {blockTabsEl}
        {activeBlockContent}
      </div>
    </div>
  );
}
