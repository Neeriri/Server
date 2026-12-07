import { pool } from './db.js';

export async function runMigrationsAndSeed(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS site_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      developer_name TEXT NOT NULL,
      role_label TEXT NOT NULL,
      headline TEXT NOT NULL,
      subheadline TEXT NOT NULL,
      availability_text TEXT NOT NULL,
      available BOOLEAN NOT NULL DEFAULT TRUE,
      github_url TEXT NOT NULL,
      telegram_url TEXT NOT NULL,
      email TEXT NOT NULL,
      base_day_rate_rub INTEGER NOT NULL DEFAULT 18000,
      usd_rate NUMERIC(10, 2) NOT NULL DEFAULT 96.00,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS portfolio_cases (
      id SERIAL PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      period_label TEXT NOT NULL,
      business_problem TEXT NOT NULL,
      engineering_solution TEXT NOT NULL,
      measurable_outcome TEXT NOT NULL,
      metric_primary_value TEXT NOT NULL,
      metric_primary_label TEXT NOT NULL,
      metric_secondary_value TEXT NOT NULL,
      metric_secondary_label TEXT NOT NULL,
      stack JSONB NOT NULL DEFAULT '[]'::jsonb,
      preset_project_type TEXT NOT NULL DEFAULT 'saas_mvp',
      preset_modules JSONB NOT NULL DEFAULT '[]'::jsonb,
      sort_order INTEGER NOT NULL DEFAULT 0,
      published BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS estimates (
      id SERIAL PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      project_type TEXT NOT NULL,
      selected_modules JSONB NOT NULL DEFAULT '[]'::jsonb,
      urgency TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'RUB',
      estimated_min_rub INTEGER NOT NULL,
      estimated_max_rub INTEGER NOT NULL,
      estimated_days INTEGER NOT NULL,
      client_name TEXT NOT NULL,
      client_contact TEXT NOT NULL,
      project_summary TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'new',
      admin_notes TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS benchmark_transactions (
      id INTEGER PRIMARY KEY,
      customer_id INTEGER NOT NULL,
      segment TEXT NOT NULL,
      region TEXT NOT NULL,
      payment_channel TEXT NOT NULL,
      amount_rub INTEGER NOT NULL,
      db_cost_ms NUMERIC(6, 2) NOT NULL,
      status TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_bench_tx_created_at
      ON benchmark_transactions (created_at DESC);
  `);

  await pool.query(
    `
    INSERT INTO site_settings (
      id, developer_name, role_label, headline, subheadline,
      availability_text, available, github_url, telegram_url, email,
      base_day_rate_rub, usd_rate
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    ON CONFLICT (id) DO NOTHING
    `,
    [
      1,
      'Neeriri',
      'Fullstack TypeScript Engineer · React / Node.js / PostgreSQL / Redis',
      'Разрабатываю быстрые веб-продукты, личные кабинеты и высоконагруженные API под ключ',
      'Без посредников и раздутых смет агентства. Прозрачная архитектура на TypeScript, реальная база данных PostgreSQL, кэширование в Redis и поэтапная сдача по спринтам.',
      'Свободен для нового проекта · старт в течение 48 часов',
      true,
      'https://github.com/Neeriri/Server',
      'https://t.me/neeriri',
      'neeriri.dev@proton.me',
      18000,
      96.0,
    ]
  );

  const casesCountRes = await pool.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM portfolio_cases'
  );
  if (Number(casesCountRes.rows[0]?.count ?? 0) === 0) {
    const initialCases = [
      {
        slug: 'b2b-wholesale-catalog',
        title: 'B2B-портал оптовых закупок с персональными матрицами цен (140 000 SKU)',
        category: 'E-Commerce / Highload B2B',
        period_label: '6 недель · под ключ',
        business_problem:
          'При фильтрации каталога с учётом индивидуальных скидок дилеров старый бэкенд отвечал 1.6–2.3 секунды. Оптовые клиенты бросали сборку крупных заказов и уходили к менеджерам в мессенджеры.',
        engineering_solution:
          'Перевёл интерфейс на React + TypeScript с виртуализацией длинных прайс-листов. В PostgreSQL выстроил составные индексы и материализованные представления, а расчётные прайс-матрицы вынес в Redis с точечной инвалидацией по вебхуку из учётной системы.',
        measurable_outcome:
          'Отклик фильтрации снизился до 14 мс. Конверсия в самостоятельно оформленный оптовый заказ выросла на 31%, а менеджеры разгрузились от ручной набивки накладных.',
        metric_primary_value: '1 850 → 14 мс',
        metric_primary_label: 'скорость фильтрации прайса',
        metric_secondary_value: '+31%',
        metric_secondary_label: 'рост онлайн-заказов без участия менеджера',
        stack: ['React 19', 'TypeScript', 'Node.js', 'PostgreSQL 18', 'Redis Cache-Aside', 'REST Webhooks'],
        preset_project_type: 'highload_catalog',
        preset_modules: ['auth_rbac', 'pg_schema', 'redis_cache', 'integrations', 'admin_analytics', 'deploy_cicd'],
        sort_order: 1,
      },
      {
        slug: 'atomic-booking-billing',
        title: 'Система бронирования слотов и приёма оплат с защитой от двойной записи',
        category: 'SaaS / FinTech & Booking',
        period_label: '5 недель · архитектура + фронтенд + API',
        business_problem:
          'Во время распродаж несколько клиентов одновременно оплачивали один и тот же свободный слот. Бизнес терял деньги на комиссиях эквайринга при возвратах и получал негатив.',
        engineering_solution:
          'Реализовал атомарный временный резерв слота на 10 минут через ключи Redis с автоматическим TTL, транзакционную фиксацию заказа в PostgreSQL (SELECT FOR UPDATE SKIP LOCKED) и идемпотентную обработку платёжных вебхуков.',
        measurable_outcome:
          'Ноль коллизий и овербукинга на пиковых нагрузках до 420 запросов в секунду. Полностью автоматизирована выдача чеков и обновление расписания в реальном времени.',
        metric_primary_value: '0 дублей',
        metric_primary_label: 'при пике 420 RPS на акциях',
        metric_secondary_value: '99.98%',
        metric_secondary_label: 'успешных авто-сверок платежей',
        stack: ['TypeScript', 'React', 'PostgreSQL Transactions', 'Redis Locks & TTL', 'Payment Webhooks'],
        preset_project_type: 'saas_mvp',
        preset_modules: ['auth_rbac', 'pg_schema', 'payments_webhooks', 'redis_cache', 'realtime', 'deploy_cicd'],
        sort_order: 2,
      },
      {
        slug: 'logistics-operations-crm',
        title: 'Операционная CRM и финансовый дашборд для логистической компании',
        category: 'Internal Tools / CRM & ERP',
        period_label: '7 недель · замена 14 таблиц и ручных сверок',
        business_problem:
          'Заявки, ставки перевозчиков и дебиторская задолженность велись в десятках таблиц. Расчёт реальной маржи по рейсам занимал полдня, а ошибки операторов стоили сотен тысяч рублей в месяц.',
        engineering_solution:
          'Спроектировал строгую реляционную схему PostgreSQL с журналом аудита изменений, ролевой доступ, быстрый интерфейс оператора с клавиатурной навигацией на React и кэширование тяжёлых P&L-сводок в Redis.',
        measurable_outcome:
          'Оформление заявки ускорилось с 18 до 4 минут. Собственник видит чистую маржу и кассовые разрывы в живом дашборде за долю секунды.',
        metric_primary_value: '18 → 4 мин',
        metric_primary_label: 'время обработки одной заявки',
        metric_secondary_value: '240 ч/мес',
        metric_secondary_label: 'экономии рабочего времени отдела',
        stack: ['React', 'TypeScript', 'PostgreSQL Audit Log', 'Redis Aggregation Cache', 'RBAC Sessions'],
        preset_project_type: 'crm_internal',
        preset_modules: ['auth_rbac', 'pg_schema', 'admin_analytics', 'realtime', 'integrations'],
        sort_order: 3,
      },
      {
        slug: 'saas-performance-rescue',
        title: 'Ускорение действующего SaaS-сервиса перед масштабированием платного трафика',
        category: 'Performance Audit & Optimization',
        period_label: '2 недели · без остановки продакшена',
        business_problem:
          'Сервис заказчика начинал отдавать 504 Gateway Timeout уже при 60 активных пользователях. Запускать рекламную кампанию было нельзя, а переписывать продукт с нуля — слишком долго.',
        engineering_solution:
          'Провёл аудит планов запросов EXPLAIN (ANALYZE, BUFFERS), убрал N+1 выборки, вынес сессии и горячие справочники в Redis, подключил Sliding-Window Rate Limiter на публичные API.',
        measurable_outcome:
          'P95 ответа API снизился с 920 мс до 24 мс на том же сервере без удорожания инфраструктуры. Заказчик успешно провёл запуск трафика без единого падения.',
        metric_primary_value: '920 → 24 мс',
        metric_primary_label: 'задержка API (P95)',
        metric_secondary_value: '×18 запас',
        metric_secondary_label: 'по пропускной способности на том же VPS',
        stack: ['PostgreSQL EXPLAIN', 'Redis Pipelining', 'Lua Rate Limiter', 'Node.js', 'TypeScript'],
        preset_project_type: 'optimization',
        preset_modules: ['pg_schema', 'redis_cache', 'deploy_cicd'],
        sort_order: 4,
      },
    ];

    for (const item of initialCases) {
      await pool.query(
        `
        INSERT INTO portfolio_cases (
          slug, title, category, period_label,
          business_problem, engineering_solution, measurable_outcome,
          metric_primary_value, metric_primary_label,
          metric_secondary_value, metric_secondary_label,
          stack, preset_project_type, preset_modules, sort_order, published
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14::jsonb,$15,TRUE)
        `,
        [
          item.slug,
          item.title,
          item.category,
          item.period_label,
          item.business_problem,
          item.engineering_solution,
          item.measurable_outcome,
          item.metric_primary_value,
          item.metric_primary_label,
          item.metric_secondary_value,
          item.metric_secondary_label,
          JSON.stringify(item.stack),
          item.preset_project_type,
          JSON.stringify(item.preset_modules),
          item.sort_order,
        ]
      );
    }
    console.log('[pg] Seeded initial portfolio case studies');
  }

  const benchCountRes = await pool.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM benchmark_transactions'
  );
  if (Number(benchCountRes.rows[0]?.count ?? 0) < 60000) {
    console.log('[pg] Seeding 60,000 analytical rows into benchmark_transactions...');
    await pool.query('TRUNCATE TABLE benchmark_transactions');
    await pool.query(`
      INSERT INTO benchmark_transactions (
        id, customer_id, segment, region, payment_channel,
        amount_rub, db_cost_ms, status, created_at
      )
      SELECT
        g AS id,
        1000 + ((g * 7919) % 8500) AS customer_id,
        (ARRAY['B2B Wholesale', 'SaaS Subscription', 'Enterprise Contract', 'Marketplace Order', 'API Usage Billing'])[1 + (g % 5)] AS segment,
        (ARRAY['RU-MOW', 'RU-SPE', 'KZ-ALA', 'EU-CENTRAL', 'CIS-REGIONS', 'MENA-DXB'])[1 + ((g * 13) % 6)] AS region,
        (ARRAY['SBP Instant', 'Corporate Invoice', 'Bank Card', 'Recurring Token'])[1 + ((g * 7) % 4)] AS payment_channel,
        1500 + ((g * 3571) % 185000) AS amount_rub,
        ROUND((12.5 + ((g * 97) % 1400) / 10.0)::numeric, 2) AS db_cost_ms,
        CASE
          WHEN g % 19 = 0 THEN 'refunded'
          WHEN g % 11 = 0 THEN 'pending'
          ELSE 'settled'
        END AS status,
        NOW() - ((g % 180) || ' days')::interval - ((g % 86400) || ' seconds')::interval AS created_at
      FROM generate_series(1, 60000) AS g;

      ANALYZE benchmark_transactions;
    `);
    console.log('[pg] 60,000 benchmark rows ready');
  }
}
