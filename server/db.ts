import pg from 'pg';
import { config } from './config.js';

const { Pool, Client } = pg;

export let pool: pg.Pool;

export async function initDatabasePool(): Promise<pg.Pool> {
  const targetUrl = new URL(config.databaseUrl);
  const dbName = targetUrl.pathname.replace(/^\//, '');

  if (!/^[a-zA-Z0-9_]+$/.test(dbName)) {
    throw new Error(`Invalid database name: ${dbName}`);
  }

  const probe = new Client({ connectionString: config.databaseUrl });
  try {
    await probe.connect();
    await probe.end();
  } catch (err: unknown) {
    const pgErr = err as { code?: string };
    if (pgErr.code === '3D000') {
      const adminUrl = new URL(config.databaseUrl);
      adminUrl.pathname = '/postgres';
      const adminClient = new Client({ connectionString: adminUrl.toString() });
      await adminClient.connect();
      await adminClient.query(`CREATE DATABASE "${dbName}"`);
      await adminClient.end();
      console.log(`[pg] Created database "${dbName}"`);
    } else {
      throw err;
    }
  }

  pool = new Pool({
    connectionString: config.databaseUrl,
    max: 24,
    idleTimeoutMillis: 30_000,
  });

  await pool.query('SELECT 1');
  return pool;
}
