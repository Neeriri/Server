import { config } from './config.js';
import { initDatabasePool, pool } from './db.js';
import { initRedisClient, redis } from './redis.js';
import { ensureLocalRedis } from './redis-bootstrap.js';
import { runMigrationsAndSeed } from './schema.js';

async function main() {
  await ensureLocalRedis(config.redisUrl, config.redisAutoStart);
  await initRedisClient();
  await initDatabasePool();
  await runMigrationsAndSeed();
  const pong = await redis.ping();
  const countRes = await pool.query('SELECT COUNT(*)::int AS c FROM benchmark_transactions');
  console.log(`[ready] Redis=${pong}, PostgreSQL benchmark rows=${countRes.rows[0].c}`);
  await redis.quit();
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
