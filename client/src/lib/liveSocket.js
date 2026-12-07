import { useEffect, useState } from 'react';
import { getStoredToken } from './api.js';

// ============================================================================
// KOMBAT GOALS — PERSISTENT LIVE WEBSOCKET MANAGER (Global Chat + Live PvP)
// One authenticated `/ws` connection for the whole session so players can chat,
// send Clash-of-Clans challenges, and transition INSTANTLY into live 2D Arena
// combat without ever dropping rooms across tab switches!
// ============================================================================

let ws = null;
let currentToken = null;
let reconnectTimer = null;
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

function emitState() {
  const snap = { ...state };
  stateListeners.forEach((fn) => {
    try {
      fn(snap);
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
  return next.length > 80 ? next.slice(next.length - 80) : next;
}

function handleIncoming(msg) {
  if (msg.type === 'authed') {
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
    state = { ...state, onlineCount: Number(msg.onlineCount || 0) };
    emitState();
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
    // High-frequency 30Hz combat frame: mutate liveMatch.state in-place (zero React re-render overhead!)
    if (state.liveMatch) {
      state.liveMatch.state = msg.state;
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
    }
    state = { ...state, connected: false, authed: false };
    emitState();
    if (currentToken) {
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        if (currentToken) openConnection();
      }, 2200);
    }
  };
}

export function connectLiveSocket(token = getStoredToken()) {
  if (!token) return;
  if (currentToken === token && ws && (ws.readyState === 0 || ws.readyState === 1)) return;
  currentToken = token;
  clearTimeout(reconnectTimer);
  openConnection();
}

export function disconnectLiveSocket() {
  currentToken = null;
  clearTimeout(reconnectTimer);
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

export function useLiveSocket() {
  const [snap, setSnap] = useState(() => ({ ...state }));
  useEffect(() => {
    setSnap({ ...state });
    stateListeners.add(setSnap);
    return () => stateListeners.delete(setSnap);
  }, []);
  return snap;
}
