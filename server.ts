import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { initDatabase, UPLOADS_DIR } from './server/db.ts';
import { initRealtime } from './server/realtime.ts';
import { authRoutes } from './server/routes/authRoutes.ts';
import { socialRoutes } from './server/routes/socialRoutes.ts';
import { chatAndLiveRoutes } from './server/routes/chatAndLiveRoutes.ts';

async function startServer() {
  initDatabase();

  const app = express();
  const server = http.createServer(app);
  const PORT = Number(process.env.PORT || 3000);

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '55mb' }));
  app.use(express.urlencoded({ extended: true, limit: '55mb' }));

  // Serve user uploaded media safely
  app.use('/uploads', express.static(UPLOADS_DIR, {
    maxAge: '7d',
    fallthrough: false,
  }));

  app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err && err.status === 404) {
      return res.status(404).json({ error: 'Media not found' });
    }
    return next(err);
  });

  // API routes
  app.use('/api/auth', authRoutes);
  app.use('/api', socialRoutes);
  app.use('/api', chatAndLiveRoutes);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Initialize WebSocket hub on the same HTTP server
  initRealtime(server);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Wheel of Words server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
