export interface ProjectTypeSpec {
  id: string;
  title: string;
  subtitle: string;
  baseDays: number;
  multiplier: number;
}

export interface ModuleSpec {
  id: string;
  title: string;
  description: string;
  deliverable: string;
  days: number;
}

export interface UrgencySpec {
  id: string;
  title: string;
  note: string;
  priceMultiplier: number;
  daysMultiplier: number;
}

export const PROJECT_TYPES: ProjectTypeSpec[] = [
  {
    id: 'saas_mvp',
    title: 'Веб-сервис / SaaS с нуля',
    subtitle: 'Полноценный коммерческий продукт: клиентский интерфейс, серверное API, база и биллинг',
    baseDays: 7,
    multiplier: 1.0,
  },
  {
    id: 'crm_internal',
    title: 'Личный кабинет / CRM / ERP',
    subtitle: 'Автоматизация заявок, финансов, ролей сотрудников и аналитики вместо таблиц',
    baseDays: 8,
    multiplier: 1.05,
  },
  {
    id: 'highload_catalog',
    title: 'B2B-портал / Нагруженный каталог',
    subtitle: 'Сложная фильтрация десятков тысяч позиций, персональные цены и мгновенный поиск',
    baseDays: 9,
    multiplier: 1.1,
  },
  {
    id: 'optimization',
    title: 'Доработка и ускорение проекта',
    subtitle: 'Устранение тормозов БД, внедрение Redis, рефакторинг узких мест без простоя бизнеса',
    baseDays: 4,
    multiplier: 0.95,
  },
];

export const ARCHITECTURE_MODULES: ModuleSpec[] = [
  {
    id: 'pg_schema',
    title: 'Ядро БД PostgreSQL + миграции',
    description: 'Строгая реляционная схема, транзакции, составные индексы без потери данных',
    deliverable: 'Схема таблиц, SQL-миграции, резервное копирование',
    days: 4,
  },
  {
    id: 'auth_rbac',
    title: 'Авторизация, роли и сессии в Redis',
    description: 'Личные кабинеты, разграничение прав доступа, мгновенный отзыв токенов',
    deliverable: 'Модуль входа, RBAC-middleware, хранение сессий в Redis',
    days: 3,
  },
  {
    id: 'redis_cache',
    title: 'Кэширование Redis + защита от спама',
    description: 'Cache-Aside для тяжёлых выборок, инвалидация по событиям и Sliding-Window Rate Limiter',
    deliverable: 'Слой кэширования с TTL, анти-спам защита публичных эндпоинтов',
    days: 3,
  },
  {
    id: 'payments_webhooks',
    title: 'Приём оплат, СБП и вебхуки',
    description: 'Идемпотентная обработка платежей, подписки, защита от двойного списания',
    deliverable: 'Платёжный шлюз, журнал транзакций, авто-сверка статусов',
    days: 4,
  },
  {
    id: 'admin_analytics',
    title: 'Панель управления и отчёты',
    description: 'Управление контентом, клиентами, статусами заказов и сводные финансовые метрики',
    deliverable: 'Закрытая админ-консоль с фильтрами и выгрузкой данных',
    days: 4,
  },
  {
    id: 'integrations',
    title: 'Интеграции (Telegram, CRM, 1С, S3)',
    description: 'Двусторонний обмен по REST/Webhooks, уведомления в Telegram и файловое хранилище',
    deliverable: 'Коннекторы внешних API с очередью повторных попыток',
    days: 4,
  },
  {
    id: 'realtime',
    title: 'Живые обновления без перезагрузки',
    description: 'Мгновенная синхронизация статусов заказов, уведомлений и слотов бронирования',
    deliverable: 'Событийный канал обновления UI в реальном времени',
    days: 3,
  },
  {
    id: 'deploy_cicd',
    title: 'Продакшен-деплой и мониторинг',
    description: 'Настройка Linux VPS, Nginx, SSL, автосборка из GitHub и проверка здоровья сервисов',
    deliverable: 'Готовый боевой контур с документацией запуска',
    days: 2,
  },
];

export const URGENCY_OPTIONS: UrgencySpec[] = [
  {
    id: 'standard',
    title: 'Стандартный график',
    note: 'Оплата и сдача по этапам каждые 5–7 дней',
    priceMultiplier: 1.0,
    daysMultiplier: 1.0,
  },
  {
    id: 'priority',
    title: 'Приоритетный запуск',
    note: 'Выделенный слот с ускорением сроков на 25%',
    priceMultiplier: 1.25,
    daysMultiplier: 0.75,
  },
  {
    id: 'mvp_first',
    title: 'Сначала боевое ядро (MVP)',
    note: 'Фокус на скорейшем запуске первых продаж без лишних функций',
    priceMultiplier: 0.88,
    daysMultiplier: 0.85,
  },
];

export interface ComputedEstimate {
  estimatedDays: number;
  estimatedMinRub: number;
  estimatedMaxRub: number;
  validModules: string[];
  projectType: ProjectTypeSpec;
  urgency: UrgencySpec;
}

export function calculateServerEstimate(
  projectTypeId: string,
  moduleIds: string[],
  urgencyId: string,
  baseDayRateRub: number
): ComputedEstimate {
  const projectType =
    PROJECT_TYPES.find((p) => p.id === projectTypeId) ?? PROJECT_TYPES[0];
  const urgency =
    URGENCY_OPTIONS.find((u) => u.id === urgencyId) ?? URGENCY_OPTIONS[0];

  const uniqueModules = Array.from(new Set(moduleIds));
  const selectedSpecs = ARCHITECTURE_MODULES.filter((m) =>
    uniqueModules.includes(m.id)
  );

  const moduleDays = selectedSpecs.reduce((acc, m) => acc + m.days, 0);
  const rawDays = (projectType.baseDays + moduleDays) * urgency.daysMultiplier;
  const estimatedDays = Math.max(3, Math.round(rawDays));

  const baseCost =
    (projectType.baseDays + moduleDays) *
    baseDayRateRub *
    projectType.multiplier *
    urgency.priceMultiplier;

  const estimatedMinRub = Math.round((baseCost * 0.94) / 1000) * 1000;
  const estimatedMaxRub = Math.round((baseCost * 1.12) / 1000) * 1000;

  return {
    estimatedDays,
    estimatedMinRub,
    estimatedMaxRub,
    validModules: selectedSpecs.map((m) => m.id),
    projectType,
    urgency,
  };
}
