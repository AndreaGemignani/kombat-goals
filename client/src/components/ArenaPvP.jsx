import React, { useEffect, useRef, useState } from 'react';
import { ARENA_STAGES, ARCHETYPES } from '@shared/constants.js';
import { ARENA_H, ARENA_W, computeAiInput, createMatchState, stepMatch } from '@shared/combatCore.js';
import { apiRequest, getStoredToken } from '../lib/api.js';
import { sfx } from '../lib/sound.js';
import { ArenaFxState, renderArenaFrame } from '../game/arenaRenderer.js';
import FighterPreview from '../game/FighterPreview.jsx';

export default function ArenaPvP({
  currentUser,
  initialRival = null,
  onClearInitialRival,
  onMatchRecorded,
  onNotify,
}) {
  const [arenaMode, setArenaMode] = useState(initialRival ? 'vs_ai' : 'vs_ai'); // vs_ai | local_2p | pvp_online
  const [stage, setStage] = useState('neon_pit');
  const [aiDifficulty, setAiDifficulty] = useState('warrior');
  const [rivals, setRivals] = useState([]);
  const [selectedRivalId, setSelectedRivalId] = useState(initialRival?.id || null);
  const [showTouchPad, setShowTouchPad] = useState(false);

  // Active match UI status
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
        onNotify({ tone: 'red', title: 'AVVERSARIO DISCONNESSO', body: 'Il rivale ha lasciato la stanza.' });
      } else if (msg.type === 'match_start') {
        sfx.fightGong();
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
        // Player 1 edges (and online single-player controls)
        if (code === 'KeyW' || (arenaMode !== 'local_2p' && code === 'ArrowUp')) edgeP1Ref.current.jump = true;
        if (code === 'KeyF' || (arenaMode !== 'local_2p' && code === 'KeyJ')) edgeP1Ref.current.punch = true;
        if (code === 'KeyG' || (arenaMode !== 'local_2p' && code === 'KeyK')) edgeP1Ref.current.kick = true;
        if (code === 'KeyH' || (arenaMode !== 'local_2p' && (code === 'KeyL' || code === 'Space'))) {
          edgeP1Ref.current.special = true;
        }
        // Player 2 edges in Local 2P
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
    };
  }, [inMatch, arenaMode]);

  // Main 60fps Canvas Loop (offline local simulation OR online server snapshot renderer)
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
          renderArenaFrame(canvas.getContext('2d'), onlineStateRef.current, fxRef.current);
        }
      } else {
        // Offline authoritative local simulation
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
          renderArenaFrame(canvas.getContext('2d'), matchRef.current, fxRef.current);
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
    fxRef.current = new ArenaFxState();
    matchSavedRef.current = false;
    matchRef.current = createMatchState(currentUser, selectedRival, stage);
    setMatchResult(null);
    setInMatch(true);
  };

  // On-screen arcade pad helpers
  const triggerTouchAction = (action) => {
    edgeP1Ref.current[action] = true;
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
    keysRef.current[keyCode] = pressed;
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

  const mySlot = activeRoom && mySide ? activeRoom.players[mySide - 1] : null;
  const bothPresent = activeRoom && activeRoom.players[0] && activeRoom.players[1];

  return (
    <div>
      {/* Mode selector bar (hidden only while actively fighting offline, shown in lobby) */}
      {!inMatch && (
        <div className="arcade-panel arcade-panel-pink" style={{ padding: 16, marginBottom: 18 }}>
          <div className="font-arcade glow-gold" style={{ fontSize: '0.84rem', marginBottom: 6, textAlign: 'center' }}>
            ⚔ KOMBAT ARENA — SCEGLI MODALITÀ DI SFIDA
          </div>
          <div style={{ fontSize: '0.7rem', color: '#c4b5fd', textAlign: 'center', marginBottom: 12 }}>
            Sfide per puro divertimento con gli amici (nessun credito KP assegnato: il guerriero cresce solo completando i tuoi obiettivi!)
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
              🤖 ARCADE VS RIVAL
            </button>
            <button
              type="button"
              className={`btn-arcade ${arenaMode === 'local_2p' ? 'btn-gold' : ''}`}
              onClick={() => {
                sfx.click();
                setArenaMode('local_2p');
              }}
            >
              🎮 LOCALE 2P (TASTIERA)
            </button>
            <button
              type="button"
              className={`btn-arcade ${arenaMode === 'pvp_online' ? 'btn-green' : ''}`}
              onClick={() => {
                sfx.click();
                setArenaMode('pvp_online');
              }}
            >
              🌐 PVP ONLINE LIVE
            </button>
          </div>
        </div>
      )}

      {/* ACTIVE FIGHT SCREEN */}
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
                ? `🌐 LIVE PVP STANZA ${activeRoom?.code} • TU SEI PLAYER ${mySide}`
                : arenaMode === 'local_2p'
                  ? '🎮 VERSUS LOCALE 2P'
                  : `🤖 ARCADE KOMBAT • IA ${aiDifficulty.toUpperCase()}`}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn-arcade btn-sm"
                onClick={() => setShowTouchPad((v) => !v)}
              >
                🕹 {showTouchPad ? 'NASCONDI PAD' : 'PAD SU SCHERMO'}
              </button>
              <button
                type="button"
                className="btn-arcade btn-red btn-sm"
                onClick={() => {
                  sfx.click();
                  setInMatch(false);
                  setMatchResult(null);
                  if (arenaMode === 'pvp_online' && wsRef.current?.readyState === 1) {
                    wsRef.current.send(JSON.stringify({ type: 'leave_room' }));
                  }
                }}
              >
                ✕ ESCI DALL&apos;ARENA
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
                    onMouseDown={() => holdTouchMove('KeyA', true)}
                    onMouseUp={() => holdTouchMove('KeyA', false)}
                    onMouseLeave={() => holdTouchMove('KeyA', false)}
                    onTouchStart={() => holdTouchMove('KeyA', true)}
                    onTouchEnd={() => holdTouchMove('KeyA', false)}
                  >
                    ◀ SX
                  </button>
                  <button
                    type="button"
                    className="btn-arcade btn-sm"
                    onMouseDown={() => holdTouchMove('KeyD', true)}
                    onMouseUp={() => holdTouchMove('KeyD', false)}
                    onMouseLeave={() => holdTouchMove('KeyD', false)}
                    onTouchStart={() => holdTouchMove('KeyD', true)}
                    onTouchEnd={() => holdTouchMove('KeyD', false)}
                  >
                    DX ▶
                  </button>
                  <button type="button" className="btn-arcade btn-sm" onClick={() => triggerTouchAction('jump')}>
                    ▲ SALTA
                  </button>
                  <button
                    type="button"
                    className="btn-arcade btn-sm"
                    onMouseDown={() => holdTouchMove('KeyS', true)}
                    onMouseUp={() => holdTouchMove('KeyS', false)}
                    onMouseLeave={() => holdTouchMove('KeyS', false)}
                  >
                    🛡 PARA
                  </button>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="btn-arcade btn-gold btn-sm" onClick={() => triggerTouchAction('punch')}>
                    👊 PUGNO
                  </button>
                  <button type="button" className="btn-arcade btn-pink btn-sm" onClick={() => triggerTouchAction('kick')}>
                    🦵 CALCIO
                  </button>
                  <button
                    type="button"
                    className="btn-arcade btn-green btn-sm"
                    onClick={() => triggerTouchAction('special')}
                  >
                    ⚡ SPECIALE / FATALITY
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Controls Legend */}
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
              <strong className="glow-cyan">P1:</strong> [A/D] Muovi • [W] Salta • [S] Para • [F] Pugno • [G] Calcio •{' '}
              <strong className="glow-gold">[H] Mossa Speciale / Fatality</strong>
              {arenaMode !== 'local_2p' && ' (anche Frecce + J/K/L)'}
            </div>
            {arenaMode === 'local_2p' && (
              <div>
                <strong className="glow-pink">P2:</strong> [←/→] Muovi • [↑] Salta • [↓] Para • [J] Pugno • [K] Calcio •{' '}
                <strong className="glow-gold">[L] Mossa Speciale</strong>
              </div>
            )}
          </div>

          {/* Match Over Action Bar */}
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
                🏆 {matchResult.winnerName} VINCE IL MATCH!
                {matchResult.fatality ? ' — FATALITY!' : ''}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#cbd5e1' }}>
                Risultato registrato nel record PvP! Completa i tuoi obiettivi per guadagnare KP e potenziarti.
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                {arenaMode !== 'pvp_online' ? (
                  <button type="button" className="btn-arcade btn-gold" onClick={startOfflineMatch}>
                    🔄 RIVINCITA IMMEDIATA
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
                    🔄 TORNA IN STANZA PER REMATCH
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
                  CAMBIA AVVERSARIO / STAGE
                </button>
              </div>
            </div>
          )}
        </div>
      ) : arenaMode === 'pvp_online' ? (
        /* ONLINE PVP WEBSOCKET LOBBY */
        <div className="arcade-panel arcade-panel-cyan" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
            <div>
              <div className="font-arcade glow-green" style={{ fontSize: '0.84rem' }}>
                🌐 PVP ONLINE LIVE — SFIDA UN AMICO IN TEMPO REALE
              </div>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: 4 }}>
                Crea una stanza, condividi il codice col tuo amico (o apri una seconda scheda browser!) e combattete live coi vostri personaggi potenziati!
              </div>
            </div>
            <span className="pixel-badge" style={{ color: wsConnected ? '#39ff14' : '#ff1e3c' }}>
              {wsConnected ? '● SERVER PVP ONLINE' : '○ CONNESSIONE...'}
            </span>
          </div>

          {wsError && (
            <div className="arcade-panel-red" style={{ padding: 10, marginBottom: 12, fontSize: '0.74rem', color: '#fecdd3' }}>
              ⚠ {wsError}
            </div>
          )}

          {!activeRoom ? (
            <div className="grid-2">
              <div style={{ background: '#090514', border: '2px solid #36235e', padding: 16 }}>
                <div className="font-arcade glow-gold" style={{ fontSize: '0.72rem', marginBottom: 10 }}>
                  CREA UNA NUOVA STANZA
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: 'block', fontSize: '0.68rem', color: '#cbd5e1', marginBottom: 5 }}>
                    STAGE ARENA
                  </label>
                  <select className="arcade-select" value={stage} onChange={(e) => setStage(e.target.value)}>
                    {ARENA_STAGES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} — {s.subtitle}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  className="btn-arcade btn-pink"
                  style={{ width: '100%' }}
                  disabled={!wsConnected}
                  onClick={() => wsRef.current?.send(JSON.stringify({ type: 'create_room', stage }))}
                >
                  ⚡ CREA STANZA PVP LIVE
                </button>
              </div>

              <div style={{ background: '#090514', border: '2px solid #36235e', padding: 16 }}>
                <div className="font-arcade glow-cyan" style={{ fontSize: '0.72rem', marginBottom: 10 }}>
                  ENTRA CON CODICE STANZA
                </div>
                <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
                  <input
                    className="arcade-input"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="es. MK-4821"
                  />
                  <button
                    type="button"
                    className="btn-arcade btn-gold"
                    disabled={!wsConnected || !joinCode.trim()}
                    onClick={() => wsRef.current?.send(JSON.stringify({ type: 'join_room', code: joinCode }))}
                  >
                    ENTRA
                  </button>
                </div>

                <div style={{ fontSize: '0.68rem', color: '#94a3b8', marginBottom: 6 }}>
                  STANZE APERTE ORA ({lobbyRooms.length}):
                </div>
                {lobbyRooms.length === 0 ? (
                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                    Nessuna stanza aperta. Creane una e invita un amico!
                  </div>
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
                          SFIDA!
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Inside a live room waiting for Ready */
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
                  <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>CODICE STANZA DA CONDIVIDERE: </span>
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
                      onNotify({ tone: 'cyan', title: 'CODICE COPIATO!', body: `Invia ${activeRoom.code} al tuo amico.` });
                    }}
                  >
                    📋 COPIA CODICE
                  </button>
                  <button
                    type="button"
                    className="btn-arcade btn-red btn-sm"
                    onClick={() => wsRef.current?.send(JSON.stringify({ type: 'leave_room' }))}
                  >
                    ESCI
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
                                {slot.ready ? '✓ READY!' : 'IN ATTESA...'}
                              </span>
                            </div>
                          </>
                        ) : (
                          <div style={{ padding: '48px 12px', color: '#94a3b8' }}>
                            <div className="font-arcade blink" style={{ fontSize: '0.72rem', marginBottom: 8 }}>
                              IN ATTESA DEL PLAYER 2...
                            </div>
                            <div style={{ fontSize: '0.72rem' }}>
                              Condividi il codice <strong className="glow-gold">{activeRoom.code}</strong>!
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
                  {!bothPresent
                    ? 'ATTENDI CHE ENTRI UN AVVERSARIO'
                    : mySlot?.ready
                      ? 'ANNULLA READY'
                      : '⚡ SONO PRONTO — FIGHT!'}
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* OFFLINE PRE-MATCH SETUP (VS RIVAL AI or LOCAL 2P) */
        <div className="arcade-panel arcade-panel-cyan" style={{ padding: 20 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 16, alignItems: 'center', marginBottom: 20 }}>
            {/* P1 Card */}
            <div style={{ background: '#090514', border: '2px solid var(--neon-cyan)', padding: 16, textAlign: 'center' }}>
              <div className="pixel-badge" style={{ color: '#00f0ff', marginBottom: 6 }}>
                PLAYER 1 (TU)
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

            {/* P2 / Rival Card */}
            <div style={{ background: '#090514', border: '2px solid var(--neon-pink)', padding: 16, textAlign: 'center' }}>
              <div className="pixel-badge" style={{ color: '#ff2a85', marginBottom: 6 }}>
                {arenaMode === 'local_2p' ? 'PLAYER 2' : 'RIVALE (IA GHOST)'}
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
                <div style={{ padding: 40, color: '#94a3b8' }}>Caricamento sfidanti...</div>
              )}
            </div>
          </div>

          {/* Match Configuration Controls */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 18 }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.68rem', color: '#cbd5e1', marginBottom: 5 }}>
                SCEGLI AVVERSARIO DALLA CLASSIFICA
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
                ARENA / STAGE
              </label>
              <select
                className="arcade-select"
                value={stage}
                onChange={(e) => {
                  sfx.click();
                  setStage(e.target.value);
                }}
              >
                {ARENA_STAGES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} — {s.subtitle}
                  </option>
                ))}
              </select>
            </div>

            {arenaMode === 'vs_ai' && (
              <div>
                <label style={{ display: 'block', fontSize: '0.68rem', color: '#cbd5e1', marginBottom: 5 }}>
                  DIFFICOLTÀ CPU
                </label>
                <select
                  className="arcade-select"
                  value={aiDifficulty}
                  onChange={(e) => {
                    sfx.click();
                    setAiDifficulty(e.target.value);
                  }}
                >
                  <option value="rookie">ROOKIE (ALLENAMENTO)</option>
                  <option value="warrior">WARRIOR (BILANCIATO)</option>
                  <option value="master">KOMBAT MASTER (TOSTO)</option>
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
              🔥 FIGHT! INIZIA IL COMBATTIMENTO
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
