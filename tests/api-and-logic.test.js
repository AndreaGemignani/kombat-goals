import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import WebSocket, { WebSocketServer } from 'ws';

// Use isolated temp DB for automated test suite
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kombat-goals-test-'));
process.env.DATA_DIR = tempDir;
process.env.DB_PATH = path.join(tempDir, 'test.db');
process.env.BITCHAT_DISABLE_TOR = '1';
process.env.BITCHAT_DISABLE_NOTIFIER = '1';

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
  assert.equal(
    toPgSql('INSERT INTO app_settings (key, value) VALUES (?, ?)', true),
    'INSERT INTO app_settings (key, value) VALUES ($1, $2)',
    'app_settings has no id column and must NOT append RETURNING id on PostgreSQL!'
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
  assert.equal(lbInit.data.players.length, 0, 'Global Leaderboard must exclude CPU bots (real users only)');
  const rivalsInit = await api('/api/rivals');
  assert.equal(rivalsInit.status, 200);
  assert.ok(rivalsInit.data.rivals.length >= 4, 'Arena /api/rivals should still include seeded CPU sparring bots');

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

  console.log('8. Leaderboard (real users only) & player comparison endpoint...');
  const lbAfter = await api('/api/leaderboard?sort=powerLevel');
  assert.equal(lbAfter.status, 200);
  assert.ok(lbAfter.data.players.some((p) => p.username === 'ninja_uno'));
  assert.ok(lbAfter.data.players.every((p) => !p.isBot), 'Global Leaderboard must NEVER include CPU bots');

  const profileRes = await api(`/api/players/${reg2.data.user.id}`);
  assert.equal(profileRes.status, 200);
  assert.equal(profileRes.data.player.username, 'cryo_due');

  console.log('8b. Verify offline matches award 0 KP/XP and NEVER farm online pvpWins (anti-exploit Bug #3)...');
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
  assert.equal(matchPost.data.user.pvpWins, beforeMatch.data.user.pvpWins, 'Client POST /api/matches must NOT increment online pvpWins');
  assert.equal(matchPost.data.user.cpuWins, (beforeMatch.data.user.cpuWins || 0) + 1, 'Offline match should increment cpuWins');

  console.log('8b2. Verify Timezone Deadline Fix (Bug #1), Lock Anti-Fuga 15m (Bug #2) & Focus Bonus...');
  const { computeDueDate, settleExpiredPacts } = await import('../server/gameLogic.js');
  const dueRome = computeDueDate('today', null, -120);
  const dueNy = computeDueDate('today', null, 300);
  assert.notEqual(dueRome, dueNy, 'Local 23:59:59 due_at must respect user tzOffsetMin');

  // Create goal & delete immediately within 15m grace window -> allowed (200)
  const gGrace = await api('/api/goals', {
    method: 'POST',
    token: token1,
    body: { title: 'Test typo goal', difficulty: 'easy', timeframe: 'today', tzOffsetMin: -120 },
  });
  assert.equal(gGrace.status, 201);
  const delGrace = await api(`/api/goals/${gGrace.data.goal.id}`, { method: 'DELETE', token: token1 });
  assert.equal(delGrace.status, 200);

  // Create goal & age created_at to 30m ago -> LOCKED (403)!
  const gLocked = await api('/api/goals', {
    method: 'POST',
    token: token1,
    body: { title: 'Locked real commitment', difficulty: 'medium', timeframe: 'today', tzOffsetMin: -120 },
  });
  assert.equal(gLocked.status, 201);
  const oldTs = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  await db.run('UPDATE goals SET created_at = ? WHERE id = ?', [oldTs, gLocked.data.goal.id]);
  const delLocked = await api(`/api/goals/${gLocked.data.goal.id}`, { method: 'DELETE', token: token1 });
  assert.equal(delLocked.status, 403, 'Active goal older than 15m MUST be blocked by Lock Anti-Fuga');

  // Complete locked goal with Focus Mode (25 min) -> +20% Focus Bonus KP!
  const focusComp = await api(`/api/goals/${gLocked.data.goal.id}/complete`, {
    method: 'POST',
    token: token1,
    body: { focusMinutes: 25 },
  });
  assert.equal(focusComp.status, 200);
  assert.ok(focusComp.data.focusBonus > 0, 'Focus Mode >= 5 min must award +20% KP Focus Bonus');
  assert.equal(focusComp.data.earnedPoints, gLocked.data.goal.reward_points + focusComp.data.focusBonus);

  console.log('8b3. Verify Friend Pacts (Patto tra Amici) direct check-ins SEPARATE from personal missions...');
  const pactCreate = await api('/api/pacts', {
    method: 'POST',
    token: token1,
    body: { title: 'Studiare 2 sessioni questa settimana', targetGoals: 2, stakeKp: 50, durationDays: 7 },
  });
  assert.equal(pactCreate.status, 201);
  const pactId = pactCreate.data.pact.id;
  const pactCode = pactCreate.data.pact.code;
  assert.match(pactCode, /^PT-[A-Z0-9]{4}$/);

  // Creator cannot accept their own pact
  const selfAccept = await api(`/api/pacts/${pactCode}/accept`, { method: 'POST', token: token1, body: {} });
  assert.equal(selfAccept.status, 400);

  // Friend 2 accepts the pact
  const friendAccept = await api(`/api/pacts/${pactCode}/accept`, { method: 'POST', token: token2, body: {} });
  assert.equal(friendAccept.status, 200);
  assert.equal(friendAccept.data.pact.status, 'active');

  // Completing a normal personal goal MUST NOT advance Friend Pact progress!
  const normalGoal = await api('/api/goals', {
    method: 'POST',
    token: token1,
    body: { title: 'Missione personale separata', difficulty: 'easy', timeframe: 'today' },
  });
  await api(`/api/goals/${normalGoal.data.goal.id}/complete`, {
    method: 'POST',
    token: token1,
    body: { focusMinutes: 10 },
  });
  const pactCheckUnchanged = (await api('/api/pacts', { token: token1 })).data.pacts.find((p) => p.code === pactCode);
  assert.equal(
    pactCheckUnchanged.creatorProgress,
    0,
    'Normal goals MUST NOT auto-advance Friend Pacts; progress must be marked directly on the pact!'
  );

  // Direct check-in #1 on the pact itself!
  const ck1 = await api(`/api/pacts/${pactId}/checkin`, {
    method: 'POST',
    token: token1,
    body: { note: 'Prima sessione completata!' },
  });
  assert.equal(ck1.status, 200);
  assert.equal(ck1.data.pact.creatorProgress, 1);
  assert.equal(ck1.data.pact.checkins.length, 1);

  // Immediate spam check-in #2 blocked by 5-min anti-double-tap cooldown (429)!
  const ckSpam = await api(`/api/pacts/${pactId}/checkin`, { method: 'POST', token: token1, body: {} });
  assert.equal(ckSpam.status, 429, 'Immediate duplicate pact check-in must be rate-limited');

  // Test Undo check-in within 10m grace window, then re-mark and mark #2 after cooldown!
  const undoRes = await api(`/api/pacts/${pactId}/undo-checkin`, { method: 'POST', token: token1, body: {} });
  assert.equal(undoRes.status, 200);
  assert.equal(undoRes.data.pact.creatorProgress, 0);

  await api(`/api/pacts/${pactId}/checkin`, { method: 'POST', token: token1, body: { note: 'Sessione 1' } });
  await db.run('UPDATE pact_checkins SET created_at = ? WHERE pact_id = ?', [
    new Date(Date.now() - 10 * 60 * 1000).toISOString(),
    pactId,
  ]);
  const ck2 = await api(`/api/pacts/${pactId}/checkin`, {
    method: 'POST',
    token: token1,
    body: { note: 'Sessione 2' },
  });
  assert.equal(ck2.status, 200);
  assert.equal(ck2.data.pact.creatorProgress, 2);
  assert.equal(ck2.data.pact.partnerProgress, 0);

  // Expire pact ends_at -> settleExpiredPacts awards stake to creator & deducts from partner!
  const beforeWinner = (await api('/api/me', { token: token1 })).data.user.points;
  const beforeLoser = (await api('/api/me', { token: token2 })).data.user.points;
  await db.run('UPDATE friend_pacts SET ends_at = ? WHERE code = ?', [
    new Date(Date.now() - 60000).toISOString(),
    pactCode,
  ]);
  const settledIds = await settleExpiredPacts();
  assert.ok(settledIds.length >= 1, 'Expired active pact must be settled');
  const afterWinner = (await api('/api/me', { token: token1 })).data.user.points;
  const afterLoser = (await api('/api/me', { token: token2 })).data.user.points;
  assert.equal(afterWinner, beforeWinner + 50, 'Pact winner must receive stake KP');
  assert.equal(afterLoser, Math.max(0, beforeLoser - 50), 'Pact loser must lose stake KP');

  console.log('8b3b. Verify Fair Play Anti-Porchettamento (Spam filter, Maturation timer, Daily KP cap & Clan Fake Tribunal)...');
  // 1. Spam / gibberish & duplicate title rejection
  const spamGoal = await api('/api/goals', {
    method: 'POST',
    token: token1,
    body: { title: 'aaaaa', difficulty: 'epic', timeframe: 'today' },
  });
  assert.equal(spamGoal.status, 400, 'Repeated gibberish title must be rejected by Fair Play');
  const dupGoal = await api('/api/goals', {
    method: 'POST',
    token: token1,
    body: { title: 'Missione personale separata', difficulty: 'easy', timeframe: 'today' },
  });
  assert.equal(dupGoal.status, 400, 'Duplicate same-day goal title must be blocked by Fair Play');

  // 2. Minimum maturation timer blocks instant create -> complete farming (429)!
  const instantFarmGoal = await api('/api/goals', {
    method: 'POST',
    token: token1,
    body: { title: 'Porchettata istantanea test', difficulty: 'hard', timeframe: 'today' },
  });
  assert.equal(instantFarmGoal.status, 201);
  const blockedInstant = await api(`/api/goals/${instantFarmGoal.data.goal.id}/complete`, {
    method: 'POST',
    token: token1,
    body: {},
  });
  assert.equal(blockedInstant.status, 429, 'Instant completion without Focus Mode must be blocked by Fair Play timer');

  // Age goal past 45m -> now completable, and verify public /api/feed & tribunal are disabled (404)
  await db.run('UPDATE goals SET created_at = ? WHERE id = ?', [
    new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    instantFarmGoal.data.goal.id,
  ]);
  const compSuspect = await api(`/api/goals/${instantFarmGoal.data.goal.id}/complete`, {
    method: 'POST',
    token: token1,
    body: {},
  });
  assert.equal(compSuspect.status, 200);
  const feedDisabled = await api('/api/feed', { token: token2 });
  assert.equal(feedDisabled.status, 404, 'Public Clan Feed must be disabled (404) for privacy');
  const flagDisabled = await api('/api/feed/1/flag-fake', { method: 'POST', token: token2, body: {} });
  assert.equal(flagDisabled.status, 404, 'Public flag-fake endpoint must be disabled (404)');

  console.log('8b4. Verify Native Zero-Dependency Web Push VAPID + RFC 8291 aes128gcm crypto...');
  const cryptoMod = await import('node:crypto');
  const { encryptWebPushPayload } = await import('../server/webPush.js');
  const vapidRes = await api('/api/push/vapid-public-key');
  assert.equal(vapidRes.status, 200);
  const pubKeyBytes = Buffer.from(vapidRes.data.publicKey, 'base64url');
  assert.equal(pubKeyBytes.length, 65, 'VAPID public key must be 65-byte uncompressed P-256 point');
  assert.equal(pubKeyBytes[0], 0x04);

  // Generate mock client ECDH subscription keys and verify RFC 8291 encryption + subscribe/unsubscribe API
  const clientEcdh = cryptoMod.createECDH('prime256v1');
  clientEcdh.generateKeys();
  const mockP256dh = clientEcdh.getPublicKey().toString('base64url');
  const mockAuth = cryptoMod.randomBytes(16).toString('base64url');
  const encBody = encryptWebPushPayload(JSON.stringify({ title: 'Test', body: 'Hello' }), mockP256dh, mockAuth);
  assert.ok(Buffer.isBuffer(encBody) && encBody.length > 86, 'RFC 8291 encrypted payload must include 86-byte header + ciphertext');

  const subRes = await api('/api/push/subscribe', {
    method: 'POST',
    token: token1,
    body: {
      subscription: {
        endpoint: 'https://push.example.test/sub/12345',
        keys: { p256dh: mockP256dh, auth: mockAuth },
      },
    },
  });
  assert.equal(subRes.status, 200);
  const pushStatus = await api('/api/push/status', { token: token1 });
  assert.equal(pushStatus.data.subscribed, true);
  await api('/api/push/unsubscribe', {
    method: 'POST',
    token: token1,
    body: { endpoint: 'https://push.example.test/sub/12345' },
  });
  const pushStatusAfter = await api('/api/push/status', { token: token1 });
  assert.equal(pushStatusAfter.data.subscribed, false);

  console.log('8b5. Verify MK Arcade Combat 2.0 (1360px stage, camera, 3-hit uppercut, sweep guard-break, dash)...');
  const { WORLD_W, createMatchState, stepMatch } = await import('../shared/combatCore.js');
  assert.equal(WORLD_W, 1360, 'Combat 2.0 stage must be 1360px wide');
  const m2 = createMatchState(reg1.data.user, reg2.data.user, 'neon_pit');
  assert.ok(m2.fighters[0].maxHp > reg1.data.user.stats.hp * 1.5, 'Combat 2.0 HP pool must be boosted for longer MK fights');
  // Fast-forward intro phase
  for (let t = 0; t < 100; t++) stepMatch(m2, {}, {});
  assert.equal(m2.phase, 'fighting');
  // Test Dash
  const xBeforeDash = m2.fighters[0].x;
  stepMatch(m2, { dash: 1 }, {});
  assert.equal(m2.fighters[0].state, 'dash');
  stepMatch(m2, {}, {});
  assert.ok(m2.fighters[0].x > xBeforeDash + 10, 'Dash must propel fighter rapidly across wide stage');
  // Put fighters close and test Down+Kick Low Sweep breaking Block!
  m2.fighters[0].x = 600;
  m2.fighters[0].state = 'idle';
  m2.fighters[0].stateTimer = 0;
  m2.fighters[1].x = 675;
  m2.fighters[1].state = 'block';
  m2.fighters[1].stateTimer = 0;
  let guardBroken = false;
  stepMatch(m2, { down: true, kick: true }, { block: true });
  assert.equal(m2.fighters[0].state, 'sweep');
  for (let t = 0; t < 15; t++) {
    const evs = stepMatch(m2, {}, { block: true });
    if (evs.some((e) => e.type === 'hit' && !e.blocked && e.callout === 'GUARD BREAK!')) {
      guardBroken = true;
    }
  }
  assert.ok(guardBroken, 'Low Leg Sweep (Down+Kick) must break standing Block!');
  assert.equal(m2.fighters[1].state, 'knockdown', 'Low Leg Sweep must trip opponent into knockdown state!');

  // Test MK Combat 3.0: Instant Down+Punch Uppercut + TOASTY! cameo, Throw vs Block, Kombat Breaker, & 2nd Clan Specials!
  m2.fighters[0].x = 600;
  m2.fighters[0].y = 354;
  m2.fighters[0].onGround = true;
  m2.fighters[0].state = 'idle';
  m2.fighters[0].stateTimer = 0;
  m2.fighters[0].superMeter = 100;
  m2.fighters[1].x = 670;
  m2.fighters[1].y = 354;
  m2.fighters[1].onGround = true;
  m2.fighters[1].state = 'idle';
  m2.fighters[1].stateTimer = 0;
  m2.fighters[1].invulnTimer = 0;
  m2.fighters[1].superMeter = 100;

  let toastyFired = false;
  stepMatch(m2, { down: true, punch: true }, {});
  assert.equal(m2.fighters[0].state, 'uppercut', 'Down+Punch must trigger instant MK Crouch Uppercut!');
  for (let t = 0; t < 15; t++) {
    const evs = stepMatch(m2, {}, {});
    if (evs.some((e) => e.type === 'toasty')) toastyFired = true;
  }
  assert.ok(toastyFired, 'Landing MK Uppercut must trigger iconic TOASTY! easter egg');

  // Test Kombat Breaker while defender is in hitstun with >=35% meter!
  m2.fighters[1].state = 'hit';
  m2.fighters[1].stateTimer = 20;
  m2.fighters[1].superMeter = 50;
  const breakerEvs = stepMatch(m2, {}, { grab: true });
  assert.ok(breakerEvs.some((e) => e.type === 'breaker'), 'Pressing Grab while hitstunned with >=35% meter must fire Kombat Breaker!');
  assert.equal(m2.fighters[1].state, 'breaker');

  // Test Unblockable MK Body Slam Throw against a blocking opponent!
  m2.hitstop = 0;
  m2.fighters[0].x = 600;
  m2.fighters[0].y = 354;
  m2.fighters[0].onGround = true;
  m2.fighters[0].state = 'idle';
  m2.fighters[0].stateTimer = 0;
  m2.fighters[1].x = 672;
  m2.fighters[1].y = 354;
  m2.fighters[1].onGround = true;
  m2.fighters[1].state = 'block';
  m2.fighters[1].stateTimer = 0;
  m2.fighters[1].invulnTimer = 0;
  const throwEvs = stepMatch(m2, { grab: true }, { block: true });
  assert.ok(throwEvs.some((e) => e.type === 'throw'), 'Close-range Grab must execute unblockable MK Body Slam Throw!');
  assert.equal(m2.fighters[1].state, 'knockdown');

  // Test Scorpion 2nd Special (Down + Special = HELLPORT behind enemy!)
  m2.hitstop = 0;
  m2.fighters[0].x = 500;
  m2.fighters[0].state = 'idle';
  m2.fighters[0].stateTimer = 0;
  m2.fighters[0].superMeter = 100;
  m2.fighters[1].x = 800;
  m2.fighters[1].facing = -1;
  m2.fighters[1].state = 'idle';
  m2.fighters[1].stateTimer = 0;
  stepMatch(m2, { down: true, special: true }, {});
  assert.ok(m2.fighters[0].x > 800, 'Scorch-Wraith Down+Special (Hellport) must teleport behind opponent!');

  // Verify Skill Match (balanced) equalizes stats between unequal fighters!
  const mSkill = createMatchState(reg1.data.user, reg2.data.user, 'cyber_dojo', { balanced: true });
  assert.equal(mSkill.balanced, true);
  assert.equal(mSkill.fighters[0].maxHp, mSkill.fighters[1].maxHp, 'Skill Match must equalize HP!');

  console.log('8b6. Verify 1-Tap Guest + Claim Account, Recurring Habits, Streak Shield, Skins & Archetype Switch...');
  const guestRes = await api('/api/auth/guest', {
    method: 'POST',
    body: { archetype: 'raid_volt', displayName: 'SPEED-GUEST' },
  });
  assert.equal(guestRes.status, 201);
  assert.equal(guestRes.data.user.isGuest, true);
  const guestToken = guestRes.data.token;

  const claimRes = await api('/api/auth/claim', {
    method: 'POST',
    token: guestToken,
    body: { username: 'claimed_hero', password: 'secret123', displayName: 'CLAIMED-HERO' },
  });
  assert.equal(claimRes.status, 200);
  assert.equal(claimRes.data.user.isGuest, false);
  assert.equal(claimRes.data.user.username, 'claimed_hero');
  const claimedToken = claimRes.data.token;

  // Give claimed user 500 KP to buy a Chromatic Skin & test free weekly Archetype Switch!
  await db.run('UPDATE users SET points = 500 WHERE id = ?', [claimRes.data.user.id]);
  const skinRes = await api('/api/dojo/skin', {
    method: 'POST',
    token: claimedToken,
    body: { skinId: 'blood_moon' },
  });
  assert.equal(skinRes.status, 200);
  assert.equal(skinRes.data.purchased, true);
  assert.equal(skinRes.data.user.activeSkin, 'blood_moon');
  assert.ok(skinRes.data.user.unlockedSkins.includes('blood_moon'));

  const archRes = await api('/api/dojo/archetype', {
    method: 'POST',
    token: claimedToken,
    body: { archetype: 'cyber_blade' },
  });
  assert.equal(archRes.status, 200);
  assert.equal(archRes.data.free, true, 'First archetype switch must be FREE');
  assert.equal(archRes.data.user.archetype, 'cyber_blade');

  // Test Streak Shield protection on goal failure!
  await db.run('UPDATE users SET streak = 7, streak_shields = 1 WHERE id = ?', [claimRes.data.user.id]);
  const gShield = await api('/api/goals', {
    method: 'POST',
    token: claimedToken,
    body: { title: 'Daily Habit Test', difficulty: 'easy', timeframe: 'today', recurrence: 'daily', tzOffsetMin: 0 },
  });
  assert.equal(gShield.status, 201);
  assert.equal(gShield.data.goal.recurrence, 'daily');
  const failShield = await api(`/api/goals/${gShield.data.goal.id}/fail`, {
    method: 'POST',
    token: claimedToken,
    body: { reason: 'failed' },
  });
  assert.equal(failShield.status, 200);
  assert.equal(failShield.data.penaltyReport.shieldUsed, true, 'Streak Shield must trigger on failure');
  assert.equal(failShield.data.user.streak, 7, 'Streak Shield must protect streak!');
  assert.equal(failShield.data.user.streakShields, 0);

  // Test Recurring Habit automatic respawn on next day!
  const { spawnRecurringHabitsForUser } = await import('../server/gameLogic.js');
  const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
  await db.run('UPDATE goals SET failed_at = ?, created_at = ? WHERE id = ?', [
    twoDaysAgo,
    twoDaysAgo,
    gShield.data.goal.id,
  ]);
  const respawned = await spawnRecurringHabitsForUser(claimRes.data.user.id);
  assert.ok(respawned.length >= 1, 'Daily recurring habit must respawn on a new day!');
  assert.equal(respawned[0].title, 'Daily Habit Test');

  // Verify Monthly Season metadata on /api/leaderboard!
  const lbSeason = await api('/api/leaderboard');
  assert.ok(lbSeason.data.season && lbSeason.data.season.number >= 1 && lbSeason.data.season.daysLeft >= 1);

  console.log('8c. Verify Public Clan Feed & reactions are completely removed (404)...');
  const feedRes = await api('/api/feed', { token: token2 });
  assert.equal(feedRes.status, 404);
  const reactRes = await api('/api/feed/1/react', {
    method: 'POST',
    token: token2,
    body: { reaction: 'respect' },
  });
  assert.equal(reactRes.status, 404);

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

  // Send live input and receive compact ~240B wire match_state ticks!
  const tickP = waitForMsg(ws1, 'match_state');
  ws1.send(JSON.stringify({ type: 'input', input: { right: true, punch: true } }));
  ws2.send(JSON.stringify({ type: 'input', input: { left: true, special: true } }));
  const stateMsg = await tickP;
  assert.ok(stateMsg.d && stateMsg.d.t >= 1, 'Compact match_state frame must include tick d.t >= 1');
  assert.ok(
    JSON.stringify(stateMsg).length < 550,
    `Compact match_state frame must be <550B (got ${JSON.stringify(stateMsg).length}B)`
  );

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

  console.log('10. Telegram Bot commands (/play, /rank, /sfida, /install, /rules, group mode & webhook security)...');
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
  assert.ok(!sentCalls[2].body.text.includes('FEED DEL CLAN'), 'Removed /feed command must NOT expose public Clan Feed');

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

  console.log('11. High-Concurrency Stress Test: 10 simultaneous online warriors (5 parallel live 1v1 PvP matches + chat + HTTP bursts)...');
  const stressGuests = await Promise.all(
    Array.from({ length: 10 }, (_, idx) =>
      api('/api/auth/guest', {
        method: 'POST',
        body: { archetype: idx % 2 === 0 ? 'scorch_wraith' : 'zero_frost', displayName: `STRESS-${idx + 1}` },
      })
    )
  );
  assert.ok(stressGuests.every((g) => g.status === 201));

  const stressSockets = await Promise.all(stressGuests.map(() => connectWs()));
  await Promise.all(
    stressSockets.map((sock, idx) => {
      const p = waitForMsg(sock, 'authed');
      sock.send(JSON.stringify({ type: 'auth', token: stressGuests[idx].data.token }));
      return p;
    })
  );

  // Pair all 10 players into 5 simultaneous live 1v1 PvP matches via Quick Matchmaking!
  const startPromises = stressSockets.map((sock) => waitForMsg(sock, 'match_start', 6000));
  for (let i = 0; i < 10; i++) {
    stressSockets[i].send(JSON.stringify({ type: 'quick_match', stage: 'neon_pit', balanced: i < 4 }));
  }
  const startedMatches = await Promise.all(startPromises);
  assert.equal(startedMatches.length, 10, 'All 10 players (5 simultaneous 1v1 matches) must enter live combat!');

  // Fire live combat inputs across ALL 5 matches simultaneously + 20 concurrent cached HTTP reads!
  const framePromises = stressSockets.map((sock) => waitForMsg(sock, 'match_state', 5000));
  for (let i = 0; i < 10; i++) {
    stressSockets[i].send(JSON.stringify({ type: 'input', input: { right: i % 2 === 0, left: i % 2 === 1, punch: true } }));
  }
  const [frames, httpBurst, healthUnderLoad] = await Promise.all([
    Promise.all(framePromises),
    Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        api(i % 2 === 0 ? '/api/leaderboard' : '/api/rivals')
      )
    ),
    api('/api/health'),
  ]);
  assert.ok(frames.every((f) => f.d && f.d.t >= 1), 'Every concurrent 1v1 match must receive live frames smoothly');
  assert.ok(httpBurst.every((r) => r.status === 200), 'All 20 concurrent HTTP reads must return 200 cleanly');
  assert.equal(healthUnderLoad.data.runtime.activeMatches, 5, 'Health telemetry must report 5 active simultaneous matches');
  assert.ok(healthUnderLoad.data.runtime.onlinePlayers >= 10, 'Health telemetry must report >=10 online players');

  for (const sock of stressSockets) sock.close();

  console.log('12. Verify Integrated Russian Oral 14G Bootcamp (Cloud SRS Sync + Pre-generated MP3 Audio + Security)...');
  const ruInit = await api('/api/russian/state', { token: token1 });
  assert.equal(ruInit.status, 200);
  const ruSave = await api('/api/russian/state', {
    method: 'PUT',
    token: token1,
    body: {
      state: {
        selectedDay: 3,
        displayMode: 'ipa',
        voicePref: 'auto',
        playbackRate: 0.9,
        srsStore: { d01_c01: { reps: 2, ease: 2.3, intervalHours: 48, lapses: 0, dueAt: Date.now() + 86400000 } },
        progress: { day_1: { hvpt: true, chunks: true } },
        notes: { day_1: 'Ripassare ы [ɨ]' },
      },
    },
  });
  assert.equal(ruSave.status, 200);
  assert.equal(ruSave.data.state.selectedDay, 3);
  const ruReload = await api('/api/russian/state', { token: token1 });
  assert.equal(ruReload.status, 200);
  assert.equal(ruReload.data.state.selectedDay, 3);
  assert.equal(ruReload.data.state.progress.day_1.hvpt, true);
  assert.equal(ruReload.data.state.notes.day_1, 'Ripassare ы [ɨ]');

  // Pre-bundled Russian MP3 served cleanly with audio/mpeg & immutable cache headers
  const mp3Res = await fetch(`${baseUrl}/audio/russian/ipa/ipa_a.mp3`);
  assert.equal(mp3Res.status, 200, 'Pre-bundled Russian IPA MP3 must be served cleanly');
  assert.ok(String(mp3Res.headers.get('content-type') || '').includes('audio/mpeg'));
  const mp3Buf = Buffer.from(await mp3Res.arrayBuffer());
  assert.ok(mp3Buf.length > 1000, 'MP3 payload must contain real audio bytes');

  // Unknown / path traversal audio path must be rejected with 404
  const badAudioRes = await fetch(`${baseUrl}/audio/russian/ipa/../../package.json`);
  assert.equal(badAudioRes.status, 404, 'Path traversal or unknown track must return 404');

  console.log('13. Verify OnlineNote + Kompai Password Gate, Multi-Tenant Anti-Leak Isolation, Shared Notes & Telegram...');
  process.env.NOTES_UNLOCK_PASSWORD = 'dojo-secret-word';
  const { resetUnlockRateLimitForTests } = await import('../server/notesRoutes.js');
  const { handleKompaiUpdate, runKompaiReminders } = await import('../shared/kompaiLogic.js');
  resetUnlockRateLimitForTests();

  // Register dedicated `sensei` account & another normal user `other_ninja`
  const regSensei = await api('/api/auth/register', {
    method: 'POST',
    body: { username: 'sensei', displayName: 'SENSEI', password: 'password123', archetype: 'scorch_wraith' },
  });
  assert.equal(regSensei.status, 201);
  const senseiToken = regSensei.data.token;

  const regOther = await api('/api/auth/register', {
    method: 'POST',
    body: { username: 'other_ninja', displayName: 'OTHER-NINJA', password: 'password123', archetype: 'zero_frost' },
  });
  assert.equal(regOther.status, 201);
  const otherToken = regOther.data.token;

  // Before unlocking, ALL notes/tasks endpoints must return 403
  assert.equal((await api('/api/notes', { token: senseiToken })).status, 403);
  assert.equal((await api('/api/tasks/profile', { token: senseiToken })).status, 403);
  assert.equal((await api('/api/tasks?from=2026-12-01&to=2026-12-31', { token: senseiToken })).status, 403);

  // Wrong password -> 403, then rate limit after 5 failed attempts -> 429
  for (let i = 0; i < 5; i++) {
    const wrong = await api('/api/notes/unlock', { method: 'POST', token: otherToken, body: { password: 'wrong' } });
    assert.equal(wrong.status, 403);
  }
  const rateLimited = await api('/api/notes/unlock', { method: 'POST', token: otherToken, body: { password: 'wrong' } });
  assert.equal(rateLimited.status, 429, 'Unlock brute force must trigger 429 rate limit');
  resetUnlockRateLimitForTests();

  // Correct password unlocks sensei & creates private Kompai profile
  const unlockSensei = await api('/api/notes/unlock', {
    method: 'POST',
    token: senseiToken,
    body: { password: 'dojo-secret-word' },
  });
  assert.equal(unlockSensei.status, 200);
  assert.equal(unlockSensei.data.unlocked, true);

  // `/api/me` exposes `notesUnlocked` privately, while `/api/leaderboard` NEVER exposes it!
  const meSensei = await api('/api/me', { token: senseiToken });
  assert.equal(meSensei.data.user.notesUnlocked, true);
  const lbCheck = await api('/api/leaderboard');
  const senseiInLb = lbCheck.data.players.find((p) => p.username === 'sensei');
  assert.ok(senseiInLb && senseiInLb.notesUnlocked === undefined, 'Public leaderboard must NEVER leak notesUnlocked');

  // Sensei creates private note + batch import + private daily task
  const senseiNote = await api('/api/notes', {
    method: 'POST',
    token: senseiToken,
    body: {
      title: 'Appunti Segreti Sensei',
      contentJSON: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Top secret note' }] }] },
      preview: 'Top secret note',
      pinned: true,
    },
  });
  assert.equal(senseiNote.status, 201);
  const senseiNoteId = senseiNote.data.note.id;

  const senseiBatch = await api('/api/notes/import-batch', {
    method: 'POST',
    token: senseiToken,
    body: {
      notes: [
        { title: 'Migrata 1', contentJSON: { type: 'doc', content: [{ type: 'paragraph' }] }, preview: 'p1' },
        { title: 'Migrata 2', contentJSON: { type: 'doc', content: [{ type: 'paragraph' }] }, preview: 'p2', pinned: true },
      ],
    },
  });
  assert.equal(senseiBatch.status, 201);
  assert.equal(senseiBatch.data.importedCount, 2);

  const senseiTask = await api('/api/tasks', {
    method: 'POST',
    token: senseiToken,
    body: { date: '2026-12-09', title: 'Task Privato Sensei', dueTime: '15:30' },
  });
  assert.equal(senseiTask.status, 201);
  const senseiTaskId = senseiTask.data.task.id;

  // Now `other_ninja` ALSO unlocks OnlineNote with the password -> MUST get a completely EMPTY private workspace!
  const unlockOther = await api('/api/notes/unlock', {
    method: 'POST',
    token: otherToken,
    body: { password: 'dojo-secret-word' },
  });
  assert.equal(unlockOther.status, 200);

  const otherNotes = await api('/api/notes', { token: otherToken });
  assert.equal(otherNotes.status, 200);
  assert.equal(otherNotes.data.notes.length, 0, 'Other user must NEVER see sensei notes!');

  const otherTasks = await api('/api/tasks?from=2026-12-01&to=2026-12-31', { token: otherToken });
  assert.equal(otherTasks.status, 200);
  assert.equal(otherTasks.data.tasks.length, 0, 'Other user must NEVER see sensei tasks!');

  // Cross-account tampering attempts MUST fail with 404!
  assert.equal(
    (await api(`/api/notes/${senseiNoteId}`, { method: 'PUT', token: otherToken, body: { title: 'Hacked' } })).status,
    404
  );
  assert.equal((await api(`/api/notes/${senseiNoteId}`, { method: 'DELETE', token: otherToken })).status, 404);
  assert.equal(
    (await api(`/api/tasks/${senseiTaskId}`, { method: 'PATCH', token: otherToken, body: { completed: true } })).status,
    404
  );
  assert.equal((await api(`/api/tasks/${senseiTaskId}`, { method: 'DELETE', token: otherToken })).status, 404);

  // Shared note capability URL flow (public read/update with token, revoke only with ownerSecret)
  const shareCreate = await api('/api/shared-notes', {
    method: 'POST',
    token: senseiToken,
    body: {
      action: 'create',
      title: 'Nota Condivisa',
      content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ciao!' }] }] },
    },
  });
  assert.equal(shareCreate.status, 200);
  const { token: shareTok, ownerSecret } = shareCreate.data;

  // Anonymous visitor (no auth token) reads & updates shared note
  const pubGet = await api('/api/shared-notes', { method: 'POST', body: { action: 'get', token: shareTok } });
  assert.equal(pubGet.status, 200);
  assert.equal(pubGet.data.title, 'Nota Condivisa');
  const pubUpd = await api('/api/shared-notes', {
    method: 'POST',
    body: {
      action: 'update',
      token: shareTok,
      title: 'Nota Condivisa v2',
      content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Modificata!' }] }] },
    },
  });
  assert.equal(pubUpd.status, 200);
  assert.equal(pubUpd.data.version, 2);

  // Wrong ownerSecret cannot revoke
  assert.equal(
    (await api('/api/shared-notes', { method: 'POST', body: { action: 'revoke', token: shareTok, ownerSecret: 'bad' } })).status,
    403
  );
  // Real ownerSecret revokes -> subsequent get is 404
  assert.equal(
    (await api('/api/shared-notes', { method: 'POST', body: { action: 'revoke', token: shareTok, ownerSecret } })).status,
    200
  );
  assert.equal((await api('/api/shared-notes', { method: 'POST', body: { action: 'get', token: shareTok } })).status, 404);

  // Kompai multi-user Telegram isolation, anti-hijack pairing, group blocking, NLP /promemoria, reminders & snooze
  const senseiProfile = (await api('/api/tasks/profile', { token: senseiToken })).data.owner;
  const otherProfile = (await api('/api/tasks/profile', { token: otherToken })).data.owner;
  assert.ok(senseiProfile.pairCode && otherProfile.pairCode && senseiProfile.pairCode !== otherProfile.pairCode);

  const kompaiSent = [];
  const mockKompaiFetch = async (url, init) => {
    const body = JSON.parse(init.body);
    kompaiSent.push({ method: url.split('/').pop(), body });
    return {
      ok: true,
      text: async () => JSON.stringify({ ok: true, result: { message_id: 500 + kompaiSent.length } }),
    };
  };

  // 1) Sensei pairs chat 90001
  const pairS = await handleKompaiUpdate(
    { update_id: 1001, message: { chat: { id: 90001, type: 'private' }, from: { username: 'sensei_tg' }, text: `/start ${senseiProfile.pairCode}` } },
    { db, botToken: 'KOMPAI_TEST_TOKEN', customFetch: mockKompaiFetch }
  );
  assert.equal(pairS.handled, 'paired');

  // 2) Duplicate update_id is ignored (idempotency)
  const dupS = await handleKompaiUpdate(
    { update_id: 1001, message: { chat: { id: 90001, type: 'private' }, text: '/oggi' } },
    { db, botToken: 'KOMPAI_TEST_TOKEN', customFetch: mockKompaiFetch }
  );
  assert.equal(dupS.ignored, 'duplicate');

  // 3) Chat 90001 CANNOT hijack/bind other_ninja while bound to sensei!
  const conflict1 = await handleKompaiUpdate(
    { update_id: 1002, message: { chat: { id: 90001, type: 'private' }, text: `/start ${otherProfile.pairCode}` } },
    { db, botToken: 'KOMPAI_TEST_TOKEN', customFetch: mockKompaiFetch }
  );
  assert.equal(conflict1.handled, 'pair_conflict');

  // 4) Stranger chat 90002 CANNOT steal sensei's already-paired profile!
  const conflict2 = await handleKompaiUpdate(
    { update_id: 1003, message: { chat: { id: 90002, type: 'private' }, text: `/start ${senseiProfile.pairCode}` } },
    { db, botToken: 'KOMPAI_TEST_TOKEN', customFetch: mockKompaiFetch }
  );
  assert.equal(conflict2.handled, 'pair_profile_taken');

  // 5) other_ninja cleanly pairs their OWN chat 90002
  const pairO = await handleKompaiUpdate(
    { update_id: 1004, message: { chat: { id: 90002, type: 'private' }, from: { username: 'other_tg' }, text: `/start ${otherProfile.pairCode}` } },
    { db, botToken: 'KOMPAI_TEST_TOKEN', customFetch: mockKompaiFetch }
  );
  assert.equal(pairO.handled, 'paired');

  // 6) Group chats are STRICTLY ignored by Kompai (no personal data leak in groups!)
  const beforeGroupCalls = kompaiSent.length;
  const grpRes = await handleKompaiUpdate(
    { update_id: 1005, message: { chat: { id: -99999, type: 'supergroup' }, text: '/oggi' } },
    { db, botToken: 'KOMPAI_TEST_TOKEN', customFetch: mockKompaiFetch }
  );
  assert.equal(grpRes.ignored, 'non_private_chat');
  assert.equal(kompaiSent.length, beforeGroupCalls, 'Kompai must send ZERO messages in group chats');

  // 7) Sensei adds reminder via Italian NLP `/promemoria`
  const fixedNow = Date.parse('2026-12-09T14:00:00.000Z'); // 15:00 Europe/Rome
  const addRem = await handleKompaiUpdate(
    { update_id: 1006, message: { chat: { id: 90001, type: 'private' }, text: '/promemoria 15:30 Comprare il pane' } },
    { db, botToken: 'KOMPAI_TEST_TOKEN', customFetch: mockKompaiFetch, nowMs: fixedNow }
  );
  assert.equal(addRem.handled, 'add_ok');

  // 8) other_ninja asks `/oggi` -> MUST NOT see sensei's reminder!
  await handleKompaiUpdate(
    { update_id: 1007, message: { chat: { id: 90002, type: 'private' }, text: '/oggi' } },
    { db, botToken: 'KOMPAI_TEST_TOKEN', customFetch: mockKompaiFetch, nowMs: fixedNow }
  );
  const otherRecap = kompaiSent[kompaiSent.length - 1];
  assert.equal(otherRecap.body.chat_id, 90002);
  assert.ok(otherRecap.body.text.includes('Nessuna attività'), 'other_ninja /oggi must NOT leak sensei tasks');
  assert.ok(!otherRecap.body.text.includes('Comprare il pane'));

  // 9) 1-min reminder cron fires at 15:30 Europe/Rome (14:30 UTC) ONLY to sensei (90001)!
  const dueNow = Date.parse('2026-12-09T14:30:00.000Z');
  const cronOut = await runKompaiReminders({
    db,
    botToken: 'KOMPAI_TEST_TOKEN',
    customFetch: mockKompaiFetch,
    nowMs: dueNow,
  });
  assert.equal(cronOut.ok, true);
  assert.equal(cronOut.sent, 2, 'Both sensei 15:30 tasks must fire at 15:30 Europe/Rome');
  assert.ok(kompaiSent.slice(-2).every((c) => c.body.chat_id === 90001), 'Reminders must go ONLY to sensei chat');

  // 10) Natural Italian snooze "ricordamelo tra 20 minuti" + inline callback "done:<taskId>"
  const snoozeRes = await handleKompaiUpdate(
    { update_id: 1008, message: { chat: { id: 90001, type: 'private' }, text: 'ricordamelo tra 20 minuti' } },
    { db, botToken: 'KOMPAI_TEST_TOKEN', customFetch: mockKompaiFetch, nowMs: dueNow }
  );
  assert.equal(snoozeRes.handled, 'snooze');

  const doneCb = await handleKompaiUpdate(
    {
      update_id: 1009,
      callback_query: {
        id: 'cb_done_1',
        data: `done:${addRem.taskId}`,
        message: { message_id: 510, chat: { id: 90001, type: 'private' } },
      },
    },
    { db, botToken: 'KOMPAI_TEST_TOKEN', customFetch: mockKompaiFetch, nowMs: dueNow + 1000 }
  );
  assert.equal(doneCb.handled, 'callback:done');
  const senseiTasksAfter = (await api('/api/tasks?from=2026-12-09&to=2026-12-09', { token: senseiToken })).data.tasks;
  const breadTask = senseiTasksAfter.find((t) => t.id === addRem.taskId);
  assert.equal(breadTask?.completed, true, 'Telegram inline Done button must mark task completed in DB');

  // 11) BIDIRECTIONAL KOMBAT GOALS <-> KOMPAI (Opzione A):
  //     a) Web Goal -> Kompai `/oggi` & `/obiettivi` & Calendar `/api/tasks`
  const webGoal = await api('/api/goals', {
    method: 'POST',
    token: senseiToken,
    body: {
      title: 'Allenamento serale Kombat',
      category: 'fitness',
      difficulty: 'medium',
      timeframe: 'custom',
      customDueAt: '2026-12-09T19:00:00.000Z', // 20:00 Europe/Rome
    },
  });
  assert.equal(webGoal.status, 201);

  await handleKompaiUpdate(
    { update_id: 1010, message: { chat: { id: 90001, type: 'private' }, text: '/oggi' } },
    { db, botToken: 'KOMPAI_TEST_TOKEN', customFetch: mockKompaiFetch, nowMs: fixedNow }
  );
  const unifiedRecap = kompaiSent[kompaiSent.length - 1].body.text;
  assert.ok(unifiedRecap.includes('Missioni Kombat Goals'), '/oggi must show Kombat Goals section');
  assert.ok(unifiedRecap.includes('Allenamento serale Kombat'), '/oggi must show goal created in web app');
  assert.ok(unifiedRecap.includes('Comprare il pane'), '/oggi must also show OnlineNote reminders');

  // Calendar API exposes sensei's goals ONLY to sensei (never to other_ninja)
  const senseiCal = await api('/api/tasks?from=2026-12-01&to=2026-12-31', { token: senseiToken });
  assert.ok(senseiCal.data.goals.some((g) => g.title === 'Allenamento serale Kombat'));
  const otherCal = await api('/api/tasks?from=2026-12-01&to=2026-12-31', { token: otherToken });
  assert.equal(otherCal.data.goals.length, 0, 'other_ninja calendar must NEVER see sensei goals');

  //     b) Kompai `/obiettivo` -> immediately appears in Kombat Goals `/api/goals`!
  const tgGoalAdd = await handleKompaiUpdate(
    { update_id: 1011, message: { chat: { id: 90001, type: 'private' }, text: '/obiettivo difficile oggi 18:00 Finire relazione' } },
    { db, botToken: 'KOMPAI_TEST_TOKEN', customFetch: mockKompaiFetch, nowMs: fixedNow }
  );
  assert.equal(tgGoalAdd.handled, 'goal_add_ok');
  const senseiGoalsWeb = (await api('/api/goals', { token: senseiToken })).data.goals;
  const tgCreatedGoal = senseiGoalsWeb.find((g) => g.title === 'Finire relazione');
  assert.ok(tgCreatedGoal && tgCreatedGoal.difficulty === 'hard', 'Goal created via Kompai /obiettivo must appear in web app!');

  //     c) other_ninja `/obiettivi` NEVER sees sensei's missions
  await handleKompaiUpdate(
    { update_id: 1012, message: { chat: { id: 90002, type: 'private' }, text: '/obiettivi' } },
    { db, botToken: 'KOMPAI_TEST_TOKEN', customFetch: mockKompaiFetch, nowMs: fixedNow }
  );
  assert.ok(kompaiSent[kompaiSent.length - 1].body.text.includes('Nessuna missione attiva'));

  //     d) 2-hour Kombat Goals deadline alert fires 24/7 via Kompai cron (at 16:30 Rome = 15:30 UTC, 1.5h before 18:00 Rome!)
  const alertTime = Date.parse('2026-12-09T15:30:00.000Z');
  const alertOut1 = await runKompaiReminders({
    db,
    botToken: 'KOMPAI_TEST_TOKEN',
    customFetch: mockKompaiFetch,
    nowMs: alertTime,
  });
  assert.equal(alertOut1.goalAlertsSent, 1, '2-hour Kombat Goal alert must fire via Kompai cron');
  assert.ok(kompaiSent[kompaiSent.length - 1].body.text.includes('Finire relazione'));
  // Running again 1 min later must NOT double-send!
  const alertOut2 = await runKompaiReminders({
    db,
    botToken: 'KOMPAI_TEST_TOKEN',
    customFetch: mockKompaiFetch,
    nowMs: alertTime + 60_000,
  });
  assert.equal(alertOut2.goalAlertsSent, 0, '2-hour Kombat Goal alert must fire only ONCE');

  //     e) Cross-user `gdone:<senseiGoalId>` by other_ninja MUST be blocked; sensei's `gdone` completes & awards KP!
  const hijackGoalCb = await handleKompaiUpdate(
    {
      update_id: 1013,
      callback_query: {
        id: 'cb_ghijack',
        data: `gdone:${tgCreatedGoal.id}`,
        message: { message_id: 601, chat: { id: 90002, type: 'private' } },
      },
    },
    { db, botToken: 'KOMPAI_TEST_TOKEN', customFetch: mockKompaiFetch, nowMs: alertTime }
  );
  assert.equal(hijackGoalCb.handled, 'callback:gdone_blocked', 'other_ninja must NOT complete sensei goal');

  const senseiDoneGoalCb = await handleKompaiUpdate(
    {
      update_id: 1014,
      callback_query: {
        id: 'cb_gdone',
        data: `gdone:${tgCreatedGoal.id}`,
        message: { message_id: 602, chat: { id: 90001, type: 'private' } },
      },
    },
    { db, botToken: 'KOMPAI_TEST_TOKEN', customFetch: mockKompaiFetch, nowMs: alertTime }
  );
  assert.equal(senseiDoneGoalCb.handled, 'callback:gdone');
  const senseiAfterGoal = (await api('/api/me', { token: senseiToken })).data.user;
  assert.equal(senseiAfterGoal.goalsCompleted, 1);
  assert.ok(senseiAfterGoal.points > 100, 'Completing mission via Kompai must award KP');

  delete process.env.NOTES_UNLOCK_PASSWORD;

  console.log('14. BitChat Lab: Blind Proxy anti-SSRF, NIP-17/59 (-48h), Daily HKDF Ratchet Forward Secrecy & Geohash Kind 20000...');
  const { createBitchatProxyServer, isPrivateOrReservedIp, validateRelayUrl } = await import(
    '../server/nostrBlindProxy.js'
  );
  const {
    DM_CLEAR_PREFIX,
    DM_PANIC_PREFIX,
    advanceRatchetToDay,
    createDeletionEvent,
    createGeohashMessageEvent,
    createGeohashPanicEvent,
    createGeohashPresenceEvent,
    createGiftWrappedDm,
    createRatchetInvite,
    decryptBackupBundle,
    decryptRatchetPayload,
    encodeRoomPacket,
    encryptBackupBundle,
    encryptRatchetPayload,
    generateIdentity,
    getUtcDayIndex,
    identityFromSecret,
    parseContactInviteOrNpub,
    parseGeohashEvent,
    parseRoomPacket,
    unwrapGiftWrappedDm,
  } = await import('../client/src/components/bitchat/bitchatCrypto.js');
  const { decodeGeohash, encodeGeohash } = await import('../client/src/components/bitchat/geohash.js');
  const { pickExactBitChatGeoRelays, pickRelaysForGeohash } = await import('../client/src/components/bitchat/georelays.js');

  // 14a. Public anonymous telemetry endpoint (zero auth, zero PII)
  const bcStatusRes = await api('/api/bitchat/status');
  assert.equal(bcStatusRes.status, 200);
  assert.equal(bcStatusRes.data.ok, true);
  assert.equal(typeof bcStatusRes.data.torInstalled, 'boolean');
  assert.equal(typeof bcStatusRes.data.torReady, 'boolean');
  const healthWithBc = await api('/api/health');
  assert.ok(healthWithBc.data.runtime?.bitchatTor, '/api/health must include runtime.bitchatTor');

  // 14b. Strict SSRF URL & private IP blocking
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('10.20.30.40'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.5'), true);
  assert.equal(isPrivateOrReservedIp('172.16.0.1'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('1.1.1.1'), false);

  for (const badUrl of [
    'ws://127.0.0.1:8080',
    'wss://127.0.0.1',
    'wss://localhost',
    'wss://169.254.169.254',
    'wss://10.0.0.1',
    'wss://192.168.1.1',
    'wss://[::1]',
    'http://relay.damus.io',
    'wss://user:pass@relay.damus.io',
    'wss://relay.damus.io:9999',
  ]) {
    assert.equal(validateRelayUrl(badUrl).ok, false, `SSRF URL must be blocked: ${badUrl}`);
  }
  assert.equal(validateRelayUrl('wss://relay.damus.io').ok, true);
  assert.equal(validateRelayUrl('wss://nos.lol:443').ok, true);
  assert.equal(validateRelayUrl('wss://relay.chorus.community:8443').ok, true);

  // 14c. Production /ws-bitchat connects anonymously without JWT and rejects SSRF targets
  const prodBcWs = new WebSocket(`ws://127.0.0.1:${port}/ws-bitchat`);
  const prodBcMsgs = [];
  await new Promise((resolve, reject) => {
    prodBcWs.once('error', reject);
    prodBcWs.on('message', (d) => {
      const m = JSON.parse(d.toString());
      prodBcMsgs.push(m);
      if (m.op === 'error' && m.code === 'invalid_relay') resolve();
    });
    prodBcWs.once('open', () => {
      prodBcWs.send(JSON.stringify({ op: 'connect', relays: ['ws://127.0.0.1:9999'], strictTor: false }));
    });
  });
  assert.ok(prodBcMsgs.some((m) => m.op === 'status'), 'Blind proxy must send initial status');
  assert.ok(
    prodBcMsgs.some((m) => m.op === 'error' && m.code === 'invalid_relay'),
    'Production Blind Proxy MUST reject local SSRF relay URL'
  );
  prodBcWs.close();

  // 14d. Geohash encoding/decoding + nearest georelay selection
  const florenceGeo = encodeGeohash(43.77, 11.25, 5);
  assert.ok(florenceGeo.startsWith('srb1'), `Expected Florence geohash starting with srb1, got ${florenceGeo}`);
  const decodedGeo = decodeGeohash(florenceGeo);
  assert.ok(Math.abs(decodedGeo.lat - 43.77) < 0.05 && Math.abs(decodedGeo.lon - 11.25) < 0.05);
  const exactFlGeoRelays = pickExactBitChatGeoRelays('srb1', 5);
  assert.equal(exactFlGeoRelays.length, 5);
  assert.equal(exactFlGeoRelays[0], 'wss://nostr.emanuelemiani.it', 'Closest BitChat georelay to Florence must match official CSV');
  assert.equal(exactFlGeoRelays[1], 'wss://relay.guggero.org');
  const pickedRelays = pickRelaysForGeohash('srb1', 8);
  assert.equal(pickedRelays.length, 8);
  assert.ok(pickedRelays.includes('wss://nostr.emanuelemiani.it'));
  assert.ok(pickedRelays.includes('wss://relay.primal.net'));
  assert.ok(pickedRelays.includes('wss://relay.chorus.community'));

  // 14e. NIP-17 / NIP-44 v2 / NIP-59 Gift Wrap (-48h fuzzing, ephemeral key, anti-eavesdrop)
  const aliceId = generateIdentity();
  const bobId = generateIdentity();
  const eveId = generateIdentity();
  const restoredAlice = identityFromSecret(aliceId.nsec);
  assert.equal(restoredAlice.pkHex, aliceId.pkHex);

  const nowSec = Math.floor(Date.now() / 1000);
  const stdWrap = createGiftWrappedDm(aliceId.skHex, bobId.pkHex, 'Ciao Bob da BitChat NIP-17!', {
    realTimestampSec: nowSec,
  });
  assert.equal(stdWrap.kind, 1059);
  assert.notEqual(stdWrap.pubkey, aliceId.pkHex, 'Outer gift wrap MUST use an ephemeral key (hide sender!)');
  assert.deepEqual(stdWrap.tags, [['p', bobId.pkHex]], 'Outer wrap tags must only contain recipient p-tag');
  assert.ok(
    stdWrap.created_at <= nowSec + 5 && stdWrap.created_at >= nowSec - 2 * 24 * 60 * 60 - 5,
    'Outer wrap timestamp MUST be fuzzed within [now - 48h, now]'
  );

  const unwrapped = unwrapGiftWrappedDm(stdWrap, bobId.skHex);
  assert.equal(unwrapped.senderPubkey, aliceId.pkHex);
  assert.equal(unwrapped.content, 'Ciao Bob da BitChat NIP-17!');
  assert.throws(() => unwrapGiftWrappedDm(stdWrap, eveId.skHex), 'Third-party Eve MUST NOT decrypt Bob gift wrap');

  // 14f. Daily HKDF Ratchet Mathematical Forward Secrecy Proof
  const day0Ms = Date.UTC(2026, 5, 10, 12, 0, 0);
  const day0 = getUtcDayIndex(day0Ms);
  const { inviteCode, ratchet: aliceRatchetD0 } = createRatchetInvite(aliceId, 'Alice', day0Ms);
  const bobParsedInvite = parseContactInviteOrNpub(inviteCode);
  assert.equal(bobParsedInvite.mode, 'ratchet');
  assert.equal(bobParsedInvite.pkHex, aliceId.pkHex);

  // Day 0 message encrypt & decrypt
  const encD0 = await encryptRatchetPayload(aliceRatchetD0, 'Segreto del Giorno 0', { nowMs: day0Ms });
  const decD0 = await decryptRatchetPayload(bobParsedInvite.ratchet, encD0.payload, { nowMs: day0Ms });
  assert.equal(decD0.ok, true);
  assert.equal(decD0.plaintext, 'Segreto del Giorno 0');

  // Advance to Day + 1 (within 3h grace window -> late Day 0 message still decryptable)
  const day1EarlyMs = day0Ms + 24 * 60 * 60 * 1000;
  const encD1 = await encryptRatchetPayload(encD0.ratchet, 'Messaggio del Giorno 1', { nowMs: day1EarlyMs });
  assert.equal(encD1.day, day0 + 1);
  const decD1 = await decryptRatchetPayload(decD0.ratchet, encD1.payload, { nowMs: day1EarlyMs });
  assert.equal(decD1.ok, true);
  assert.equal(decD1.plaintext, 'Messaggio del Giorno 1');

  const lateD0InGrace = await decryptRatchetPayload(decD1.ratchet, encD0.payload, { nowMs: day1EarlyMs });
  assert.equal(lateD0InGrace.ok, true, 'Message from Day 0 should still decrypt within short midnight grace window');

  // After 23:59 Auto-Wipe / grace expiry -> Day 0 ciphertext MUST be permanently undecryptable!
  const bobRatchetPurgedD1 = await advanceRatchetToDay(decD1.ratchet, day0 + 1, { purgeGrace: true });
  assert.equal(bobRatchetPurgedD1.prevKeyB64, null, 'Grace key MUST be destroyed after purge');
  const forwardSecrecyCheck = await decryptRatchetPayload(bobRatchetPurgedD1, encD0.payload, {
    nowMs: day1EarlyMs + 5 * 60 * 60 * 1000,
  });
  assert.equal(forwardSecrecyCheck.ok, false, 'FORWARD SECRECY: Day+1 key MUST NOT decrypt Day 0 ciphertext!');
  assert.equal(forwardSecrecyCheck.expired, true);

  // Day+1 new messages still work automatically without re-exchanging any invite!
  const encD1Second = await encryptRatchetPayload(encD1.ratchet, 'Ancora sincronizzati!', {
    nowMs: day1EarlyMs + 6 * 60 * 60 * 1000,
  });
  const decD1Second = await decryptRatchetPayload(bobRatchetPurgedD1, encD1Second.payload, {
    nowMs: day1EarlyMs + 6 * 60 * 60 * 1000,
  });
  assert.equal(decD1Second.ok, true);
  assert.equal(decD1Second.plaintext, 'Ancora sincronizzati!');

  // 14g. Geohash Kind 20000 / 20001 & Encrypted Backup roundtrip
  const geoEv = createGeohashMessageEvent(aliceId.skHex, 'spz', 'Ciao Firenze!', { nickname: 'anon_fi' });
  const parsedGeoEv = parseGeohashEvent(geoEv);
  assert.equal(parsedGeoEv.kind, 20000);
  assert.equal(parsedGeoEv.geohash, 'spz');
  assert.equal(parsedGeoEv.nickname, 'anon_fi');
  assert.equal(parsedGeoEv.content, 'Ciao Firenze!');
  const presEv = createGeohashPresenceEvent(aliceId.skHex, 'spz');
  const parsedPres = parseGeohashEvent(presEv);
  assert.equal(parsedPres.kind, 20001);
  assert.equal(parsedPres.content, '');

  // Global Room Panic Wipe event (`Kind 20000` + `["t", "kg-room-panic"]`, empty content for native phone silence)
  const geoPanicEv = createGeohashPanicEvent(aliceId.skHex, 'srb1');
  const parsedGeoPanic = parseGeohashEvent(geoPanicEv);
  assert.equal(parsedGeoPanic.kind, 20000);
  assert.equal(parsedGeoPanic.geohash, 'srb1');
  assert.equal(parsedGeoPanic.isRoomPanic, true);
  assert.equal(parsedGeoPanic.content, '');
  const delEv = createDeletionEvent(aliceId.skHex, [geoEv.id]);
  assert.equal(delEv.kind, 5);
  assert.deepEqual(delEv.tags, [['e', geoEv.id]]);

  // Authenticated Remote DM Panic Wipe roundtrip (inside NIP-59 + Daily HKDF Ratchet)
  const encDmPanic = await encryptRatchetPayload(encD1Second.ratchet, `${DM_PANIC_PREFIX}12345`, {
    nowMs: day1EarlyMs + 6 * 60 * 60 * 1000,
  });
  const dmPanicWrap = createGiftWrappedDm(aliceId.skHex, bobId.pkHex, encDmPanic.payload);
  const unwrappedDmPanic = unwrapGiftWrappedDm(dmPanicWrap, bobId.skHex);
  const decDmPanic = await decryptRatchetPayload(bobRatchetPurgedD1, unwrappedDmPanic.content, {
    nowMs: day1EarlyMs + 6 * 60 * 60 * 1000,
  });
  assert.equal(decDmPanic.ok, true);
  assert.ok(decDmPanic.plaintext.startsWith(DM_PANIC_PREFIX), 'Authenticated remote DM panic must decrypt cleanly');

  // Authenticated Remote DM Clear roundtrip (wipes chat for both peers while preserving contact/ratchet)
  const encDmClear = await encryptRatchetPayload(encDmPanic.ratchet, `${DM_CLEAR_PREFIX}99999`, {
    nowMs: day1EarlyMs + 6 * 60 * 60 * 1000,
  });
  const dmClearWrap = createGiftWrappedDm(aliceId.skHex, bobId.pkHex, encDmClear.payload);
  const decDmClear = await decryptRatchetPayload(
    bobRatchetPurgedD1,
    unwrapGiftWrappedDm(dmClearWrap, bobId.skHex).content,
    { nowMs: day1EarlyMs + 6 * 60 * 60 * 1000 }
  );
  assert.equal(decDmClear.ok, true);
  assert.ok(decDmClear.plaintext.startsWith(DM_CLEAR_PREFIX), 'Authenticated remote DM clear must decrypt cleanly');

  // 3-Person Private E2EE Group Room (Alice + Bob + Charlie sharing the exact same invite) + Day+1 4th member Forward Secrecy!
  const charlieId = generateIdentity();
  const daveId = generateIdentity();
  const trioInvite = createRatchetInvite(aliceId, 'Alice', day0Ms, { roomName: 'Trio Segreto' });
  const bobJoinTrio = parseContactInviteOrNpub(trioInvite.inviteCode);
  // Also verify invite parsing survives WhatsApp/Telegram line breaks + surrounding text!
  const wrappedInviteText = `Ecco l'invito:\n${trioInvite.inviteCode.slice(0, 60)}\n  ${trioInvite.inviteCode.slice(60)}\nGrazie!`;
  const charlieJoinTrio = parseContactInviteOrNpub(wrappedInviteText);
  assert.equal(bobJoinTrio.roomId, trioInvite.roomId);
  assert.equal(charlieJoinTrio.roomId, trioInvite.roomId);
  assert.equal(charlieJoinTrio.roomName, 'Trio Segreto');

  // Charlie sends an encrypted group message to both Alice & Bob
  const charlieMsgRaw = encodeRoomPacket({
    t: 'msg',
    r: trioInvite.roomId,
    id: 'm-trio-1',
    n: 'Charlie',
    body: 'Ciao Alice e Bob nella stanza a 3!',
    m: [
      [aliceId.pkHex, 'Alice'],
      [bobId.pkHex, 'Bob'],
      [charlieId.pkHex, 'Charlie'],
    ],
  });
  const charlieEncD0 = await encryptRatchetPayload(charlieJoinTrio.ratchet, charlieMsgRaw, { nowMs: day0Ms });
  const wrapForAlice = createGiftWrappedDm(charlieId.skHex, aliceId.pkHex, charlieEncD0.payload);
  const wrapForBob = createGiftWrappedDm(charlieId.skHex, bobId.pkHex, charlieEncD0.payload);

  const aliceDecTrio = await decryptRatchetPayload(
    trioInvite.ratchet,
    unwrapGiftWrappedDm(wrapForAlice, aliceId.skHex).content,
    { nowMs: day0Ms }
  );
  const bobDecTrio = await decryptRatchetPayload(
    bobJoinTrio.ratchet,
    unwrapGiftWrappedDm(wrapForBob, bobId.skHex).content,
    { nowMs: day0Ms }
  );
  assert.equal(aliceDecTrio.ok, true);
  assert.equal(bobDecTrio.ok, true);
  assert.equal(parseRoomPacket(aliceDecTrio.plaintext).body, 'Ciao Alice e Bob nella stanza a 3!');
  assert.equal(parseRoomPacket(bobDecTrio.plaintext).n, 'Charlie');

  // Day+1: Alice invites 4th member Dave using ONLY Day+1 key -> Dave joins all 3 peers & CANNOT read Day 0!
  const aliceTrioD1 = await advanceRatchetToDay(trioInvite.ratchet, day0 + 1, { purgeGrace: true });
  const day1InviteForDave = createRatchetInvite(aliceId, 'Alice', day1EarlyMs, {
    roomName: 'Trio Segreto',
    existingRoomId: trioInvite.roomId,
    existingRatchet: aliceTrioD1,
    existingPeers: [aliceId.pkHex, bobId.pkHex, charlieId.pkHex],
  });
  const daveJoin = parseContactInviteOrNpub(day1InviteForDave.inviteCode);
  assert.equal(daveJoin.roomId, trioInvite.roomId);
  assert.equal(daveJoin.peers.length, 3, 'Existing room invite must include all current members for instant roster sync');
  const daveCannotReadDay0 = await decryptRatchetPayload(daveJoin.ratchet, charlieEncD0.payload, {
    nowMs: day1EarlyMs + 5 * 60 * 60 * 1000,
  });
  assert.equal(daveCannotReadDay0.ok, false, '4th member invited on Day+1 MUST NOT decrypt Day 0 room messages!');
  const aliceD1GroupEnc = await encryptRatchetPayload(
    aliceTrioD1,
    encodeRoomPacket({ t: 'msg', r: trioInvite.roomId, id: 'm-trio-2', n: 'Alice', body: 'Benvenuto Dave!' }),
    { nowMs: day1EarlyMs + 5 * 60 * 60 * 1000 }
  );
  const daveCanReadDay1 = await decryptRatchetPayload(daveJoin.ratchet, aliceD1GroupEnc.payload, {
    nowMs: day1EarlyMs + 5 * 60 * 60 * 1000,
  });
  assert.equal(daveCanReadDay1.ok, true);
  assert.equal(parseRoomPacket(daveCanReadDay1.plaintext).body, 'Benvenuto Dave!');

  const backupBundle = await encryptBackupBundle({ skHex: aliceId.skHex, nick: 'Alice' }, 'super-secret-pass');
  const decryptedBackup = await decryptBackupBundle(backupBundle, 'super-secret-pass');
  assert.equal(decryptedBackup.skHex, aliceId.skHex);
  await assert.rejects(() => decryptBackupBundle(backupBundle, 'wrong-password'));

  // 14h. Full End-to-End Relay Multiplexing through Blind Proxy (Alice -> Blind Proxy -> Mock Nostr Relay -> Blind Proxy -> Bob)
  const mockRelayWss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise((resolve) => mockRelayWss.once('listening', resolve));
  const mockRelayPort = mockRelayWss.address().port;
  const mockRelayUrl = `ws://127.0.0.1:${mockRelayPort}`;
  const relaySubs = new Map(); // ws -> Set<subId>
  mockRelayWss.on('connection', (rws) => {
    relaySubs.set(rws, new Set());
    rws.on('message', (raw) => {
      const frame = JSON.parse(raw.toString());
      if (frame[0] === 'REQ') {
        relaySubs.get(rws).add(frame[1]);
        rws.send(JSON.stringify(['EOSE', frame[1]]));
      } else if (frame[0] === 'EVENT') {
        const ev = frame[1];
        rws.send(JSON.stringify(['OK', ev.id, true, '']));
        for (const [peerWs, subs] of relaySubs.entries()) {
          if (peerWs.readyState === WebSocket.OPEN) {
            for (const subId of subs) {
              peerWs.send(JSON.stringify(['EVENT', subId, ev]));
            }
          }
        }
      }
    });
    rws.on('close', () => relaySubs.delete(rws));
  });

  const testProxy = createBitchatProxyServer({ allowLocalForTest: true, disableTor: true });
  const testProxyHttp = http.createServer();
  testProxyHttp.on('upgrade', (req, sock, head) => {
    testProxy.wss.handleUpgrade(req, sock, head, (ws) => testProxy.wss.emit('connection', ws, req));
  });
  await new Promise((resolve) => testProxyHttp.listen(0, '127.0.0.1', resolve));
  const testProxyPort = testProxyHttp.address().port;

  try {
    const connectProxyClient = () =>
      new Promise((resolve, reject) => {
        const cws = new WebSocket(`ws://127.0.0.1:${testProxyPort}/ws-bitchat`);
        cws.once('error', reject);
        cws.on('message', function onMsg(d) {
          const m = JSON.parse(d.toString());
          if (m.op === 'status' && m.relays?.[mockRelayUrl]?.state === 'open') {
            cws.off('message', onMsg);
            resolve(cws);
          }
        });
        cws.once('open', () => {
          cws.send(JSON.stringify({ op: 'connect', relays: [mockRelayUrl], strictTor: false }));
        });
      });

    const [aliceProxyWs, bobProxyWs] = await Promise.all([connectProxyClient(), connectProxyClient()]);
    bobProxyWs.send(
      JSON.stringify({ op: 'send', frame: ['REQ', 'inbox-bob', { kinds: [1059], '#p': [bobId.pkHex] }] })
    );

    // Wait briefly for REQ EOSE then Alice publishes an encrypted Gift Wrap DM through the Blind Proxy
    await new Promise((r) => setTimeout(r, 80));
    const liveWrap = createGiftWrappedDm(aliceId.skHex, bobId.pkHex, encD1Second.payload);

    const bobReceivedPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timeout ricezione Gift Wrap via Blind Proxy')), 4000);
      bobProxyWs.on('message', (d) => {
        const m = JSON.parse(d.toString());
        if (m.op === 'relay_msg' && m.frame?.[0] === 'EVENT' && m.frame?.[2]?.id === liveWrap.id) {
          clearTimeout(timer);
          resolve(m.frame[2]);
        }
      });
    });

    aliceProxyWs.send(JSON.stringify({ op: 'send', frame: ['EVENT', liveWrap] }));
    const receivedWrap = await bobReceivedPromise;
    const bobUnwrappedLive = unwrapGiftWrappedDm(receivedWrap, bobId.skHex);
    const bobDecryptedLive = await decryptRatchetPayload(bobRatchetPurgedD1, bobUnwrappedLive.content, {
      nowMs: day1EarlyMs + 6 * 60 * 60 * 1000,
    });
    assert.equal(bobDecryptedLive.ok, true);
    assert.equal(bobDecryptedLive.plaintext, 'Ancora sincronizzati!');

    aliceProxyWs.close();
    bobProxyWs.close();
  } finally {
    testProxy.close();
    testProxyHttp.close();
    mockRelayWss.close();
  }

  // 14i. Zero-Knowledge Telegram DM Alerts (1-click account Kompai + anonymous pairing + live relay EOSE guard + zero-content assertion)
  console.log('14i. BitChat Zero-Knowledge Telegram DM Alerts (EOSE guard, zero-content guarantee, 1-click & anon pairing)...');
  assert.equal(
    toPgSql('INSERT INTO bitchat_tg_alerts (pubkey_hex, manage_token_hash) VALUES (?, ?)', true),
    'INSERT INTO bitchat_tg_alerts (pubkey_hex, manage_token_hash) VALUES ($1, $2)',
    'bitchat_tg_alerts has no id column and must NOT append RETURNING id on PostgreSQL!'
  );

  const { createBitchatDmNotifier } = await import('../server/bitchatDmNotifier.js');
  process.env.TELEGRAM_BOT_TOKEN = '123456:TEST_ARCADE_TOKEN';
  process.env.KOMPAI_TELEGRAM_BOT_TOKEN = '654321:TEST_KOMPAI_TOKEN';

  // (a) Anonymous pairing without Kombat Goals JWT
  const startPairRes = await api('/api/bitchat/alerts/start-pair', {
    method: 'POST',
    body: { pubkeyHex: bobId.pkHex },
  });
  assert.equal(startPairRes.status, 200);
  assert.match(startPairRes.data.pairCode, /^BC-[A-Z0-9]{6}$/);
  assert.ok(startPairRes.data.manageToken.length >= 32);
  const bobManageTok = startPairRes.data.manageToken;

  // Simulate Bob tapping Start in @KombatGoalsArcadebot
  const bcTgCalls = [];
  const bcMockTgFetch = async (url, opts) => {
    bcTgCalls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ ok: true, result: { message_id: bcTgCalls.length } }) };
  };
  const pairUpdateRes = await processTelegramUpdate(
    {
      message: {
        chat: { id: 777888, type: 'private' },
        from: { first_name: 'Bob' },
        text: `/start bitchat_${startPairRes.data.pairCode}`,
      },
    },
    bcMockTgFetch,
    '123456:TEST_ARCADE_TOKEN'
  );
  assert.equal(pairUpdateRes.handled, true);

  // Status with valid manage token -> active=true; wrong token -> active=false (anti-enumeration!)
  const bobAlertStatus = await api(`/api/bitchat/alerts/status?pubkey=${bobId.pkHex}`, {
    headers: { 'X-BitChat-Manage': bobManageTok },
  });
  assert.equal(bobAlertStatus.status, 200);
  assert.equal(bobAlertStatus.data.active, true);
  assert.equal(bobAlertStatus.data.botKind, 'arcade');

  const unauthAlertStatus = await api(`/api/bitchat/alerts/status?pubkey=${bobId.pkHex}`, {
    headers: { 'X-BitChat-Manage': 'wrong-token' },
  });
  assert.equal(unauthAlertStatus.data.active, false, 'Wrong manage token must never reveal alert status');

  // (b) 1-Click account activation uses ONLY the official Kombat Goals bot (@KombatGoalsArcadebot, never Kompai!)
  await db.run('UPDATE users SET telegram_id = ? WHERE username = ?', ['90001', 'sensei']);
  const enableAccRes = await api('/api/bitchat/alerts/enable-account', {
    method: 'POST',
    token: senseiToken,
    body: { pubkeyHex: aliceId.pkHex },
  });
  assert.equal(enableAccRes.status, 200);
  assert.equal(enableAccRes.data.active, true);
  assert.equal(enableAccRes.data.botKind, 'arcade', 'BitChat stealth alerts must always use Kombat Goals bot');
  const aliceManageTok = enableAccRes.data.manageToken;

  // (c) Live Mock Relay Watcher Test: pre-EOSE historical Gift Wrap MUST be ignored, live post-EOSE triggers 1 neutral alert!
  const alertRelayWss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
  await new Promise((resolve) => alertRelayWss.once('listening', resolve));
  const alertRelayUrl = `ws://127.0.0.1:${alertRelayWss.address().port}`;

  const oldHistoricWrap = createGiftWrappedDm(aliceId.skHex, bobId.pkHex, 'OLD MESSAGE MUST NOT ALERT');
  const liveSecretText = 'TOP_SECRET_PAYLOAD_NEVER_LEAK_9911';
  const liveNewWrap = createGiftWrappedDm(aliceId.skHex, bobId.pkHex, liveSecretText);

  const alertTgCalls = [];
  const alertMockFetch = async (url, opts) => {
    alertTgCalls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, json: async () => ({ ok: true, result: { message_id: alertTgCalls.length } }) };
  };

  alertRelayWss.on('connection', (rws) => {
    rws.on('message', (raw) => {
      const frame = JSON.parse(raw.toString());
      if (frame[0] === 'REQ') {
        const subId = frame[1];
        // 1) Replay historical Gift Wrap BEFORE EOSE -> must NOT trigger Telegram alert!
        rws.send(JSON.stringify(['EVENT', subId, oldHistoricWrap]));
        rws.send(JSON.stringify(['EOSE', subId]));
        // 2) Push brand-new live Gift Wrap AFTER EOSE (twice to also test event.id deduplication!)
        setTimeout(() => {
          if (rws.readyState === WebSocket.OPEN) {
            rws.send(JSON.stringify(['EVENT', subId, liveNewWrap]));
            rws.send(JSON.stringify(['EVENT', subId, liveNewWrap]));
          }
        }, 60);
      }
    });
  });

  const liveNotifier = createBitchatDmNotifier({
    relays: [alertRelayUrl],
    disableWatcher: false,
    cooldownMs: 5000,
    customFetch: alertMockFetch,
  });

  try {
    await liveNotifier.refreshFromDb();
    await new Promise((resolve) => setTimeout(resolve, 350));

    assert.equal(alertTgCalls.length, 1, 'Expected EXACTLY 1 stealth Telegram alert (pre-EOSE & duplicate ignored)');
    const sentAlert = alertTgCalls[0];
    assert.ok(sentAlert.url.includes('123456:TEST_ARCADE_TOKEN'), 'Must send via Kombat Goals bot token only');
    assert.equal(sentAlert.body.chat_id, 777888);
    assert.ok(
      sentAlert.body.text.includes('Il suo villaggio è sotto attacco'),
      'Alert must use stealth Kombat Goals village attack wording'
    );
    assert.ok(!sentAlert.body.text.includes(liveSecretText), 'ZERO-KNOWLEDGE: Telegram alert MUST NEVER contain plaintext!');
    assert.ok(!sentAlert.body.text.includes(aliceId.pkHex), 'ZERO-KNOWLEDGE: Telegram alert MUST NEVER leak sender pubkey!');
    assert.ok(!sentAlert.body.text.includes(bobId.pkHex), 'ZERO-KNOWLEDGE: Telegram alert MUST NEVER leak recipient pubkey!');
    assert.ok(
      sentAlert.body.reply_markup?.inline_keyboard?.[0]?.[0]?.url?.endsWith('/?lab=bitchat'),
      'Alert button must deep-link directly to /?lab=bitchat'
    );
  } finally {
    liveNotifier.close();
    alertRelayWss.close();
  }

  // (d) Disable via API (Panic Wipe path) + /mutebitchat via Telegram
  const disableAliceRes = await api('/api/bitchat/alerts/disable', {
    method: 'POST',
    body: { pubkeyHex: aliceId.pkHex, manageToken: aliceManageTok },
  });
  assert.equal(disableAliceRes.status, 200);
  const aliceAfterDisable = await api(`/api/bitchat/alerts/status?pubkey=${aliceId.pkHex}`, {
    headers: { 'X-BitChat-Manage': aliceManageTok },
  });
  assert.equal(aliceAfterDisable.data.active, false);

  await processTelegramUpdate(
    { message: { chat: { id: 777888, type: 'private' }, from: { first_name: 'Bob' }, text: '/mutebitchat' } },
    bcMockTgFetch,
    '123456:TEST_ARCADE_TOKEN'
  );
  const bobAfterMute = await api(`/api/bitchat/alerts/status?pubkey=${bobId.pkHex}`, {
    headers: { 'X-BitChat-Manage': bobManageTok },
  });
  assert.equal(bobAfterMute.data.active, false, '/mutebitchat must remove Bob alerts cleanly');

  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.KOMPAI_TELEGRAM_BOT_TOKEN;
  delete process.env.BITCHAT_DISABLE_TOR;
  delete process.env.BITCHAT_DISABLE_NOTIFIER;

  console.log('\nALL BACKEND, DOWNGRADE, LIVE PVP, STRESS (5x CONCURRENT 1v1), RUSSIAN 14G, ONLINENOTE ANTI-LEAK, KOMPAI & BITCHAT TOR/E2EE TESTS PASSED!');
} finally {
  server.close();
  try {
    await db.close();
  } catch {}
  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
  } catch {}
}
