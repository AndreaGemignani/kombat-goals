import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ARENA_STAGES, ARCHETYPES } from '@shared/constants.js';
import { ARENA_H, ARENA_W, computeAiInput, createMatchState, stepMatch } from '@shared/combatCore.js';
import { apiRequest } from '../lib/api.js';
import {
  clearLiveMatchState,
  sendLiveMessage,
  subscribeLiveMessages,
  useLiveSocket,
} from '../lib/liveSocket.js';
import { useI18n } from '../lib/i18n.jsx';
import { shareStoryCard } from '../lib/shareCard.js';
import { sfx } from '../lib/sound.js';
import {
  enterBattleLandscape,
  exitBattleLandscape,
  syncMobileViewportNow,
  triggerHaptic,
  useIsMobile,
  useIsPortraitViewport,
} from '../lib/useIsMobile.js';
import { ArenaFxState, renderArenaFrame } from '../game/arenaRenderer.js';
import FighterPreview from '../game/FighterPreview.jsx';
import SlidingThumbPad from './SlidingThumbPad.jsx';

export default function ArenaPvP({
  currentUser,
  initialRival = null,
  initialRoomCode = null,
  initialMode = null,
  onClearInitialRival,
  onClearInitialRoom,
  onMatchRecorded,
  onNotify,
  onMatchActiveChange,
}) {
  const { lang, t, localizeStage, translateError } = useI18n();
  const isMobile = useIsMobile();
  const isPortraitViewport = useIsPortraitViewport();
  const [autoLandscape, setAutoLandscape] = useState(true);

  const langRef = useRef(lang);
  const tRef = useRef(t);
  langRef.current = lang;
  tRef.current = t;

  const [arenaMode, setArenaMode] = useState(
    initialRoomCode || initialMode === 'pvp_online' ? 'pvp_online' : 'vs_ai'
  );
  const [stage, setStage] = useState('neon_pit');
  const [aiDifficulty, setAiDifficulty] = useState('warrior');
  const [rivals, setRivals] = useState([]);
  const [selectedRivalId, setSelectedRivalId] = useState(initialRival?.id || null);
  const [showTouchPad, setShowTouchPad] = useState(false);
  const [pressedPad, setPressedPad] = useState({});

  // Live HUD state synced at ~12Hz for Reactive Special / Fatality & Kombat Breaker mobile buttons
  const [liveHud, setLiveHud] = useState({ meter: 40, finishHim: false, canBreak: false });

  const [inMatch, setInMatch] = useState(false);
  const [matchResult, setMatchResult] = useState(null);
  const [musicMuted, setMusicMuted] = useState(() => sfx.isMusicMuted());
  const [balancedMode, setBalancedMode] = useState(false);
  const [quickSearching, setQuickSearching] = useState(false);
  const quickTimerRef = useRef(null);

  // Shared persistent Live WebSocket state — SELECTIVE subscription so Global Chat traffic NEVER re-renders Arena during a 1v1 fight!
  const live = useLiveSocket((s) => ({
    connected: s.connected,
    authed: s.authed,
    lobbyRooms: s.lobbyRooms,
    activeRoom: s.activeRoom,
    mySide: s.mySide,
    liveMatch: s.liveMatch,
  }));
  const wsConnected = live.connected && live.authed;
  const lobbyRooms = live.lobbyRooms;
  const activeRoom = live.activeRoom;
  const mySide = live.mySide;
  const [joinCode, setJoinCode] = useState(initialRoomCode || '');
  const [wsError, setWsError] = useState('');
  const pendingAutoJoinRef = useRef(initialRoomCode || null);
  const consumedMatchSeqRef = useRef(0);

  // Combat engine refs
  const canvasRef = useRef(null);
  const matchRef = useRef(null);
  const fxRef = useRef(new ArenaFxState());
  const keysRef = useRef({});
  const edgeP1Ref = useRef({});
  const edgeP2Ref = useRef({});
  const lastTapRef = useRef({ p1Dir: 0, p1Time: 0, p2Dir: 0, p2Time: 0 });
  const matchSavedRef = useRef(false);
  const onlineStateRef = useRef(null);
  const onlineRenderRef = useRef(null);
  const lastOnlineInputKeyRef = useRef('');
  const mySideRef = useRef(null);
  mySideRef.current = mySide;

  const toggleBattleMusic = () => {
    const next = !musicMuted;
    setMusicMuted(next);
    sfx.setMusicMuted(next);
    sfx.click();
  };

  const handleShareVictoryCard = async () => {
    if (!matchResult) return;
    sfx.click();
    triggerHaptic(16);
    const activeState = arenaMode === 'pvp_online' ? onlineStateRef.current : matchRef.current;
    const f1 = activeState?.fighters?.[0];
    const f2 = activeState?.fighters?.[1];
    const winFighter = matchResult.winnerSide === 2 ? f2 : f1;
    const loseFighter = matchResult.winnerSide === 2 ? f1 : f2;
    const scoreStr = f1 && f2 ? `${f1.roundsWon}-${f2.roundsWon}` : '2-0';

    try {
      const res = await shareStoryCard({
        kind: 'victory',
        user: {
          ...currentUser,
          displayName: winFighter?.name || matchResult.winnerName,
          archetype: winFighter?.archetype || currentUser.archetype,
          upgrades: winFighter?.upgrades || currentUser.upgrades,
          stats: winFighter?.stats || currentUser.stats,
        },
        opponent: loseFighter || selectedRival,
        fatality: Boolean(matchResult.fatality),
        headline: matchResult.fatality ? '💀 FATALITY!' : `🏆 ${matchResult.winnerName} WINS!`,
        subheadline: `VS ${loseFighter?.name || selectedRival?.displayName || 'RIVAL'} • ${scoreStr}`,
        badges: [
          { label: 'SCORE', value: scoreStr, color: '#ffd000' },
          { label: 'POWER', value: `⚡ ${winFighter?.stats?.powerLevel || currentUser.stats.powerLevel}`, color: '#00f0ff' },
          { label: 'STREAK', value: `🔥 ${currentUser.streak}`, color: '#39ff14' },
        ],
        lang,
      });
      if (res.method === 'download') {
        onNotify?.({ tone: 'cyan', title: t.mStorySavedTitle, body: t.mStorySavedBody });
      }
    } catch (err) {
      onNotify?.({ tone: 'red', title: t.errorTitle, body: err.message });
    }
  };

  // Handle incoming deep-linked room or challenge mode
  useEffect(() => {
    if (initialRoomCode) {
      pendingAutoJoinRef.current = initialRoomCode.toUpperCase();
      setJoinCode(initialRoomCode.toUpperCase());
      setArenaMode('pvp_online');
      if (onClearInitialRoom) onClearInitialRoom();
    } else if (initialMode === 'pvp_online') {
      setArenaMode('pvp_online');
      if (onClearInitialRoom) onClearInitialRoom();
    }
  }, [initialRoomCode, initialMode, onClearInitialRoom]);

  // Notify parent App shell, manage non-invasive Battle BGM, & auto-rotate to Landscape on match start!
  useEffect(() => {
    if (onMatchActiveChange) onMatchActiveChange(inMatch);
    let t1;
    let t2;
    if (inMatch) {
      setMusicMuted(sfx.isMusicMuted());
      sfx.startBattleBgm();
    } else {
      sfx.stopBattleBgm();
    }
    if (isMobile && inMatch) {
      document.body.classList.add('in-battle-mode');
      setAutoLandscape(true);
      syncMobileViewportNow(true);
      t1 = setTimeout(() => syncMobileViewportNow(true), 120);
      t2 = setTimeout(() => syncMobileViewportNow(true), 360);
      enterBattleLandscape();
    } else if (isMobile) {
      document.body.classList.remove('in-battle-mode');
      exitBattleLandscape();
      syncMobileViewportNow(true);
    }
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      sfx.stopBattleBgm();
      document.body.classList.remove('in-battle-mode');
      if (onMatchActiveChange) onMatchActiveChange(false);
      if (isMobile) exitBattleLandscape();
    };
  }, [inMatch, isMobile, onMatchActiveChange]);

  // Load sparring rivals (real users + CPU arcade bosses from /api/rivals!)
  useEffect(() => {
    apiRequest('/rivals')
      .then((res) => {
        const list = (res.rivals || []).filter((p) => p.id !== currentUser.id);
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

  // Auto-join room from shared WhatsApp/Telegram link (?room=MK-XXXX) once live socket is authed
  useEffect(() => {
    if (wsConnected && pendingAutoJoinRef.current) {
      const code = pendingAutoJoinRef.current;
      pendingAutoJoinRef.current = null;
      sendLiveMessage({ type: 'join_room', code });
    }
  }, [wsConnected, initialRoomCode]);

  // Instant transition when a live match starts (from Global Chat 1-Tap Challenge OR Arena Lobby!)
  useEffect(() => {
    const lm = live.liveMatch;
    if (lm && lm.seq !== consumedMatchSeqRef.current) {
      consumedMatchSeqRef.current = lm.seq;
      if (quickTimerRef.current) {
        clearTimeout(quickTimerRef.current);
        quickTimerRef.current = null;
      }
      setQuickSearching(false);
      sfx.fightGong();
      triggerHaptic(30);
      fxRef.current = new ArenaFxState();
      onlineStateRef.current = lm.state;
      onlineRenderRef.current = lm.state
        ? {
            ...lm.state,
            fighters: lm.state.fighters.map((f) => ({ ...f })),
          }
        : null;
      lastOnlineInputKeyRef.current = '';
      setArenaMode('pvp_online');
      setMatchResult(null);
      setWsError('');
      setInMatch(true);
    }
  }, [live.liveMatch]);

  // Refresh open rooms whenever entering Online PvP lobby
  useEffect(() => {
    if (arenaMode === 'pvp_online' && wsConnected) {
      sendLiveMessage({ type: 'list_rooms' });
    }
  }, [arenaMode, wsConnected]);

  // Subscribe to real-time combat ticks & events over shared liveSocket
  useEffect(() => {
    return subscribeLiveMessages((msg) => {
      if (msg.type === 'room_joined') {
        sfx.coin();
        setWsError('');
      } else if (msg.type === 'room_left') {
        setInMatch(false);
        onlineStateRef.current = null;
        onlineRenderRef.current = null;
      } else if (msg.type === 'opponent_left') {
        setInMatch(false);
        onlineStateRef.current = null;
        onlineRenderRef.current = null;
        onNotify?.({
          tone: 'red',
          title: tRef.current.opponentLeftTitle,
          body: tRef.current.opponentLeftBody,
        });
      } else if (msg.type === 'match_state') {
        onlineStateRef.current = msg.state;
        if (msg.events?.length) {
          fxRef.current.processEvents(msg.events, sfx);
        }
      } else if (msg.type === 'match_finished') {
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
    });
  }, [onMatchRecorded, onNotify]);

  // Keyboard bindings during active match
  useEffect(() => {
    if (!inMatch) return;
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }

    const sendOnlineInput = () => {
      if (arenaMode !== 'pvp_online') return;
      const k = keysRef.current;
      const e1 = edgeP1Ref.current;
      const downHeld = Boolean(k.KeyS || k.ArrowDown);
      const input = {
        left: Boolean(k.KeyA || k.ArrowLeft),
        right: Boolean(k.KeyD || k.ArrowRight),
        block: downHeld,
        down: downHeld,
        dash: e1.dash || 0,
        jump: Boolean(e1.jump),
        punch: Boolean(e1.punch),
        kick: Boolean(e1.kick),
        special: Boolean(e1.special),
        grab: Boolean(e1.grab),
      };
      e1.jump = false;
      e1.punch = false;
      e1.kick = false;
      e1.special = false;
      e1.grab = false;
      e1.dash = 0;
      sendLiveMessage({ type: 'input', input });
    };

    const onKeyDown = (e) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      if (!keysRef.current[code]) {
        keysRef.current[code] = true;
        const now = Date.now();
        // Double-tap A/D (or Left/Right) or Shift to Dash/Backdash!
        const p1LeftKey = code === 'KeyA' || (arenaMode !== 'local_2p' && code === 'ArrowLeft');
        const p1RightKey = code === 'KeyD' || (arenaMode !== 'local_2p' && code === 'ArrowRight');
        if (p1LeftKey || p1RightKey) {
          const dir = p1LeftKey ? -1 : 1;
          if (lastTapRef.current.p1Dir === dir && now - lastTapRef.current.p1Time < 280) {
            edgeP1Ref.current.dash = dir;
            lastTapRef.current.p1Dir = 0;
          } else {
            lastTapRef.current.p1Dir = dir;
            lastTapRef.current.p1Time = now;
          }
        }
        if (code === 'ShiftLeft' || (arenaMode !== 'local_2p' && code === 'ShiftRight')) {
          const k = keysRef.current;
          edgeP1Ref.current.dash = k.KeyA || k.ArrowLeft ? -1 : 1;
        }
        if (code === 'KeyW' || (arenaMode !== 'local_2p' && code === 'ArrowUp')) edgeP1Ref.current.jump = true;
        if (code === 'KeyF' || (arenaMode !== 'local_2p' && code === 'KeyJ')) edgeP1Ref.current.punch = true;
        if (code === 'KeyG' || (arenaMode !== 'local_2p' && code === 'KeyK')) edgeP1Ref.current.kick = true;
        if (code === 'KeyE' || (arenaMode !== 'local_2p' && code === 'KeyU')) edgeP1Ref.current.grab = true;
        if (code === 'KeyH' || (arenaMode !== 'local_2p' && (code === 'KeyL' || code === 'Space'))) {
          edgeP1Ref.current.special = true;
        }
        if (arenaMode === 'local_2p') {
          if (code === 'ArrowLeft' || code === 'ArrowRight') {
            const dir = code === 'ArrowLeft' ? -1 : 1;
            if (lastTapRef.current.p2Dir === dir && now - lastTapRef.current.p2Time < 280) {
              edgeP2Ref.current.dash = dir;
              lastTapRef.current.p2Dir = 0;
            } else {
              lastTapRef.current.p2Dir = dir;
              lastTapRef.current.p2Time = now;
            }
          }
          if (code === 'ArrowUp') edgeP2Ref.current.jump = true;
          if (code === 'KeyJ') edgeP2Ref.current.punch = true;
          if (code === 'KeyK') edgeP2Ref.current.kick = true;
          if (code === 'KeyU') edgeP2Ref.current.grab = true;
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

  // Main 60fps Canvas Loop + lightweight 12Hz Reactive HUD sync
  useEffect(() => {
    if (!inMatch) return;
    let rafId;
    let lastTime = performance.now();
    let lastHudSync = 0;
    let accumulator = 0;
    const STEP = 1000 / 60;

    const syncReactiveHud = (stateObj, now) => {
      if (!stateObj || now - lastHudSync < 85) return;
      lastHudSync = now;
      const sideIdx = arenaMode === 'pvp_online' ? Math.max(0, (mySideRef.current || 1) - 1) : 0;
      const me = stateObj.fighters?.[sideIdx];
      if (!me) return;
      const meter = Math.round(me.superMeter || 0);
      const finishHim =
        stateObj.phase === 'finish_him' && stateObj.fatalityVictimSide !== me.side;
      const canBreak =
        stateObj.phase === 'fighting' &&
        meter >= 35 &&
        (me.state === 'hit' || me.state === 'reeling' || me.freezeTimer > 0);
      setLiveHud((prev) =>
        prev.meter === meter && prev.finishHim === finishHim && prev.canBreak === canBreak
          ? prev
          : { meter, finishHim, canBreak }
      );
    };

    const loop = (now) => {
      const dt = Math.min(50, now - lastTime);
      lastTime = now;
      accumulator += dt;

      if (arenaMode === 'pvp_online') {
        while (accumulator >= STEP) {
          fxRef.current.step();
          // Smooth 60 FPS client-side interpolation + gentle dead-reckoning between 20Hz server frames!
          const target = onlineStateRef.current;
          if (target) {
            if (!onlineRenderRef.current || onlineRenderRef.current.round !== target.round) {
              onlineRenderRef.current = {
                ...target,
                fighters: target.fighters.map((f) => ({ ...f })),
              };
            } else {
              const ren = onlineRenderRef.current;
              const blend = 0.36;
              ren.tick = target.tick;
              ren.round = target.round;
              ren.phase = target.phase;
              ren.roundTimer = target.roundTimer;
              ren.bannerText = target.bannerText;
              ren.subBannerText = target.subBannerText;
              ren.fatalityExecuted = target.fatalityExecuted;
              ren.fatalityVictimSide = target.fatalityVictimSide;
              ren.winnerSide = target.winnerSide;
              ren.projectiles = target.projectiles;
              ren.cameraX =
                Math.abs((target.cameraX || 0) - (ren.cameraX || 0)) > 160
                  ? target.cameraX
                  : ren.cameraX + ((target.cameraX || 0) - (ren.cameraX || 0)) * 0.32;

              for (let i = 0; i < 2; i++) {
                const tf = target.fighters[i];
                const rf = ren.fighters[i];
                if (!tf || !rf) continue;
                const snapX = Math.abs(tf.x - rf.x) > 150;
                const snapY = Math.abs(tf.y - rf.y) > 150;
                rf.x = snapX ? tf.x : rf.x + (tf.x - rf.x) * blend + (tf.vx || 0) * 0.14;
                rf.y = snapY ? tf.y : rf.y + (tf.y - rf.y) * blend;
                rf.vx = tf.vx;
                rf.vy = tf.vy;
                rf.facing = tf.facing;
                rf.onGround = tf.onGround;
                rf.hp = tf.hp;
                rf.superMeter = tf.superMeter;
                rf.state = tf.state;
                rf.stateTimer = tf.stateTimer;
                rf.comboCount = tf.comboCount;
                rf.freezeTimer = tf.freezeTimer;
                rf.burnTimer = tf.burnTimer;
                rf.flashTimer = tf.flashTimer;
                rf.roundsWon = tf.roundsWon;
                rf.animTick = (rf.animTick || 0) + 1;
              }
            }
          }
          accumulator -= STEP;
        }
        const canvas = canvasRef.current;
        const drawState = onlineRenderRef.current || onlineStateRef.current;
        if (canvas && drawState) {
          renderArenaFrame(canvas.getContext('2d'), drawState, fxRef.current, langRef.current);
          syncReactiveHud(drawState, now);
        }
      } else {
        while (accumulator >= STEP && matchRef.current) {
          const k = keysRef.current;
          const e1 = edgeP1Ref.current;
          const p1Down = Boolean(k.KeyS || (arenaMode === 'vs_ai' && k.ArrowDown));
          const input1 = {
            left: Boolean(k.KeyA || (arenaMode === 'vs_ai' && k.ArrowLeft)),
            right: Boolean(k.KeyD || (arenaMode === 'vs_ai' && k.ArrowRight)),
            block: p1Down,
            down: p1Down,
            dash: e1.dash || 0,
            jump: Boolean(e1.jump),
            punch: Boolean(e1.punch),
            kick: Boolean(e1.kick),
            special: Boolean(e1.special),
            grab: Boolean(e1.grab),
          };
          e1.jump = false;
          e1.punch = false;
          e1.kick = false;
          e1.special = false;
          e1.grab = false;
          e1.dash = 0;

          let input2;
          if (arenaMode === 'local_2p') {
            const e2 = edgeP2Ref.current;
            const p2Down = Boolean(k.ArrowDown);
            input2 = {
              left: Boolean(k.ArrowLeft),
              right: Boolean(k.ArrowRight),
              block: p2Down,
              down: p2Down,
              dash: e2.dash || 0,
              jump: Boolean(e2.jump),
              punch: Boolean(e2.punch),
              kick: Boolean(e2.kick),
              special: Boolean(e2.special),
              grab: Boolean(e2.grab),
            };
            e2.jump = false;
            e2.punch = false;
            e2.kick = false;
            e2.special = false;
            e2.grab = false;
            e2.dash = 0;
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
          syncReactiveHud(matchRef.current, now);
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [inMatch, arenaMode, aiDifficulty, selectedRival]);

  const startOfflineMatch = (overrideRival = null) => {
    const rivalToFight = overrideRival || selectedRival;
    if (!rivalToFight) return;
    sfx.fightGong();
    triggerHaptic(28);
    fxRef.current = new ArenaFxState();
    matchSavedRef.current = false;
    matchRef.current = createMatchState(currentUser, rivalToFight, stage, { balanced: balancedMode });
    setLiveHud({ meter: 40, finishHim: false, canBreak: false });
    setMatchResult(null);
    setInMatch(true);
  };

  const cancelQuickMatch = () => {
    if (quickTimerRef.current) {
      clearTimeout(quickTimerRef.current);
      quickTimerRef.current = null;
    }
    setQuickSearching(false);
    sendLiveMessage({ type: 'quick_match_cancel' });
  };

  const startQuickMatch = () => {
    if (quickSearching) {
      cancelQuickMatch();
      return;
    }
    sfx.coin();
    triggerHaptic(18);
    setQuickSearching(true);
    if (wsConnected) {
      sendLiveMessage({ type: 'quick_match', stage, balanced: balancedMode });
    }
    // Wait up to 5 seconds for a live human match; otherwise seamlessly launch an instant Ghost Rival fight!
    quickTimerRef.current = setTimeout(() => {
      quickTimerRef.current = null;
      setQuickSearching(false);
      sendLiveMessage({ type: 'quick_match_cancel' });
      const humanGhosts = rivals.filter((r) => !r.isBot);
      const pool = humanGhosts.length > 0 ? humanGhosts : rivals;
      const ghost = pool[Math.floor(Math.random() * pool.length)] || selectedRival;
      if (ghost) {
        setSelectedRivalId(ghost.id);
        setArenaMode('vs_ai');
        onNotify?.({ tone: 'cyan', title: '⚡ QUICK MATCH', body: t.mQuickMatchGhostToast });
        startOfflineMatch(ghost);
      }
    }, 5000);
  };

  useEffect(() => {
    return () => {
      if (quickTimerRef.current) clearTimeout(quickTimerRef.current);
    };
  }, []);

  // True multi-touch action trigger
  const triggerTouchAction = (action) => {
    triggerHaptic(action === 'special' ? 24 : 14);
    edgeP1Ref.current[action] = true;
    setPressedPad((prev) => ({ ...prev, [action]: true }));
    setTimeout(() => setPressedPad((prev) => ({ ...prev, [action]: false })), 110);

    if (arenaMode === 'pvp_online') {
      const k = keysRef.current;
      const downHeld = Boolean(k.KeyS || k.ArrowDown);
      sendLiveMessage({
        type: 'input',
        input: {
          left: Boolean(k.KeyA || k.ArrowLeft),
          right: Boolean(k.KeyD || k.ArrowRight),
          block: downHeld,
          down: downHeld,
          [action]: true,
        },
      });
      edgeP1Ref.current[action] = false;
    }
  };

  const triggerTouchDash = (dir) => {
    edgeP1Ref.current.dash = dir;
    if (arenaMode === 'pvp_online') {
      const k = keysRef.current;
      sendLiveMessage({
        type: 'input',
        input: {
          left: Boolean(k.KeyA),
          right: Boolean(k.KeyD),
          block: Boolean(k.KeyS),
          down: Boolean(k.KeyS),
          dash: dir,
        },
      });
      edgeP1Ref.current.dash = 0;
    }
  };

  // Continuous sliding thumb pad handler (zero gap + deduplicated network frames!)
  const handleSlideMove = ({ left, right, block, down }) => {
    const l = Boolean(left);
    const r = Boolean(right);
    const b = Boolean(block);
    const d = Boolean(down || block);
    keysRef.current.KeyA = l;
    keysRef.current.KeyD = r;
    keysRef.current.KeyS = d;

    if (arenaMode === 'pvp_online') {
      const key = `${l ? 1 : 0}${r ? 1 : 0}${b ? 1 : 0}${d ? 1 : 0}`;
      if (key === lastOnlineInputKeyRef.current) return;
      lastOnlineInputKeyRef.current = key;
      sendLiveMessage({
        type: 'input',
        input: { left: l, right: r, block: b, down: d },
      });
    }
  };

  const holdTouchMove = (keyCode, pressed) => {
    keysRef.current[keyCode] = pressed;
    if (arenaMode === 'pvp_online') {
      const k = keysRef.current;
      sendLiveMessage({
        type: 'input',
        input: {
          left: Boolean(k.KeyA),
          right: Boolean(k.KeyD),
          block: Boolean(k.KeyS),
        },
      });
    }
  };

  // Native 1-Tap Challenge Link Share (WhatsApp / Telegram / Web Share API)
  const shareRoomInvite = async (code) => {
    const inviteUrl = `${window.location.origin}/?room=${encodeURIComponent(code)}`;
    const text = t.mShareMessage(currentUser.displayName, code, inviteUrl);
    sfx.coin();
    triggerHaptic(16);

    if (navigator.share) {
      try {
        await navigator.share({ title: 'KOMBAT GOALS — Live PvP', text, url: inviteUrl });
        return;
      } catch {
        // user cancelled or unsupported, fall through to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(inviteUrl);
      onNotify({ tone: 'green', title: t.mInviteCopiedTitle, body: t.mInviteCopiedBody });
    } catch {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    }
  };

  const requestLandscapeFullscreen = async () => {
    sfx.click();
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
      if (window.screen?.orientation?.lock) {
        await window.screen.orientation.lock('landscape');
      }
    } catch {}
  };

  const exitCurrentMatch = () => {
    sfx.click();
    setInMatch(false);
    setMatchResult(null);
    clearLiveMatchState();
    exitBattleLandscape();
    if (arenaMode === 'pvp_online') {
      sendLiveMessage({ type: 'leave_room' });
    }
  };

  const mySlot = activeRoom && mySide ? activeRoom.players[mySide - 1] : null;
  const bothPresent = activeRoom && activeRoom.players[0] && activeRoom.players[1];

  // =========================================================================
  // MOBILE FULL-SCREEN IMMERSIVE FIGHT SCREEN (SLIDING PAD + REACTIVE SPECIAL!)
  // =========================================================================
  if (isMobile && inMatch) {
    const isFatality = liveHud.finishHim;
    const isOverdrive = !isFatality && liveHud.meter >= 95;
    const isSpecialReady = !isFatality && liveHud.meter >= 35;
    // Automatically enters sleek 90deg handheld landscape when phone is still held upright (e.g. iOS Safari)
    // and smoothly hands off to native landscape if the physical phone is rotated horizontally!
    const isVirtualLandscape = autoLandscape && isPortraitViewport;

    const fightOverlay = (
      <div className={`m-fight-screen ${isVirtualLandscape ? 'm-virtual-landscape' : ''}`}>
        <div className="m-fight-topbar">
          <div className="font-arcade glow-cyan" style={{ fontSize: '0.48rem' }}>
            {arenaMode === 'pvp_online'
              ? `🌐 ${activeRoom?.code} • P${mySide}`
              : arenaMode === 'local_2p'
                ? '🎮 2P'
                : `🤖 IA ${aiDifficulty.toUpperCase()}`}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {isPortraitViewport && (
              <button
                type="button"
                className="btn-arcade btn-sm"
                style={{ padding: '4px 7px', fontSize: '0.44rem' }}
                onClick={() => {
                  sfx.click();
                  setAutoLandscape((v) => !v);
                }}
              >
                {autoLandscape ? t.mRotateVertBtn : t.mRotateLandBtn}
              </button>
            )}
            <button
              type="button"
              className="btn-arcade btn-sm"
              style={{ padding: '4px 7px', fontSize: '0.44rem' }}
              onClick={toggleBattleMusic}
            >
              {musicMuted ? '🔇' : '🎵'}
            </button>
            <button
              type="button"
              className="btn-arcade btn-sm"
              style={{ padding: '4px 7px', fontSize: '0.44rem' }}
              onClick={requestLandscapeFullscreen}
            >
              {t.mFullscreenBtn}
            </button>
            <button
              type="button"
              className="btn-arcade btn-red btn-sm"
              style={{ padding: '4px 8px', fontSize: '0.46rem' }}
              onClick={exitCurrentMatch}
            >
              ✕ {t.leaveBtn}
            </button>
          </div>
        </div>

        <div className="m-fight-canvas-stage">
          <div className="m-fight-bezel-strip">
            <span className="glow-gold">★ KOMBAT GOALS HANDHELD ★</span>
            <span className="glow-cyan">
              {localizeStage(ARENA_STAGES.find((s) => s.id === stage) || ARENA_STAGES[0]).name}
            </span>
          </div>

          <div className="m-fight-canvas-frame">
            <canvas ref={canvasRef} width={ARENA_W} height={ARENA_H} className="arena-canvas" />
          </div>

          <div className="m-fight-bezel-strip" style={{ justifyContent: 'center', gap: 8 }}>
            <span className="glow-pink">{t.mCombat2Hint}</span>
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
                <button type="button" className="btn-arcade btn-pink" onClick={handleShareVictoryCard}>
                  {t.mStoryBtn}
                </button>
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

        {/* ULTRA-SMOOTH CONTINUOUS SLIDING THUMB PAD + REACTIVE ACTION BUTTONS */}
        <div className="m-fightstick-deck">
          {/* Left Thumb: Continuous Analog-Style Sliding Pad (double-flick = Dash, Down+Kick = Low Sweep!) */}
          <SlidingThumbPad
            onMoveChange={handleSlideMove}
            onJump={() => triggerTouchAction('jump')}
            onDash={triggerTouchDash}
            hintLabel={t.mPadSlideHint}
            rotated90={isVirtualLandscape}
          />

          {/* Right Thumb: Punch, Kick & Reactive Live Charge Special/Fatality Button */}
          <div className="m-action-cluster">
            <button
              type="button"
              className={`m-pad-key m-pad-punch ${pressedPad.punch ? 'pressed' : ''}`}
              onContextMenu={(e) => e.preventDefault()}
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
              onContextMenu={(e) => e.preventDefault()}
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
              className={`m-pad-key m-pad-grab ${liveHud.canBreak ? 'state-breaker' : ''} ${pressedPad.grab ? 'pressed' : ''}`}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                e.preventDefault();
                triggerTouchAction('grab');
              }}
            >
              <span style={{ fontSize: '0.52rem', lineHeight: 1.2 }}>
                {liveHud.canBreak ? t.mBreakerBtn : t.mGrabBtn}
              </span>
            </button>

            <button
              type="button"
              className={`m-pad-key m-pad-special ${
                isFatality
                  ? 'state-fatality'
                  : isOverdrive
                    ? 'state-overdrive'
                    : isSpecialReady
                      ? 'state-ready'
                      : 'state-charging'
              } ${pressedPad.special ? 'pressed' : ''}`}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                e.preventDefault();
                triggerTouchAction('special');
              }}
            >
              {/* Live Charge Fill Bar inside Special Button */}
              {!isFatality && (
                <span
                  className="m-special-meter-fill"
                  style={{ width: `${Math.min(100, liveHud.meter)}%` }}
                />
              )}
              <span style={{ position: 'relative', zIndex: 2, fontSize: isFatality ? '0.52rem' : '0.46rem', lineHeight: 1.2 }}>
                {isFatality
                  ? t.mFatalityReady
                  : isOverdrive
                    ? '🔥 MAX!'
                    : isSpecialReady
                      ? '⚡ SUPER'
                      : `⚡ ${liveHud.meter}%`}
              </span>
            </button>
          </div>
        </div>
      </div>
    );

    return typeof document !== 'undefined' ? createPortal(fightOverlay, document.body) : fightOverlay;
  }

  // =========================================================================
  // MOBILE COMPACT ARENA LOBBY (WITH 1-TAP WHATSAPP INVITE LINK!)
  // =========================================================================
  if (isMobile) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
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
                  {/* 1-Tap Quick Matchmaking + Unleashed / Skill Match Toggle */}
                  <div className="arcade-panel arcade-panel-gold" style={{ padding: 11, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                      <button
                        type="button"
                        className={`m-seg-btn ${!balancedMode ? 'active-pink' : ''}`}
                        style={{ padding: '7px 4px', fontSize: '0.44rem' }}
                        onClick={() => {
                          sfx.click();
                          setBalancedMode(false);
                        }}
                      >
                        {t.mBattleModeUnleashed}
                      </button>
                      <button
                        type="button"
                        className={`m-seg-btn ${balancedMode ? 'active-cyan' : ''}`}
                        style={{ padding: '7px 4px', fontSize: '0.44rem' }}
                        onClick={() => {
                          sfx.click();
                          setBalancedMode(true);
                        }}
                      >
                        {t.mBattleModeSkill}
                      </button>
                    </div>
                    <button
                      type="button"
                      className={`btn-arcade ${quickSearching ? 'btn-red' : 'btn-green'}`}
                      style={{ width: '100%', padding: '11px 8px', fontSize: '0.56rem' }}
                      onClick={startQuickMatch}
                    >
                      {quickSearching ? t.mQuickMatchSearching : t.mQuickMatchBtn}
                    </button>
                  </div>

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
                      onClick={() => sendLiveMessage({ type: 'create_room', stage, balanced: balancedMode })}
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
                        onClick={() => sendLiveMessage({ type: 'join_room', code: joinCode })}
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
                              onClick={() => sendLiveMessage({ type: 'join_room', code: r.code })}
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
                <div className="arcade-panel arcade-panel-gold" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <div>
                      <div style={{ fontSize: '0.58rem', color: '#94a3b8' }}>ROOM CODE</div>
                      <div className="font-arcade glow-gold" style={{ fontSize: '1.05rem' }}>
                        {activeRoom.code}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-arcade btn-red btn-sm"
                      style={{ padding: '6px 9px', fontSize: '0.5rem' }}
                      onClick={() => sendLiveMessage({ type: 'leave_room' })}
                    >
                      {t.leaveBtn}
                    </button>
                  </div>

                  {/* 1-TAP WHATSAPP / NATIVE SHARE INVITE LINK */}
                  <button
                    type="button"
                    className="btn-arcade btn-gold btn-sm"
                    style={{ width: '100%', padding: '10px 8px' }}
                    onClick={() => shareRoomInvite(activeRoom.code)}
                  >
                    {t.mShareWhatsappBtn}
                  </button>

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
                              <div style={{ padding: '24px 4px', color: '#94a3b8' }}>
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
                    onClick={() => sendLiveMessage({ type: 'ready', ready: !mySlot?.ready })}
                    style={{ width: '100%', padding: '13px 10px' }}
                  >
                    {!bothPresent ? t.waitOpponentBtn : mySlot?.ready ? t.cancelReadyBtn : t.readyFightBtn}
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="arcade-panel arcade-panel-cyan" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {arenaMode === 'local_2p' && (
                <div style={{ fontSize: '0.64rem', color: '#fde68a', background: '#17102a', padding: '6px 8px', border: '1px solid var(--neon-gold)' }}>
                  ℹ {t.mLocal2pPhoneHint}
                </div>
              )}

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
  // DESKTOP ARENA (> 860px) — 100% Preserved + Direct Invite Link Share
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
                onClick={toggleBattleMusic}
              >
                {musicMuted ? t.mMusicOff : t.mMusicOn}
              </button>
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
                    className={`btn-arcade btn-sm ${liveHud.canBreak ? 'btn-gold' : ''}`}
                    onClick={() => triggerTouchAction('grab')}
                  >
                    {liveHud.canBreak ? t.mBreakerBtn : t.mGrabBtn}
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
              <span style={{ color: '#ffd000', marginLeft: 8 }}>• {t.mCombat2Hint}</span>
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
                <button type="button" className="btn-arcade btn-pink" onClick={handleShareVictoryCard}>
                  {t.mStoryBtn}
                </button>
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
            <>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  background: '#080412',
                  border: '2px solid var(--neon-gold)',
                  padding: '10px 14px',
                  marginBottom: 14,
                }}
              >
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`btn-arcade btn-sm ${!balancedMode ? 'btn-pink' : ''}`}
                    onClick={() => {
                      sfx.click();
                      setBalancedMode(false);
                    }}
                  >
                    {t.mBattleModeUnleashed}
                  </button>
                  <button
                    type="button"
                    className={`btn-arcade btn-sm ${balancedMode ? 'btn-gold' : ''}`}
                    onClick={() => {
                      sfx.click();
                      setBalancedMode(true);
                    }}
                  >
                    {t.mBattleModeSkill}
                  </button>
                </div>
                <button
                  type="button"
                  className={`btn-arcade ${quickSearching ? 'btn-red' : 'btn-green'}`}
                  onClick={startQuickMatch}
                >
                  {quickSearching ? t.mQuickMatchSearching : t.mQuickMatchBtn}
                </button>
              </div>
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
                    onClick={() => sendLiveMessage({ type: 'create_room', stage, balanced: balancedMode })}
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
                    onClick={() => sendLiveMessage({ type: 'join_room', code: joinCode })}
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
                          onClick={() => sendLiveMessage({ type: 'join_room', code: r.code })}
                        >
                          {t.challengeRoomBtn}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            </>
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
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn-arcade btn-gold btn-sm"
                    onClick={() => shareRoomInvite(activeRoom.code)}
                  >
                    {t.mShareWhatsappBtn}
                  </button>
                  <button
                    type="button"
                    className="btn-arcade btn-red btn-sm"
                    onClick={() => sendLiveMessage({ type: 'leave_room' })}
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
                  onClick={() => sendLiveMessage({ type: 'ready', ready: !mySlot?.ready })}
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
                skin={currentUser.activeSkin || 'default'}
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
                    skin={selectedRival.activeSkin || 'default'}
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

          <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
            <button
              type="button"
              className={`btn-arcade btn-sm ${!balancedMode ? 'btn-pink' : ''}`}
              onClick={() => {
                sfx.click();
                setBalancedMode(false);
              }}
            >
              {t.mBattleModeUnleashed}
            </button>
            <button
              type="button"
              className={`btn-arcade btn-sm ${balancedMode ? 'btn-gold' : ''}`}
              onClick={() => {
                sfx.click();
                setBalancedMode(true);
              }}
            >
              {t.mBattleModeSkill}
            </button>
          </div>
          <div style={{ textAlign: 'center' }}>
            <button
              type="button"
              className="btn-arcade btn-gold"
              disabled={!selectedRival}
              onClick={() => startOfflineMatch()}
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
