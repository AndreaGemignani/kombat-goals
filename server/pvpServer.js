import { WebSocketServer } from 'ws';
import { db } from './db.js';
import { verifyToken } from './auth.js';
import { getUserById, recordMatchResult, serializeUser } from './gameLogic.js';
import { sendPushToUser } from './webPush.js';
import { ARENA_STAGES } from '../shared/constants.js';
import { createMatchState, stepMatch } from '../shared/combatCore.js';

const rooms = new Map();
const quickMatchQueue = []; // { ws, balanced, stage }
let activeWss = null;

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

function broadcastToAllAuthed(wss, payload) {
  if (!wss) return;
  const raw = JSON.stringify(payload);
  for (const client of wss.clients) {
    if (client.readyState === 1 && client.user) {
      client.send(raw);
    }
  }
}

function broadcastPresence(wss) {
  broadcastToAllAuthed(wss, {
    type: 'chat_presence',
    onlineCount: getOnlinePlayerCount(),
  });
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
    [limit]
  );
  return rows.reverse().map(serializeChatRow);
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
      broadcastToAllAuthed(wss, { type: 'chat_message_updated', message: updated });
    }
  } catch (err) {
    console.error('[CHAT] Failed to update challenge status:', err.message);
  }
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
  for (const side of [1, 2]) {
    const slot = room.slots[side];
    if (slot?.ws && slot.ws.readyState === 1) {
      slot.ws.send(JSON.stringify({ ...payload, yourSide: side }));
    }
  }
}

function stopRoomLoop(room) {
  if (room.interval) {
    clearInterval(room.interval);
    room.interval = null;
  }
}

async function startRoomMatch(room, wss) {
  stopRoomLoop(room);
  room.status = 'active';
  const p1 = (await getUserById(room.slots[1].user.id)) || room.slots[1].user;
  const p2 = (await getUserById(room.slots[2].user.id)) || room.slots[2].user;
  room.slots[1].user = p1;
  room.slots[2].user = p2;
  room.slots[1].input = {};
  room.slots[2].input = {};

  room.match = createMatchState(p1, p2, room.stage, { balanced: Boolean(room.balanced) });
  if (room.chatMessageId) {
    await updateChatChallengeStatus(room.chatMessageId, 'active', p2.displayName, wss);
  }

  broadcastToRoom(room, {
    type: 'match_start',
    room: serializeRoom(room),
    state: room.match,
  });
  broadcastRoomList(wss);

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

    if (room.slots[1]?.input) {
      room.slots[1].input.punch = false;
      room.slots[1].input.kick = false;
      room.slots[1].input.special = false;
      room.slots[1].input.jump = false;
      room.slots[1].input.dash = 0;
    }
    if (room.slots[2]?.input) {
      room.slots[2].input.punch = false;
      room.slots[2].input.kick = false;
      room.slots[2].input.special = false;
      room.slots[2].input.jump = false;
      room.slots[2].input.dash = 0;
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
      const winnerName = room.match.winnerSide === 1 ? f1.name : f2.name;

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
  }, Math.round(1000 / 60));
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

  stopRoomLoop(room);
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
  broadcastRoomList(wss);
}

export function attachPvpServer(httpServer) {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
  activeWss = wss;

  wss.on('connection', (ws) => {
    ws.user = null;
    ws.roomCode = null;
    ws.side = null;
    ws.lastChatAt = 0;
    ws.lastChallengeAt = 0;

    ws.on('message', async (rawData) => {
      let msg;
      try {
        msg = JSON.parse(String(rawData));
      } catch {
        return;
      }

      try {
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
          broadcastPresence(wss);
          return;
        }

        if (!ws.user) {
          return safeSend(ws, { type: 'error', message: 'Autenticazione richiesta prima di entrare in Arena.' });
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
          const now = Date.now();
          if (now - ws.lastChatAt < 350) return;
          ws.lastChatAt = now;

          const text = String(msg.message || '').trim().slice(0, 220);
          if (!text) return;

          const info = await db.run(
            `INSERT INTO global_chat_messages (user_id, kind, message) VALUES (?, 'text', ?)`,
            [ws.user.id, text]
          );
          const created = await getChatMessageById(info.lastInsertRowid);
          if (created) {
            broadcastToAllAuthed(wss, { type: 'chat_message', message: created });
          }
          return;
        }

        if (msg.type === 'chat_challenge_create') {
          const now = Date.now();
          if (now - ws.lastChallengeAt < 500) return;
          ws.lastChallengeAt = now;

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
            slots: {
              1: { ws, user: freshUser, ready: true, input: {} },
              2: null,
            },
            match: null,
            interval: null,
          };
          rooms.set(code, room);
          ws.roomCode = code;
          ws.side = 1;

          const card = await getChatMessageById(info.lastInsertRowid);
          safeSend(ws, { type: 'room_joined', side: 1, room: serializeRoom(room) });
          if (card) {
            broadcastToAllAuthed(wss, { type: 'chat_message', message: card });
          }
          broadcastRoomList(wss);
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
          // Instant Clash-of-Clans Friendly Challenge launch: BOTH players jump straight into live match!
          await startRoomMatch(room, wss);
          return;
        }

        // =====================================================================
        // CLASSIC ARENA PVP ROOMS
        // =====================================================================
        if (msg.type === 'list_rooms') {
          const openRooms = [];
          for (const r of rooms.values()) {
            if (r.status === 'waiting') openRooms.push(serializeRoom(r));
          }
          return safeSend(ws, { type: 'lobby_rooms', rooms: openRooms });
        }

        if (msg.type === 'create_room') {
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

        // 1-Tap Quick Matchmaking (pairs two online players immediately, or queues cleanly)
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
              slots: {
                1: { ws: partner.ws, user: partner.ws.user, ready: true, input: {} },
                2: { ws, user: freshUser, ready: true, input: {} },
              },
              match: null,
              interval: null,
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
            await startRoomMatch(room, wss);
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
            down: Boolean(inp.down) || Boolean(inp.block),
            jump: Boolean(inp.jump) || Boolean(slot.input?.jump),
            dash: inp.dash === -1 || inp.dash === 1 ? inp.dash : slot.input?.dash || 0,
            punch: Boolean(inp.punch) || Boolean(slot.input?.punch),
            kick: Boolean(inp.kick) || Boolean(slot.input?.kick),
            special: Boolean(inp.special) || Boolean(slot.input?.special),
          };
        }
      } catch (err) {
        safeSend(ws, { type: 'error', message: err.message || 'Errore server PvP.' });
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(ws, wss);
      broadcastPresence(wss);
    });
  });

  return wss;
}
