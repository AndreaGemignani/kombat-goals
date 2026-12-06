import React, { useEffect, useRef, useState } from 'react';
import { ARENA_STAGES, ARCHETYPES } from '@shared/constants.js';
import { ARENA_H, ARENA_W, computeAiInput, createMatchState, stepMatch } from '@shared/combatCore.js';
import { apiRequest, getStoredToken } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { sfx } from '../lib/sound.js';
import { triggerHaptic, useIsMobile } from '../lib/useIsMobile.js';
import { ArenaFxState, renderArenaFrame } from '../game/arenaRenderer.js';
import FighterPreview from '../game/FighterPreview.jsx';

export default function ArenaPvP({
  currentUser,
  initialRival = null,
  onClearInitialRival,
  onMatchRecorded,
  onNotify,
  onMatchActiveChange,
}) {
  const { lang, t, localizeStage, translateError } = useI18n();
  const isMobile = useIsMobile();

  const langRef = useRef(lang);
  const tRef = useRef(t);
  langRef.current = lang;
  tRef.current = t;

  const [arenaMode, setArenaMode] = useState('vs_ai'); // vs_ai | local_2p | pvp_online
  const [stage, setStage] = useState('neon_pit');
  const [aiDifficulty, setAiDifficulty] = useState('warrior');
  const [rivals, setRivals] = useState([]);
  const [selectedRivalId, setSelectedRivalId] = useState(initialRival?.id || null);
  const [showTouchPad, setShowTouchPad] = useState(false);
  const [pressedPad, setPressedPad] = useState({});

  const [inMatch, setInMatch] = useState(false);
  const [matchResult, setMatchResult] = useState(null);

  // Online PvP WebSocket state
  const wsRef = useRef(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [lobbyRooms, setLobbyRooms] = useState([]);
  const [activeRoom, setActiveRoom] = useState(null);
  const [mySide, setMySide] = useState(null);
  const [joinCode, setJoinCode] = useState('');
  const [wsError, setWsError] = useState('');

  // Combat engine refs
  const canvasRef = useRef(null);
  const matchRef = useRef(null);
  const fxRef = useRef(new ArenaFxState());
  const keysRef = useRef({});
  const edgeP1Ref = useRef({});
  const edgeP2Ref = useRef({});
  const matchSavedRef = useRef(false);
  const onlineStateRef = useRef(null);

  // Notify parent App shell when full-screen battle mode is active
  useEffect(() => {
    if (onMatchActiveChange) onMatchActiveChange(inMatch);
    return () => {
      if (onMatchActiveChange) onMatchActiveChange(false);
    };
  }, [inMatch, onMatchActiveChange]);

  // Load rivals from leaderboard
  useEffect(() => {
    apiRequest('/leaderboard')
      .then((res) => {
        const list = (res.players || []).filter((p) => p.id !== currentUser.id);
        setRivals(list);
        if (initialRival) {
          setSelectedRivalId(initialRival.id);
          setArenaMode('vs_ai');
          if (onClearInitialRival) onClearInitialRival();
        } else if (!selectedRivalId && list.length > 0) {
          setSelectedRivalId(list[0].id);
        }
      })
      .catch(() => {});
  }, [currentUser.id, initialRival]);

  const selectedRival = rivals.find((r) => r.id === Number(selectedRivalId)) || rivals[0] || null;

  // WebSocket lifecycle for Online PvP mode
  useEffect(() => {
    if (arenaMode !== 'pvp_online') {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      setActiveRoom(null);
      setMySide(null);
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
      setWsError('');
      ws.send(JSON.stringify({ type: 'auth', token: getStoredToken() }));
    };

    ws.onmessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      if (msg.type === 'authed') {
        setLobbyRooms(msg.rooms || []);
      } else if (msg.type === 'lobby_rooms') {
        setLobbyRooms(msg.rooms || []);
      } else if (msg.type === 'room_joined') {
        sfx.coin();
        setActiveRoom(msg.room);
        setMySide(msg.side);
        setWsError('');
      } else if (msg.type === 'room_updated') {
        setActiveRoom(msg.room);
      } else if (msg.type === 'room_left') {
        setActiveRoom(null);
        setMySide(null);
        setInMatch(false);
        onlineStateRef.current = null;
      } else if (msg.type === 'opponent_left') {
        setActiveRoom(msg.room);
        setMySide(1);
        setInMatch(false);
        onlineStateRef.current = null;
        onNotify({
          tone: 'red',
          title: tRef.current.opponentLeftTitle,
          body: tRef.current.opponentLeftBody,
        });
      } else if (msg.type === 'match_start') {
        sfx.fightGong();
        triggerHaptic(30);
        fxRef.current = new ArenaFxState();
        onlineStateRef.current = msg.state;
        setActiveRoom(msg.room);
        setMatchResult(null);
        setInMatch(true);
      } else if (msg.type === 'match_state') {
        onlineStateRef.current = msg.state;
        if (msg.events?.length) {
          fxRef.current.processEvents(msg.events, sfx);
        }
      } else if (msg.type === 'match_finished') {
        setActiveRoom(msg.room);
        const st = onlineStateRef.current;
        if (st) {
          const winner = st.fighters[msg.winnerSide - 1];
          setMatchResult({
            winnerSide: msg.winnerSide,
            winnerName: winner?.name || `PLAYER ${msg.winnerSide}`,
            fatality: msg.fatality,
            online: true,
          });
        }
        if (onMatchRecorded) onMatchRecorded();
      } else if (msg.type === 'error') {
        sfx.downgrade();
        setWsError(msg.message);
      }
    };

    ws.onclose = () => {
      setWsConnected(false);
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [arenaMode]);

  // Keyboard bindings during active match
  useEffect(() => {
    if (!inMatch) return;
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }

    const sendOnlineInput = () => {
      if (arenaMode !== 'pvp_online' || !wsRef.current || wsRef.current.readyState !== 1) return;
      const k = keysRef.current;
      const e1 = edgeP1Ref.current;
      const input = {
        left: Boolean(k.KeyA || k.ArrowLeft),
        right: Boolean(k.KeyD || k.ArrowRight),
        block: Boolean(k.KeyS || k.ArrowDown),
        jump: Boolean(e1.jump),
        punch: Boolean(e1.punch),
        kick: Boolean(e1.kick),
        special: Boolean(e1.special),
      };
      e1.jump = false;
      e1.punch = false;
      e1.kick = false;
      e1.special = false;
      wsRef.current.send(JSON.stringify({ type: 'input', input }));
    };

    const onKeyDown = (e) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      if (!keysRef.current[code]) {
        keysRef.current[code] = true;
        if (code === 'KeyW' || (arenaMode !== 'local_2p' && code === 'ArrowUp')) edgeP1Ref.current.jump = true;
        if (code === 'KeyF' || (arenaMode !== 'local_2p' && code === 'KeyJ')) edgeP1Ref.current.punch = true;
        if (code === 'KeyG' || (arenaMode !== 'local_2p' && code === 'KeyK')) edgeP1Ref.current.kick = true;
        if (code === 'KeyH' || (arenaMode !== 'local_2p' && (code === 'KeyL' || code === 'Space'))) {
          edgeP1Ref.current.special = true;
        }
        if (arenaMode === 'local_2p') {
          if (code === 'ArrowUp') edgeP2Ref.current.jump = true;
          if (code === 'KeyJ') edgeP2Ref.current.punch = true;
          if (code === 'KeyK') edgeP2Ref.current.kick = true;
          if (code === 'KeyL') edgeP2Ref.current.special = true;
        }
        sendOnlineInput();
      }
    };

    const onKeyUp = (e) => {
      keysRef.current[e.code] = false;
      sendOnlineInput();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      keysRef.current = {};
      setPressedPad({});
    };
  }, [inMatch, arenaMode]);

  // Main 60fps Canvas Loop
  useEffect(() => {
    if (!inMatch) return;
    let rafId;
    let lastTime = performance.now();
    let accumulator = 0;
    const STEP = 1000 / 60;

    const loop = (now) => {
      const dt = Math.min(50, now - lastTime);
      lastTime = now;
      accumulator += dt;

      if (arenaMode === 'pvp_online') {
        while (accumulator >= STEP) {
          fxRef.current.step();
          accumulator -= STEP;
        }
        const canvas = canvasRef.current;
        if (canvas && onlineStateRef.current) {
          renderArenaFrame(canvas.getContext('2d'), onlineStateRef.current, fxRef.current, langRef.current);
        }
      } else {
        while (accumulator >= STEP && matchRef.current) {
          const k = keysRef.current;
          const e1 = edgeP1Ref.current;
          const input1 = {
            left: Boolean(k.KeyA || (arenaMode === 'vs_ai' && k.ArrowLeft)),
            right: Boolean(k.KeyD || (arenaMode === 'vs_ai' && k.ArrowRight)),
            block: Boolean(k.KeyS || (arenaMode === 'vs_ai' && k.ArrowDown)),
            jump: Boolean(e1.jump),
            punch: Boolean(e1.punch),
            kick: Boolean(e1.kick),
            special: Boolean(e1.special),
          };
          e1.jump = false;
          e1.punch = false;
          e1.kick = false;
          e1.special = false;

          let input2;
          if (arenaMode === 'local_2p') {
            const e2 = edgeP2Ref.current;
            input2 = {
              left: Boolean(k.ArrowLeft),
              right: Boolean(k.ArrowRight),
              block: Boolean(k.ArrowDown),
              jump: Boolean(e2.jump),
              punch: Boolean(e2.punch),
              kick: Boolean(e2.kick),
              special: Boolean(e2.special),
            };
            e2.jump = false;
            e2.punch = false;
            e2.kick = false;
            e2.special = false;
          } else {
            input2 = computeAiInput(matchRef.current, 2, aiDifficulty);
          }

          const events = stepMatch(matchRef.current, input1, input2);
          if (events.length) {
            fxRef.current.processEvents(events, sfx);
          }
          fxRef.current.step();

          if (matchRef.current.phase === 'match_over' && !matchSavedRef.current) {
            matchSavedRef.current = true;
            const m = matchRef.current;
            const winner = m.fighters[m.winnerSide - 1];
            setMatchResult({
              winnerSide: m.winnerSide,
              winnerName: winner.name,
              fatality: m.fatalityExecuted,
              online: false,
            });
            apiRequest('/matches', {
              method: 'POST',
              body: {
                mode: arenaMode,
                stage: m.stage,
                p1Name: m.fighters[0].name,
                p1Archetype: m.fighters[0].archetype,
                p2Id: selectedRival?.id || null,
                p2Name: m.fighters[1].name,
                p2Archetype: m.fighters[1].archetype,
                winnerSide: m.winnerSide,
                p1Rounds: m.fighters[0].roundsWon,
                p2Rounds: m.fighters[1].roundsWon,
                fatality: m.fatalityExecuted,
              },
            })
              .then(() => {
                if (onMatchRecorded) onMatchRecorded();
              })
              .catch(() => {});
          }

          accumulator -= STEP;
        }

        const canvas = canvasRef.current;
        if (canvas && matchRef.current) {
          renderArenaFrame(canvas.getContext('2d'), matchRef.current, fxRef.current, langRef.current);
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [inMatch, arenaMode, aiDifficulty, selectedRival]);

  const startOfflineMatch = () => {
    if (!selectedRival) return;
    sfx.fightGong();
    triggerHaptic(28);
    fxRef.current = new ArenaFxState();
    matchSavedRef.current = false;
    matchRef.current = createMatchState(currentUser, selectedRival, stage);
    setMatchResult(null);
    setInMatch(true);
  };

  // True multi-touch Pointer Events for mobile virtual Fightstick & desktop touch pad
  const triggerTouchAction = (action) => {
    triggerHaptic(action === 'special' ? 24 : 14);
    edgeP1Ref.current[action] = true;
    setPressedPad((prev) => ({ ...prev, [action]: true }));
    setTimeout(() => setPressedPad((prev) => ({ ...prev, [action]: false })), 120);

    if (arenaMode === 'pvp_online' && wsRef.current?.readyState === 1) {
      const k = keysRef.current;
      wsRef.current.send(
        JSON.stringify({
          type: 'input',
          input: {
            left: Boolean(k.KeyA || k.ArrowLeft),
            right: Boolean(k.KeyD || k.ArrowRight),
            block: Boolean(k.KeyS || k.ArrowDown),
            [action]: true,
          },
        })
      );
      edgeP1Ref.current[action] = false;
    }
  };

  const holdTouchMove = (keyCode, pressed) => {
    if (pressed) triggerHaptic(8);
    keysRef.current[keyCode] = pressed;
    setPressedPad((prev) => ({ ...prev, [keyCode]: pressed }));

    if (arenaMode === 'pvp_online' && wsRef.current?.readyState === 1) {
      const k = keysRef.current;
      wsRef.current.send(
        JSON.stringify({
          type: 'input',
          input: {
            left: Boolean(k.KeyA),
            right: Boolean(k.KeyD),
            block: Boolean(k.KeyS),
          },
        })
      );
    }
  };

  const exitCurrentMatch = () => {
    sfx.click();
    setInMatch(false);
    setMatchResult(null);
    if (arenaMode === 'pvp_online' && wsRef.current?.readyState === 1) {
      wsRef.current.send(JSON.stringify({ type: 'leave_room' }));
    }
  };

  const mySlot = activeRoom && mySide ? activeRoom.players[mySide - 1] : null;
  const bothPresent = activeRoom && activeRoom.players[0] && activeRoom.players[1];

  // =========================================================================
  // MOBILE FULL-SCREEN IMMERSIVE FIGHT SCREEN (WITH MULTI-TOUCH FIGHTSTICK!)
  // =========================================================================
  if (isMobile && inMatch) {
    return (
      <div className="m-fight-screen">
        <div className="m-fight-topbar">
          <div className="font-arcade glow-cyan" style={{ fontSize: '0.5rem' }}>
            {arenaMode === 'pvp_online'
              ? `🌐 ${activeRoom?.code} • P${mySide}`
              : arenaMode === 'local_2p'
                ? '🎮 2P'
                : `🤖 IA ${aiDifficulty.toUpperCase()}`}
          </div>
          <button
            type="button"
            className="btn-arcade btn-red btn-sm"
            style={{ padding: '4px 8px', fontSize: '0.48rem' }}
            onClick={exitCurrentMatch}
          >
            ✕ {t.leaveBtn}
          </button>
        </div>

        <div className="m-fight-canvas-stage">
          <div className="m-fight-bezel-strip">
            <span className="glow-gold">★ KOMBAT GOALS HANDHELD ★</span>
            <span className="glow-cyan">{localizeStage(ARENA_STAGES.find((s) => s.id === stage) || ARENA_STAGES[0]).name}</span>
          </div>

          <div className="m-fight-canvas-frame">
            <canvas ref={canvasRef} width={ARENA_W} height={ARENA_H} className="arena-canvas" />
          </div>

          <div className="m-fight-bezel-strip" style={{ justifyContent: 'center', gap: 10 }}>
            <span className="glow-pink">⚡ {ARCHETYPES[currentUser.archetype]?.specialName}</span>
            <span>•</span>
            <span>↻ LANDSCAPE READY</span>
          </div>

          {matchResult && (
            <div className="m-fight-overlay">
              <div className="neon-title" style={{ fontSize: '1.05rem', lineHeight: 1.4 }}>
                {t.winsMatch(matchResult.winnerName, matchResult.fatality)}
              </div>
              <div style={{ fontSize: '0.7rem', color: '#cbd5e1', maxWidth: 320 }}>
                {t.matchRecordedNote}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', maxWidth: 270 }}>
                {arenaMode !== 'pvp_online' ? (
                  <button type="button" className="btn-arcade btn-gold" onClick={startOfflineMatch}>
                    {t.instantRematchBtn}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-arcade btn-green"
                    onClick={() => {
                      setInMatch(false);
                      setMatchResult(null);
                    }}
                  >
                    {t.backToRoomBtn}
                  </button>
                )}
                <button
                  type="button"
                  className="btn-arcade"
                  onClick={() => {
                    setInMatch(false);
                    setMatchResult(null);
                  }}
                >
                  {t.changeOpponentBtn}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Dedicated Virtual Multi-Touch Arcade Fightstick */}
        <div className="m-fightstick-deck">
          {/* Left Thumb: D-Pad (Jump / Left / Right / Block) */}
          <div className="m-dpad-cluster">
            <button
              type="button"
              className={`m-pad-key m-dpad-up ${pressedPad.jump ? 'pressed' : ''}`}
              onPointerDown={(e) => {
                e.preventDefault();
                triggerTouchAction('jump');
              }}
            >
              <span>▲</span>
              <span style={{ fontSize: '0.44rem' }}>{t.mJumpShort}</span>
            </button>

            <button
              type="button"
              className={`m-pad-key ${pressedPad.KeyA ? 'pressed' : ''}`}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                holdTouchMove('KeyA', true);
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                holdTouchMove('KeyA', false);
              }}
              onPointerCancel={() => holdTouchMove('KeyA', false)}
            >
              <span style={{ fontSize: '1.1rem' }}>◀</span>
            </button>

            <button
              type="button"
              className={`m-pad-key ${pressedPad.KeyD ? 'pressed' : ''}`}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                holdTouchMove('KeyD', true);
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                holdTouchMove('KeyD', false);
              }}
              onPointerCancel={() => holdTouchMove('KeyD', false)}
            >
              <span style={{ fontSize: '1.1rem' }}>▶</span>
            </button>

            <button
              type="button"
              className={`m-pad-key m-pad-block m-dpad-down ${pressedPad.KeyS ? 'pressed' : ''}`}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                holdTouchMove('KeyS', true);
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                holdTouchMove('KeyS', false);
              }}
              onPointerCancel={() => holdTouchMove('KeyS', false)}
            >
              <span style={{ fontSize: '0.52rem' }}>🛡 {t.mBlockShort}</span>
            </button>
          </div>

          {/* Right Thumb: MK Action Buttons (Punch / Kick / Special-Fatality) */}
          <div className="m-action-cluster">
            <button
              type="button"
              className={`m-pad-key m-pad-punch ${pressedPad.punch ? 'pressed' : ''}`}
              onPointerDown={(e) => {
                e.preventDefault();
                triggerTouchAction('punch');
              }}
            >
              <span style={{ fontSize: '1.25rem' }}>👊</span>
              <span style={{ fontSize: '0.48rem' }}>{t.mPunchShort}</span>
            </button>

            <button
              type="button"
              className={`m-pad-key m-pad-kick ${pressedPad.kick ? 'pressed' : ''}`}
              onPointerDown={(e) => {
                e.preventDefault();
                triggerTouchAction('kick');
              }}
            >
              <span style={{ fontSize: '1.25rem' }}>🦵</span>
              <span style={{ fontSize: '0.48rem' }}>{t.mKickShort}</span>
            </button>

            <button
              type="button"
              className={`m-pad-key m-pad-special ${pressedPad.special ? 'pressed' : ''}`}
              onPointerDown={(e) => {
                e.preventDefault();
                triggerTouchAction('special');
              }}
            >
              <span style={{ fontSize: '0.66rem', lineHeight: 1.1 }}>{t.mSpecialShort}</span>
              <span style={{ fontSize: '0.44rem', opacity: 0.85, letterSpacing: 1 }}>FATALITY</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // MOBILE COMPACT ARENA LOBBY (ZERO OUTER PAGE SCROLL!)
  // =========================================================================
  if (isMobile) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        {/* 3-Mode Top Switcher */}
        <div className="m-seg-bar" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          <button
            type="button"
            className={`m-seg-btn ${arenaMode === 'vs_ai' ? 'active-pink' : ''}`}
            onClick={() => {
              sfx.click();
              setArenaMode('vs_ai');
            }}
          >
            {t.mModeAiShort}
          </button>
          <button
            type="button"
            className={`m-seg-btn ${arenaMode === 'pvp_online' ? 'active-green' : ''}`}
            onClick={() => {
              sfx.click();
              setArenaMode('pvp_online');
            }}
          >
            {t.mModeLiveShort}
          </button>
          <button
            type="button"
            className={`m-seg-btn ${arenaMode === 'local_2p' ? 'active-gold' : ''}`}
            onClick={() => {
              sfx.click();
              setArenaMode('local_2p');
            }}
          >
            {t.mMode2pShort}
          </button>
        </div>

        <div className="m-scroll-area" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {arenaMode === 'pvp_online' ? (
            /* MOBILE LIVE ONLINE PVP ROOM LOBBY */
            <>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '6px 10px',
                  background: '#080412',
                  border: '1px solid #36235e',
                }}
              >
                <span className="font-arcade glow-green" style={{ fontSize: '0.52rem' }}>
                  {t.mModeLiveShort}
                </span>
                <span className="pixel-badge" style={{ color: wsConnected ? '#39ff14' : '#ff1e3c', fontSize: '0.46rem' }}>
                  {wsConnected ? t.wsOnline : t.wsConnecting}
                </span>
              </div>

              {wsError && (
                <div className="arcade-panel-red" style={{ padding: 8, fontSize: '0.68rem', color: '#fecdd3' }}>
                  ⚠ {translateError(wsError)}
                </div>
              )}

              {!activeRoom ? (
                <>
                  <div className="arcade-panel arcade-panel-pink" style={{ padding: 12 }}>
                    <div className="font-arcade glow-gold" style={{ fontSize: '0.6rem', marginBottom: 8 }}>
                      {t.createRoomTitle}
                    </div>
                    <select
                      className="arcade-select"
                      style={{ marginBottom: 9, fontSize: '0.74rem', padding: 8 }}
                      value={stage}
                      onChange={(e) => setStage(e.target.value)}
                    >
                      {ARENA_STAGES.map((rawS) => {
                        const s = localizeStage(rawS);
                        return (
                          <option key={s.id} value={s.id}>
                            {s.name} — {s.subtitle}
                          </option>
                        );
                      })}
                    </select>
                    <button
                      type="button"
                      className="btn-arcade btn-pink"
                      style={{ width: '100%' }}
                      disabled={!wsConnected}
                      onClick={() => wsRef.current?.send(JSON.stringify({ type: 'create_room', stage }))}
                    >
                      {t.createRoomBtn}
                    </button>
                  </div>

                  <div className="arcade-panel arcade-panel-cyan" style={{ padding: 12 }}>
                    <div className="font-arcade glow-cyan" style={{ fontSize: '0.6rem', marginBottom: 8 }}>
                      {t.joinCodeTitle}
                    </div>
                    <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                      <input
                        className="arcade-input"
                        style={{ padding: '8px 10px', fontSize: '0.8rem' }}
                        value={joinCode}
                        onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                        placeholder={t.joinCodePlaceholder}
                      />
                      <button
                        type="button"
                        className="btn-arcade btn-gold btn-sm"
                        disabled={!wsConnected || !joinCode.trim()}
                        onClick={() => wsRef.current?.send(JSON.stringify({ type: 'join_room', code: joinCode }))}
                      >
                        {t.joinBtn}
                      </button>
                    </div>

                    <div style={{ fontSize: '0.64rem', color: '#94a3b8', marginBottom: 6 }}>
                      {t.openRoomsLabel(lobbyRooms.length)}
                    </div>
                    {lobbyRooms.length === 0 ? (
                      <div style={{ fontSize: '0.68rem', color: '#64748b' }}>{t.noOpenRooms}</div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {lobbyRooms.map((r) => (
                          <div
                            key={r.code}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              padding: '7px 9px',
                              background: '#090514',
                              border: '1px solid #4c357d',
                            }}
                          >
                            <div style={{ fontSize: '0.68rem' }}>
                              <span className="glow-gold">{r.code}</span> • <strong>{r.players[0]?.displayName}</strong>
                            </div>
                            <button
                              type="button"
                              className="btn-arcade btn-green btn-sm"
                              onClick={() => wsRef.current?.send(JSON.stringify({ type: 'join_room', code: r.code }))}
                            >
                              {t.challengeRoomBtn}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                /* Inside Live Room waiting for Friend + Ready */
                <div className="arcade-panel arcade-panel-gold" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <div>
                      <div style={{ fontSize: '0.58rem', color: '#94a3b8' }}>ROOM CODE</div>
                      <div className="font-arcade glow-gold" style={{ fontSize: '1.05rem' }}>
                        {activeRoom.code}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn-arcade btn-sm"
                        style={{ padding: '6px 8px', fontSize: '0.5rem' }}
                        onClick={() => {
                          navigator.clipboard?.writeText(activeRoom.code).catch(() => {});
                          sfx.click();
                          onNotify({ tone: 'cyan', title: t.codeCopiedTitle, body: t.codeCopiedBody(activeRoom.code) });
                        }}
                      >
                        📋 COPY
                      </button>
                      <button
                        type="button"
                        className="btn-arcade btn-red btn-sm"
                        style={{ padding: '6px 8px', fontSize: '0.5rem' }}
                        onClick={() => wsRef.current?.send(JSON.stringify({ type: 'leave_room' }))}
                      >
                        {t.leaveBtn}
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 8, alignItems: 'center' }}>
                    {[0, 1].map((idx) => {
                      const slot = activeRoom.players[idx];
                      const isPlayer1 = idx === 0;
                      return (
                        <React.Fragment key={idx}>
                          {idx === 1 && <div className="neon-title" style={{ fontSize: '1.2rem' }}>VS</div>}
                          <div
                            style={{
                              background: '#090514',
                              border: `2px solid ${slot ? (isPlayer1 ? '#00f0ff' : '#ff2a85') : '#36235e'}`,
                              padding: 8,
                              textAlign: 'center',
                              minWidth: 0,
                            }}
                          >
                            {slot ? (
                              <>
                                <FighterPreview
                                  archetype={slot.archetype}
                                  upgrades={slot.upgrades}
                                  stats={slot.stats}
                                  width={94}
                                  height={94}
                                  scale={1.85}
                                  facing={isPlayer1 ? 1 : -1}
                                />
                                <div className="font-arcade" style={{ fontSize: '0.54rem', marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {slot.displayName}
                                </div>
                                <div style={{ fontSize: '0.58rem', color: '#94a3b8' }}>PWR {slot.stats.powerLevel}</div>
                                <span
                                  className="pixel-badge"
                                  style={{ color: slot.ready ? '#39ff14' : '#ffd000', fontSize: '0.44rem', marginTop: 4 }}
                                >
                                  {slot.ready ? '✓ READY' : '...'}
                                </span>
                              </>
                            ) : (
                              <div style={{ padding: '26px 4px', color: '#94a3b8' }}>
                                <div className="font-arcade blink" style={{ fontSize: '0.52rem', marginBottom: 6 }}>
                                  P2...
                                </div>
                                <div style={{ fontSize: '0.6rem' }}>{activeRoom.code}</div>
                              </div>
                            )}
                          </div>
                        </React.Fragment>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    className={`btn-arcade ${mySlot?.ready ? 'btn-red' : 'btn-green'}`}
                    disabled={!bothPresent}
                    onClick={() => wsRef.current?.send(JSON.stringify({ type: 'ready', ready: !mySlot?.ready }))}
                    style={{ width: '100%', padding: '13px 10px' }}
                  >
                    {!bothPresent ? t.waitOpponentBtn : mySlot?.ready ? t.cancelReadyBtn : t.readyFightBtn}
                  </button>
                </div>
              )}
            </>
          ) : (
            /* MOBILE VS AI / LOCAL 2P PRE-MATCH STAGE */
            <div className="arcade-panel arcade-panel-cyan" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {arenaMode === 'local_2p' && (
                <div style={{ fontSize: '0.64rem', color: '#fde68a', background: '#17102a', padding: '6px 8px', border: '1px solid var(--neon-gold)' }}>
                  ℹ {t.mLocal2pPhoneHint}
                </div>
              )}

              {/* Compact Side-by-Side VS Clash Stage */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 8, alignItems: 'center' }}>
                <div style={{ background: '#090514', border: '2px solid var(--neon-cyan)', padding: 8, textAlign: 'center', minWidth: 0 }}>
                  <FighterPreview
                    archetype={currentUser.archetype}
                    upgrades={currentUser.upgrades}
                    stats={currentUser.stats}
                    width={102}
                    height={98}
                    scale={1.95}
                    facing={1}
                  />
                  <div className="font-arcade glow-cyan" style={{ fontSize: '0.56rem', marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {currentUser.displayName}
                  </div>
                  <div style={{ fontSize: '0.6rem', color: '#94a3b8' }}>PWR {currentUser.stats.powerLevel}</div>
                </div>

                <div className="neon-title" style={{ fontSize: '1.35rem' }}>
                  VS
                </div>

                <div style={{ background: '#090514', border: '2px solid var(--neon-pink)', padding: 8, textAlign: 'center', minWidth: 0 }}>
                  {selectedRival ? (
                    <>
                      <FighterPreview
                        archetype={selectedRival.archetype}
                        upgrades={selectedRival.upgrades}
                        stats={selectedRival.stats}
                        width={102}
                        height={98}
                        scale={1.95}
                        facing={-1}
                      />
                      <div className="font-arcade glow-pink" style={{ fontSize: '0.56rem', marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {selectedRival.displayName}
                      </div>
                      <div style={{ fontSize: '0.6rem', color: '#94a3b8' }}>PWR {selectedRival.stats.powerLevel}</div>
                    </>
                  ) : (
                    <div style={{ padding: 26, fontSize: '0.66rem', color: '#94a3b8' }}>...</div>
                  )}
                </div>
              </div>

              {/* Compact Selectors */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.6rem', color: '#cbd5e1', marginBottom: 3 }}>
                    {t.chooseOpponentLabel}
                  </label>
                  <select
                    className="arcade-select"
                    style={{ padding: 8, fontSize: '0.74rem' }}
                    value={selectedRival?.id || ''}
                    onChange={(e) => {
                      sfx.click();
                      setSelectedRivalId(Number(e.target.value));
                    }}
                  >
                    {rivals.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.displayName} — PWR {r.stats.powerLevel} ({ARCHETYPES[r.archetype]?.name})
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: arenaMode === 'vs_ai' ? '1fr 1fr' : '1fr', gap: 8 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.6rem', color: '#cbd5e1', marginBottom: 3 }}>
                      {t.arenaStageLabel}
                    </label>
                    <select
                      className="arcade-select"
                      style={{ padding: 8, fontSize: '0.72rem' }}
                      value={stage}
                      onChange={(e) => {
                        sfx.click();
                        setStage(e.target.value);
                      }}
                    >
                      {ARENA_STAGES.map((rawS) => {
                        const s = localizeStage(rawS);
                        return (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {arenaMode === 'vs_ai' && (
                    <div>
                      <label style={{ display: 'block', fontSize: '0.6rem', color: '#cbd5e1', marginBottom: 3 }}>
                        {t.cpuDiffLabel}
                      </label>
                      <select
                        className="arcade-select"
                        style={{ padding: 8, fontSize: '0.72rem' }}
                        value={aiDifficulty}
                        onChange={(e) => {
                          sfx.click();
                          setAiDifficulty(e.target.value);
                        }}
                      >
                        <option value="rookie">ROOKIE</option>
                        <option value="warrior">WARRIOR</option>
                        <option value="master">MASTER</option>
                      </select>
                    </div>
                  )}
                </div>
              </div>

              <button
                type="button"
                className="btn-arcade btn-gold"
                disabled={!selectedRival}
                onClick={startOfflineMatch}
                style={{ width: '100%', padding: '14px 12px', fontSize: '0.82rem' }}
              >
                {t.mFightBtnShort}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // DESKTOP ARENA (> 860px) — 100% Preserved
  // =========================================================================
  return (
    <div>
      {!inMatch && (
        <div className="arcade-panel arcade-panel-pink" style={{ padding: 16, marginBottom: 18 }}>
          <div className="font-arcade glow-gold" style={{ fontSize: '0.84rem', marginBottom: 6, textAlign: 'center' }}>
            {t.arenaChooseMode}
          </div>
          <div style={{ fontSize: '0.7rem', color: '#c4b5fd', textAlign: 'center', marginBottom: 12 }}>
            {t.arenaFunNote}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
            <button
              type="button"
              className={`btn-arcade ${arenaMode === 'vs_ai' ? 'btn-pink' : ''}`}
              onClick={() => {
                sfx.click();
                setArenaMode('vs_ai');
              }}
            >
              {t.modeVsAi}
            </button>
            <button
              type="button"
              className={`btn-arcade ${arenaMode === 'local_2p' ? 'btn-gold' : ''}`}
              onClick={() => {
                sfx.click();
                setArenaMode('local_2p');
              }}
            >
              {t.modeLocal2p}
            </button>
            <button
              type="button"
              className={`btn-arcade ${arenaMode === 'pvp_online' ? 'btn-green' : ''}`}
              onClick={() => {
                sfx.click();
                setArenaMode('pvp_online');
              }}
            >
              {t.modePvpOnline}
            </button>
          </div>
        </div>
      )}

      {inMatch ? (
        <div className="arcade-panel arcade-panel-pink" style={{ padding: 14 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
              marginBottom: 10,
            }}
          >
            <div className="font-arcade glow-cyan" style={{ fontSize: '0.66rem' }}>
              {arenaMode === 'pvp_online'
                ? t.liveRoomBanner(activeRoom?.code, mySide)
                : arenaMode === 'local_2p'
                  ? t.local2pBanner
                  : t.arcadeAiBanner(aiDifficulty.toUpperCase())}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn-arcade btn-sm"
                onClick={() => setShowTouchPad((v) => !v)}
              >
                🕹 {showTouchPad ? t.hidePad : t.showPad}
              </button>
              <button type="button" className="btn-arcade btn-red btn-sm" onClick={exitCurrentMatch}>
                {t.exitArena}
              </button>
            </div>
          </div>

          <div className="arena-canvas-wrap">
            <canvas ref={canvasRef} width={ARENA_W} height={ARENA_H} className="arena-canvas" />

            {showTouchPad && (
              <div className="touch-controls">
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn-arcade btn-sm"
                    onPointerDown={() => holdTouchMove('KeyA', true)}
                    onPointerUp={() => holdTouchMove('KeyA', false)}
                    onPointerLeave={() => holdTouchMove('KeyA', false)}
                  >
                    {t.padLeft}
                  </button>
                  <button
                    type="button"
                    className="btn-arcade btn-sm"
                    onPointerDown={() => holdTouchMove('KeyD', true)}
                    onPointerUp={() => holdTouchMove('KeyD', false)}
                    onPointerLeave={() => holdTouchMove('KeyD', false)}
                  >
                    {t.padRight}
                  </button>
                  <button type="button" className="btn-arcade btn-sm" onClick={() => triggerTouchAction('jump')}>
                    {t.padJump}
                  </button>
                  <button
                    type="button"
                    className="btn-arcade btn-sm"
                    onPointerDown={() => holdTouchMove('KeyS', true)}
                    onPointerUp={() => holdTouchMove('KeyS', false)}
                    onPointerLeave={() => holdTouchMove('KeyS', false)}
                  >
                    {t.padBlock}
                  </button>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="btn-arcade btn-gold btn-sm" onClick={() => triggerTouchAction('punch')}>
                    {t.padPunch}
                  </button>
                  <button type="button" className="btn-arcade btn-pink btn-sm" onClick={() => triggerTouchAction('kick')}>
                    {t.padKick}
                  </button>
                  <button
                    type="button"
                    className="btn-arcade btn-green btn-sm"
                    onClick={() => triggerTouchAction('special')}
                  >
                    {t.padSpecial}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div
            style={{
              marginTop: 10,
              padding: '8px 12px',
              background: '#080412',
              border: '1px solid #36235e',
              fontSize: '0.68rem',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              gap: 10,
              color: '#cbd5e1',
            }}
          >
            <div>
              <strong className="glow-cyan">P1:</strong> {t.legendP1Move}{' '}
              <strong className="glow-gold">{t.legendP1Special}</strong>
              {arenaMode !== 'local_2p' && t.legendP1Alt}
            </div>
            {arenaMode === 'local_2p' && (
              <div>
                <strong className="glow-pink">P2:</strong> {t.legendP2Move}{' '}
                <strong className="glow-gold">{t.legendP2Special}</strong>
              </div>
            )}
          </div>

          {matchResult && (
            <div
              className="arcade-panel arcade-panel-gold"
              style={{
                marginTop: 14,
                padding: 16,
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <div className="neon-title" style={{ fontSize: '1.2rem' }}>
                {t.winsMatch(matchResult.winnerName, matchResult.fatality)}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#cbd5e1' }}>{t.matchRecordedNote}</div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                {arenaMode !== 'pvp_online' ? (
                  <button type="button" className="btn-arcade btn-gold" onClick={startOfflineMatch}>
                    {t.instantRematchBtn}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-arcade btn-green"
                    onClick={() => {
                      setInMatch(false);
                      setMatchResult(null);
                    }}
                  >
                    {t.backToRoomBtn}
                  </button>
                )}
                <button
                  type="button"
                  className="btn-arcade"
                  onClick={() => {
                    setInMatch(false);
                    setMatchResult(null);
                  }}
                >
                  {t.changeOpponentBtn}
                </button>
              </div>
            </div>
          )}
        </div>
      ) : arenaMode === 'pvp_online' ? (
        <div className="arcade-panel arcade-panel-cyan" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
            <div>
              <div className="font-arcade glow-green" style={{ fontSize: '0.84rem' }}>
                {t.onlineLobbyTitle}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: 4 }}>{t.onlineLobbyDesc}</div>
            </div>
            <span className="pixel-badge" style={{ color: wsConnected ? '#39ff14' : '#ff1e3c' }}>
              {wsConnected ? t.wsOnline : t.wsConnecting}
            </span>
          </div>

          {wsError && (
            <div className="arcade-panel-red" style={{ padding: 10, marginBottom: 12, fontSize: '0.74rem', color: '#fecdd3' }}>
              ⚠ {translateError(wsError)}
            </div>
          )}

          {!activeRoom ? (
            <div className="grid-2">
              <div style={{ background: '#090514', border: '2px solid #36235e', padding: 16 }}>
                <div className="font-arcade glow-gold" style={{ fontSize: '0.72rem', marginBottom: 10 }}>
                  {t.createRoomTitle}
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: 'block', fontSize: '0.68rem', color: '#cbd5e1', marginBottom: 5 }}>
                    {t.stageLabel}
                  </label>
                  <select className="arcade-select" value={stage} onChange={(e) => setStage(e.target.value)}>
                    {ARENA_STAGES.map((rawS) => {
                      const s = localizeStage(rawS);
                      return (
                        <option key={s.id} value={s.id}>
                          {s.name} — {s.subtitle}
                        </option>
                      );
                    })}
                  </select>
                </div>
                <button
                  type="button"
                  className="btn-arcade btn-pink"
                  style={{ width: '100%' }}
                  disabled={!wsConnected}
                  onClick={() => wsRef.current?.send(JSON.stringify({ type: 'create_room', stage }))}
                >
                  {t.createRoomBtn}
                </button>
              </div>

              <div style={{ background: '#090514', border: '2px solid #36235e', padding: 16 }}>
                <div className="font-arcade glow-cyan" style={{ fontSize: '0.72rem', marginBottom: 10 }}>
                  {t.joinCodeTitle}
                </div>
                <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
                  <input
                    className="arcade-input"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder={t.joinCodePlaceholder}
                  />
                  <button
                    type="button"
                    className="btn-arcade btn-gold"
                    disabled={!wsConnected || !joinCode.trim()}
                    onClick={() => wsRef.current?.send(JSON.stringify({ type: 'join_room', code: joinCode }))}
                  >
                    {t.joinBtn}
                  </button>
                </div>

                <div style={{ fontSize: '0.68rem', color: '#94a3b8', marginBottom: 6 }}>
                  {t.openRoomsLabel(lobbyRooms.length)}
                </div>
                {lobbyRooms.length === 0 ? (
                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{t.noOpenRooms}</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {lobbyRooms.map((r) => (
                      <div
                        key={r.code}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '8px 10px',
                          background: '#120a24',
                          border: '1px solid #4c357d',
                        }}
                      >
                        <div style={{ fontSize: '0.72rem' }}>
                          <span className="glow-gold">{r.code}</span> • Host:{' '}
                          <strong>{r.players[0]?.displayName}</strong>
                        </div>
                        <button
                          type="button"
                          className="btn-arcade btn-green btn-sm"
                          onClick={() => wsRef.current?.send(JSON.stringify({ type: 'join_room', code: r.code }))}
                        >
                          {t.challengeRoomBtn}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 10,
                  padding: 12,
                  background: '#080412',
                  border: '2px solid var(--neon-gold)',
                  marginBottom: 16,
                }}
              >
                <div>
                  <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>{t.shareCodeLabel}</span>
                  <span className="font-arcade glow-gold" style={{ fontSize: '1.05rem', marginLeft: 8 }}>
                    {activeRoom.code}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn-arcade btn-sm"
                    onClick={() => {
                      navigator.clipboard?.writeText(activeRoom.code).catch(() => {});
                      sfx.click();
                      onNotify({ tone: 'cyan', title: t.codeCopiedTitle, body: t.codeCopiedBody(activeRoom.code) });
                    }}
                  >
                    {t.copyCodeBtn}
                  </button>
                  <button
                    type="button"
                    className="btn-arcade btn-red btn-sm"
                    onClick={() => wsRef.current?.send(JSON.stringify({ type: 'leave_room' }))}
                  >
                    {t.leaveBtn}
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 14, alignItems: 'center' }}>
                {[0, 1].map((idx) => {
                  const slot = activeRoom.players[idx];
                  const isPlayer1 = idx === 0;
                  return (
                    <React.Fragment key={idx}>
                      {idx === 1 && <div className="neon-title" style={{ fontSize: '1.9rem' }}>VS</div>}
                      <div
                        style={{
                          background: '#090514',
                          border: `2px solid ${slot ? (isPlayer1 ? '#00f0ff' : '#ff2a85') : '#36235e'}`,
                          padding: 16,
                          textAlign: 'center',
                        }}
                      >
                        {slot ? (
                          <>
                            <FighterPreview
                              archetype={slot.archetype}
                              upgrades={slot.upgrades}
                              stats={slot.stats}
                              width={150}
                              height={150}
                              scale={2.9}
                              facing={isPlayer1 ? 1 : -1}
                            />
                            <div className="font-arcade" style={{ fontSize: '0.78rem', marginTop: 8 }}>
                              {slot.displayName}
                            </div>
                            <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: 4 }}>
                              PWR {slot.stats.powerLevel} • {slot.stats.hp} HP • {slot.stats.atk} ATK
                            </div>
                            <div style={{ marginTop: 10 }}>
                              <span
                                className="pixel-badge"
                                style={{ color: slot.ready ? '#39ff14' : '#ffd000' }}
                              >
                                {slot.ready ? '✓ READY!' : t.slotWaiting}
                              </span>
                            </div>
                          </>
                        ) : (
                          <div style={{ padding: '48px 12px', color: '#94a3b8' }}>
                            <div className="font-arcade blink" style={{ fontSize: '0.72rem', marginBottom: 8 }}>
                              {t.waitingP2}
                            </div>
                            <div style={{ fontSize: '0.72rem' }}>
                              {t.shareCodePromptPre} <strong className="glow-gold">{activeRoom.code}</strong>!
                            </div>
                          </div>
                        )}
                      </div>
                    </React.Fragment>
                  );
                })}
              </div>

              <div style={{ textAlign: 'center', marginTop: 18 }}>
                <button
                  type="button"
                  className={`btn-arcade ${mySlot?.ready ? 'btn-red' : 'btn-green'}`}
                  disabled={!bothPresent}
                  onClick={() => wsRef.current?.send(JSON.stringify({ type: 'ready', ready: !mySlot?.ready }))}
                  style={{ minWidth: 260, padding: '14px 20px' }}
                >
                  {!bothPresent ? t.waitOpponentBtn : mySlot?.ready ? t.cancelReadyBtn : t.readyFightBtn}
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="arcade-panel arcade-panel-cyan" style={{ padding: 20 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 16, alignItems: 'center', marginBottom: 20 }}>
            <div style={{ background: '#090514', border: '2px solid var(--neon-cyan)', padding: 16, textAlign: 'center' }}>
              <div className="pixel-badge" style={{ color: '#00f0ff', marginBottom: 6 }}>
                {t.p1YouBadge}
              </div>
              <FighterPreview
                archetype={currentUser.archetype}
                upgrades={currentUser.upgrades}
                stats={currentUser.stats}
                width={165}
                height={160}
                scale={3.1}
                facing={1}
              />
              <div className="font-arcade glow-cyan" style={{ fontSize: '0.8rem', marginTop: 6 }}>
                {currentUser.displayName}
              </div>
              <div style={{ fontSize: '0.7rem', color: '#cbd5e1', marginTop: 4 }}>
                {ARCHETYPES[currentUser.archetype]?.name} • PWR {currentUser.stats.powerLevel}
              </div>
              <div style={{ fontSize: '0.68rem', color: '#94a3b8', marginTop: 4 }}>
                HP {currentUser.stats.hp} • ATK {currentUser.stats.atk} • DEF {currentUser.stats.def}
              </div>
            </div>

            <div style={{ textAlign: 'center' }}>
              <div className="neon-title" style={{ fontSize: '2.1rem' }}>
                VS
              </div>
              <div className="font-arcade" style={{ fontSize: '0.56rem', color: '#94a3b8', marginTop: 6 }}>
                BEST OF 3 ROUNDS
              </div>
            </div>

            <div style={{ background: '#090514', border: '2px solid var(--neon-pink)', padding: 16, textAlign: 'center' }}>
              <div className="pixel-badge" style={{ color: '#ff2a85', marginBottom: 6 }}>
                {arenaMode === 'local_2p' ? t.p2Badge : t.rivalAiBadge}
              </div>
              {selectedRival ? (
                <>
                  <FighterPreview
                    archetype={selectedRival.archetype}
                    upgrades={selectedRival.upgrades}
                    stats={selectedRival.stats}
                    width={165}
                    height={160}
                    scale={3.1}
                    facing={-1}
                  />
                  <div className="font-arcade glow-pink" style={{ fontSize: '0.8rem', marginTop: 6 }}>
                    {selectedRival.displayName}
                  </div>
                  <div style={{ fontSize: '0.7rem', color: '#cbd5e1', marginTop: 4 }}>
                    {ARCHETYPES[selectedRival.archetype]?.name} • PWR {selectedRival.stats.powerLevel}
                  </div>
                  <div style={{ fontSize: '0.68rem', color: '#94a3b8', marginTop: 4 }}>
                    HP {selectedRival.stats.hp} • ATK {selectedRival.stats.atk} • DEF {selectedRival.stats.def}
                  </div>
                </>
              ) : (
                <div style={{ padding: 40, color: '#94a3b8' }}>{t.loadingRivals}</div>
              )}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 18 }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.68rem', color: '#cbd5e1', marginBottom: 5 }}>
                {t.chooseOpponentLabel}
              </label>
              <select
                className="arcade-select"
                value={selectedRival?.id || ''}
                onChange={(e) => {
                  sfx.click();
                  setSelectedRivalId(Number(e.target.value));
                }}
              >
                {rivals.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.displayName} — PWR {r.stats.powerLevel} ({ARCHETYPES[r.archetype]?.name})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.68rem', color: '#cbd5e1', marginBottom: 5 }}>
                {t.arenaStageLabel}
              </label>
              <select
                className="arcade-select"
                value={stage}
                onChange={(e) => {
                  sfx.click();
                  setStage(e.target.value);
                }}
              >
                {ARENA_STAGES.map((rawS) => {
                  const s = localizeStage(rawS);
                  return (
                    <option key={s.id} value={s.id}>
                      {s.name} — {s.subtitle}
                    </option>
                  );
                })}
              </select>
            </div>

            {arenaMode === 'vs_ai' && (
              <div>
                <label style={{ display: 'block', fontSize: '0.68rem', color: '#cbd5e1', marginBottom: 5 }}>
                  {t.cpuDiffLabel}
                </label>
                <select
                  className="arcade-select"
                  value={aiDifficulty}
                  onChange={(e) => {
                    sfx.click();
                    setAiDifficulty(e.target.value);
                  }}
                >
                  <option value="rookie">{t.cpuRookie}</option>
                  <option value="warrior">{t.cpuWarrior}</option>
                  <option value="master">{t.cpuMaster}</option>
                </select>
              </div>
            )}
          </div>

          <div style={{ textAlign: 'center' }}>
            <button
              type="button"
              className="btn-arcade btn-gold"
              disabled={!selectedRival}
              onClick={startOfflineMatch}
              style={{ fontSize: '0.9rem', padding: '16px 36px' }}
            >
              {t.startFightBtn}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
