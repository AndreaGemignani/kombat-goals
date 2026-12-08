import { useEffect, useRef, useState } from 'react';
import { getStoredToken } from './api.js';

// ============================================================================
// KOMBAT GOALS — HIGH-PERFORMANCE LIVE WEBSOCKET MANAGER
// - Selective `useLiveSocket(selector)` eliminates full-app re-renders during PvP!
// - Unpacks ultra-compact ~240B 20Hz wire frames into full renderable state
// - Exponential backoff reconnect + 25s mobile NAT keep-alive ping
// ============================================================================

let ws = null;
let currentToken = null;
let reconnectTimer = null;
let keepAliveTimer = null;
let reconnectAttempt = 0;
let matchSeq = 0;

let state = {
  connected: false,
  authed: false,
  onlineCount: 0,
  chatMessages: [],
  lobbyRooms: [],
  activeRoom: null,
  mySide: null,
  liveMatch: null, // { room, state, side, seq }
  lastError: '',
};

const stateListeners = new Set();
const messageListeners = new Set();

function shallowEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (let i = 0; i < ka.length; i++) {
    const k = ka[i];
    if (!Object.is(a[k], b[k])) return false;
  }
  return true;
}

function emitState() {
  stateListeners.forEach((fn) => {
    try {
      fn(state);
    } catch {}
  });
}

function emitRawMessage(msg) {
  messageListeners.forEach((fn) => {
    try {
      fn(msg);
    } catch {}
  });
}

function upsertChatMessage(list, incoming) {
  if (!incoming || incoming.id == null) return list;
  const idx = list.findIndex((m) => m.id === incoming.id);
  if (idx >= 0) {
    const next = list.slice();
    next[idx] = incoming;
    return next;
  }
  const next = [...list, incoming];
  return next.length > 60 ? next.slice(next.length - 60) : next;
}

// Reconstruct full match state object from compact ~240B server wire frame `msg.d`
export function unpackCompactMatchState(baseState, d) {
  if (!baseState || !d) return baseState;
  const mergeFighter = (baseF, arr) => ({
    ...baseF,
    x: arr[0],
    y: arr[1],
    vx: arr[2],
    vy: arr[3],
    facing: arr[4],
    onGround: arr[5] === 1,
    hp: arr[6],
    superMeter: arr[7],
    state: arr[8],
    stateTimer: arr[9],
    comboCount: arr[10],
    freezeTimer: arr[11],
    burnTimer: arr[12],
    flashTimer: arr[13],
    roundsWon: arr[14],
    animTick: arr[15],
  });

  const projectiles = Array.isArray(d.p)
    ? d.p.map((p, idx) => ({
        id: `${d.t}_${idx}`,
        ownerSide: p[0],
        subtype: p[1],
        x: p[2],
        y: p[3],
        originX: p[4],
        radius: p[5],
        color: p[6],
        accent: p[7],
        delay: p[8],
        overdrive: p[9] === 1,
      }))
    : [];

  return {
    ...baseState,
    tick: d.t,
    round: d.r,
    phase: d.ph,
    roundTimer: d.rt,
    cameraX: d.cx,
    bannerText: d.bt,
    subBannerText: d.sbt,
    fatalityExecuted: d.fe === 1,
    fatalityVictimSide: d.fv || null,
    winnerSide: d.ws || null,
    fighters: [
      mergeFighter(baseState.fighters[0], d.f[0]),
      mergeFighter(baseState.fighters[1], d.f[1]),
    ],
    projectiles,
  };
}

function handleIncoming(msg) {
  if (msg.type === 'pong') return;

  if (msg.type === 'authed') {
    reconnectAttempt = 0;
    state = {
      ...state,
      connected: true,
      authed: true,
      lobbyRooms: msg.rooms || [],
      chatMessages: Array.isArray(msg.chatMessages) ? msg.chatMessages : state.chatMessages,
      onlineCount: Number(msg.onlineCount || 1),
      lastError: '',
    };
    emitState();
  } else if (msg.type === 'chat_presence') {
    const nextCount = Number(msg.onlineCount || 0);
    if (nextCount !== state.onlineCount) {
      state = { ...state, onlineCount: nextCount };
      emitState();
    }
  } else if (msg.type === 'chat_history') {
    state = {
      ...state,
      chatMessages: Array.isArray(msg.messages) ? msg.messages : [],
      onlineCount: Number(msg.onlineCount ?? state.onlineCount),
    };
    emitState();
  } else if (msg.type === 'chat_message' || msg.type === 'chat_message_updated') {
    state = {
      ...state,
      chatMessages: upsertChatMessage(state.chatMessages, msg.message),
    };
    emitState();
  } else if (msg.type === 'lobby_rooms') {
    state = { ...state, lobbyRooms: msg.rooms || [] };
    emitState();
  } else if (msg.type === 'room_joined') {
    state = {
      ...state,
      activeRoom: msg.room,
      mySide: msg.side,
      lastError: '',
    };
    emitState();
  } else if (msg.type === 'room_updated') {
    state = { ...state, activeRoom: msg.room };
    emitState();
  } else if (msg.type === 'room_left') {
    state = {
      ...state,
      activeRoom: null,
      mySide: null,
      liveMatch: null,
    };
    emitState();
  } else if (msg.type === 'opponent_left') {
    state = {
      ...state,
      activeRoom: msg.room,
      mySide: 1,
      liveMatch: null,
    };
    emitState();
  } else if (msg.type === 'match_start') {
    matchSeq += 1;
    const side = msg.yourSide || state.mySide || 1;
    state = {
      ...state,
      activeRoom: msg.room,
      mySide: side,
      liveMatch: {
        room: msg.room,
        state: msg.state,
        side,
        seq: matchSeq,
      },
      lastError: '',
    };
    emitState();
  } else if (msg.type === 'match_state') {
    // High-frequency 20Hz combat frame: unpack in-place (ZERO React re-render overhead!)
    if (state.liveMatch) {
      const nextState = msg.d
        ? unpackCompactMatchState(state.liveMatch.state, msg.d)
        : msg.state;
      state.liveMatch.state = nextState;
      msg.state = nextState;
    }
  } else if (msg.type === 'match_finished') {
    state = {
      ...state,
      activeRoom: msg.room,
    };
    emitState();
  } else if (msg.type === 'error') {
    state = { ...state, lastError: msg.message || '' };
    emitState();
  }

  emitRawMessage(msg);
}

function stopKeepAlive() {
  if (keepAliveTimer) {
    clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }
}

function openConnection() {
  if (typeof window === 'undefined' || !currentToken) return;
  if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;

  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(`${proto}//${window.location.host}/ws`);
  ws = socket;

  socket.onopen = () => {
    state = { ...state, connected: true, lastError: '' };
    emitState();
    socket.send(JSON.stringify({ type: 'auth', token: currentToken }));
    stopKeepAlive();
    keepAliveTimer = setInterval(() => {
      if (ws === socket && socket.readyState === 1) {
        try {
          socket.send('{"type":"ping"}');
        } catch {}
      }
    }, 25000);
  };

  socket.onmessage = (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }
    handleIncoming(msg);
  };

  socket.onclose = () => {
    if (ws === socket) {
      ws = null;
      stopKeepAlive();
    }
    state = { ...state, connected: false, authed: false };
    emitState();
    if (currentToken) {
      clearTimeout(reconnectTimer);
      // Exponential backoff + random jitter prevents thundering-herd reconnect storms!
      const delay = Math.min(10000, 1400 * Math.pow(1.7, reconnectAttempt)) + Math.round(Math.random() * 600);
      reconnectAttempt = Math.min(reconnectAttempt + 1, 6);
      reconnectTimer = setTimeout(() => {
        if (currentToken) openConnection();
      }, delay);
    }
  };
}

export function connectLiveSocket(token = getStoredToken()) {
  if (!token) return;
  if (currentToken === token && ws && (ws.readyState === 0 || ws.readyState === 1)) return;
  currentToken = token;
  reconnectAttempt = 0;
  clearTimeout(reconnectTimer);
  openConnection();
}

export function disconnectLiveSocket() {
  currentToken = null;
  reconnectAttempt = 0;
  clearTimeout(reconnectTimer);
  stopKeepAlive();
  if (ws) {
    try {
      ws.close();
    } catch {}
    ws = null;
  }
  state = {
    connected: false,
    authed: false,
    onlineCount: 0,
    chatMessages: [],
    lobbyRooms: [],
    activeRoom: null,
    mySide: null,
    liveMatch: null,
    lastError: '',
  };
  emitState();
}

export function sendLiveMessage(payload) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
    return true;
  }
  return false;
}

export function seedChatMessagesFromRest(messages, onlineCount) {
  if (state.chatMessages.length > 0) return;
  state = {
    ...state,
    chatMessages: Array.isArray(messages) ? messages : [],
    onlineCount: Math.max(state.onlineCount, Number(onlineCount || 0)),
  };
  emitState();
}

export function clearLiveMatchState() {
  if (!state.liveMatch) return;
  state = { ...state, liveMatch: null };
  emitState();
}

export function getLiveSnapshot() {
  return state;
}

export function subscribeLiveMessages(fn) {
  messageListeners.add(fn);
  return () => messageListeners.delete(fn);
}

// Selector-enabled hook: prevents unrelated WebSocket events (e.g. chat messages)
// from re-rendering <App /> or <ArenaPvP /> during active 1v1 live combat!
export function useLiveSocket(selector = null) {
  const selectorRef = useRef(selector);
  selectorRef.current = selector;

  const [slice, setSlice] = useState(() => (selector ? selector(state) : { ...state }));
  const sliceRef = useRef(slice);
  sliceRef.current = slice;

  useEffect(() => {
    const listener = (nextFull) => {
      const nextSlice = selectorRef.current ? selectorRef.current(nextFull) : { ...nextFull };
      if (!shallowEqual(sliceRef.current, nextSlice)) {
        sliceRef.current = nextSlice;
        setSlice(nextSlice);
      }
    };
    listener(state);
    stateListeners.add(listener);
    return () => stateListeners.delete(listener);
  }, []);

  return slice;
}
