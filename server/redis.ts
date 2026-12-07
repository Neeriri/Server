import crypto from 'node:crypto';
import { Redis } from 'ioredis';
import { config } from './config.js';

export let redis: Redis;

const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]

redis.call('ZREMRANGEBYSCORE', key, 0, now - window)
local current = redis.call('ZCARD', key)

if current >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retry_ms = window
  if oldest[2] then
    retry_ms = math.max(0, (tonumber(oldest[2]) + window) - now)
  end
  return {0, 0, retry_ms}
end

redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window)
return {1, limit - current - 1, window}
`;

export async function initRedisClient(): Promise<Redis> {
  redis = new Redis(config.redisUrl, {
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
    lazyConnect: false,
  });

  await redis.ping();
  return redis;
}

export function pkey(suffix: string): string {
  return `${config.keyPrefix}${suffix}`;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterMs: number;
  redisKey: string;
}

export async function checkSlidingWindowLimit(
  scope: string,
  identifier: string,
  limit: number,
  windowMs: number
): Promise<RateLimitResult> {
  const redisKey = pkey(`rl:${scope}:${identifier}`);
  const now = Date.now();
  const member = `${now}:${crypto.randomBytes(4).toString('hex')}`;

  const raw = (await redis.eval(
    SLIDING_WINDOW_LUA,
    1,
    redisKey,
    String(now),
    String(windowMs),
    String(limit),
    member
  )) as [number, number, number];

  return {
    allowed: raw[0] === 1,
    limit,
    remaining: Number(raw[1]),
    retryAfterMs: Number(raw[2]),
    redisKey,
  };
}

export interface CacheReadMeta<T> {
  data: T;
  source: 'redis' | 'postgres';
  durationMs: number;
  dbDurationMs: number | null;
  pttlMs: number;
  payloadBytes: number;
  redisKey: string;
}

export async function readThroughCache<T>(
  suffix: string,
  ttlSeconds: number,
  bypassCache: boolean,
  loader: () => Promise<T>
): Promise<CacheReadMeta<T>> {
  const redisKey = pkey(suffix);
  const t0 = process.hrtime.bigint();

  if (!bypassCache) {
    const pipelineRes = await redis.pipeline().get(redisKey).pttl(redisKey).exec();
    const cachedRaw = pipelineRes?.[0]?.[1] as string | null;
    const pttl = Number(pipelineRes?.[1]?.[1] ?? -1);

    if (cachedRaw !== null && cachedRaw !== undefined) {
      const elapsedMs = Number(process.hrtime.bigint() - t0) / 1_000_000;
      return {
        data: JSON.parse(cachedRaw) as T,
        source: 'redis',
        durationMs: Number(elapsedMs.toFixed(3)),
        dbDurationMs: null,
        pttlMs: Math.max(0, pttl),
        payloadBytes: Buffer.byteLength(cachedRaw, 'utf8'),
        redisKey,
      };
    }
  }

  const dbStart = process.hrtime.bigint();
  const fresh = await loader();
  const dbElapsedMs = Number(process.hrtime.bigint() - dbStart) / 1_000_000;

  const serialized = JSON.stringify(fresh);
  const payloadBytes = Buffer.byteLength(serialized, 'utf8');

  if (!bypassCache) {
    await redis.set(redisKey, serialized, 'EX', ttlSeconds);
  }

  const totalMs = Number(process.hrtime.bigint() - t0) / 1_000_000;
  const currentPttl = bypassCache ? Math.max(0, await redis.pttl(redisKey)) : ttlSeconds * 1000;

  return {
    data: fresh,
    source: 'postgres',
    durationMs: Number(totalMs.toFixed(3)),
    dbDurationMs: Number(dbElapsedMs.toFixed(3)),
    pttlMs: currentPttl,
    payloadBytes,
    redisKey,
  };
}

export async function createAdminSession(): Promise<string> {
  const token = crypto.randomBytes(24).toString('hex');
  await redis.set(
    pkey(`session:${token}`),
    JSON.stringify({ createdAt: new Date().toISOString() }),
    'EX',
    60 * 60 * 24
  );
  return token;
}

export async function verifyAdminSession(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const exists = await redis.exists(pkey(`session:${token}`));
  return exists === 1;
}

export async function destroyAdminSession(token: string | undefined): Promise<void> {
  if (!token) return;
  await redis.del(pkey(`session:${token}`));
}

export interface RedisKeyEntry {
  key: string;
  type: string;
  pttlMs: number;
  sizeBytes: number;
  preview: string;
}

export interface RedisTelemetry {
  version: string;
  uptimeSeconds: number;
  usedMemoryHuman: string;
  keyspaceHits: number;
  keyspaceMisses: number;
  hitRatioPercent: number;
  keys: RedisKeyEntry[];
}

function parseInfoField(info: string, field: string): string {
  const match = info.match(new RegExp(`^${field}:(.+)$`, 'm'));
  return match ? match[1].trim() : '';
}

export async function inspectRedisState(): Promise<RedisTelemetry> {
  const info = await redis.info();
  const version = parseInfoField(info, 'redis_version') || 'unknown';
  const uptimeSeconds = Number(parseInfoField(info, 'uptime_in_seconds') || 0);
  const usedMemoryHuman = parseInfoField(info, 'used_memory_human') || '0B';
  const keyspaceHits = Number(parseInfoField(info, 'keyspace_hits') || 0);
  const keyspaceMisses = Number(parseInfoField(info, 'keyspace_misses') || 0);
  const totalOps = keyspaceHits + keyspaceMisses;
  const hitRatioPercent = totalOps > 0 ? Number(((keyspaceHits / totalOps) * 100).toFixed(1)) : 0;

  const foundKeys: string[] = [];
  let cursor = '0';
  do {
    const [nextCursor, batch] = await redis.scan(
      cursor,
      'MATCH',
      `${config.keyPrefix}*`,
      'COUNT',
      100
    );
    cursor = nextCursor;
    foundKeys.push(...batch);
  } while (cursor !== '0' && foundKeys.length < 200);

  foundKeys.sort();

  const keys: RedisKeyEntry[] = [];
  for (const key of foundKeys) {
    const [type, pttlMs] = await Promise.all([redis.type(key), redis.pttl(key)]);
    let preview = '';
    let sizeBytes = 0;

    if (type === 'string') {
      const val = (await redis.get(key)) ?? '';
      sizeBytes = Buffer.byteLength(val, 'utf8');
      const isSession = key.includes(':session:');
      preview = isSession ? '[protected session payload]' : val.slice(0, 180);
    } else if (type === 'zset') {
      const count = await redis.zcard(key);
      const sample = await redis.zrange(key, 0, 2, 'WITHSCORES');
      preview = `sorted_set (${count} entries) ${JSON.stringify(sample)}`;
      sizeBytes = count * 48;
    } else {
      preview = `<${type}>`;
    }

    keys.push({
      key: key.includes(':session:') ? `${key.slice(0, 19)}...` : key,
      type,
      pttlMs,
      sizeBytes,
      preview,
    });
  }

  return {
    version,
    uptimeSeconds,
    usedMemoryHuman,
    keyspaceHits,
    keyspaceMisses,
    hitRatioPercent,
    keys,
  };
}

export async function flushAppCache(preserveSessions = true): Promise<number> {
  let cursor = '0';
  let removed = 0;
  do {
    const [nextCursor, batch] = await redis.scan(
      cursor,
      'MATCH',
      `${config.keyPrefix}*`,
      'COUNT',
      100
    );
    cursor = nextCursor;
    const targets = preserveSessions
      ? batch.filter((k) => !k.includes(':session:'))
      : batch;
    if (targets.length > 0) {
      removed += await redis.del(...targets);
    }
  } while (cursor !== '0');
  return removed;
}
