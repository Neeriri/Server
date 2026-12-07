import fs from 'node:fs';
import path from 'node:path';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { config } from './config.js';
import { initDatabasePool } from './db.js';
import { initRedisClient } from './redis.js';
import { ensureLocalRedis, stopManagedRedis } from './redis-bootstrap.js';
import { adminRouter } from './routes/admin.js';
import { publicRouter } from './routes/public.js';
import { runMigrationsAndSeed } from './schema.js';

async function bootstrap() {
  await ensureLocalRedis(config.redisUrl, config.redisAutoStart);
  await initRedisClient();
  console.log('[redis] Connected to Redis server');

  await initDatabasePool();
  await runMigrationsAndSeed();
  console.log('[pg] Connected to PostgreSQL 18 and verified schema');

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '512kb' }));

  app.use('/api', publicRouter);
  app.use('/api/admin', adminRouter);

  const clientDist = path.resolve(process.cwd(), 'dist', 'client');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[server error]', err);
    res.status(500).json({ error: 'Внутренняя ошибка сервера' });
  });

  const server = app.listen(config.port, '127.0.0.1', () => {
    console.log(`[api] Listening on http://127.0.0.1:${config.port}`);
  });

  const shutdown = () => {
    server.close(() => {
      stopManagedRedis();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('[fatal] Failed to start server:', err);
  process.exit(1);
});
