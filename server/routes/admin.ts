import crypto from 'node:crypto';
import {
  Router,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { wrapAsync } from '../async-handler.js';
import { config } from '../config.js';
import { pool } from '../db.js';
import {
  checkSlidingWindowLimit,
  createAdminSession,
  destroyAdminSession,
  flushAppCache,
  inspectRedisState,
  pkey,
  redis,
  verifyAdminSession,
} from '../redis.js';

export const adminRouter = Router();

function extractBearerToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return undefined;
  return header.slice('Bearer '.length).trim();
}

function safeEqualString(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

const requireAdmin = wrapAsync(async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const token = extractBearerToken(req);
  const ok = await verifyAdminSession(token);
  if (!ok) {
    res.status(401).json({ error: 'Сессия недействительна или истекла' });
    return;
  }
  next();
});

adminRouter.post('/login', wrapAsync(async (req: Request, res: Response) => {
  const clientIp = req.ip || 'local';
  const rl = await checkSlidingWindowLimit('admin_login', clientIp, 8, 300_000);
  if (!rl.allowed) {
    res.status(429).json({
      error: `Слишком много попыток входа. Повторите через ${Math.ceil(rl.retryAfterMs / 1000)} сек.`,
    });
    return;
  }

  const password = String(req.body?.password || '');
  if (!safeEqualString(password, config.adminPassword)) {
    res.status(401).json({ error: 'Неверный пароль администратора' });
    return;
  }

  const token = await createAdminSession();
  res.json({ token });
}));

adminRouter.post('/logout', wrapAsync(async (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  await destroyAdminSession(token);
  res.json({ ok: true });
}));

adminRouter.use(requireAdmin);

adminRouter.get('/overview', wrapAsync(async (_req: Request, res: Response) => {
  const [estimatesRes, casesRes, settingsRes, redisState] = await Promise.all([
    pool.query(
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
        admin_notes AS "adminNotes",
        created_at AS "createdAt"
       FROM estimates
       ORDER BY created_at DESC`
    ),
    pool.query(
      `SELECT
        id, slug, title, category,
        period_label AS "periodLabel",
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
        sort_order AS "sortOrder",
        published
       FROM portfolio_cases
       ORDER BY sort_order ASC, id ASC`
    ),
    pool.query('SELECT * FROM site_settings WHERE id = 1'),
    inspectRedisState(),
  ]);

  const s = settingsRes.rows[0];

  res.json({
    estimates: estimatesRes.rows,
    cases: casesRes.rows,
    settings: {
      developerName: s.developer_name,
      roleLabel: s.role_label,
      headline: s.headline,
      subheadline: s.subheadline,
      availabilityText: s.availability_text,
      available: Boolean(s.available),
      githubUrl: s.github_url,
      telegramUrl: s.telegram_url,
      email: s.email,
      baseDayRateRub: Number(s.base_day_rate_rub),
      usdRate: Number(s.usd_rate),
    },
    redis: redisState,
  });
}));

adminRouter.patch('/estimates/:id', wrapAsync(async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const allowedStatuses = new Set(['new', 'discussing', 'accepted', 'archived']);
  const status = allowedStatuses.has(req.body?.status)
    ? String(req.body.status)
    : 'new';
  const adminNotes = String(req.body?.adminNotes ?? '').slice(0, 3000);

  const updated = await pool.query(
    `UPDATE estimates
     SET status = $1, admin_notes = $2
     WHERE id = $3
     RETURNING slug`,
    [status, adminNotes, id]
  );

  if (updated.rows[0]?.slug) {
    await redis.del(pkey(`estimate:${updated.rows[0].slug}`));
  }

  res.json({ ok: true });
}));

adminRouter.delete('/estimates/:id', wrapAsync(async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const deleted = await pool.query(
    'DELETE FROM estimates WHERE id = $1 RETURNING slug',
    [id]
  );
  if (deleted.rows[0]?.slug) {
    await redis.del(pkey(`estimate:${deleted.rows[0].slug}`));
  }
  res.json({ ok: true });
}));

adminRouter.put('/settings', wrapAsync(async (req: Request, res: Response) => {
  const b = req.body ?? {};
  await pool.query(
    `UPDATE site_settings
     SET
       developer_name = $1,
       role_label = $2,
       headline = $3,
       subheadline = $4,
       availability_text = $5,
       available = $6,
       github_url = $7,
       telegram_url = $8,
       email = $9,
       base_day_rate_rub = $10,
       usd_rate = $11,
       updated_at = NOW()
     WHERE id = 1`,
    [
      String(b.developerName || 'Neeriri').trim(),
      String(b.roleLabel || '').trim(),
      String(b.headline || '').trim(),
      String(b.subheadline || '').trim(),
      String(b.availabilityText || '').trim(),
      Boolean(b.available),
      String(b.githubUrl || '').trim(),
      String(b.telegramUrl || '').trim(),
      String(b.email || '').trim(),
      Math.max(3000, Number(b.baseDayRateRub || 18000)),
      Math.max(1, Number(b.usdRate || 96)),
    ]
  );

  await redis.del(pkey('settings'));
  res.json({ ok: true });
}));

adminRouter.post('/cases', wrapAsync(async (req: Request, res: Response) => {
  const b = req.body ?? {};
  const slug =
    String(b.slug || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-') || `case-${Date.now()}`;

  const stack = Array.isArray(b.stack)
    ? b.stack.map((x: unknown) => String(x).trim()).filter(Boolean)
    : [];
  const presetModules = Array.isArray(b.presetModules)
    ? b.presetModules.map(String)
    : ['pg_schema', 'redis_cache'];

  await pool.query(
    `INSERT INTO portfolio_cases (
      slug, title, category, period_label,
      business_problem, engineering_solution, measurable_outcome,
      metric_primary_value, metric_primary_label,
      metric_secondary_value, metric_secondary_label,
      stack, preset_project_type, preset_modules, sort_order, published
    )
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14::jsonb,$15,$16)`,
    [
      slug,
      String(b.title || 'Новый кейс').trim(),
      String(b.category || 'Fullstack System').trim(),
      String(b.periodLabel || '4 недели').trim(),
      String(b.businessProblem || '').trim(),
      String(b.engineeringSolution || '').trim(),
      String(b.measurableOutcome || '').trim(),
      String(b.metricPrimaryValue || '—').trim(),
      String(b.metricPrimaryLabel || '').trim(),
      String(b.metricSecondaryValue || '—').trim(),
      String(b.metricSecondaryLabel || '').trim(),
      JSON.stringify(stack),
      String(b.presetProjectType || 'saas_mvp'),
      JSON.stringify(presetModules),
      Number(b.sortOrder || 10),
      b.published !== false,
    ]
  );

  await redis.del(pkey('cases:published'));
  res.status(201).json({ ok: true });
}));

adminRouter.put('/cases/:id', wrapAsync(async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const b = req.body ?? {};
  const stack = Array.isArray(b.stack)
    ? b.stack.map((x: unknown) => String(x).trim()).filter(Boolean)
    : [];
  const presetModules = Array.isArray(b.presetModules)
    ? b.presetModules.map(String)
    : [];

  await pool.query(
    `UPDATE portfolio_cases
     SET
       title = $1,
       category = $2,
       period_label = $3,
       business_problem = $4,
       engineering_solution = $5,
       measurable_outcome = $6,
       metric_primary_value = $7,
       metric_primary_label = $8,
       metric_secondary_value = $9,
       metric_secondary_label = $10,
       stack = $11::jsonb,
       preset_project_type = $12,
       preset_modules = $13::jsonb,
       sort_order = $14,
       published = $15
     WHERE id = $16`,
    [
      String(b.title || '').trim(),
      String(b.category || '').trim(),
      String(b.periodLabel || '').trim(),
      String(b.businessProblem || '').trim(),
      String(b.engineeringSolution || '').trim(),
      String(b.measurableOutcome || '').trim(),
      String(b.metricPrimaryValue || '').trim(),
      String(b.metricPrimaryLabel || '').trim(),
      String(b.metricSecondaryValue || '').trim(),
      String(b.metricSecondaryLabel || '').trim(),
      JSON.stringify(stack),
      String(b.presetProjectType || 'saas_mvp'),
      JSON.stringify(presetModules),
      Number(b.sortOrder || 0),
      Boolean(b.published),
      id,
    ]
  );

  await redis.del(pkey('cases:published'));
  res.json({ ok: true });
}));

adminRouter.delete('/cases/:id', wrapAsync(async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  await pool.query('DELETE FROM portfolio_cases WHERE id = $1', [id]);
  await redis.del(pkey('cases:published'));
  res.json({ ok: true });
}));

adminRouter.get('/redis', wrapAsync(async (_req: Request, res: Response) => {
  const state = await inspectRedisState();
  res.json(state);
}));

adminRouter.post('/redis/delete-key', wrapAsync(async (req: Request, res: Response) => {
  const key = String(req.body?.key || '');
  if (!key.startsWith(config.keyPrefix) || key.includes(':session:')) {
    res.status(400).json({ error: 'Недопустимый ключ для удаления' });
    return;
  }
  const deleted = await redis.del(key);
  res.json({ deleted: deleted > 0 });
}));

adminRouter.post('/redis/flush', wrapAsync(async (_req: Request, res: Response) => {
  const removed = await flushAppCache(true);
  res.json({ removed });
}));
