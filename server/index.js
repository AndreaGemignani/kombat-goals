import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { initDb } from './db.js';
import { initWebPush } from './webPush.js';
import { runMaintenanceTick } from './gameLogic.js';
import { router as apiRouter } from './routes.js';
import { attachPvpServer } from './pvpServer.js';
import { attachTelegramBotRoutes, initTelegramBot } from './telegramBot.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function createAppServer() {
  await initDb();
  await initWebPush();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', apiRouter);
  attachTelegramBotRoutes(app);

  const distDir = path.resolve(__dirname, '..', 'dist');
  const indexHtmlPath = path.join(distDir, 'index.html');
  const DEFAULT_META_ORIGIN = 'https://kombat-goals.onrender.com';

  if (fs.existsSync(distDir)) {
    const rawIndexHtml = fs.existsSync(indexHtmlPath) ? fs.readFileSync(indexHtmlPath, 'utf8') : null;
    app.use(express.static(distDir, { index: false }));
    app.get(/^(?!\/api|\/ws).*/, (req, res) => {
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
      res.type('html').send(html);
    });
  } else {
    app.get('/', (_req, res) => {
      res.send('KOMBAT GOALS API running. Build client with `npm run build` or run Vite dev server.');
    });
  }

  const server = http.createServer(app);
  attachPvpServer(server);
  return { app, server };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isMain) {
  const PORT = Number(process.env.PORT || 3000);
  const { server } = await createAppServer();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[KOMBAT GOALS] Arcade Server LIVE on http://localhost:${PORT}`);
    initTelegramBot().catch(() => {});
    // Background maintenance every 15 minutes: auto-expire overdue goals, 2h deadline push warnings & Friend Pact settlements!
    runMaintenanceTick().catch(() => {});
    setInterval(() => runMaintenanceTick().catch(() => {}), 15 * 60 * 1000);
  });
}
