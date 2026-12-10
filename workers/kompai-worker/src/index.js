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

const DEFAULT_KEEPALIVE_URL = 'https://kombat-goals.onrender.com/api/health';

function getKeepAliveConfig(env) {
  const enabled = String(env.KEEPALIVE_ENABLED ?? 'true').trim().toLowerCase() !== 'false';
  const url = String(env.KEEPALIVE_URL || DEFAULT_KEEPALIVE_URL).trim();
  const parsedMin = Number(env.KEEPALIVE_INTERVAL_MIN);
  const intervalMin = Number.isFinite(parsedMin) && parsedMin >= 1 && parsedMin <= 14 ? Math.floor(parsedMin) : 7;
  const hoursWindow = String(env.KEEPALIVE_HOURS || '').trim(); // e.g. "7-1" (Europe/Rome), empty = 24/7
  return { enabled: enabled && Boolean(url), url, intervalMin, hoursWindow };
}

function isWithinKeepAliveWindow(hoursWindow, nowMs) {
  if (!hoursWindow) return true;
  const m = hoursWindow.match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
  if (!m) return true;
  const start = Number(m[1]);
  const end = Number(m[2]);
  if (start > 23 || end > 23) return true;
  const hourStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Rome',
    hour: '2-digit',
    hour12: false,
  }).format(new Date(nowMs));
  const h = Number(hourStr === '24' ? 0 : hourStr);
  return start <= end ? h >= start && h < end : h >= start || h < end;
}

async function pingOnce(url) {
  const res = await fetch(url, {
    method: 'GET',
    headers: { 'User-Agent': 'kombat-kompai-keepalive/1.0', 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(12000),
  });
  await res.body?.cancel?.().catch(() => {});
  return res.status;
}

async function keepRenderWarm(env, nowMs) {
  const cfg = getKeepAliveConfig(env);
  if (!cfg.enabled) return;
  const minute = new Date(nowMs).getUTCMinutes();
  if (minute % cfg.intervalMin !== 0) return;
  if (!isWithinKeepAliveWindow(cfg.hoursWindow, nowMs)) return;

  try {
    const status = await pingOnce(cfg.url);
    if (status >= 200 && status < 400) return;
    console.warn(`[KEEPALIVE] non-OK status ${status}, retrying once...`);
  } catch (err) {
    console.warn('[KEEPALIVE] first attempt failed, retrying once...', err?.message || err);
  }

  await new Promise((r) => setTimeout(r, 2500));
  try {
    const retryStatus = await pingOnce(cfg.url);
    if (retryStatus >= 400) {
      console.error(`[KEEPALIVE] retry returned status ${retryStatus}`);
    }
  } catch (err) {
    console.error('[KEEPALIVE] retry failed:', err?.message || err);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const botToken = String(env.KOMPAI_TELEGRAM_BOT_TOKEN || '').trim();
    const dbUrl = String(env.DATABASE_URL || '').trim();

    if (request.method === 'GET' && url.pathname === '/health') {
      const ka = getKeepAliveConfig(env);
      return json({
        ok: true,
        worker: 'kombat-kompai-worker',
        configured: Boolean(botToken && dbUrl),
        keepAlive: {
          enabled: ka.enabled,
          url: ka.url,
          intervalMin: ka.intervalMin,
          hoursWindow: ka.hoursWindow || '24/7',
        },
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

  async scheduled(controller, env, ctx) {
    const nowMs = controller?.scheduledTime || Date.now();
    const botToken = String(env.KOMPAI_TELEGRAM_BOT_TOKEN || '').trim();
    const dbUrl = String(env.DATABASE_URL || '').trim();

    // 1. Kompai reminders (100% isolated from Render)
    if (botToken && dbUrl) {
      const db = createNeonDb(dbUrl);
      ctx.waitUntil(
        runKompaiReminders({ db, botToken, nowMs }).catch((err) => {
          console.error('[KOMPAI WORKER] scheduled error:', err?.message || err);
        })
      );
    }

    // 2. Resilient 7-min Render keep-alive (/api/health does 0 DB queries on Neon!)
    ctx.waitUntil(
      keepRenderWarm(env, nowMs).catch((err) => {
        console.error('[KEEPALIVE] unexpected error:', err?.message || err);
      })
    );
  },
};
