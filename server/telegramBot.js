import crypto from 'node:crypto';
import { ARCHETYPES } from '../shared/constants.js';
import { getClanFeed, getLeaderboard } from './gameLogic.js';

const DEFAULT_PUBLIC_URL = 'https://kombat-goals.onrender.com';

let cachedBotUsername = process.env.TELEGRAM_BOT_USERNAME || '';
let webhookConfigured = false;

function getBotToken() {
  return String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
}

export function getPublicBaseUrl() {
  return String(process.env.PUBLIC_URL || DEFAULT_PUBLIC_URL)
    .trim()
    .replace(/\/+$/, '');
}

export function getTelegramWebhookSecret(token = getBotToken()) {
  if (!token) return '';
  const salt = process.env.KOMBAT_SECRET || 'kombat-goals-tg-secret-v1';
  return crypto.createHmac('sha256', salt).update(token).digest('hex').slice(0, 48);
}

export function isTelegramBotConfigured() {
  return Boolean(getBotToken());
}

export function getTelegramBotStatus() {
  return {
    configured: isTelegramBotConfigured(),
    webhookReady: webhookConfigured,
    username: cachedBotUsername || null,
  };
}

function escapeHtml(text) {
  return String(text || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

async function callTelegramApi(method, payload = {}, customFetch = fetch, token = getBotToken()) {
  if (!token) return { ok: false, description: 'TELEGRAM_BOT_TOKEN not configured' };
  const res = await customFetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

function makeLaunchButton(label, targetPath = '/', isPrivate = true) {
  const baseUrl = getPublicBaseUrl();
  const fullUrl = `${baseUrl}${targetPath.startsWith('/') ? targetPath : `/${targetPath}`}`;
  if (isPrivate) {
    return { text: label, web_app: { url: fullUrl } };
  }
  // Telegram forbids `web_app` buttons in group chats — use direct t.me Mini App link or web URL!
  if (cachedBotUsername && targetPath === '/') {
    return { text: label, url: `https://t.me/${cachedBotUsername}/play` };
  }
  return { text: label, url: fullUrl };
}

function makeInstallButton(label = '📲 INSTALLA APP UFFICIALE') {
  return { text: label, url: `${getPublicBaseUrl()}/?install=1` };
}

async function buildRankMessage(isPrivate) {
  const players = (await getLeaderboard('kombatScore')).slice(0, 10);
  const medals = { 1: '🥇', 2: '🥈', 3: '🥉' };

  const lines = [
    '🏆 <b>KOMBAT GOALS — CLASSIFICA LIVE</b>',
    '<i>Aggiornata in tempo reale dal torneo ufficiale</i>',
    '',
  ];

  if (players.length === 0) {
    lines.push('Nessun guerriero ancora registrato. Apri l’Arena e conquista il 1° posto!');
  } else {
    for (const p of players) {
      const pos = medals[p.position] || `#${p.position}`;
      const tag = p.isBot ? ' <code>CPU</code>' : '';
      const streak = p.streak > 0 ? ` 🔥${p.streak}` : '';
      lines.push(
        `${pos} <b>${escapeHtml(p.displayName)}</b>${tag} — <b>${p.kombatScore} PT</b>\n` +
          `   └ ${escapeHtml(p.stats.rank.badge)} ⚡${p.stats.powerLevel} PWR • ${p.goalsCompleted}✓${streak} • ${p.pvpWins}W-${p.pvpLosses}L`
      );
    }
  }

  return {
    text: lines.join('\n'),
    reply_markup: {
      inline_keyboard: [
        [makeLaunchButton('🕹 APRI GIOCO', '/', isPrivate)],
        [
          { text: '🔄 AGGIORNA', callback_data: 'cmd_rank' },
          { text: '📢 FEED CLAN', callback_data: 'cmd_feed' },
        ],
      ],
    },
  };
}

async function buildFeedMessage(isPrivate) {
  const feed = await getClanFeed(null, 6);
  const lines = [
    '📢 <b>FEED DEL CLAN — ULTIME IMPRESE</b>',
    '<i>Obiettivi completati, potenziamenti e downgrade in tempo reale</i>',
    '',
  ];

  if (feed.length === 0) {
    lines.push('Ancora nessuna attività. Completa il tuo primo obiettivo per aprire le danze!');
  } else {
    for (const ev of feed) {
      const arch = ARCHETYPES[ev.archetype] || ARCHETYPES.scorch_wraith;
      const isBad = ev.type === 'downgrade' || ev.type === 'goal_failed';
      const icon = isBad ? '💀' : ev.type === 'upgrade_bought' ? '⚡' : ev.type === 'pvp_win' ? '⚔' : '✅';
      const delta =
        ev.points_delta > 0
          ? ` <b>(+${ev.points_delta} KP)</b>`
          : ev.points_delta < 0
            ? ` <b>(${ev.points_delta} KP)</b>`
            : '';
      const reacts =
        ev.respectCount > 0 || ev.shameCount > 0
          ? `  [🔥${ev.respectCount} | 💀${ev.shameCount}]`
          : '';
      lines.push(
        `${icon} <b>${escapeHtml(ev.displayName)}</b> <i>(${escapeHtml(arch.name)})</i>${delta}\n` +
          `   ${escapeHtml(ev.title)}${reacts}`
      );
    }
  }

  return {
    text: lines.join('\n'),
    reply_markup: {
      inline_keyboard: [
        [makeLaunchButton('🕹 APRI GIOCO', '/', isPrivate)],
        [
          { text: '🔄 AGGIORNA', callback_data: 'cmd_feed' },
          { text: '🏆 CLASSIFICA', callback_data: 'cmd_rank' },
        ],
      ],
    },
  };
}

function buildWelcomeMessage(firstName, isPrivate) {
  const hi = firstName ? `, <b>${escapeHtml(firstName)}</b>` : '';
  const text = [
    `🔥 <b>KOMBAT GOALS — NEON ARCADE 16-BIT</b>`,
    `Benvenuto nell'Arena${hi}!`,
    '',
    '🎯 <b>Completa obiettivi reali</b> (studio, palestra, lavoro) per guadagnare <b>KP</b> e potenziare il tuo guerriero.',
    '💀 <b>Buchi una scadenza?</b> Penalità e rischio <b>DOWNGRADE</b> immediato.',
    '⚔ <b>Sfida gli amici in PvP Live</b> in tempo reale con i vostri personaggi potenziati!',
    '',
    '<b>Comandi rapidi in chat:</b>',
    '• /play — Apri subito il gioco',
    '• /rank — Classifica live del Clan',
    '• /feed — Ultime imprese e downgrade',
    '• /sfida — Lancia una sfida PvP Live',
    '• /install — Salva la vera icona neon in Home',
    '• /rules — Regole del torneo',
  ].join('\n');

  return {
    text,
    reply_markup: {
      inline_keyboard: [
        [makeLaunchButton('🕹 GIOCA ORA (SCHERMO INTERO)', '/', isPrivate)],
        [makeInstallButton('📲 INSTALLA APP UFFICIALE (ICONA HOME)')],
        [
          { text: '🏆 CLASSIFICA', callback_data: 'cmd_rank' },
          { text: '📢 FEED CLAN', callback_data: 'cmd_feed' },
          { text: '📖 REGOLE', callback_data: 'cmd_rules' },
        ],
      ],
    },
  };
}

function buildChallengeMessage(senderName, roomCode, isPrivate) {
  const cleanCode = (roomCode || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 14);
  const challenger = senderName ? `<b>${escapeHtml(senderName)}</b>` : 'Un guerriero';

  if (cleanCode) {
    return {
      text: [
        `⚔ <b>SFIDA PVP LIVE — STANZA ${escapeHtml(cleanCode)}</b>`,
        '',
        `${challenger} ti sta aspettando nell'Arena!`,
        `Tocca il pulsante qui sotto per entrare direttamente nella stanza <code>${escapeHtml(cleanCode)}</code> e combattere live.`,
      ].join('\n'),
      reply_markup: {
        inline_keyboard: [
          [makeLaunchButton(`⚔ ENTRA IN STANZA ${cleanCode}`, `/?room=${encodeURIComponent(cleanCode)}`, isPrivate)],
          [makeInstallButton('📲 APRI NEL BROWSER / APP UFFICIALE')],
        ],
      },
    };
  }

  return {
    text: [
      `⚔ <b>SFIDA PVP LIVE IN ARENA!</b>`,
      '',
      `${challenger} ha lanciato una sfida!`,
      '1. Apri l’Arena PvP Live e crea una stanza (es. <code>MK-4821</code>).',
      '2. Condividi il codice o scrivi <code>/sfida MK-4821</code> direttamente in chat!',
    ].join('\n'),
    reply_markup: {
      inline_keyboard: [
        [makeLaunchButton('⚔ APRI ARENA PVP LIVE', '/?mode=pvp', isPrivate)],
        [{ text: '🏆 VEDI RIVALI IN CLASSIFICA', callback_data: 'cmd_rank' }],
      ],
    },
  };
}

function buildInstallMessage() {
  return {
    text: [
      '📲 <b>INSTALLA LA VERA APP KOMBAT GOALS</b>',
      '',
      'Per avere la <b>vera icona neon K</b> in Home, schermo intero reale e <b>zero barra "Chiudi" di Telegram</b>:',
      '',
      '1️⃣ Tocca il pulsante qui sotto per aprire il link ufficiale in <b>Safari</b> (iPhone) o <b>Chrome</b> (Android).',
      '2️⃣ Su <b>iPhone</b>: tocca <b>⬆ Condividi</b> → <b>＋ Aggiungi alla schermata Home</b>.',
      '3️⃣ Su <b>Android</b>: tocca il tasto verde <b>⚡ INSTALLA ORA (1-TAP)</b>!',
    ].join('\n'),
    reply_markup: {
      inline_keyboard: [[makeInstallButton('🚀 APRI IN SAFARI / CHROME E INSTALLA')]],
    },
  };
}

function buildRulesMessage(isPrivate) {
  return {
    text: [
      '📖 <b>REGOLE DI KOMBAT GOALS</b>',
      '',
      '1️⃣ <b>Dichiara i tuoi obiettivi reali</b> con una scadenza (Oggi, Domani, Settimana, Mese).',
      '2️⃣ <b>Completali</b> per guadagnare <b>Kombat Points (KP)</b>, Streak e Rank.',
      '3️⃣ <b>Potenzia il tuo guerriero nel Dojo</b>: Stats, Arma al Plasma, Aura, Overdrive e Mantello Elder God.',
      '4️⃣ <b>Buchi una scadenza?</b> Perdi KP, azzeri la streak e subisci un <b>DOWNGRADE automatico</b>!',
      '5️⃣ <b>Arena PvP Live:</b> le battaglie danno <b>0 KP</b> (solo gloria e vittorie in classifica) — il tuo personaggio diventa forte SOLO mantenendo la parola nella vita reale!',
    ].join('\n'),
    reply_markup: {
      inline_keyboard: [
        [makeLaunchButton('🕹 ENTRA NELL’ARENA', '/', isPrivate)],
        [makeInstallButton('📲 INSTALLA APP UFFICIALE')],
      ],
    },
  };
}

export async function processTelegramUpdate(update, customFetch = fetch, token = getBotToken()) {
  if (!update || typeof update !== 'object') return { handled: false };

  // 1. Handle inline keyboard button clicks (callback_query)
  if (update.callback_query) {
    const cq = update.callback_query;
    const chatId = cq.message?.chat?.id;
    const isPrivate = cq.message?.chat?.type === 'private';
    const data = String(cq.data || '');

    // Always answer callback_query to clear Telegram's loading spinner immediately
    await callTelegramApi('answerCallbackQuery', { callback_query_id: cq.id }, customFetch, token).catch(() => {});
    if (!chatId) return { handled: true, kind: 'callback_no_chat' };

    let reply = null;
    if (data === 'cmd_rank') reply = await buildRankMessage(isPrivate);
    else if (data === 'cmd_feed') reply = await buildFeedMessage(isPrivate);
    else if (data === 'cmd_rules') reply = buildRulesMessage(isPrivate);
    else if (data === 'cmd_install') reply = buildInstallMessage();
    else if (data === 'cmd_play') reply = buildWelcomeMessage(cq.from?.first_name, isPrivate);

    if (reply) {
      await callTelegramApi(
        'sendMessage',
        { chat_id: chatId, text: reply.text, parse_mode: 'HTML', reply_markup: reply.reply_markup, disable_web_page_preview: true },
        customFetch,
        token
      );
      return { handled: true, kind: 'callback', command: data };
    }
    return { handled: false, kind: 'callback_unknown' };
  }

  // 2. Handle chat messages & slash commands
  const msg = update.message;
  if (!msg || !msg.chat?.id || typeof msg.text !== 'string') {
    return { handled: false };
  }

  const chatId = msg.chat.id;
  const isPrivate = msg.chat.type === 'private';
  const rawText = msg.text.trim();
  if (!rawText.startsWith('/')) {
    // In private chats, nudge friendly users with /play menu
    if (isPrivate) {
      const reply = buildWelcomeMessage(msg.from?.first_name, true);
      await callTelegramApi(
        'sendMessage',
        { chat_id: chatId, text: reply.text, parse_mode: 'HTML', reply_markup: reply.reply_markup, disable_web_page_preview: true },
        customFetch,
        token
      );
      return { handled: true, kind: 'private_fallback' };
    }
    return { handled: false };
  }

  const [cmdPart, ...args] = rawText.split(/\s+/);
  const command = cmdPart.toLowerCase().split('@')[0]; // strips @BotUsername in groups!
  const argText = args.join(' ').trim();

  let reply = null;
  if (command === '/start' || command === '/play' || command === '/gioca') {
    // Support deep link `/start MK-4821` or `/start pvp`!
    if (argText && /^MK-[A-Z0-9]+$/i.test(argText)) {
      reply = buildChallengeMessage(msg.from?.first_name, argText, isPrivate);
    } else {
      reply = buildWelcomeMessage(msg.from?.first_name, isPrivate);
    }
  } else if (command === '/rank' || command === '/classifica' || command === '/top') {
    reply = await buildRankMessage(isPrivate);
  } else if (command === '/feed' || command === '/clan' || command === '/log') {
    reply = await buildFeedMessage(isPrivate);
  } else if (command === '/sfida' || command === '/pvp' || command === '/arena') {
    reply = buildChallengeMessage(msg.from?.first_name, argText, isPrivate);
  } else if (command === '/install' || command === '/app') {
    reply = buildInstallMessage();
  } else if (command === '/rules' || command === '/regole' || command === '/help') {
    reply = buildRulesMessage(isPrivate);
  } else if (isPrivate) {
    reply = buildWelcomeMessage(msg.from?.first_name, true);
  }

  if (!reply) return { handled: false };

  await callTelegramApi(
    'sendMessage',
    {
      chat_id: chatId,
      text: reply.text,
      parse_mode: 'HTML',
      reply_markup: reply.reply_markup,
      disable_web_page_preview: true,
    },
    customFetch,
    token
  );
  return { handled: true, kind: 'command', command };
}

export function attachTelegramBotRoutes(app) {
  app.post('/api/telegram/webhook', async (req, res) => {
    const token = getBotToken();
    if (!token) {
      return res.status(503).json({ ok: false, error: 'Telegram bot token not configured' });
    }

    const expectedSecret = getTelegramWebhookSecret(token);
    const providedSecret = String(req.headers['x-telegram-bot-api-secret-token'] || '');
    if (expectedSecret && providedSecret !== expectedSecret) {
      return res.status(403).json({ ok: false, error: 'Invalid Telegram webhook secret' });
    }

    try {
      await processTelegramUpdate(req.body);
      return res.json({ ok: true });
    } catch (err) {
      console.error('[TELEGRAM BOT] Webhook error:', err?.message || err);
      // Always return 200 to Telegram on handler error so Telegram doesn't retry-loop infinitely
      return res.json({ ok: false });
    }
  });
}

export async function initTelegramBot() {
  const token = getBotToken();
  if (!token) return false;

  const baseUrl = getPublicBaseUrl();
  const webhookUrl = `${baseUrl}/api/telegram/webhook`;
  const secretToken = getTelegramWebhookSecret(token);

  try {
    const me = await callTelegramApi('getMe', {});
    if (me?.ok && me.result?.username) {
      cachedBotUsername = me.result.username;
    }

    // 1. Register native `/` slash command menu in Telegram!
    await callTelegramApi('setMyCommands', {
      commands: [
        { command: 'play', description: '🕹 Apri KOMBAT GOALS (Mini App)' },
        { command: 'rank', description: '🏆 Classifica live dei guerrieri' },
        { command: 'feed', description: '📢 Ultime imprese e downgrade del Clan' },
        { command: 'sfida', description: '⚔ Lancia una sfida PvP Live (es. /sfida MK-1234)' },
        { command: 'install', description: '📲 Installa la vera App con icona neon' },
        { command: 'rules', description: '📖 Regole del torneo' },
      ],
    });

    // 2. Pin the bottom-left "🕹 GIOCA" Mini App button permanently in bot chat!
    await callTelegramApi('setChatMenuButton', {
      menu_button: {
        type: 'web_app',
        text: '🕹 GIOCA',
        web_app: { url: baseUrl },
      },
    });

    // 3. Register HTTPS webhook automatically (only for HTTPS public URLs)
    if (webhookUrl.startsWith('https://')) {
      const wh = await callTelegramApi('setWebhook', {
        url: webhookUrl,
        secret_token: secretToken,
        allowed_updates: ['message', 'callback_query'],
      });
      webhookConfigured = Boolean(wh?.ok);
      console.log(
        `[TELEGRAM BOT] Ready (@${cachedBotUsername || 'bot'}) — webhook=${webhookConfigured ? 'OK' : wh?.description || 'ERR'}`
      );
    }
    return true;
  } catch (err) {
    console.error('[TELEGRAM BOT] Init failed:', err?.message || err);
    return false;
  }
}
