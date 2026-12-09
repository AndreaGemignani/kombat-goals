import { neon } from '@neondatabase/serverless';
import {
  callKompaiTelegram,
  computeKompaiWebhookSecret,
  handleKompaiUpdate,
  runKompaiReminders,
  safeEqual,
} from '../../../shared/kompaiLogic.js';

function toPgSql(sql) {
  let idx = 0;
  let inSingleQuote = false;
  let out = '';
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

function createNeonDb(databaseUrl) {
  const sql = neon(databaseUrl);
  const exec = async (query, args = []) => {
    const pgQuery = toPgSql(query);
    return typeof sql.query === 'function' ? sql.query(pgQuery, args) : sql(pgQuery, args);
  };
  return {
    async get(query, args = []) {
      const rows = await exec(query, args);
      return rows && rows.length > 0 ? rows[0] : null;
    },
    async all(query, args = []) {
      const rows = await exec(query, args);
      return rows || [];
    },
    async run(query, args = []) {
      await exec(query, args);
      return { ok: true };
    },
  };
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const botToken = String(env.KOMPAI_TELEGRAM_BOT_TOKEN || '').trim();
    const dbUrl = String(env.DATABASE_URL || '').trim();

    if (request.method === 'GET' && url.pathname === '/health') {
      return json({
        ok: true,
        worker: 'kombat-kompai-worker',
        configured: Boolean(botToken && dbUrl),
      });
    }

    // One-time webhook + bot commands registration (protected by webhook secret header)
    if (request.method === 'POST' && url.pathname === '/setup') {
      if (!botToken) return json({ ok: false, error: 'KOMPAI_TELEGRAM_BOT_TOKEN missing' }, 503);
      const expected = await computeKompaiWebhookSecret(botToken);
      const provided = String(request.headers.get('X-Setup-Secret') || '');
      const altSecret = String(env.KOMPAI_SETUP_SECRET || '');
      if (!safeEqual(provided, expected) && (!altSecret || !safeEqual(provided, altSecret))) {
        return json({ ok: false, error: 'Unauthorized' }, 401);
      }
      const webhookUrl = `${url.origin}/webhook`;
      const setRes = await callKompaiTelegram(
        'setWebhook',
        {
          url: webhookUrl,
          secret_token: expected,
          allowed_updates: ['message', 'edited_message', 'callback_query'],
        },
        botToken
      );
      await callKompaiTelegram(
        'setMyCommands',
        {
          commands: [
            { command: 'oggi', description: '📅 Briefing di oggi (Missioni Kombat + Promemoria)' },
            { command: 'domani', description: '🗓️ Impegni e Missioni di domani' },
            { command: 'promemoria', description: '📌 Promemoria rapido (es. /promemoria 15:30 pane)' },
            { command: 'obiettivo', description: '⚔ Nuova Missione Kombat Goals (+KP)' },
            { command: 'obiettivi', description: '🎯 Lista Missioni Kombat attive' },
          ],
        },
        botToken
      ).catch(() => {});
      const info = await callKompaiTelegram('getWebhookInfo', {}, botToken);
      return json({ ok: true, webhookUrl, setRes, info });
    }

    // Main Telegram Webhook for Kompai (zero cold start, <150ms 24/7!)
    if (request.method === 'POST' && url.pathname === '/webhook') {
      if (!botToken || !dbUrl) {
        return json({ ok: false, error: 'Worker secrets missing' }, 503);
      }
      const expected = await computeKompaiWebhookSecret(botToken);
      const provided = String(request.headers.get('X-Telegram-Bot-Api-Secret-Token') || '');
      if (!safeEqual(provided, expected)) {
        return new Response('Unauthorized', { status: 401 });
      }
      try {
        const update = await request.json();
        const db = createNeonDb(dbUrl);
        await handleKompaiUpdate(update, { db, botToken });
        return json({ ok: true });
      } catch (err) {
        console.error('[KOMPAI WORKER] webhook error:', err?.message || err);
        // Always return 200 to Telegram to avoid retry storms
        return json({ ok: true });
      }
    }

    return new Response('Not found', { status: 404 });
  },

  async scheduled(_controller, env, ctx) {
    const botToken = String(env.KOMPAI_TELEGRAM_BOT_TOKEN || '').trim();
    const dbUrl = String(env.DATABASE_URL || '').trim();
    if (!botToken || !dbUrl) return;
    const db = createNeonDb(dbUrl);
    ctx.waitUntil(
      runKompaiReminders({ db, botToken }).catch((err) => {
        console.error('[KOMPAI WORKER] scheduled error:', err?.message || err);
      })
    );
  },
};
