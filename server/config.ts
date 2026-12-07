import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT || 3001),
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://postgres:12345@127.0.0.1:5432/neeriri_portfolio',
  redisUrl: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
  redisAutoStart: process.env.REDIS_AUTO_START !== 'false',
  adminPassword: process.env.ADMIN_PASSWORD || 'neeriri-admin-2026',
  keyPrefix: 'pf:',
};
