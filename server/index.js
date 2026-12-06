import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { initDb } from './db.js';
import { router as apiRouter } from './routes.js';
import { attachPvpServer } from './pvpServer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function createAppServer() {
  await initDb();

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', apiRouter);

  const distDir = path.resolve(__dirname, '..', 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api|\/ws).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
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
  });
}
