import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

// Use isolated temp DB for automated test suite
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kombat-goals-test-'));
process.env.DATA_DIR = tempDir;
process.env.DB_PATH = path.join(tempDir, 'test.db');

const { createAppServer } = await import('../server/index.js');
const { db, toPgSql } = await import('../server/db.js');
const { server } = await createAppServer();

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;
const wsUrl = `ws://127.0.0.1:${port}/ws`;

async function api(route, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  const res = await fetch(`${baseUrl}${route}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
}

try {
  console.log('1. Health check, PG SQL translation & seeded leaderboard...');
  assert.equal(
    toPgSql("SELECT * FROM goals WHERE user_id = ? AND status = 'active' AND due_at < ?"),
    "SELECT * FROM goals WHERE user_id = $1 AND status = 'active' AND due_at < $2"
  );
  assert.equal(
    toPgSql('INSERT INTO users (username) VALUES (?)', true),
    'INSERT INTO users (username) VALUES ($1) RETURNING id'
  );
  const health = await api('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  assert.equal(health.data.dbMode, 'local_sqlite');

  // Verify pre-launch SEO/X Card meta tags, title & static icon/cover assets when dist exists
  const indexRes = await fetch(`${baseUrl}/`, {
    headers: { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'kombat-goals.example.com' },
  });
  assert.equal(indexRes.status, 200);
  const indexHtml = await indexRes.text();
  if (indexHtml.includes('<!doctype html>')) {
    assert.ok(indexHtml.includes('<title>KOMBAT GOALS</title>'), 'Browser tab title must be exactly KOMBAT GOALS');
    assert.ok(indexHtml.includes('href="/favicon.svg"'), 'Favicon SVG must be linked');
    assert.ok(indexHtml.includes('name="twitter:card" content="summary_large_image"'), 'X large image card tag required');
    assert.ok(indexHtml.includes('telegram.org/js/telegram-web-app.js'), 'Telegram Mini App 2.0 SDK must be included');
    assert.ok(
      indexHtml.includes('content="https://kombat-goals.example.com/og-image.jpg?v=2"'),
      'OG/Twitter image URL must dynamically resolve to request origin'
    );

    const ogJpgRes = await fetch(`${baseUrl}/og-image.jpg`);
    assert.equal(ogJpgRes.status, 200, 'og-image.jpg must be served');
    const ogImgRes = await fetch(`${baseUrl}/og-image.png`);
    assert.equal(ogImgRes.status, 200, 'og-image.png must be served');
    const favRes = await fetch(`${baseUrl}/favicon.svg`);
    assert.equal(favRes.status, 200, 'favicon.svg must be served');
  }

  const lbInit = await api('/api/leaderboard');
  assert.equal(lbInit.status, 200);
  assert.ok(lbInit.data.players.length >= 4, 'Should have seeded arcade rivals');

  console.log('2. Register two distinct fighters with different archetypes...');
  const reg1 = await api('/api/auth/register', {
    method: 'POST',
    body: {
      username: 'ninja_uno',
      password: 'password123',
      displayName: 'SCORPION-MAX',
      archetype: 'scorch_wraith',
    },
  });
  assert.equal(reg1.status, 201);
  assert.equal(reg1.data.user.points, 100);
  assert.equal(reg1.data.user.archetype, 'scorch_wraith');
  assert.match(reg1.data.user.playerTag, /^#KG[A-Z0-9]{4}$/, 'Player must receive unique #KGXXXX tag');
  const token1 = reg1.data.token;

  const reg2 = await api('/api/auth/register', {
    method: 'POST',
    body: {
      username: 'cryo_due',
      password: 'password123',
      displayName: 'FROST-LEO',
      archetype: 'zero_frost',
    },
  });
  assert.equal(reg2.status, 201);
  const token2 = reg2.data.token;

  console.log('3. Login verification...');
  const login1 = await api('/api/auth/login', {
    method: 'POST',
    body: { username: 'ninja_uno', password: 'password123' },
  });
  assert.equal(login1.status, 200);
  assert.equal(login1.data.user.username, 'ninja_uno');

  console.log('4. Create goals across timeframes (today, tomorrow, week, month)...');
  const gToday = await api('/api/goals', {
    method: 'POST',
    token: token1,
    body: {
      title: 'Studiare React 1 ora',
      category: 'studio',
      difficulty: 'medium',
      timeframe: 'today',
    },
  });
  assert.equal(gToday.status, 201);
  assert.equal(gToday.data.goal.reward_points, 120);

  const gWeek = await api('/api/goals', {
    method: 'POST',
    token: token1,
    body: {
      title: 'Allenarsi 4 volte questa settimana',
      category: 'fitness',
      difficulty: 'hard',
      timeframe: 'week',
    },
  });
  assert.equal(gWeek.status, 201);
  assert.equal(gWeek.data.goal.reward_points, Math.round(260 * 1.25));

  const gMonth = await api('/api/goals', {
    method: 'POST',
    token: token1,
    body: {
      title: 'Leggere 2 libri nel mese',
      category: 'personale',
      difficulty: 'epic',
      timeframe: 'month',
    },
  });
  assert.equal(gMonth.status, 201);
  assert.equal(gMonth.data.goal.reward_points, Math.round(550 * 1.5));

  console.log('5. Complete goal & verify KP/XP/Streak reward...');
  const comp = await api(`/api/goals/${gToday.data.goal.id}/complete`, {
    method: 'POST',
    token: token1,
  });
  assert.equal(comp.status, 200);
  assert.equal(comp.data.earnedPoints, 120);
  assert.equal(comp.data.user.points, 220);
  assert.equal(comp.data.user.streak, 1);

  console.log('6. Buy stat upgrade & gear upgrade, verify fighter stats increase...');
  const prevPower = comp.data.user.stats.powerLevel;
  const buyStr = await api('/api/upgrades/buy', {
    method: 'POST',
    token: token1,
    body: { upgradeId: 'strength' },
  });
  assert.equal(buyStr.status, 200);
  assert.equal(buyStr.data.user.upgrades.strength, 1);
  assert.ok(buyStr.data.user.stats.powerLevel > prevPower);

  // Buy another stat upgrade so points drop very low
  const buyVit = await api('/api/upgrades/buy', {
    method: 'POST',
    token: token1,
    body: { upgradeId: 'vitality' },
  });
  assert.equal(buyVit.status, 200);
  assert.equal(buyVit.data.user.upgrades.vitality, 1);
  assert.equal(buyVit.data.user.points, 220 - 70 - 60); // 90 KP remaining

  console.log('7. Fail hard goal -> verify KP penalty AND automatic character DOWNGRADE!');
  const failRes = await api(`/api/goals/${gWeek.data.goal.id}/fail`, {
    method: 'POST',
    token: token1,
    body: { reason: 'expired' },
  });
  assert.equal(failRes.status, 200);
  assert.ok(failRes.data.penaltyReport.downgrades.length >= 1, 'Expected automatic downgrade when KP debt < 0');
  assert.equal(failRes.data.user.streak, 0, 'Streak should reset on failure');
  assert.ok(failRes.data.user.downgradeCount >= 1);
  assert.ok(
    failRes.data.user.stats.powerLevel < buyVit.data.user.stats.powerLevel,
    'Power level should drop after downgrade'
  );

  console.log('8. Leaderboard & player comparison endpoint...');
  const lbAfter = await api('/api/leaderboard?sort=powerLevel');
  assert.equal(lbAfter.status, 200);
  assert.ok(lbAfter.data.players.some((p) => p.username === 'ninja_uno'));

  const profileRes = await api(`/api/players/${reg2.data.user.id}`);
  assert.equal(profileRes.status, 200);
  assert.equal(profileRes.data.player.username, 'cryo_due');

  console.log('8b. Verify battles award ZERO KP and ZERO XP (progression strictly via goals)...');
  const beforeMatch = await api('/api/me', { token: token1 });
  const matchPost = await api('/api/matches', {
    method: 'POST',
    token: token1,
    body: {
      mode: 'vs_ai',
      stage: 'neon_pit',
      p1Name: 'SCORPION-MAX',
      p1Archetype: 'scorch_wraith',
      p2Id: reg2.data.user.id,
      p2Name: 'FROST-LEO',
      p2Archetype: 'zero_frost',
      winnerSide: 1,
      p1Rounds: 2,
      p2Rounds: 0,
      fatality: true,
    },
  });
  assert.equal(matchPost.status, 200);
  assert.equal(matchPost.data.user.points, beforeMatch.data.user.points, 'Battle must NOT award KP');
  assert.equal(matchPost.data.user.xp, beforeMatch.data.user.xp, 'Battle must NOT award XP');
  assert.equal(matchPost.data.user.pvpWins, beforeMatch.data.user.pvpWins + 1, 'Battle should record win count');

  console.log('8c. Verify Clan Feed & Respect/Shame reactions...');
  const feedRes = await api('/api/feed', { token: token2 });
  assert.equal(feedRes.status, 200);
  assert.ok(feedRes.data.feed.length > 0, 'Clan feed should include recent events');
  const firstEventId = feedRes.data.feed[0].id;
  const react1 = await api(`/api/feed/${firstEventId}/react`, {
    method: 'POST',
    token: token2,
    body: { reaction: 'respect' },
  });
  assert.equal(react1.status, 200);
  assert.equal(react1.data.respectCount, 1);
  assert.equal(react1.data.myReaction, 'respect');
  const reactSwitch = await api(`/api/feed/${firstEventId}/react`, {
    method: 'POST',
    token: token2,
    body: { reaction: 'shame' },
  });
  assert.equal(reactSwitch.status, 200);
  assert.equal(reactSwitch.data.respectCount, 0);
  assert.equal(reactSwitch.data.shameCount, 1);

  console.log('9. Live Online PvP WebSocket room creation, join, ready & live combat ticks...');
  const connectWs = () =>
    new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      ws.once('open', () => resolve(ws));
      ws.once('error', reject);
    });

  const waitForMsg = (ws, type, timeoutMs = 4000) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timeout waiting for WS message ${type}`)), timeoutMs);
      const handler = (raw) => {
        const msg = JSON.parse(String(raw));
        if (msg.type === type) {
          clearTimeout(timer);
          ws.off('message', handler);
          resolve(msg);
        }
      };
      ws.on('message', handler);
    });

  const ws1 = await connectWs();
  const ws2 = await connectWs();

  const auth1P = waitForMsg(ws1, 'authed');
  const auth2P = waitForMsg(ws2, 'authed');
  ws1.send(JSON.stringify({ type: 'auth', token: token1 }));
  ws2.send(JSON.stringify({ type: 'auth', token: token2 }));
  await Promise.all([auth1P, auth2P]);

  const createdP = waitForMsg(ws1, 'room_joined');
  ws1.send(JSON.stringify({ type: 'create_room', stage: 'neon_pit' }));
  const created = await createdP;
  assert.equal(created.side, 1);
  const roomCode = created.room.code;

  const joinedP = waitForMsg(ws2, 'room_joined');
  ws2.send(JSON.stringify({ type: 'join_room', code: roomCode }));
  const joined = await joinedP;
  assert.equal(joined.side, 2);

  const start1P = waitForMsg(ws1, 'match_start');
  const start2P = waitForMsg(ws2, 'match_start');
  ws1.send(JSON.stringify({ type: 'ready', ready: true }));
  ws2.send(JSON.stringify({ type: 'ready', ready: true }));
  const [start1, start2] = await Promise.all([start1P, start2P]);
  assert.equal(start1.state.fighters[0].archetype, 'scorch_wraith');
  assert.equal(start2.state.fighters[1].archetype, 'zero_frost');

  // Send live input and receive live match_state ticks!
  const tickP = waitForMsg(ws1, 'match_state');
  ws1.send(JSON.stringify({ type: 'input', input: { right: true, punch: true } }));
  ws2.send(JSON.stringify({ type: 'input', input: { left: true, special: true } }));
  const stateMsg = await tickP;
  assert.ok(stateMsg.state.tick >= 1);

  ws1.close();
  ws2.close();

  console.log('9b. Global Clash-of-Clans Chat & 1-Tap Instant Challenge Match via WebSocket...');
  const cws1 = await connectWs();
  const cws2 = await connectWs();
  const ca1 = waitForMsg(cws1, 'authed');
  const ca2 = waitForMsg(cws2, 'authed');
  cws1.send(JSON.stringify({ type: 'auth', token: token1 }));
  cws2.send(JSON.stringify({ type: 'auth', token: token2 }));
  const [authed1, authed2] = await Promise.all([ca1, ca2]);
  assert.ok(Array.isArray(authed1.chatMessages), 'Authed payload must include Global Chat history');
  assert.ok(authed2.onlineCount >= 2, 'Online presence count must reflect connected fighters');

  const chatRecvP = waitForMsg(cws2, 'chat_message');
  cws1.send(JSON.stringify({ type: 'chat_send', message: 'Chi vuole combattere ora?' }));
  const chatRecv = await chatRecvP;
  assert.equal(chatRecv.message.kind, 'text');
  assert.equal(chatRecv.message.message, 'Chi vuole combattere ora?');

  // Verify REST /api/chat returns persisted Global Chat history
  const restChat = await api('/api/chat');
  assert.equal(restChat.status, 200);
  assert.ok(restChat.data.messages.some((m) => m.message === 'Chi vuole combattere ora?'));

  // Player 1 posts a Clash-of-Clans Friendly Challenge card in Global Chat
  const chalRecvP = waitForMsg(cws2, 'chat_message');
  cws1.send(JSON.stringify({ type: 'chat_challenge_create', stage: 'cyber_dojo', message: '1v1 subito!' }));
  const chalRecv = await chalRecvP;
  assert.equal(chalRecv.message.kind, 'challenge');
  assert.equal(chalRecv.message.challengeStatus, 'open');
  const chatRoomCode = chalRecv.message.roomCode;
  assert.ok(chatRoomCode && chatRoomCode.startsWith('MK-'));

  // Player 2 taps Accept -> BOTH Player 1 and Player 2 IMMEDIATELY receive match_start!
  const instantStart1P = waitForMsg(cws1, 'match_start');
  const instantStart2P = waitForMsg(cws2, 'match_start');
  const cardActiveP = waitForMsg(cws1, 'chat_message_updated');
  cws2.send(JSON.stringify({ type: 'chat_challenge_accept', roomCode: chatRoomCode }));
  const [inst1, inst2, cardActive] = await Promise.all([instantStart1P, instantStart2P, cardActiveP]);
  assert.equal(inst1.yourSide, 1);
  assert.equal(inst2.yourSide, 2);
  assert.equal(inst1.room.stage, 'cyber_dojo');
  assert.equal(cardActive.message.challengeStatus, 'active');

  cws1.close();
  cws2.close();

  console.log('10. Telegram Bot commands (/play, /rank, /feed, /sfida, /install, /rules, group mode & webhook security)...');
  const { processTelegramUpdate, getTelegramWebhookSecret } = await import('../server/telegramBot.js');
  const sentCalls = [];
  const mockTgFetch = async (url, init) => {
    sentCalls.push({ url, body: JSON.parse(init.body) });
    return { json: async () => ({ ok: true, result: {} }) };
  };

  await processTelegramUpdate(
    { message: { chat: { id: 1001, type: 'private' }, from: { first_name: 'Andrea' }, text: '/play' } },
    mockTgFetch,
    'FAKE_TOKEN'
  );
  assert.equal(sentCalls.length, 1);
  assert.ok(sentCalls[0].body.text.includes('KOMBAT GOALS'));
  assert.ok(
    sentCalls[0].body.reply_markup.inline_keyboard[0][0].web_app?.url === 'https://kombat-goals.onrender.com/',
    'Private /play must include web_app launch button'
  );
  assert.ok(
    sentCalls[0].body.reply_markup.inline_keyboard[1][0].url === 'https://kombat-goals.onrender.com/?install=1',
    'Private /play must include official install URL button'
  );

  await processTelegramUpdate(
    { message: { chat: { id: -2002, type: 'supergroup' }, from: { first_name: 'Marco' }, text: '/rank@KombatGoalsBot' } },
    mockTgFetch,
    'FAKE_TOKEN'
  );
  const rankMsg = sentCalls[1].body;
  assert.ok(rankMsg.text.includes('CLASSIFICA LIVE'));
  assert.ok(rankMsg.text.includes('SCORPION-MAX'), 'Live /rank must include registered fighters from DB');
  assert.ok(!rankMsg.reply_markup.inline_keyboard[0][0].web_app, 'Group chats must NOT send web_app inline buttons');
  assert.ok(rankMsg.reply_markup.inline_keyboard[0][0].url, 'Group chats must use url inline button');

  await processTelegramUpdate(
    { message: { chat: { id: 1001, type: 'private' }, from: { first_name: 'Andrea' }, text: '/feed' } },
    mockTgFetch,
    'FAKE_TOKEN'
  );
  assert.ok(sentCalls[2].body.text.includes('FEED DEL CLAN'));

  await processTelegramUpdate(
    { message: { chat: { id: 1001, type: 'private' }, from: { first_name: 'Andrea' }, text: '/sfida MK-4821' } },
    mockTgFetch,
    'FAKE_TOKEN'
  );
  assert.ok(sentCalls[3].body.text.includes('MK-4821'));
  assert.ok(sentCalls[3].body.reply_markup.inline_keyboard[0][0].web_app.url.includes('?room=MK-4821'));

  await processTelegramUpdate(
    { message: { chat: { id: 1001, type: 'private' }, from: { first_name: 'Andrea' }, text: '/install' } },
    mockTgFetch,
    'FAKE_TOKEN'
  );
  assert.ok(sentCalls[4].body.reply_markup.inline_keyboard[0][0].url.includes('/?install=1'));

  await processTelegramUpdate(
    { callback_query: { id: 'cb1', from: { first_name: 'Andrea' }, data: 'cmd_rules', message: { chat: { id: 1001, type: 'private' } } } },
    mockTgFetch,
    'FAKE_TOKEN'
  );
  assert.ok(sentCalls.some((c) => c.url.includes('/answerCallbackQuery')));
  assert.ok(sentCalls[sentCalls.length - 1].body.text.includes('REGOLE DI KOMBAT GOALS'));
  assert.ok(getTelegramWebhookSecret('FAKE_TOKEN').length === 48);

  // Webhook returns 503 when TELEGRAM_BOT_TOKEN is unset
  const whRes = await api('/api/telegram/webhook', { method: 'POST', body: {} });
  assert.equal(whRes.status, 503);

  console.log('\nALL BACKEND, DOWNGRADE, LIVE PVP & TELEGRAM BOT TESTS PASSED!');
} finally {
  server.close();
  try {
    await db.close();
  } catch {}
  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
  } catch {}
}
