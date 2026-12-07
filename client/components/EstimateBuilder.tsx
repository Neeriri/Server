import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ApiError, apiRequest } from '../lib/api';
import { formatMoney, pluralizeDays } from '../lib/format';
import type {
  CurrencyCode,
  ModuleSpec,
  PortfolioCase,
  ProjectTypeSpec,
  RateLimitInfo,
  SavedEstimate,
  SiteSettings,
  UrgencySpec,
} from '../types/api';

interface EstimateBuilderProps {
  settings: SiteSettings;
  projectTypes: ProjectTypeSpec[];
  modules: ModuleSpec[];
  urgencies: UrgencySpec[];
  currency: CurrencyCode;
  activePreset: PortfolioCase | null;
  onClearPreset: () => void;
  onEstimateCreated: (saved: SavedEstimate) => void;
}

export function EstimateBuilder({
  settings,
  projectTypes,
  modules,
  urgencies,
  currency,
  activePreset,
  onClearPreset,
  onEstimateCreated,
}: EstimateBuilderProps) {
  const [projectType, setProjectType] = useState<string>(
    projectTypes[0]?.id ?? 'saas_mvp'
  );
  const [selectedModules, setSelectedModules] = useState<string[]>([
    'pg_schema',
    'auth_rbac',
    'redis_cache',
  ]);
  const [urgency, setUrgency] = useState<string>(urgencies[0]?.id ?? 'standard');

  const [clientName, setClientName] = useState('');
  const [clientContact, setClientContact] = useState('');
  const [projectSummary, setProjectSummary] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rateLimit, setRateLimit] = useState<RateLimitInfo | null>(null);

  useEffect(() => {
    if (!activePreset) return;
    setProjectType(activePreset.presetProjectType);
    setSelectedModules(activePreset.presetModules);
    setUrgency('standard');
  }, [activePreset]);

  useEffect(() => {
    apiRequest<RateLimitInfo>('/api/rate-limit-status')
      .then(setRateLimit)
      .catch(() => {});
  }, []);

  function toggleModule(id: string) {
    setSelectedModules((prev) =>
      prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]
    );
  }

  const calc = useMemo(() => {
    const pt = projectTypes.find((p) => p.id === projectType) ?? projectTypes[0];
    const urg = urgencies.find((u) => u.id === urgency) ?? urgencies[0];
    if (!pt || !urg) {
      return { days: 10, minRub: 180000, maxRub: 210000 };
    }

    const chosen = modules.filter((m) => selectedModules.includes(m.id));
    const modDays = chosen.reduce((acc, m) => acc + m.days, 0);
    const days = Math.max(3, Math.round((pt.baseDays + modDays) * urg.daysMultiplier));

    const baseCost =
      (pt.baseDays + modDays) *
      settings.baseDayRateRub *
      pt.multiplier *
      urg.priceMultiplier;

    const minRub = Math.round((baseCost * 0.94) / 1000) * 1000;
    const maxRub = Math.round((baseCost * 1.12) / 1000) * 1000;

    return { days, minRub, maxRub };
  }, [projectType, selectedModules, urgency, projectTypes, modules, urgencies, settings.baseDayRateRub]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await apiRequest<{
        estimate: SavedEstimate;
        rateLimit: RateLimitInfo;
      }>('/api/estimates', {
        method: 'POST',
        body: JSON.stringify({
          projectType,
          selectedModules,
          urgency,
          currency,
          clientName,
          clientContact,
          projectSummary,
        }),
      });

      setRateLimit(res.rateLimit);
      onEstimateCreated(res.estimate);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.payload.rateLimit) {
          setRateLimit(err.payload.rateLimit as RateLimitInfo);
        }
      } else {
        setError('Не удалось сохранить расчёт. Проверьте соединение.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  const midRub = Math.round((calc.minRub + calc.maxRub) / 2);

  return (
    <section id="estimate" className="section">
      <div className="container">
        <div className="section-header">
          <div>
            <div className="section-kicker">03 / Прозрачный расчёт бюджета и сроков</div>
            <h2 className="section-title">Конструктор сметы и технического задания</h2>
            <p className="section-lead">
              Выберите нужные архитектурные блоки — система сразу покажет реальную
              вилку бюджета, разбивку оплат по этапам и сохранит персональное КП по
              прямой ссылке в PostgreSQL.
            </p>
          </div>
        </div>

        {activePreset && (
          <div className="preset-banner">
            <span>
              Загружена конфигурация по мотивам кейса:{' '}
              <strong>{activePreset.title}</strong>
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onClearPreset}
            >
              Сбросить отметку
            </button>
          </div>
        )}

        <div className="estimate-layout">
          <div>
            <div className="step-block">
              <div className="step-heading">
                <span className="step-num">ШАГ 01</span>
                <h3 className="step-title">Формат продукта</h3>
              </div>
              <div className="type-grid">
                {projectTypes.map((pt) => {
                  const active = pt.id === projectType;
                  return (
                    <button
                      key={pt.id}
                      type="button"
                      className={`choice-card ${active ? 'selected' : ''}`}
                      onClick={() => setProjectType(pt.id)}
                    >
                      <div className="choice-top">
                        <span className="choice-name">{pt.title}</span>
                        <span className="choice-meta">база {pt.baseDays} дн.</span>
                      </div>
                      <div className="choice-desc">{pt.subtitle}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="step-block">
              <div className="step-heading">
                <span className="step-num">ШАГ 02</span>
                <h3 className="step-title">Архитектурные модули ({selectedModules.length} выбрано)</h3>
              </div>
              <div className="modules-grid">
                {modules.map((mod) => {
                  const checked = selectedModules.includes(mod.id);
                  const modPrice = mod.days * settings.baseDayRateRub;
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      className={`choice-card ${checked ? 'selected' : ''}`}
                      onClick={() => toggleModule(mod.id)}
                    >
                      <div className="choice-top">
                        <span className="choice-name">
                          {checked ? '✓ ' : '+ '}
                          {mod.title}
                        </span>
                        <span className="choice-meta">
                          +{mod.days} дн. ·{' '}
                          {formatMoney(modPrice, currency, settings.usdRate)}
                        </span>
                      </div>
                      <div className="choice-desc">{mod.description}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="step-block" style={{ marginBottom: 0 }}>
              <div className="step-heading">
                <span className="step-num">ШАГ 03</span>
                <h3 className="step-title">Темп запуска</h3>
              </div>
              <div className="urgency-grid">
                {urgencies.map((u) => {
                  const active = u.id === urgency;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      className={`choice-card ${active ? 'selected' : ''}`}
                      onClick={() => setUrgency(u.id)}
                    >
                      <div className="choice-top">
                        <span className="choice-name">{u.title}</span>
                      </div>
                      <div className="choice-desc">{u.note}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <aside className="summary-panel">
            <div className="price-display">
              <div className="price-caption">Предварительная оценка под ключ</div>
              <div className="price-range">
                {formatMoney(calc.minRub, currency, settings.usdRate)} —{' '}
                {formatMoney(calc.maxRub, currency, settings.usdRate)}
              </div>
              <div className="timeline-line">
                Ориентировочный срок: <strong>{pluralizeDays(calc.days)}</strong>
              </div>
            </div>

            <div className="milestones-list">
              <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                БЕЗОПАСНАЯ РАЗБИВКА ОПЛАТЫ ПО ЭТАПАМ:
              </div>
              <div className="milestone-row">
                <span>1. Схема БД, ТЗ и прототип API (25%)</span>
                <span className="mono">
                  ~{formatMoney(midRub * 0.25, currency, settings.usdRate)}
                </span>
              </div>
              <div className="milestone-row">
                <span>2. Разработка ядра и интерфейса (45%)</span>
                <span className="mono">
                  ~{formatMoney(midRub * 0.45, currency, settings.usdRate)}
                </span>
              </div>
              <div className="milestone-row">
                <span>3. Тестирование, деплой и сдача (30%)</span>
                <span className="mono">
                  ~{formatMoney(midRub * 0.3, currency, settings.usdRate)}
                </span>
              </div>
            </div>

            <form className="form-stack" onSubmit={handleSubmit}>
              <input
                type="text"
                className="text-input"
                placeholder="Ваше имя или компания *"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                required
              />
              <input
                type="text"
                className="text-input"
                placeholder="Telegram (@username), телефон или почта *"
                value={clientContact}
                onChange={(e) => setClientContact(e.target.value)}
                required
              />
              <textarea
                className="textarea-input"
                rows={3}
                placeholder="Кратко о задаче (необязательно: например, ниша, сроки или ссылка на текущий сайт)"
                value={projectSummary}
                onChange={(e) => setProjectSummary(e.target.value)}
              />

              {error && <div className="error-alert">{error}</div>}

              <button
                type="submit"
                className="btn btn-primary btn-lg"
                style={{ width: '100%' }}
                disabled={submitting}
              >
                {submitting
                  ? 'Сохранение в PostgreSQL...'
                  : 'Сохранить КП и получить прямую ссылку'}
              </button>
            </form>

            {rateLimit && (
              <div className="rl-box" title="Реальный Lua Sliding-Window лимитер в Redis">
                <span>Redis Rate-Limit:</span>
                <span>
                  доступно {rateLimit.remaining} из {rateLimit.limit} расчётов
                </span>
              </div>
            )}
          </aside>
        </div>
      </div>
    </section>
  );
}
