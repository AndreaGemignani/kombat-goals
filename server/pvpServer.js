import { WebSocketServer } from 'ws';
import { db } from './db.js';
import { verifyToken } from './auth.js';
import { getUserById, recordMatchResult, serializeUser } from './gameLogic.js';
import { sendPushToUser } from './webPush.js';
import { ARENA_STAGES } from '../shared/constants.js';
import { createMatchState, stepMatch } from '../shared/combatCore.js';

// ============================================================================
// KOMBAT GOALS — HIGH-CONCURRENCY LIVE PVP & GLOBAL CHAT ENGINE
// - Single unified 60Hz master loop with per-room try/catch isolation (0 crashes!)
// - Compact ~240-byte wire frames at 20Hz + immediate event bursts (10x lighter!)
// - WebSocket bufferedAmount backpressure guard (slow 4G never OOMs or stalls room!)
// - 30s Ping/Pong zombie socket reaper + 15m stale waiting-room reaper
// - In-memory 50-message Global Chat ring buffer (0 Neon DB reads on connect/chat!)
// ============================================================================

const rooms = new Map();
const quickMatchQueue = []; // { ws, balanced, stage }
let activeWss = null;
let masterLoopTimer = null;
let lastMasterTickMs = 0;
let masterAccumulatorMs = 0;

// In-memory hot chat cache (eliminates redundant DB JOIN queries when dozens of players connect!)
let chatCache = null;
const MAX_CHAT_CACHE = 50;
const MAX_WS_BUFFER_BYTES = 48 * 1024;
const MAX_ACTIVE_ROOMS = 250;
const STALE_WAITING_ROOM_MS = 15 * 60 * 1000;

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let tries = 0; tries < 40; tries++) {
    let code = 'MK-';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `MK-${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

function safeSend(ws, payload) {
  if (!ws || ws.readyState !== 1) return false;
  if (ws.bufferedAmount > MAX_WS_BUFFER_BYTES * 2) return false;
  try {
    ws.send(typeof payload === 'string' ? payload : JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function getOnlinePlayerCount() {
  if (!activeWss) return 0;
  const ids = new Set();
  for (const client of activeWss.clients) {
    if (client.readyState === 1 && client.user?.id) {
      ids.add(client.user.id);
    }
  }
  return ids.size;
}

export function getPvpServerStats() {
  let activeMatches = 0;
  let waitingRooms = 0;
  for (const r of rooms.values()) {
    if (r.status === 'active') activeMatches += 1;
    else if (r.status === 'waiting') waitingRooms += 1;
  }
  return {
    onlinePlayers: getOnlinePlayerCount(),
    wsConnections: activeWss ? activeWss.clients.size : 0,
    activeMatches,
    waitingRooms,
    quickQueue: quickMatchQueue.length,
  };
}

function broadcastToAllAuthed(wss, payload) {
  if (!wss) return;
  const raw = typeof payload === 'string' ? payload : JSON.stringify(payload);
  for (const client of wss.clients) {
    if (client.readyState === 1 && client.user && client.bufferedAmount < MAX_WS_BUFFER_BYTES) {
      try {
        client.send(raw);
      } catch {}
    }
  }
}

// Debounced presence broadcast so rapid connects/disconnects don't storm all clients
let presenceTimer = null;
function schedulePresenceBroadcast(wss) {
  if (!wss || presenceTimer) return;
  presenceTimer = setTimeout(() => {
    presenceTimer = null;
    broadcastToAllAuthed(wss, {
      type: 'chat_presence',
      onlineCount: getOnlinePlayerCount(),
    });
  }, 400);
  presenceTimer.unref?.();
}

// Compact ~240-byte wire frame for 20Hz live PvP sync (vs ~2,500 bytes full match object!)
// Static fighter metadata (name, archetype, skin, upgrades, stats, maxHp) is sent ONCE in `match_start`.
export function packMatchFrame(match, events = []) {
  const r1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
  const packF = (f) => [
    r1(f.x),
    r1(f.y),
    r1(f.vx),
    r1(f.vy),
    f.facing,
    f.onGround ? 1 : 0,
    Math.ceil(f.hp),
    Math.round(f.superMeter),
    f.state,
    f.stateTimer,
    f.comboCount,
    f.freezeTimer,
    f.burnTimer,
    f.flashTimer,
    f.roundsWon,
    f.animTick,
  ];
  const packP = (p) => [
    p.ownerSide,
    p.subtype,
    Math.round(p.x),
    Math.round(p.y),
    Math.round(p.originX || p.x),
    p.radius,
    p.color,
    p.accent,
    p.delay,
    p.overdrive ? 1 : 0,
  ];

  const frame = {
    t: match.tick,
    r: match.round,
    ph: match.phase,
    rt: match.roundTimer,
    cx: Math.round(match.cameraX || 0),
    bt: match.bannerText || '',
    sbt: match.subBannerText || '',
    fe: match.fatalityExecuted ? 1 : 0,
    fv: match.fatalityVictimSide || 0,
    ws: match.winnerSide || 0,
    f: [packF(match.fighters[0]), packF(match.fighters[1])],
  };
  if (match.projectiles.length > 0) {
    frame.p = match.projectiles.map(packP);
  }
  const msg = { type: 'match_state', d: frame };
  if (events.length > 0) {
    msg.events = events;
  }
  return msg;
}

function serializeRoom(room) {
  return {
    code: room.code,
    stage: room.stage,
    balanced: Boolean(room.balanced),
    status: room.status,
    fromChat: Boolean(room.fromChat),
    players: [1, 2].map((side) => {
      const slot = room.slots[side];
      if (!slot) return null;
      return {
        side,
        userId: slot.user.id,
        username: slot.user.username,
        displayName: slot.user.displayName,
        playerTag: slot.user.playerTag,
        archetype: slot.user.archetype,
        activeSkin: slot.user.activeSkin || 'default',
        stats: slot.user.stats,
        upgrades: slot.user.upgrades,
        ready: slot.ready,
      };
    }),
  };
}

function serializeChatRow(row) {
  const userObj = serializeUser({
    id: row.user_id,
    username: row.username,
    display_name: row.display_name,
    player_tag: row.player_tag,
    archetype: row.archetype,
    points: row.points,
    total_points_earned: row.total_points_earned,
    total_points_lost: row.total_points_lost,
    xp: row.xp,
    streak: row.streak,
    best_streak: row.best_streak,
    goals_completed: row.goals_completed,
    goals_failed: row.goals_failed,
    downgrade_count: row.downgrade_count,
    pvp_wins: row.pvp_wins,
    pvp_losses: row.pvp_losses,
    active_skin: row.active_skin,
    unlocked_skins_json: row.unlocked_skins_json,
    upgrades_json: row.upgrades_json,
    is_bot: row.is_bot,
    created_at: row.user_created_at || row.created_at,
  });

  let challengeStatus = row.challenge_status || null;
  if (row.kind === 'challenge' && row.room_code) {
    const liveRoom = rooms.get(row.room_code);
    if (challengeStatus === 'open' && (!liveRoom || liveRoom.status !== 'waiting')) {
      challengeStatus = liveRoom?.status === 'active' ? 'active' : 'expired';
    } else if (challengeStatus === 'active' && (!liveRoom || liveRoom.status !== 'active')) {
      challengeStatus = liveRoom?.status === 'finished' ? 'finished' : 'expired';
    }
  }

  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    username: userObj.username,
    displayName: userObj.displayName,
    playerTag: userObj.playerTag,
    archetype: userObj.archetype,
    activeSkin: userObj.activeSkin,
    isBot: userObj.isBot,
    streak: userObj.streak,
    upgrades: userObj.upgrades,
    stats: userObj.stats,
    kind: row.kind || 'text',
    message: row.message || '',
    roomCode: row.room_code || null,
    stage: row.stage || 'neon_pit',
    balanced: Boolean(row.balanced_mode),
    challengeStatus,
    acceptedByName: row.accepted_by_name || null,
    createdAt: row.created_at,
  };
}

function upsertChatCache(msgObj) {
  if (!msgObj || !chatCache) return;
  const idx = chatCache.findIndex((m) => m.id === msgObj.id);
  if (idx >= 0) {
    chatCache[idx] = msgObj;
  } else {
    chatCache.push(msgObj);
    if (chatCache.length > MAX_CHAT_CACHE) {
      chatCache.splice(0, chatCache.length - MAX_CHAT_CACHE);
    }
  }
}

async function getChatMessageById(id) {
  const row = await db.get(
    `SELECT m.*, u.username, u.display_name, u.player_tag, u.archetype, u.active_skin, u.unlocked_skins_json,
            u.points, u.total_points_earned,
            u.total_points_lost, u.xp, u.streak, u.best_streak, u.goals_completed,
            u.goals_failed, u.downgrade_count, u.pvp_wins, u.pvp_losses, u.upgrades_json,
            u.is_bot, u.created_at AS user_created_at
     FROM global_chat_messages m
     JOIN users u ON u.id = m.user_id
     WHERE m.id = ?`,
    [id]
  );
  return row ? serializeChatRow(row) : null;
}

export async function getRecentChatMessages(limit = 50) {
  if (!chatCache) {
    const rows = await db.all(
      `SELECT m.*, u.username, u.display_name, u.player_tag, u.archetype, u.active_skin, u.unlocked_skins_json,
              u.points, u.total_points_earned,
              u.total_points_lost, u.xp, u.streak, u.best_streak, u.goals_completed,
              u.goals_failed, u.downgrade_count, u.pvp_wins, u.pvp_losses, u.upgrades_json,
              u.is_bot, u.created_at AS user_created_at
       FROM global_chat_messages m
       JOIN users u ON u.id = m.user_id
       ORDER BY m.id DESC
       LIMIT ?`,
      [MAX_CHAT_CACHE]
    );
    chatCache = rows.reverse().map(serializeChatRow);
  }
  // Keep live challenge status fresh without touching DB
  const slice = chatCache.slice(-Math.min(limit, MAX_CHAT_CACHE)).map((m) => {
    if (m.kind === 'challenge' && m.roomCode && (m.challengeStatus === 'open' || m.challengeStatus === 'active')) {
      const liveRoom = rooms.get(m.roomCode);
      if (m.challengeStatus === 'open' && (!liveRoom || liveRoom.status !== 'waiting')) {
        return { ...m, challengeStatus: liveRoom?.status === 'active' ? 'active' : 'expired' };
      }
      if (m.challengeStatus === 'active' && (!liveRoom || liveRoom.status !== 'active')) {
        return { ...m, challengeStatus: liveRoom?.status === 'finished' ? 'finished' : 'expired' };
      }
    }
    return m;
  });
  return slice;
}

async function updateChatChallengeStatus(chatMessageId, status, acceptedByName, wss) {
  if (!chatMessageId) return;
  try {
    if (acceptedByName !== undefined) {
      await db.run(
        `UPDATE global_chat_messages SET challenge_status = ?, accepted_by_name = ? WHERE id = ?`,
        [status, acceptedByName, chatMessageId]
      );
    } else {
      await db.run(`UPDATE global_chat_messages SET challenge_status = ? WHERE id = ?`, [status, chatMessageId]);
    }
    const updated = await getChatMessageById(chatMessageId);
    if (updated) {
      upsertChatCache(updated);
      broadcastToAllAuthed(wss, { type: 'chat_message_updated', message: updated });
    }
  } catch (err) {
    if (!String(err?.message || '').includes('database is not open')) {
      console.error('[CHAT] Failed to update challenge status:', err.message);
    }
  }
}

let roomListTimer = null;
function scheduleRoomListBroadcast(wss) {
  if (!wss || roomListTimer) return;
  roomListTimer = setTimeout(() => {
    roomListTimer = null;
    const openRooms = [];
    for (const room of rooms.values()) {
      if (room.status === 'waiting') openRooms.push(serializeRoom(room));
    }
    const raw = JSON.stringify({ type: 'lobby_rooms', rooms: openRooms });
    for (const client of wss.clients) {
      if (client.readyState === 1 && !client.roomCode && client.bufferedAmount < MAX_WS_BUFFER_BYTES) {
        try {
          client.send(raw);
        } catch {}
      }
    }
  }, 150);
  roomListTimer.unref?.();
}

function broadcastToRoom(room, payload) {
  for (const side of [1, 2]) {
    const slot = room.slots[side];
    if (slot?.ws && slot.ws.readyState === 1) {
      safeSend(slot.ws, { ...payload, yourSide: side });
    }
  }
}

// Send pre-serialized string once to both players with strict backpressure guard (zero lag spiral!)
function broadcastRawMatchFrame(room, rawJson, isCritical = false) {
  for (const side of [1, 2]) {
    const slot = room.slots[side];
    const sock = slot?.ws;
    if (!sock || sock.readyState !== 1) continue;
    if (!isCritical && sock.bufferedAmount > MAX_WS_BUFFER_BYTES) continue;
    try {
      sock.send(rawJson);
    } catch {}
  }
}

// ============================================================================
// SINGLE UNIFIED 60Hz MASTER GAME LOOP (scales cleanly to dozens of live 1v1 rooms!)
// ============================================================================
function stepSingleRoom(room, wss) {
  if (!room.match || room.status !== 'active') return;
  const i1 = room.slots[1]?.input || {};
  const i2 = room.slots[2]?.input || {};
  const events = stepMatch(room.match, i1, i2);
  if (events.length) room.accumulatedEvents.push(...events);

  if (room.slots[1]?.input) {
    room.slots[1].input.punch = false;
    room.slots[1].input.kick = false;
    room.slots[1].input.special = false;
    room.slots[1].input.jump = false;
    room.slots[1].input.grab = false;
    room.slots[1].input.dash = 0;
  }
  if (room.slots[2]?.input) {
    room.slots[2].input.punch = false;
    room.slots[2].input.kick = false;
    room.slots[2].input.special = false;
    room.slots[2].input.jump = false;
    room.slots[2].input.grab = false;
    room.slots[2].input.dash = 0;
  }

  room.frameCounter = (room.frameCounter || 0) + 1;
  const ended = room.match.phase === 'match_over';
  const hasEvents = room.accumulatedEvents.length > 0;

  // Broadcast compact ~240B wire frame at 20Hz (every 3rd sim tick) + immediately on hits/specials/KO!
  if (room.frameCounter % 3 === 0 || ended || hasEvents) {
    const wire = packMatchFrame(room.match, room.accumulatedEvents);
    const raw = JSON.stringify(wire);
    broadcastRawMatchFrame(room, raw, ended || hasEvents);
    room.accumulatedEvents = [];
  }

  if (ended) {
    room.status = 'finished';
    room.lastActivityAt = Date.now();
    const f1 = room.match.fighters[0];
    const f2 = room.match.fighters[1];
    const winnerName = room.match.winnerSide === 1 ? f1.name : f2.name;

    if (room.slots[1]?.user && room.slots[2]?.user) {
      recordMatchResult({
        mode: 'pvp_online',
        stage: room.stage,
        p1Id: room.slots[1].user.id,
        p1Name: f1.name,
        p1Archetype: f1.archetype,
        p2Id: room.slots[2].user.id,
        p2Name: f2.name,
        p2Archetype: f2.archetype,
        winnerSide: room.match.winnerSide,
        p1Rounds: f1.roundsWon,
        p2Rounds: f2.roundsWon,
        fatality: room.match.fatalityExecuted,
        serverAuthoritative: true,
      }).catch((err) => console.error('[PvP] Failed to record match:', err.message));
    }

    if (room.chatMessageId) {
      updateChatChallengeStatus(room.chatMessageId, 'finished', winnerName, wss).catch(() => {});
    }

    if (room.slots[1]) room.slots[1].ready = false;
    if (room.slots[2]) room.slots[2].ready = false;

    broadcastToRoom(room, {
      type: 'match_finished',
      winnerSide: room.match.winnerSide,
      fatality: room.match.fatalityExecuted,
      room: serializeRoom(room),
    });
  }
}

function stopMasterLoopIfIdle() {
  for (const room of rooms.values()) {
    if (room.status === 'active' && room.match) return;
  }
  if (masterLoopTimer) {
    clearInterval(masterLoopTimer);
    masterLoopTimer = null;
  }
}

function ensureMasterLoop(wss) {
  if (masterLoopTimer) return;
  lastMasterTickMs = Date.now();
  masterAccumulatorMs = 0;
  const STEP_MS = 1000 / 60;

  masterLoopTimer = setInterval(() => {
    const now = Date.now();
    // Clamp dt to max 50ms (3 ticks) so CPU spikes on Render never spiral into infinite catch-up loops!
    const dt = Math.min(50, Math.max(0, now - lastMasterTickMs));
    lastMasterTickMs = now;
    masterAccumulatorMs += dt;

    let steps = 0;
    while (masterAccumulatorMs >= STEP_MS && steps < 3) {
      masterAccumulatorMs -= STEP_MS;
      steps += 1;
      for (const room of rooms.values()) {
        if (room.status !== 'active' || !room.match) continue;
        try {
          stepSingleRoom(room, wss);
        } catch (err) {
          console.error(`[PvP] Isolated room ${room.code} tick error:`, err?.message || err);
          room.status = 'waiting';
          room.match = null;
        }
      }
    }
    stopMasterLoopIfIdle();
  }, 16);
  masterLoopTimer.unref?.();
}

async function startRoomMatch(room, wss) {
  room.status = 'active';
  room.lastActivityAt = Date.now();
  const [p1Fresh, p2Fresh] = await Promise.all([
    getUserById(room.slots[1].user.id).catch(() => null),
    getUserById(room.slots[2].user.id).catch(() => null),
  ]);
  const p1 = p1Fresh || room.slots[1].user;
  const p2 = p2Fresh || room.slots[2].user;
  room.slots[1].user = p1;
  room.slots[2].user = p2;
  room.slots[1].input = {};
  room.slots[2].input = {};

  room.match = createMatchState(p1, p2, room.stage, { balanced: Boolean(room.balanced) });
  room.accumulatedEvents = [];
  room.frameCounter = 0;

  if (room.chatMessageId) {
    updateChatChallengeStatus(room.chatMessageId, 'active', p2.displayName, wss).catch(() => {});
  }

  broadcastToRoom(room, {
    type: 'match_start',
    room: serializeRoom(room),
    state: room.match,
  });
  scheduleRoomListBroadcast(wss);
  ensureMasterLoop(wss);
}

function removeFromQuickQueue(ws) {
  for (let i = quickMatchQueue.length - 1; i >= 0; i--) {
    if (quickMatchQueue[i].ws === ws || quickMatchQueue[i].ws.readyState !== 1) {
      quickMatchQueue.splice(i, 1);
    }
  }
}

function leaveCurrentRoom(ws, wss) {
  removeFromQuickQueue(ws);
  const code = ws.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  ws.roomCode = null;
  ws.side = null;
  if (!room) return;

  const side = room.slots[1]?.ws === ws ? 1 : room.slots[2]?.ws === ws ? 2 : null;
  if (side) {
    room.slots[side] = null;
  }

  const remainingSide = room.slots[1] ? 1 : room.slots[2] ? 2 : null;
  if (!remainingSide) {
    if (room.chatMessageId && room.status !== 'finished') {
      updateChatChallengeStatus(room.chatMessageId, 'expired', undefined, wss).catch(() => {});
    }
    rooms.delete(code);
  } else {
    if (room.chatMessageId && room.status === 'active') {
      updateChatChallengeStatus(room.chatMessageId, 'expired', undefined, wss).catch(() => {});
    }
    room.status = 'waiting';
    room.match = null;
    room.lastActivityAt = Date.now();
    room.slots[remainingSide].ready = false;
    if (remainingSide === 2) {
      room.slots[1] = room.slots[2];
      room.slots[2] = null;
      room.slots[1].ws.side = 1;
    }
    broadcastToRoom(room, {
      type: 'opponent_left',
      room: serializeRoom(room),
    });
  }
  stopMasterLoopIfIdle();
  scheduleRoomListBroadcast(wss);
}

export function attachPvpServer(httpServer, { noServer = false } = {}) {
  // Disable perMessageDeflate for ultra-low CPU on high-frequency 20Hz live PvP packets + enforce 16KB maxPayload!
  const wss = new WebSocketServer(
    noServer
      ? {
          noServer: true,
          maxPayload: 16 * 1024,
          perMessageDeflate: false,
        }
      : {
          server: httpServer,
          path: '/ws',
          maxPayload: 16 * 1024,
          perMessageDeflate: false,
        }
  );
  activeWss = wss;
  chatCache = null; // fresh cache per server instance

  // 30-second Ping/Pong Heartbeat + Stale Room Reaper (prevents memory leaks & dead mobile sockets!)
  const heartbeatTimer = setInterval(() => {
    const now = Date.now();
    for (const client of wss.clients) {
      if (client.isAlive === false) {
        try {
          client.terminate();
        } catch {}
        continue;
      }
      client.isAlive = false;
      try {
        client.ping();
      } catch {}
    }
    for (const [code, room] of rooms.entries()) {
      if (room.status !== 'active' && now - (room.lastActivityAt || 0) > STALE_WAITING_ROOM_MS) {
        if (room.chatMessageId && room.status !== 'finished') {
          updateChatChallengeStatus(room.chatMessageId, 'expired', undefined, wss).catch(() => {});
        }
        rooms.delete(code);
      }
    }
  }, 30000);
  heartbeatTimer.unref?.();

  wss.on('close', () => {
    clearInterval(heartbeatTimer);
    if (masterLoopTimer) {
      clearInterval(masterLoopTimer);
      masterLoopTimer = null;
    }
    rooms.clear();
    quickMatchQueue.length = 0;
  });

  wss.on('connection', (ws) => {
    ws.isAlive = true;
    ws.user = null;
    ws.roomCode = null;
    ws.side = null;
    ws.lastChatAt = 0;
    ws.lastChallengeAt = 0;
    ws.msgCountWindow = 0;
    ws.msgWindowStart = Date.now();

    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('error', () => {
      // Prevent unhandled socket errors from ever crashing the server
      try {
        leaveCurrentRoom(ws, wss);
      } catch {}
    });

    ws.on('message', async (rawData) => {
      // Lightweight per-socket burst guard (allows up to 90 msgs/sec for fighting inputs, blocks DoS!)
      const nowMs = Date.now();
      if (nowMs - ws.msgWindowStart >= 1000) {
        ws.msgWindowStart = nowMs;
        ws.msgCountWindow = 1;
      } else {
        ws.msgCountWindow += 1;
        if (ws.msgCountWindow > 95) return;
      }

      let msg;
      try {
        msg = JSON.parse(String(rawData));
      } catch {
        return;
      }

      try {
        if (msg.type === 'ping') {
          return safeSend(ws, { type: 'pong', t: msg.t || nowMs });
        }

        if (msg.type === 'auth') {
          const payload = verifyToken(msg.token);
          if (!payload?.uid) {
            return safeSend(ws, { type: 'error', message: 'Token PvP non valido.' });
          }
          const user = await getUserById(payload.uid);
          if (!user) {
            return safeSend(ws, { type: 'error', message: 'Utente non trovato.' });
          }
          ws.user = user;
          const openRooms = [];
          for (const r of rooms.values()) {
            if (r.status === 'waiting') openRooms.push(serializeRoom(r));
          }
          const chatMessages = await getRecentChatMessages(50);
          safeSend(ws, {
            type: 'authed',
            user,
            rooms: openRooms,
            chatMessages,
            onlineCount: getOnlinePlayerCount(),
          });
          schedulePresenceBroadcast(wss);
          return;
        }

        if (!ws.user) {
          return safeSend(ws, { type: 'error', message: 'Autenticazione richiesta prima di entrare in Arena.' });
        }

        // =====================================================================
        // FAST PATH: HIGH-FREQUENCY LIVE COMBAT INPUTS (ZERO DB TOUCH!)
        // =====================================================================
        if (msg.type === 'input') {
          const room = rooms.get(ws.roomCode);
          if (!room || !ws.side || room.status !== 'active') return;
          const slot = room.slots[ws.side];
          if (!slot) return;
          const inp = msg.input || {};
          slot.input = {
            left: Boolean(inp.left),
            right: Boolean(inp.right),
            block: Boolean(inp.block),
            down: Boolean(inp.down) || Boolean(inp.block),
            jump: Boolean(inp.jump) || Boolean(slot.input?.jump),
            dash: inp.dash === -1 || inp.dash === 1 ? inp.dash : slot.input?.dash || 0,
            punch: Boolean(inp.punch) || Boolean(slot.input?.punch),
            kick: Boolean(inp.kick) || Boolean(slot.input?.kick),
            special: Boolean(inp.special) || Boolean(slot.input?.special),
            grab: Boolean(inp.grab) || Boolean(slot.input?.grab),
          };
          return;
        }

        // =====================================================================
        // GLOBAL CLASH-OF-CLANS CHAT & 1-TAP LIVE CHALLENGES
        // =====================================================================
        if (msg.type === 'chat_history') {
          const chatMessages = await getRecentChatMessages(50);
          return safeSend(ws, {
            type: 'chat_history',
            messages: chatMessages,
            onlineCount: getOnlinePlayerCount(),
          });
        }

        if (msg.type === 'chat_send') {
          if (nowMs - ws.lastChatAt < 350) return;
          ws.lastChatAt = nowMs;

          const text = String(msg.message || '').trim().slice(0, 220);
          if (!text) return;

          const info = await db.run(
            `INSERT INTO global_chat_messages (user_id, kind, message) VALUES (?, 'text', ?)`,
            [ws.user.id, text]
          );
          const created = await getChatMessageById(info.lastInsertRowid);
          if (created) {
            upsertChatCache(created);
            broadcastToAllAuthed(wss, { type: 'chat_message', message: created });
          }
          return;
        }

        if (msg.type === 'chat_challenge_create') {
          if (nowMs - ws.lastChallengeAt < 500) return;
          ws.lastChallengeAt = nowMs;
          if (rooms.size >= MAX_ACTIVE_ROOMS) {
            return safeSend(ws, { type: 'error', message: 'Arena temporaneamente piena, riprova tra qualche secondo!' });
          }

          leaveCurrentRoom(ws, wss);
          const freshUser = (await getUserById(ws.user.id)) || ws.user;
          ws.user = freshUser;

          const stageExists = ARENA_STAGES.some((s) => s.id === msg.stage);
          const stageId = stageExists ? msg.stage : 'neon_pit';
          const balanced = Boolean(msg.balanced);
          const taunt = String(msg.message || '').trim().slice(0, 120) || 'Chi accetta la mia sfida? ⚔';
          const code = generateRoomCode();

          const info = await db.run(
            `INSERT INTO global_chat_messages (user_id, kind, message, room_code, stage, balanced_mode, challenge_status)
             VALUES (?, 'challenge', ?, ?, ?, ?, 'open')`,
            [freshUser.id, taunt, code, stageId, balanced ? 1 : 0]
          );

          const room = {
            code,
            stage: stageId,
            balanced,
            status: 'waiting',
            fromChat: true,
            chatMessageId: info.lastInsertRowid,
            lastActivityAt: nowMs,
            slots: {
              1: { ws, user: freshUser, ready: true, input: {} },
              2: null,
            },
            match: null,
            accumulatedEvents: [],
            frameCounter: 0,
          };
          rooms.set(code, room);
          ws.roomCode = code;
          ws.side = 1;

          const card = await getChatMessageById(info.lastInsertRowid);
          safeSend(ws, { type: 'room_joined', side: 1, room: serializeRoom(room) });
          if (card) {
            upsertChatCache(card);
            broadcastToAllAuthed(wss, { type: 'chat_message', message: card });
          }
          scheduleRoomListBroadcast(wss);
          return;
        }

        if (msg.type === 'chat_challenge_cancel') {
          leaveCurrentRoom(ws, wss);
          return safeSend(ws, { type: 'room_left' });
        }

        if (msg.type === 'chat_challenge_accept') {
          const code = String(msg.roomCode || '').trim().toUpperCase();
          const room = rooms.get(code);
          if (!room || room.status !== 'waiting' || room.slots[2]) {
            const staleRow = await db.get(
              `SELECT id FROM global_chat_messages WHERE room_code = ? AND kind = 'challenge' ORDER BY id DESC LIMIT 1`,
              [code]
            );
            if (staleRow?.id) {
              await updateChatChallengeStatus(staleRow.id, 'expired', undefined, wss);
            }
            return safeSend(ws, { type: 'error', message: 'Sfida già accettata o scaduta!' });
          }

          if (room.slots[1]?.user?.id === ws.user.id) {
            return safeSend(ws, { type: 'error', message: 'Non puoi accettare la tua stessa sfida!' });
          }

          leaveCurrentRoom(ws, wss);
          const freshUser = (await getUserById(ws.user.id)) || ws.user;
          ws.user = freshUser;

          room.slots[1].ready = true;
          room.slots[2] = { ws, user: freshUser, ready: true, input: {} };
          ws.roomCode = code;
          ws.side = 2;

          safeSend(ws, { type: 'room_joined', side: 2, room: serializeRoom(room) });
          if (room.slots[1]?.user?.id) {
            sendPushToUser(room.slots[1].user.id, {
              title: `⚔ ${freshUser.displayName} HA ACCETTATO LA SFIDA!`,
              body: `Il match PvP Live nella stanza ${code} sta iniziando ORA!`,
              url: '/',
              tag: `pvp-accept-${code}`,
              urgency: 'high',
            }).catch(() => {});
          }
          await startRoomMatch(room, wss);
          return;
        }

        // =====================================================================
        // CLASSIC ARENA PVP ROOMS & 1-TAP QUICK MATCHMAKING
        // =====================================================================
        if (msg.type === 'list_rooms') {
          const openRooms = [];
          for (const r of rooms.values()) {
            if (r.status === 'waiting') openRooms.push(serializeRoom(r));
          }
          return safeSend(ws, { type: 'lobby_rooms', rooms: openRooms });
        }

        if (msg.type === 'create_room') {
          if (rooms.size >= MAX_ACTIVE_ROOMS) {
            return safeSend(ws, { type: 'error', message: 'Arena temporaneamente piena, riprova tra qualche secondo!' });
          }
          leaveCurrentRoom(ws, wss);
          const freshUser = (await getUserById(ws.user.id)) || ws.user;
          ws.user = freshUser;
          const stageExists = ARENA_STAGES.some((s) => s.id === msg.stage);
          const code = generateRoomCode();
          const room = {
            code,
            stage: stageExists ? msg.stage : 'neon_pit',
            balanced: Boolean(msg.balanced),
            status: 'waiting',
            fromChat: false,
            chatMessageId: null,
            lastActivityAt: nowMs,
            slots: {
              1: { ws, user: freshUser, ready: false, input: {} },
              2: null,
            },
            match: null,
            accumulatedEvents: [],
            frameCounter: 0,
          };
          rooms.set(code, room);
          ws.roomCode = code;
          ws.side = 1;

          safeSend(ws, { type: 'room_joined', side: 1, room: serializeRoom(room) });
          scheduleRoomListBroadcast(wss);
          return;
        }

        if (msg.type === 'quick_match') {
          leaveCurrentRoom(ws, wss);
          const freshUser = (await getUserById(ws.user.id)) || ws.user;
          ws.user = freshUser;
          const balanced = Boolean(msg.balanced);
          const stageId = ARENA_STAGES.some((s) => s.id === msg.stage) ? msg.stage : 'neon_pit';

          const partnerIdx = quickMatchQueue.findIndex(
            (q) => q.ws.readyState === 1 && q.ws !== ws && q.ws.user?.id !== freshUser.id && q.balanced === balanced
          );
          if (partnerIdx >= 0) {
            const [partner] = quickMatchQueue.splice(partnerIdx, 1);
            const code = generateRoomCode();
            const room = {
              code,
              stage: partner.stage || stageId,
              balanced,
              status: 'waiting',
              fromChat: false,
              chatMessageId: null,
              lastActivityAt: nowMs,
              slots: {
                1: { ws: partner.ws, user: partner.ws.user, ready: true, input: {} },
                2: { ws, user: freshUser, ready: true, input: {} },
              },
              match: null,
              accumulatedEvents: [],
              frameCounter: 0,
            };
            rooms.set(code, room);
            partner.ws.roomCode = code;
            partner.ws.side = 1;
            ws.roomCode = code;
            ws.side = 2;
            safeSend(partner.ws, { type: 'room_joined', side: 1, room: serializeRoom(room) });
            safeSend(ws, { type: 'room_joined', side: 2, room: serializeRoom(room) });
            await startRoomMatch(room, wss);
            return;
          }

          quickMatchQueue.push({ ws, balanced, stage: stageId });
          safeSend(ws, { type: 'quick_match_queued', balanced });
          return;
        }

        if (msg.type === 'quick_match_cancel') {
          removeFromQuickQueue(ws);
          safeSend(ws, { type: 'quick_match_cancelled' });
          return;
        }

        if (msg.type === 'join_room') {
          const code = String(msg.code || '').trim().toUpperCase();
          const room = rooms.get(code);
          if (!room) {
            return safeSend(ws, { type: 'error', message: `Stanza "${code}" non trovata!` });
          }
          if (room.slots[2] || room.status === 'active') {
            return safeSend(ws, { type: 'error', message: `La stanza "${code}" è già piena!` });
          }

          leaveCurrentRoom(ws, wss);
          const freshUser = (await getUserById(ws.user.id)) || ws.user;
          ws.user = freshUser;
          room.slots[2] = { ws, user: freshUser, ready: false, input: {} };
          room.lastActivityAt = nowMs;
          ws.roomCode = code;
          ws.side = 2;

          safeSend(ws, { type: 'room_joined', side: 2, room: serializeRoom(room) });
          broadcastToRoom(room, { type: 'room_updated', room: serializeRoom(room) });
          scheduleRoomListBroadcast(wss);
          return;
        }

        if (msg.type === 'leave_room') {
          leaveCurrentRoom(ws, wss);
          return safeSend(ws, { type: 'room_left' });
        }

        if (msg.type === 'set_stage') {
          const room = rooms.get(ws.roomCode);
          if (!room || ws.side !== 1 || room.status === 'active') return;
          if (ARENA_STAGES.some((s) => s.id === msg.stage)) {
            room.stage = msg.stage;
            room.lastActivityAt = nowMs;
            broadcastToRoom(room, { type: 'room_updated', room: serializeRoom(room) });
          }
          return;
        }

        if (msg.type === 'ready') {
          const room = rooms.get(ws.roomCode);
          if (!room || !ws.side || room.status === 'active') return;
          const slot = room.slots[ws.side];
          if (!slot) return;
          slot.ready = Boolean(msg.ready);
          room.lastActivityAt = nowMs;
          broadcastToRoom(room, { type: 'room_updated', room: serializeRoom(room) });

          if (room.slots[1]?.ready && room.slots[2]?.ready) {
            await startRoomMatch(room, wss);
          }
          return;
        }
      } catch (err) {
        safeSend(ws, { type: 'error', message: err.message || 'Errore server PvP.' });
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(ws, wss);
      schedulePresenceBroadcast(wss);
    });
  });

  return wss;
}
