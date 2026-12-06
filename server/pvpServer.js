import { WebSocketServer } from 'ws';
import { verifyToken } from './auth.js';
import { getUserById, recordMatchResult } from './gameLogic.js';
import { ARENA_STAGES } from '../shared/constants.js';
import { createMatchState, stepMatch } from '../shared/combatCore.js';

const rooms = new Map();

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'MK-';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function safeSend(ws, payload) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

function serializeRoom(room) {
  return {
    code: room.code,
    stage: room.stage,
    status: room.status, // waiting | active | finished
    players: [1, 2].map((side) => {
      const slot = room.slots[side];
      if (!slot) return null;
      return {
        side,
        userId: slot.user.id,
        username: slot.user.username,
        displayName: slot.user.displayName,
        archetype: slot.user.archetype,
        stats: slot.user.stats,
        upgrades: slot.user.upgrades,
        ready: slot.ready,
      };
    }),
  };
}

function broadcastRoomList(wss) {
  const openRooms = [];
  for (const room of rooms.values()) {
    if (room.status === 'waiting') {
      openRooms.push(serializeRoom(room));
    }
  }
  const msg = JSON.stringify({ type: 'lobby_rooms', rooms: openRooms });
  for (const client of wss.clients) {
    if (client.readyState === 1 && !client.roomCode) {
      client.send(msg);
    }
  }
}

function broadcastToRoom(room, payload) {
  const raw = JSON.stringify(payload);
  for (const side of [1, 2]) {
    const slot = room.slots[side];
    if (slot?.ws && slot.ws.readyState === 1) {
      slot.ws.send(raw);
    }
  }
}

function stopRoomLoop(room) {
  if (room.interval) {
    clearInterval(room.interval);
    room.interval = null;
  }
}

function startRoomMatch(room, wss) {
  stopRoomLoop(room);
  room.status = 'active';
  // Refresh latest stats from DB right before match starts!
  const p1 = getUserById(room.slots[1].user.id) || room.slots[1].user;
  const p2 = getUserById(room.slots[2].user.id) || room.slots[2].user;
  room.slots[1].user = p1;
  room.slots[2].user = p2;
  room.slots[1].input = {};
  room.slots[2].input = {};

  room.match = createMatchState(p1, p2, room.stage);
  broadcastToRoom(room, {
    type: 'match_start',
    room: serializeRoom(room),
    state: room.match,
  });
  broadcastRoomList(wss);

  // Authoritative 60Hz combat simulation, broadcast state at 30Hz (every 2 ticks) with accumulated events
  let accumulatedEvents = [];
  let frameCounter = 0;

  room.interval = setInterval(() => {
    if (!room.match || room.status !== 'active') {
      stopRoomLoop(room);
      return;
    }

    const i1 = room.slots[1]?.input || {};
    const i2 = room.slots[2]?.input || {};
    const events = stepMatch(room.match, i1, i2);
    if (events.length) accumulatedEvents.push(...events);

    // Clear one-shot edge triggers so punch/kick/special don't infinitely spam if missed
    if (room.slots[1]?.input) {
      room.slots[1].input.punch = false;
      room.slots[1].input.kick = false;
      room.slots[1].input.special = false;
      room.slots[1].input.jump = false;
    }
    if (room.slots[2]?.input) {
      room.slots[2].input.punch = false;
      room.slots[2].input.kick = false;
      room.slots[2].input.special = false;
      room.slots[2].input.jump = false;
    }

    frameCounter += 1;
    const ended = room.match.phase === 'match_over';

    if (frameCounter % 2 === 0 || ended || accumulatedEvents.length > 0) {
      broadcastToRoom(room, {
        type: 'match_state',
        state: room.match,
        events: accumulatedEvents,
      });
      accumulatedEvents = [];
    }

    if (ended) {
      stopRoomLoop(room);
      room.status = 'finished';
      const f1 = room.match.fighters[0];
      const f2 = room.match.fighters[1];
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
      });

      // Reset ready flags for optional instant rematch
      if (room.slots[1]) room.slots[1].ready = false;
      if (room.slots[2]) room.slots[2].ready = false;

      broadcastToRoom(room, {
        type: 'match_finished',
        winnerSide: room.match.winnerSide,
        fatality: room.match.fatalityExecuted,
        room: serializeRoom(room),
      });
    }
  }, Math.round(1000 / 60));
}

function leaveCurrentRoom(ws, wss) {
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

  stopRoomLoop(room);
  const remainingSide = room.slots[1] ? 1 : room.slots[2] ? 2 : null;
  if (!remainingSide) {
    rooms.delete(code);
  } else {
    room.status = 'waiting';
    room.match = null;
    room.slots[remainingSide].ready = false;
    // Promote remaining player to slot 1 if slot 1 left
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
  broadcastRoomList(wss);
}

export function attachPvpServer(httpServer) {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws) => {
    ws.user = null;
    ws.roomCode = null;
    ws.side = null;

    ws.on('message', (rawData) => {
      let msg;
      try {
        msg = JSON.parse(String(rawData));
      } catch {
        return;
      }

      if (msg.type === 'auth') {
        const payload = verifyToken(msg.token);
        if (!payload?.uid) {
          return safeSend(ws, { type: 'error', message: 'Token PvP non valido.' });
        }
        const user = getUserById(payload.uid);
        if (!user) {
          return safeSend(ws, { type: 'error', message: 'Utente non trovato.' });
        }
        ws.user = user;
        const openRooms = [];
        for (const r of rooms.values()) {
          if (r.status === 'waiting') openRooms.push(serializeRoom(r));
        }
        return safeSend(ws, { type: 'authed', user, rooms: openRooms });
      }

      if (!ws.user) {
        return safeSend(ws, { type: 'error', message: 'Autenticazione richiesta prima di entrare in Arena.' });
      }

      if (msg.type === 'list_rooms') {
        const openRooms = [];
        for (const r of rooms.values()) {
          if (r.status === 'waiting') openRooms.push(serializeRoom(r));
        }
        return safeSend(ws, { type: 'lobby_rooms', rooms: openRooms });
      }

      if (msg.type === 'create_room') {
        leaveCurrentRoom(ws, wss);
        const freshUser = getUserById(ws.user.id) || ws.user;
        ws.user = freshUser;
        const stageExists = ARENA_STAGES.some((s) => s.id === msg.stage);
        const code = generateRoomCode();
        const room = {
          code,
          stage: stageExists ? msg.stage : 'neon_pit',
          status: 'waiting',
          slots: {
            1: { ws, user: freshUser, ready: false, input: {} },
            2: null,
          },
          match: null,
          interval: null,
        };
        rooms.set(code, room);
        ws.roomCode = code;
        ws.side = 1;

        safeSend(ws, { type: 'room_joined', side: 1, room: serializeRoom(room) });
        broadcastRoomList(wss);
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
        if (room.slots[1]?.user.id === ws.user.id) {
          // Allow same user testing with two tabs? Better: allow it in prototype with a clone tag!
        }

        leaveCurrentRoom(ws, wss);
        const freshUser = getUserById(ws.user.id) || ws.user;
        ws.user = freshUser;
        room.slots[2] = { ws, user: freshUser, ready: false, input: {} };
        ws.roomCode = code;
        ws.side = 2;

        safeSend(ws, { type: 'room_joined', side: 2, room: serializeRoom(room) });
        broadcastToRoom(room, { type: 'room_updated', room: serializeRoom(room) });
        broadcastRoomList(wss);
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
        broadcastToRoom(room, { type: 'room_updated', room: serializeRoom(room) });

        if (room.slots[1]?.ready && room.slots[2]?.ready) {
          startRoomMatch(room, wss);
        }
        return;
      }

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
          jump: Boolean(inp.jump) || Boolean(slot.input?.jump),
          punch: Boolean(inp.punch) || Boolean(slot.input?.punch),
          kick: Boolean(inp.kick) || Boolean(slot.input?.kick),
          special: Boolean(inp.special) || Boolean(slot.input?.special),
        };
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(ws, wss);
    });
  });

  return wss;
}
