// ============================================================================
// KOMPAI — SHARED TELEGRAM ASSISTANT & REMINDER ENGINE
// Pure Web-Standard ESM: runs identically in Node.js 24 (Express / Tests)
// and Cloudflare Workers (24/7 zero-sleep Webhook + 1-min Cron).
// ============================================================================

const PAIR_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SNOOZE_MS = 10 * 60 * 1000;

export const YES_RE = /^(s[iì]+|yes|y|ok|fatto|completata|completato|done|✅|👍)$/i;
export const NO_RE = /^(no|n|nope|non ancora|not yet|❌|👎)$/i;
export const DEL_RE = /^(elimina|cancella|delete|rimuovi|🗑️?)$/i;

export const KOMPAI_HELP =
  '📝 <b>Kompai — Comandi</b>\n\n' +
  '/promemoria [oggi|domani|GG/MM|AAAA-MM-GG] [HH:MM] testo\n' +
  '  es. <code>/promemoria 15:30 Comprare il pane</code>\n' +
  '  es. <code>/promemoria domani 9:00 Chiamare Marco</code>\n' +
  '/oggi — riepilogo delle attività di oggi\n' +
  '/domani — impegni di domani\n\n' +
  'Ai promemoria rispondi con i pulsanti o scrivendo «sì», «no» o «elimina».\n' +
  'Per rimandare: «ricordamelo tra 20 minuti», «tra 1 ora» o «alle 18:30».';

export function makePairCode() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += PAIR_ALPHABET[b % PAIR_ALPHABET.length];
  return out;
}

export function randomToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sha256Hex(str) {
  const data = new TextEncoder().encode(String(str));
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeKompaiWebhookSecret(botToken) {
  if (!botToken) return '';
  const data = new TextEncoder().encode(`kompai-webhook:${botToken}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  let bin = '';
  for (const b of new Uint8Array(digest)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function todayIn(tz = 'Europe/Rome', offsetDays = 0, nowMs = Date.now()) {
  const d = new Date(nowMs + offsetDays * 86400000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function localParts(tz = 'Europe/Rome', nowMs = Date.now()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(new Date(nowMs)).map((p) => [p.type, p.value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour === '24' ? '00' : parts.hour}:${parts.minute}`,
  };
}

export function dateLabelIt(date) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('it-IT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

export function zonedToUtc(date, time, tz = 'Europe/Rome') {
  const guess = new Date(`${date}T${time}:00Z`);
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(guess)
      .map((x) => [x.type, x.value])
  );
  const asLocal = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return new Date(guess.getTime() - (asLocal - guess.getTime()));
}

export function parseSnooze(raw, tz = 'Europe/Rome', nowMs = Date.now()) {
  const t = String(raw || '')
    .toLowerCase()
    .replace(/^\/(snooze|rimanda|ricorda)(@\w+)?\s*/, '')
    .trim();
  const isSnooze =
    /^(ricordamelo|ricordami|rimanda|rimandalo|posticipa|tra|fra|alle|ore|\d)/.test(t) ||
    /^\/(snooze|rimanda|ricorda)/i.test(String(raw || ''));
  if (!isSnooze) return null;

  let m = t.match(/(?:tra|fra)\s+(\d{1,4}|un|una|mezz)\s*('?ora|ore|h|minuti|minuto|min|m)?/);
  if (m) {
    const n = m[1] === 'un' || m[1] === 'una' ? 1 : m[1] === 'mezz' ? 30 : Number(m[1]);
    const unit = m[2] ?? 'min';
    const mins = m[1] === 'mezz' ? 30 : /ora|ore|h/.test(unit) ? n * 60 : n;
    if (!mins || mins > 7 * 24 * 60) return { error: 'Durata non valida.' };
    return { until: new Date(nowMs + mins * 60000) };
  }

  m = t.match(/(?:alle|ore)?\s*(\d{1,2})(?:[:.](\d{2}))?\s*$/);
  if (m && /alle|ore|[:.]/.test(t)) {
    const h = Number(m[1]);
    const mi = Number(m[2] ?? 0);
    if (h > 23 || mi > 59) return { error: 'Orario non valido.' };
    const hhmm = `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
    let until = zonedToUtc(todayIn(tz, 0, nowMs), hhmm, tz);
    if (until.getTime() <= nowMs) until = zonedToUtc(todayIn(tz, 1, nowMs), hhmm, tz);
    return { until };
  }

  return null;
}

export function parseReminder(raw, tz = 'Europe/Rome', nowMs = Date.now()) {
  const tokens = String(raw || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  let date = todayIn(tz, 0, nowMs);
  let time = null;
  const rest = [];
  const year = Number(date.slice(0, 4));

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const low = t.toLowerCase();
    if (low === 'oggi') {
      date = todayIn(tz, 0, nowMs);
      continue;
    }
    if (low === 'domani') {
      date = todayIn(tz, 1, nowMs);
      continue;
    }
    if (low === 'dopodomani') {
      date = todayIn(tz, 2, nowMs);
      continue;
    }
    let m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      date = `${m[1]}-${m[2]}-${m[3]}`;
      continue;
    }
    m = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
    if (m) {
      const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : year;
      date = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
      continue;
    }
    m = t.match(/^(\d{1,2})[:.](\d{2})$/);
    if (m && Number(m[1]) < 24 && Number(m[2]) < 60) {
      time = `${m[1].padStart(2, '0')}:${m[2]}`;
      if (/^(alle|ore)$/i.test(rest[rest.length - 1] ?? '')) rest.pop();
      continue;
    }
    rest.push(t);
  }

  const title = rest.join(' ').trim();
  if (!title) return { error: 'Scrivi anche il testo del promemoria.' };
  if (title.length > 300) return { error: 'Testo troppo lungo (max 300 caratteri).' };
  if (Number.isNaN(new Date(`${date}T12:00:00Z`).getTime())) return { error: 'Data non valida.' };
  return { date, time, title };
}

export function formatRecap(dateLabel, tasks) {
  if (!tasks || tasks.length === 0) {
    return `📅 <b>${escapeHtml(dateLabel)}</b>\n\nNessuna attività per questo giorno.`;
  }
  const lines = tasks.map((t) => {
    const icon = t.completed ? '✅' : '❌';
    const time = t.due_time ? ` <i>(${String(t.due_time).slice(0, 5)})</i>` : '';
    return `${icon} ${escapeHtml(t.title)}${time}`;
  });
  const done = tasks.filter((t) => Boolean(t.completed)).length;
  const left = tasks.length - done;
  return [
    `📅 <b>${escapeHtml(dateLabel)}</b>`,
    '',
    ...lines,
    '',
    left === 0
      ? `🎉 Tutto completato (${done}/${tasks.length})`
      : `Rimanenti: <b>${left}</b> su ${tasks.length}`,
  ].join('\n');
}

export async function callKompaiTelegram(method, payload, botToken, customFetch = fetch) {
  if (!botToken) throw new Error('KOMPAI_TELEGRAM_BOT_TOKEN is not configured');
  const res = await customFetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`[${res.status}]: ${text}`);
  }
  const json = JSON.parse(text);
  if (json.ok === false) {
    throw new Error(`[telegram]: ${json.description ?? text}`);
  }
  return json.result;
}

export async function getKompaiBotUsername(botToken, customFetch = fetch) {
  if (!botToken) return null;
  try {
    const me = await callKompaiTelegram('getMe', {}, botToken, customFetch);
    return me?.username ?? null;
  } catch {
    return null;
  }
}

export async function handleKompaiUpdate(update, { db, botToken, customFetch = fetch, nowMs = Date.now() }) {
  if (!update || typeof update.update_id !== 'number') {
    return { ok: true, ignored: 'invalid_update' };
  }

  const tg = (method, payload) => callKompaiTelegram(method, payload, botToken, customFetch);

  // Idempotency guard against Telegram webhook retries
  try {
    await db.run('INSERT INTO telegram_updates (update_id) VALUES (?)', [update.update_id]);
  } catch {
    return { ok: true, ignored: 'duplicate' };
  }

  const stripButtons = (chatId, messageId) =>
    messageId
      ? tg('editMessageReplyMarkup', {
          chat_id: chatId,
          message_id: messageId,
          reply_markup: { inline_keyboard: [] },
        }).catch(() => {})
      : Promise.resolve();

  async function applyAnswer(taskId, userId, chatId, verb) {
    const task = await db.get('SELECT id, title FROM daily_tasks WHERE id = ? AND user_id = ?', [
      taskId,
      userId,
    ]);
    if (!task) return null;

    const prompts = await db.all(
      'SELECT id, message_id FROM telegram_prompts WHERE task_id = ? AND user_id = ? AND answered = 0',
      [taskId, userId]
    );
    for (const p of prompts ?? []) {
      await stripButtons(chatId, p.message_id);
    }
    await db.run('UPDATE telegram_prompts SET answered = 1 WHERE task_id = ? AND user_id = ?', [
      taskId,
      userId,
    ]);

    const title = escapeHtml(task.title);
    const nowIso = new Date(nowMs).toISOString();
    if (verb === 'del') {
      await db.run('DELETE FROM daily_tasks WHERE id = ? AND user_id = ?', [taskId, userId]);
      return `🗑️ <b>${title}</b> eliminata.`;
    }
    if (verb === 'done') {
      await db.run(
        'UPDATE daily_tasks SET completed = 1, completed_at = ?, snoozed_until = NULL, updated_at = ? WHERE id = ? AND user_id = ?',
        [nowIso, nowIso, taskId, userId]
      );
      return `✅ <b>${title}</b> segnata come completata.`;
    }
    const snoozeIso = new Date(nowMs + SNOOZE_MS).toISOString();
    await db.run(
      'UPDATE daily_tasks SET completed = 0, completed_at = NULL, snoozed_until = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      [snoozeIso, nowIso, taskId, userId]
    );
    return `❌ <b>${title}</b> resta da completare. Te la ricordo tra 10 minuti ⏳`;
  }

  const cb = update.callback_query;
  const msg = update.message ?? update.edited_message;

  // ---- Inline button callback (STRICTLY private chats only!) ----
  if (cb) {
    const chat = cb.message?.chat;
    const chatId = chat?.id;
    if (chat?.type && chat.type !== 'private') {
      await tg('answerCallbackQuery', { callback_query_id: cb.id }).catch(() => {});
      return { ok: true, ignored: 'non_private_callback' };
    }
    const [verb, taskId] = String(cb.data ?? '').split(':');
    if (chatId) await stripButtons(chatId, cb.message?.message_id);
    if (chatId && taskId && (verb === 'done' || verb === 'todo' || verb === 'del')) {
      const profile = await db.get('SELECT user_id FROM kompai_profiles WHERE telegram_chat_id = ?', [chatId]);
      const reply = profile ? await applyAnswer(taskId, profile.user_id, chatId, verb) : null;
      await tg('answerCallbackQuery', {
        callback_query_id: cb.id,
        text: reply ? 'Fatto' : 'Promemoria non più disponibile',
      }).catch(() => {});
      if (reply) await tg('sendMessage', { chat_id: chatId, text: reply, parse_mode: 'HTML' });
      return { ok: true, handled: `callback:${verb}` };
    }
    await tg('answerCallbackQuery', { callback_query_id: cb.id }).catch(() => {});
    return { ok: true, handled: 'callback_noop' };
  }

  const chat = msg?.chat;
  const chatId = chat?.id;
  if (!chatId) return { ok: true, ignored: 'no_chat' };

  // STRICT PRIVACY: Kompai NEVER prints personal reminders or accepts commands in group chats!
  if (chat.type && chat.type !== 'private') {
    return { ok: true, ignored: 'non_private_chat' };
  }

  const text = String(msg?.text ?? '').trim();
  if (!text) return { ok: true, ignored: 'empty_text' };

  // ---- /start <pair_code> ----
  if (text.startsWith('/start')) {
    const code = text.split(/\s+/)[1]?.toUpperCase();
    if (code) {
      const targetProfile = await db.get(
        'SELECT user_id, telegram_chat_id FROM kompai_profiles WHERE pair_code = ?',
        [code]
      );
      if (targetProfile) {
        // SECURITY: Prevent stealing/overwriting a Telegram chat already bound to ANOTHER account!
        const existingOwner = await db.get(
          'SELECT user_id FROM kompai_profiles WHERE telegram_chat_id = ?',
          [chatId]
        );
        if (existingOwner && Number(existingOwner.user_id) !== Number(targetProfile.user_id)) {
          await tg('sendMessage', {
            chat_id: chatId,
            text: '⚠️ Questo account Telegram è già collegato a un altro profilo. Scollegalo prima da quel profilo.',
            parse_mode: 'HTML',
          });
          return { ok: true, handled: 'pair_conflict' };
        }
        // Also prevent another chat from hijacking a profile that already has a different chat linked
        if (
          targetProfile.telegram_chat_id !== null &&
          targetProfile.telegram_chat_id !== undefined &&
          Number(targetProfile.telegram_chat_id) !== Number(chatId)
        ) {
          await tg('sendMessage', {
            chat_id: chatId,
            text: '⚠️ Questo codice appartiene a un profilo già collegato a un altro Telegram.',
            parse_mode: 'HTML',
          });
          return { ok: true, handled: 'pair_profile_taken' };
        }

        await db.run(
          'UPDATE kompai_profiles SET telegram_chat_id = ?, telegram_username = ? WHERE user_id = ?',
          [chatId, msg?.from?.username ?? null, targetProfile.user_id]
        );
        await tg('sendMessage', {
          chat_id: chatId,
          text: '🔗 <b>Collegamento riuscito!</b>\n\n' + KOMPAI_HELP,
          parse_mode: 'HTML',
        });
        return { ok: true, handled: 'paired' };
      }
    }

    await tg('sendMessage', {
      chat_id: chatId,
      text: '👋 Ciao! Per collegarti, apri OnlineNote nei Lab dell’app e premi <b>Collega Telegram</b>.',
      parse_mode: 'HTML',
    });
    return { ok: true, handled: 'start_unpaired' };
  }

  const profile = await db.get(
    'SELECT user_id, timezone FROM kompai_profiles WHERE telegram_chat_id = ?',
    [chatId]
  );
  if (!profile) {
    await tg('sendMessage', {
      chat_id: chatId,
      text: 'Questo account non è ancora collegato. Apri OnlineNote nell’app e premi «Collega Telegram».',
    });
    return { ok: true, handled: 'not_linked' };
  }

  const userId = profile.user_id;
  const tz = profile.timezone || 'Europe/Rome';

  // ---- /promemoria ----
  const addMatch = text.match(/^\/(promemoria|task|nuovo|add|reminder)(?:@\w+)?(?:\s+([\s\S]*))?$/i);
  if (addMatch) {
    const args = (addMatch[2] ?? '').trim();
    if (!args) {
      await tg('sendMessage', { chat_id: chatId, text: KOMPAI_HELP, parse_mode: 'HTML' });
      return { ok: true, handled: 'add_help' };
    }
    const parsed = parseReminder(args, tz, nowMs);
    if ('error' in parsed) {
      await tg('sendMessage', {
        chat_id: chatId,
        text: `⚠️ ${parsed.error}\n\n${KOMPAI_HELP}`,
        parse_mode: 'HTML',
      });
      return { ok: true, handled: 'add_invalid' };
    }
    const id = crypto.randomUUID();
    const nowIso = new Date(nowMs).toISOString();
    await db.run(
      `INSERT INTO daily_tasks (id, user_id, task_date, title, due_time, completed, position, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?)`,
      [id, userId, parsed.date, parsed.title, parsed.time, nowIso, nowIso]
    );
    await tg('sendMessage', {
      chat_id: chatId,
      text:
        `📌 Promemoria aggiunto\n\n<b>${escapeHtml(parsed.title)}</b>\n🗓️ ${escapeHtml(dateLabelIt(parsed.date))}` +
        (parsed.time ? `\n⏰ ore ${parsed.time} — ti scrivo a quell'ora` : '\n(senza orario: nessun avviso automatico)'),
      parse_mode: 'HTML',
    });
    return { ok: true, handled: 'add_ok', taskId: id };
  }

  // ---- /oggi, /domani ----
  const isTomorrow = /^\/(domani|tomorrow)\b/i.test(text);
  if (isTomorrow || /^\/(oggi|today|recap)\b/i.test(text)) {
    const date = todayIn(tz, isTomorrow ? 1 : 0, nowMs);
    const tasks = await db.all(
      `SELECT id, title, due_time, completed
       FROM daily_tasks
       WHERE user_id = ? AND task_date = ?
       ORDER BY CASE WHEN due_time IS NULL THEN 1 ELSE 0 END ASC, due_time ASC, created_at ASC`,
      [userId, date]
    );
    await tg('sendMessage', {
      chat_id: chatId,
      text: formatRecap(dateLabelIt(date), tasks ?? []),
      parse_mode: 'HTML',
    });
    return { ok: true, handled: isTomorrow ? 'domani' : 'oggi' };
  }

  // ---- Natural snooze ("ricordamelo tra 20 minuti" / "alle 18:30") ----
  const snooze = parseSnooze(text, tz, nowMs);
  if (snooze) {
    let taskId = null;
    const openPrompt = await db.get(
      `SELECT task_id FROM telegram_prompts
       WHERE chat_id = ? AND user_id = ? AND answered = 0
       ORDER BY created_at DESC LIMIT 1`,
      [chatId, userId]
    );
    taskId = openPrompt?.task_id ?? null;
    if (!taskId) {
      const lastReminded = await db.get(
        `SELECT id FROM daily_tasks
         WHERE user_id = ? AND completed = 0 AND reminded_at IS NOT NULL
         ORDER BY reminded_at DESC LIMIT 1`,
        [userId]
      );
      taskId = lastReminded?.id ?? null;
    }

    let reply = 'Non ho promemoria a cui riferire questa richiesta.';
    if ('error' in snooze) {
      reply = `⚠️ ${snooze.error}`;
    } else if (taskId) {
      const task = await db.get('SELECT id, title FROM daily_tasks WHERE id = ? AND user_id = ?', [
        taskId,
        userId,
      ]);
      if (task) {
        const prompts = await db.all(
          'SELECT id, message_id FROM telegram_prompts WHERE task_id = ? AND user_id = ? AND answered = 0',
          [taskId, userId]
        );
        for (const p of prompts ?? []) await stripButtons(chatId, p.message_id);
        await db.run('UPDATE telegram_prompts SET answered = 1 WHERE task_id = ? AND user_id = ?', [
          taskId,
          userId,
        ]);
        const nowIso = new Date(nowMs).toISOString();
        await db.run(
          'UPDATE daily_tasks SET completed = 0, completed_at = NULL, snoozed_until = ?, updated_at = ? WHERE id = ? AND user_id = ?',
          [snooze.until.toISOString(), nowIso, taskId, userId]
        );
        const hhmm = new Intl.DateTimeFormat('it-IT', {
          timeZone: tz,
          hour: '2-digit',
          minute: '2-digit',
        }).format(snooze.until);
        reply = `⏰ Ok! Ti ricordo <b>${escapeHtml(task.title)}</b> alle ${hhmm}.`;
      }
    }
    await tg('sendMessage', { chat_id: chatId, text: reply, parse_mode: 'HTML' });
    return { ok: true, handled: 'snooze' };
  }

  // ---- Plain YES / NO / DELETE reply to latest prompt ----
  const verb = YES_RE.test(text) ? 'done' : NO_RE.test(text) ? 'todo' : DEL_RE.test(text) ? 'del' : null;
  if (verb) {
    const prompt = await db.get(
      `SELECT id, task_id FROM telegram_prompts
       WHERE chat_id = ? AND user_id = ? AND answered = 0
       ORDER BY created_at DESC LIMIT 1`,
      [chatId, userId]
    );
    const reply = prompt ? await applyAnswer(prompt.task_id, userId, chatId, verb) : null;
    await tg('sendMessage', {
      chat_id: chatId,
      text: reply ?? 'Non ho promemoria in sospeso a cui riferire questa risposta.',
      parse_mode: 'HTML',
    });
    return { ok: true, handled: `reply:${verb}` };
  }

  await tg('sendMessage', { chat_id: chatId, text: KOMPAI_HELP, parse_mode: 'HTML' });
  return { ok: true, handled: 'help' };
}

export async function runKompaiReminders({ db, botToken, customFetch = fetch, nowMs = Date.now() }) {
  if (!botToken) return { ok: false, sent: 0, error: 'KOMPAI_TELEGRAM_BOT_TOKEN not configured' };
  const tg = (method, payload) => callKompaiTelegram(method, payload, botToken, customFetch);

  const profiles = await db.all(
    'SELECT user_id, telegram_chat_id, timezone FROM kompai_profiles WHERE telegram_chat_id IS NOT NULL'
  );

  let sent = 0;
  const nowIso = new Date(nowMs).toISOString();
  const snoozeCutoffIso = new Date(nowMs + 30_000).toISOString();

  for (const profile of profiles ?? []) {
    const tz = profile.timezone || 'Europe/Rome';
    const { date, time } = localParts(tz, nowMs);

    const dueTasks = await db.all(
      `SELECT id, title, due_time FROM daily_tasks
       WHERE user_id = ? AND task_date = ? AND completed = 0
         AND reminded_at IS NULL AND due_time IS NOT NULL AND due_time <= ?`,
      [profile.user_id, date, `${time}:59`]
    );

    const snoozed = await db.all(
      `SELECT id, title, due_time FROM daily_tasks
       WHERE user_id = ? AND completed = 0
         AND snoozed_until IS NOT NULL AND snoozed_until <= ?`,
      [profile.user_id, snoozeCutoffIso]
    );

    const seen = new Set();
    const tasks = [...(dueTasks ?? []), ...(snoozed ?? [])].filter((t) =>
      seen.has(t.id) ? false : (seen.add(t.id), true)
    );

    for (const task of tasks) {
      try {
        const oldPrompts = await db.all(
          'SELECT id, message_id FROM telegram_prompts WHERE task_id = ? AND user_id = ? AND answered = 0',
          [task.id, profile.user_id]
        );
        for (const p of oldPrompts ?? []) {
          if (p.message_id) {
            await tg('editMessageReplyMarkup', {
              chat_id: profile.telegram_chat_id,
              message_id: p.message_id,
              reply_markup: { inline_keyboard: [] },
            }).catch(() => {});
          }
          await db.run('UPDATE telegram_prompts SET answered = 1 WHERE id = ?', [p.id]);
        }

        const sentMsg = await tg('sendMessage', {
          chat_id: profile.telegram_chat_id,
          text:
            `⏰ <b>Promemoria</b>\n\n<b>${escapeHtml(task.title)}</b>` +
            (task.due_time ? ` — ore ${String(task.due_time).slice(0, 5)}` : '') +
            `\n\nL'hai completata?`,
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [
              [
                { text: '✅ Sì', callback_data: `done:${task.id}` },
                { text: '❌ No', callback_data: `todo:${task.id}` },
                { text: '🗑️ Elimina', callback_data: `del:${task.id}` },
              ],
            ],
          },
        });

        await db.run(
          'UPDATE daily_tasks SET reminded_at = ?, snoozed_until = NULL, updated_at = ? WHERE id = ? AND user_id = ?',
          [nowIso, nowIso, task.id, profile.user_id]
        );
        await db.run(
          `INSERT INTO telegram_prompts (id, user_id, chat_id, task_id, message_id, answered, created_at)
           VALUES (?, ?, ?, ?, ?, 0, ?)`,
          [crypto.randomUUID(), profile.user_id, profile.telegram_chat_id, task.id, sentMsg?.message_id ?? null, nowIso]
        );
        sent += 1;
      } catch (err) {
        console.error('[KOMPAI REMINDERS] send failed', task.id, err?.message || err);
      }
    }
  }

  return { ok: true, sent };
}
