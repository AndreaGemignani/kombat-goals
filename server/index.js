import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { initDb } from './db.js';
import { initWebPush } from './webPush.js';
import { runMaintenanceTick } from './gameLogic.js';
import { router as apiRouter } from './routes.js';
import { createNotesRouter } from './notesRoutes.js';
import { attachPvpServer } from './pvpServer.js';
import { createBitchatProxyServer } from './nostrBlindProxy.js';
import { createBitchatDmNotifier } from './bitchatDmNotifier.js';
import { attachTelegramBotRoutes, initTelegramBot } from './telegramBot.js';
import { attachRussianAudioRoute } from './russianAudio.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Zero-dependency lightweight Gzip compression for JSON/HTML/JS/CSS (>1 KB)
function createGzipMiddleware() {
  return (req, res, next) => {
    const ae = String(req.headers['accept-encoding'] || '');
    if (!ae.includes('gzip')) return next();

    const origJson = res.json.bind(res);
    res.json = (body) => {
      const raw = JSON.stringify(body);
      if (raw.length < 1024) {
        return origJson(body);
      }
      zlib.gzip(raw, { level: 5 }, (err, compressed) => {
        if (err || res.headersSent) return origJson(body);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Content-Length', String(compressed.length));
        res.end(compressed);
      });
      return res;
    };
    next();
  };
}

// Lightweight sliding-window IP rate limiter (protects Render CPU & Neon DB from floods!)
function createRateLimiter({ windowMs = 60000, max = 160 } = {}) {
  const hits = new Map();
  const timer = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [k, rec] of hits.entries()) {
      if (rec.resetAt < cutoff) hits.delete(k);
    }
  }, windowMs);
  timer.unref?.();

  return (req, res, next) => {
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
    const now = Date.now();
    let rec = hits.get(ip);
    if (!rec || now > rec.resetAt) {
      rec = { count: 1, resetAt: now + windowMs };
      hits.set(ip, rec);
      return next();
    }
    rec.count += 1;
    if (rec.count > max) {
      return res.status(429).json({ error: 'Troppe richieste in un secondo! Rallenta un attimo.' });
    }
    next();
  };
}

export async function createAppServer({
  allowLocalBitchatRelays = false,
  disableBitchatTor,
  disableBitchatNotifier,
} = {}) {
  await initDb();
  await initWebPush();

  const bitchatProxy = createBitchatProxyServer({
    allowLocalForTest: allowLocalBitchatRelays,
    disableTor: disableBitchatTor ?? process.env.BITCHAT_DISABLE_TOR === '1',
  });
  const bitchatNotifier = createBitchatDmNotifier({
    disableWatcher: disableBitchatNotifier ?? process.env.BITCHAT_DISABLE_NOTIFIER === '1',
    createTorAgent: bitchatProxy.createWatcherTorAgent,
    onTorChange: bitchatProxy.onTorChange,
  });

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  const defaultJsonParser = express.json({ limit: '256kb' });
  const notesJsonParser = express.json({ limit: '1100kb' });
  app.use((req, res, next) =>
    req.path.startsWith('/api/notes') || req.path.startsWith('/api/shared-notes')
      ? notesJsonParser(req, res, next)
      : defaultJsonParser(req, res, next)
  );
  app.use(createGzipMiddleware());

  // Soft rate-limit API endpoints (allows bursts of 240 req/min per IP while stopping floods)
  app.use('/api', createRateLimiter({ windowMs: 60000, max: 240 }));
  app.use('/api', createNotesRouter());
  app.use('/api', apiRouter);
  attachRussianAudioRoute(app);
  attachTelegramBotRoutes(app);
  bitchatProxy.attachRoutes(app);
  bitchatNotifier.attachRoutes(app);
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API non trovato.' });
  });

  // Express error boundary so unexpected middleware errors never crash the server
  app.use((err, _req, res, _next) => {
    console.error('[HTTP ERROR]', err?.message || err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Errore temporaneo del server, riprova.' });
    }
  });

  const distDir = path.resolve(__dirname, '..', 'dist');
  const indexHtmlPath = path.join(distDir, 'index.html');
  const DEFAULT_META_ORIGIN = 'https://kombat-goals.onrender.com';

  if (fs.existsSync(distDir)) {
    const rawIndexHtml = fs.existsSync(indexHtmlPath) ? fs.readFileSync(indexHtmlPath, 'utf8') : null;
    // Pre-compress hashed JS/CSS assets into memory on boot so Render serves 150 KB gzipped instantaneously!
    const gzippedAssetCache = new Map();
    const assetsDir = path.join(distDir, 'assets');
    if (fs.existsSync(assetsDir)) {
      for (const file of fs.readdirSync(assetsDir)) {
        if (/\.(js|css|svg)$/i.test(file)) {
          try {
            const full = path.join(assetsDir, file);
            const buf = fs.readFileSync(full);
            gzippedAssetCache.set(`/assets/${file}`, {
              gz: zlib.gzipSync(buf, { level: 6 }),
              ctype: file.endsWith('.js')
                ? 'application/javascript; charset=utf-8'
                : file.endsWith('.css')
                  ? 'text/css; charset=utf-8'
                  : 'image/svg+xml',
            });
          } catch {}
        }
      }
    }

    app.use((req, res, next) => {
      if (req.method === 'GET' && String(req.headers['accept-encoding'] || '').includes('gzip')) {
        const hit = gzippedAssetCache.get(req.path);
        if (hit) {
          res.setHeader('Content-Type', hit.ctype);
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Vary', 'Accept-Encoding');
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          res.setHeader('Content-Length', String(hit.gz.length));
          return res.end(hit.gz);
        }
      }
      next();
    });

    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '7d',
        setHeaders(res, filePath) {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );

    app.get(/^(?!\/api|\/ws|\/audio).*/, (req, res) => {
      if (!rawIndexHtml) {
        return res.sendFile(indexHtmlPath);
      }
      const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
      const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
      const proto = forwardedProto || req.protocol || 'https';
      const host = forwardedHost || req.get('host');
      const resolvedOrigin = (process.env.PUBLIC_URL || (host ? `${proto}://${host}` : DEFAULT_META_ORIGIN)).replace(
        /\/+$/,
        ''
      );
      const html = rawIndexHtml.replaceAll(DEFAULT_META_ORIGIN, resolvedOrigin);
      res.setHeader('Cache-Control', 'no-cache');
      if (String(req.headers['accept-encoding'] || '').includes('gzip')) {
        const gz = zlib.gzipSync(html, { level: 5 });
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Content-Length', String(gz.length));
        return res.end(gz);
      }
      res.type('html').send(html);
    });
  } else {
    app.get('/', (_req, res) => {
      res.send('KOMBAT GOALS API running. Build client with `npm run build` or run Vite dev server.');
    });
  }

  const server = http.createServer(app);
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  // Unified WebSocket upgrade router so /ws (PvP + Chat) and /ws-bitchat (anonymous Blind Proxy) coexist cleanly
  const pvpWss = attachPvpServer(server, { noServer: true });
  server.on('upgrade', (req, socket, head) => {
    let pathname = '';
    try {
      pathname = new URL(req.url || '/', 'http://localhost').pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (pathname === '/ws') {
      pvpWss.handleUpgrade(req, socket, head, (ws) => {
        pvpWss.emit('connection', ws, req);
      });
    } else if (pathname === '/ws-bitchat') {
      bitchatProxy.wss.handleUpgrade(req, socket, head, (ws) => {
        bitchatProxy.wss.emit('connection', ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  server.on('close', () => {
    try {
      pvpWss.close();
    } catch {}
    bitchatNotifier.close();
    bitchatProxy.close();
  });

  // Load any persisted Zero-Knowledge BitChat Telegram alert subscriptions on startup
  bitchatNotifier.refreshFromDb().catch(() => {});

  return { app, server, bitchatProxy, bitchatNotifier };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  // Never let an unhandled async rejection or transient socket error crash the live arcade server!
  process.on('unhandledRejection', (reason) => {
    console.error('[PROCESS] Unhandled Rejection (contained):', reason);
  });
  process.on('uncaughtException', (err) => {
    console.error('[PROCESS] Uncaught Exception (contained):', err?.stack || err);
  });

  const PORT = Number(process.env.PORT || 3000);
  const { server } = await createAppServer();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[KOMBAT GOALS] Arcade Server LIVE on http://localhost:${PORT}`);
    initTelegramBot().catch(() => {});
    // Background maintenance every 15 minutes: auto-expire overdue goals, 2h deadline push warnings, habits & Friend Pacts!
    runMaintenanceTick().catch(() => {});
    const maintTimer = setInterval(() => runMaintenanceTick().catch(() => {}), 15 * 60 * 1000);
    maintTimer.unref?.();
  });
}
