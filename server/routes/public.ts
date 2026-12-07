import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { wrapAsync } from '../async-handler.js';
import { pool } from '../db.js';
import {
  ARCHITECTURE_MODULES,
  PROJECT_TYPES,
  URGENCY_OPTIONS,
  calculateServerEstimate,
} from '../pricing.js';
import {
  checkSlidingWindowLimit,
  pkey,
  readThroughCache,
  redis,
} from '../redis.js';

export const publicRouter = Router();

const BENCHMARK_SQL = `
WITH recent_window AS (
  SELECT
    segment,
    region,
    payment_channel,
    amount_rub,
    db_cost_ms,
    status,
    customer_id,
    DATE_TRUNC('day', created_at) AS tx_day
  FROM benchmark_transactions
  WHERE ($1::text = 'all' OR region = $1::text)
),
daily_rollup AS (
  SELECT
    segment,
    tx_day,
    SUM(amount_rub) FILTER (WHERE status = 'settled') AS daily_settled_rub
  FROM recent_window
  GROUP BY segment, tx_day
),
segment_volatility AS (
  SELECT
    segment,
    ROUND(AVG(daily_settled_rub)::numeric, 0) AS avg_daily_rub
  FROM daily_rollup
  GROUP BY segment
)
SELECT
  rw.segment,
  COUNT(*)::int AS total_tx,
  COUNT(DISTINCT rw.customer_id)::int AS unique_customers,
  COALESCE(SUM(rw.amount_rub) FILTER (WHERE rw.status = 'settled'), 0)::bigint AS settled_volume_rub,
  ROUND(AVG(rw.amount_rub)::numeric, 0)::int AS avg_ticket_rub,
  ROUND((PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY rw.db_cost_ms))::numeric, 2)::float8 AS p95_processing_ms,
  ROUND(
    (COUNT(*) FILTER (WHERE rw.status = 'settled')::numeric * 100.0 / NULLIF(COUNT(*), 0)),
    2
  )::float8 AS conversion_rate_pct,
  COALESCE(sv.avg_daily_rub, 0)::bigint AS avg_daily_rub
FROM recent_window rw
LEFT JOIN segment_volatility sv ON sv.segment = rw.segment
GROUP BY rw.segment, sv.avg_daily_rub
ORDER BY settled_volume_rub DESC;
`;

async function loadSiteSettings() {
  const res = await pool.query('SELECT * FROM site_settings WHERE id = 1');
  const row = res.rows[0];
  return {
    developerName: row.developer_name as string,
    roleLabel: row.role_label as string,
    headline: row.headline as string,
    subheadline: row.subheadline as string,
    availabilityText: row.availability_text as string,
    available: Boolean(row.available),
    githubUrl: row.github_url as string,
    telegramUrl: row.telegram_url as string,
    email: row.email as string,
    baseDayRateRub: Number(row.base_day_rate_rub),
    usdRate: Number(row.usd_rate),
  };
}

async function loadPublishedCases() {
  const res = await pool.query(
    `SELECT
      id, slug, title, category, period_label AS "periodLabel",
      business_problem AS "businessProblem",
      engineering_solution AS "engineeringSolution",
      measurable_outcome AS "measurableOutcome",
      metric_primary_value AS "metricPrimaryValue",
      metric_primary_label AS "metricPrimaryLabel",
      metric_secondary_value AS "metricSecondaryValue",
      metric_secondary_label AS "metricSecondaryLabel",
      stack,
      preset_project_type AS "presetProjectType",
      preset_modules AS "presetModules",
      sort_order AS "sortOrder"
     FROM portfolio_cases
     WHERE published = TRUE
     ORDER BY sort_order ASC, id ASC`
  );
  return res.rows;
}

publicRouter.get('/health', async (_req: Request, res: Response, next) => {
  try {
  const t0 = process.hrtime.bigint();
  const [pgRes, redisPing, benchRows] = await Promise.all([
    pool.query<{ ver: string }>("SELECT current_setting('server_version') AS ver"),
    redis.ping(),
    redis.get(pkey('meta:bench_rows')),
  ]);

  let rowCount = Number(benchRows || 0);
  if (!rowCount) {
    const cnt = await pool.query<{ c: number }>(
      'SELECT COUNT(*)::int AS c FROM benchmark_transactions'
    );
    rowCount = cnt.rows[0]?.c ?? 0;
    await redis.set(pkey('meta:bench_rows'), String(rowCount), 'EX', 600);
  }

  const info = await redis.info('server');
  const redisVerMatch = info.match(/^redis_version:(.+)$/m);
  const pingMs = Number(process.hrtime.bigint() - t0) / 1_000_000;

  res.json({
    ok: true,
    postgresVersion: pgRes.rows[0]?.ver ?? '18',
    redisVersion: redisVerMatch ? redisVerMatch[1].trim() : '8.x',
    redisStatus: redisPing === 'PONG' ? 'connected' : 'degraded',
    benchmarkRows: rowCount,
    healthCheckMs: Number(pingMs.toFixed(2)),
  });
  } catch (err) {
    next(err);
  }
});

publicRouter.get('/bootstrap', wrapAsync(async (_req: Request, res: Response) => {
  const [settingsMeta, casesMeta] = await Promise.all([
    readThroughCache('settings', 300, false, loadSiteSettings),
    readThroughCache('cases:published', 300, false, loadPublishedCases),
  ]);

  res.json({
    settings: settingsMeta.data,
    cases: casesMeta.data,
    catalog: {
      projectTypes: PROJECT_TYPES,
      modules: ARCHITECTURE_MODULES,
      urgencies: URGENCY_OPTIONS,
    },
    cacheTelemetry: {
      settingsSource: settingsMeta.source,
      settingsMs: settingsMeta.durationMs,
      casesSource: casesMeta.source,
      casesMs: casesMeta.durationMs,
    },
  });
}));

const ALLOWED_REGIONS = new Set([
  'all',
  'RU-MOW',
  'RU-SPE',
  'KZ-ALA',
  'EU-CENTRAL',
  'CIS-REGIONS',
  'MENA-DXB',
]);

async function executeAnalyticalQuery(region: string) {
  const result = await pool.query(BENCHMARK_SQL, [region]);
  const rows = result.rows.map((r) => ({
    segment: r.segment as string,
    totalTx: Number(r.total_tx),
    uniqueCustomers: Number(r.unique_customers),
    settledVolumeRub: Number(r.settled_volume_rub),
    avgTicketRub: Number(r.avg_ticket_rub),
    p95ProcessingMs: Number(r.p95_processing_ms),
    conversionRatePct: Number(r.conversion_rate_pct),
    avgDailyRub: Number(r.avg_daily_rub),
  }));

  const scannedRows = rows.reduce((sum, item) => sum + item.totalTx, 0);
  const totalSettledRub = rows.reduce((sum, item) => sum + item.settledVolumeRub, 0);

  return {
    region,
    scannedRows,
    totalSettledRub,
    segments: rows,
    generatedAt: new Date().toISOString(),
  };
}

publicRouter.get('/benchmark', wrapAsync(async (req: Request, res: Response) => {
  const rawRegion = String(req.query.region || 'all');
  const region = ALLOWED_REGIONS.has(rawRegion) ? rawRegion : 'all';
  const bypass = req.query.mode === 'postgres';
  const ttlSeconds = 45;

  const outcome = await readThroughCache(
    `bench:analytics:${region}`,
    ttlSeconds,
    bypass,
    () => executeAnalyticalQuery(region)
  );

  res.json({
    source: outcome.source,
    durationMs: outcome.durationMs,
    dbDurationMs: outcome.dbDurationMs,
    pttlMs: outcome.pttlMs,
    ttlSeconds,
    payloadBytes: outcome.payloadBytes,
    redisKey: outcome.redisKey,
    sqlPreview: BENCHMARK_SQL.trim(),
    result: outcome.data,
  });
}));

publicRouter.post('/benchmark/burst', wrapAsync(async (req: Request, res: Response) => {
  const rawRegion = String(req.body?.region || 'all');
  const region = ALLOWED_REGIONS.has(rawRegion) ? rawRegion : 'all';
  const concurrency = Math.min(25, Math.max(5, Number(req.body?.concurrency || 15)));

  const clientIp = req.ip || 'local';
  const rl = await checkSlidingWindowLimit('burst', clientIp, 12, 60_000);
  res.setHeader('X-RateLimit-Limit', String(rl.limit));
  res.setHeader('X-RateLimit-Remaining', String(rl.remaining));

  if (!rl.allowed) {
    res.status(429).json({
      error: `Лимит нагрузочного теста: подождите ${Math.ceil(rl.retryAfterMs / 1000)} сек.`,
      rateLimit: rl,
    });
    return;
  }

  // Ensure cache key is warm before comparing 15x concurrent PG vs 15x concurrent Redis
  const cacheKey = `bench:analytics:${region}`;
  await readThroughCache(cacheKey, 45, false, () => executeAnalyticalQuery(region));

  const pgStart = process.hrtime.bigint();
  const pgTimings = await Promise.all(
    Array.from({ length: concurrency }, async () => {
      const t = process.hrtime.bigint();
      await executeAnalyticalQuery(region);
      return Number(process.hrtime.bigint() - t) / 1_000_000;
    })
  );
  const pgWallMs = Number(process.hrtime.bigint() - pgStart) / 1_000_000;

  const redisStart = process.hrtime.bigint();
  const redisTimings = await Promise.all(
    Array.from({ length: concurrency }, async () => {
      const out = await readThroughCache(cacheKey, 45, false, () =>
        executeAnalyticalQuery(region)
      );
      return out.durationMs;
    })
  );
  const redisWallMs = Number(process.hrtime.bigint() - redisStart) / 1_000_000;

  const avg = (arr: number[]) =>
    arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length);

  res.json({
    concurrency,
    region,
    postgres: {
      totalWallMs: Number(pgWallMs.toFixed(2)),
      avgLatencyMs: Number(avg(pgTimings).toFixed(2)),
      maxLatencyMs: Number(Math.max(...pgTimings).toFixed(2)),
    },
    redis: {
      totalWallMs: Number(redisWallMs.toFixed(2)),
      avgLatencyMs: Number(avg(redisTimings).toFixed(3)),
      maxLatencyMs: Number(Math.max(...redisTimings).toFixed(3)),
    },
    speedupFactor: Number((pgWallMs / Math.max(0.05, redisWallMs)).toFixed(1)),
    rateLimit: rl,
  });
}));

publicRouter.post('/benchmark/invalidate', wrapAsync(async (req: Request, res: Response) => {
  const rawRegion = String(req.body?.region || 'all');
  const region = ALLOWED_REGIONS.has(rawRegion) ? rawRegion : 'all';
  const key = pkey(`bench:analytics:${region}`);
  const deleted = await redis.del(key);
  res.json({ invalidated: deleted > 0, redisKey: key });
}));

publicRouter.get('/rate-limit-status', wrapAsync(async (req: Request, res: Response) => {
  const clientIp = req.ip || 'local';
  const redisKey = pkey(`rl:estimate:${clientIp}`);
  const now = Date.now();
  const windowMs = 120_000;
  const limit = 5;

  await redis.zremrangebyscore(redisKey, 0, now - windowMs);
  const used = await redis.zcard(redisKey);
  const pttlMs = Math.max(0, await redis.pttl(redisKey));

  res.json({
    limit,
    remaining: Math.max(0, limit - used),
    windowSeconds: windowMs / 1000,
    pttlMs,
    redisKey,
  });
}));

publicRouter.post('/estimates', wrapAsync(async (req: Request, res: Response) => {
  const clientIp = req.ip || 'local';
  const rl = await checkSlidingWindowLimit('estimate', clientIp, 5, 120_000);

  res.setHeader('X-RateLimit-Limit', String(rl.limit));
  res.setHeader('X-RateLimit-Remaining', String(rl.remaining));

  if (!rl.allowed) {
    res.status(429).json({
      error: `Сработал Sliding-Window Rate Limiter в Redis (защита от спама: не более ${rl.limit} расчётов за 2 минуты). Повторите через ${Math.ceil(rl.retryAfterMs / 1000)} сек.`,
      rateLimit: rl,
    });
    return;
  }

  const clientName = String(req.body?.clientName || '').trim().slice(0, 120);
  const clientContact = String(req.body?.clientContact || '').trim().slice(0, 160);
  const projectSummary = String(req.body?.projectSummary || '').trim().slice(0, 2000);
  const projectTypeId = String(req.body?.projectType || 'saas_mvp');
  const urgencyId = String(req.body?.urgency || 'standard');
  const currency = req.body?.currency === 'USD' ? 'USD' : 'RUB';
  const modulesInput = Array.isArray(req.body?.selectedModules)
    ? req.body.selectedModules.map(String)
    : [];

  if (!clientName || !clientContact) {
    res.status(400).json({
      error: 'Укажите имя и контакт (Telegram, телефон или почту), чтобы закрепить смету.',
      rateLimit: rl,
    });
    return;
  }

  const settings = await loadSiteSettings();
  const computed = calculateServerEstimate(
    projectTypeId,
    modulesInput,
    urgencyId,
    settings.baseDayRateRub
  );

  const slug = `kp-${crypto.randomBytes(3).toString('hex')}`;

  const insertRes = await pool.query(
    `INSERT INTO estimates (
      slug, project_type, selected_modules, urgency, currency,
      estimated_min_rub, estimated_max_rub, estimated_days,
      client_name, client_contact, project_summary, status
    )
    VALUES ($1,$2,$3::jsonb,$4,$5,$6,$7,$8,$9,$10,$11,'new')
    RETURNING
      id, slug,
      project_type AS "projectType",
      selected_modules AS "selectedModules",
      urgency, currency,
      estimated_min_rub AS "estimatedMinRub",
      estimated_max_rub AS "estimatedMaxRub",
      estimated_days AS "estimatedDays",
      client_name AS "clientName",
      client_contact AS "clientContact",
      project_summary AS "projectSummary",
      status,
      created_at AS "createdAt"`,
    [
      slug,
      computed.projectType.id,
      JSON.stringify(computed.validModules),
      computed.urgency.id,
      currency,
      computed.estimatedMinRub,
      computed.estimatedMaxRub,
      computed.estimatedDays,
      clientName,
      clientContact,
      projectSummary,
    ]
  );

  const saved = insertRes.rows[0];
  await redis.set(pkey(`estimate:${slug}`), JSON.stringify(saved), 'EX', 3600);

  res.status(201).json({
    estimate: saved,
    rateLimit: rl,
  });
}));

publicRouter.get('/estimates/:slug', wrapAsync(async (req: Request, res: Response) => {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  if (!/^kp-[a-f0-9]{6,12}$/.test(slug)) {
    res.status(404).json({ error: 'Смета не найдена' });
    return;
  }

  const cached = await readThroughCache(`estimate:${slug}`, 3600, false, async () => {
    const dbRes = await pool.query(
      `SELECT
        id, slug,
        project_type AS "projectType",
        selected_modules AS "selectedModules",
        urgency, currency,
        estimated_min_rub AS "estimatedMinRub",
        estimated_max_rub AS "estimatedMaxRub",
        estimated_days AS "estimatedDays",
        client_name AS "clientName",
        client_contact AS "clientContact",
        project_summary AS "projectSummary",
        status,
        created_at AS "createdAt"
       FROM estimates
       WHERE slug = $1`,
      [slug]
    );
    return dbRes.rows[0] ?? null;
  });

  if (!cached.data) {
    await redis.del(pkey(`estimate:${slug}`));
    res.status(404).json({ error: 'Смета не найдена' });
    return;
  }

  res.json({
    estimate: cached.data,
    cacheSource: cached.source,
    durationMs: cached.durationMs,
  });
}));
