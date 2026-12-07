import { useEffect, useState, type FormEvent } from 'react';
import {
  ApiError,
  apiRequest,
  getStoredAdminToken,
  setStoredAdminToken,
} from '../lib/api';
import { formatDateTime, formatMoney, formatNumber } from '../lib/format';
import type {
  AdminOverviewResponse,
  PortfolioCase,
  RedisTelemetry,
  SavedEstimate,
  SiteSettings,
} from '../types/api';

interface AdminModalProps {
  onClose: () => void;
  onDataMutated: () => void;
  onOpenEstimate: (est: SavedEstimate) => void;
}

type AdminTab = 'leads' | 'cases' | 'settings' | 'redis';

const STATUS_LABELS: Record<SavedEstimate['status'], string> = {
  new: 'Новая',
  discussing: 'В обсуждении',
  accepted: 'В работе',
  archived: 'Архив',
};

export function AdminModal({
  onClose,
  onDataMutated,
  onOpenEstimate,
}: AdminModalProps) {
  const [authed, setAuthed] = useState<boolean>(Boolean(getStoredAdminToken()));
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<AdminTab>('leads');
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [settingsDraft, setSettingsDraft] = useState<SiteSettings | null>(null);
  const [editingCase, setEditingCase] = useState<Partial<PortfolioCase> | null>(
    null
  );
  const [stackInput, setStackInput] = useState('');

  async function loadOverview() {
    setLoading(true);
    try {
      const res = await apiRequest<AdminOverviewResponse>(
        '/api/admin/overview',
        {},
        true
      );
      setOverview(res);
      setSettingsDraft(res.settings);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setStoredAdminToken(null);
        setAuthed(false);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (authed) {
      void loadOverview();
    }
  }, [authed]);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    try {
      const res = await apiRequest<{ token: string }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      setStoredAdminToken(res.token);
      setPassword('');
      setAuthed(true);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Ошибка авторизации');
    }
  }

  async function handleLogout() {
    await apiRequest('/api/admin/logout', { method: 'POST' }, true).catch(
      () => {}
    );
    setStoredAdminToken(null);
    setAuthed(false);
    setOverview(null);
  }

  function flash(msg: string) {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(null), 2600);
  }

  async function updateLead(
    item: SavedEstimate,
    nextStatus: SavedEstimate['status'],
    nextNotes: string
  ) {
    await apiRequest(
      `/api/admin/estimates/${item.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus, adminNotes: nextNotes }),
      },
      true
    );
    flash(`Заявка #${item.slug} обновлена`);
    await loadOverview();
  }

  async function deleteLead(id: number) {
    await apiRequest(`/api/admin/estimates/${id}`, { method: 'DELETE' }, true);
    flash('Заявка удалена');
    await loadOverview();
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    if (!settingsDraft) return;
    await apiRequest(
      '/api/admin/settings',
      {
        method: 'PUT',
        body: JSON.stringify(settingsDraft),
      },
      true
    );
    flash('Настройки сохранены в PostgreSQL · кэш Redis обновлён');
    onDataMutated();
    await loadOverview();
  }

  async function handleSaveCase(e: FormEvent) {
    e.preventDefault();
    if (!editingCase) return;
    const payload = {
      ...editingCase,
      stack: stackInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    };

    if (editingCase.id) {
      await apiRequest(
        `/api/admin/cases/${editingCase.id}`,
        {
          method: 'PUT',
          body: JSON.stringify(payload),
        },
        true
      );
    } else {
      await apiRequest(
        '/api/admin/cases',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        true
      );
    }

    setEditingCase(null);
    flash('Кейс сохранён · ключ pf:cases:published сброшен в Redis');
    onDataMutated();
    await loadOverview();
  }

  async function handleDeleteCase(id: number) {
    await apiRequest(`/api/admin/cases/${id}`, { method: 'DELETE' }, true);
    flash('Кейс удалён');
    onDataMutated();
    await loadOverview();
  }

  async function handleRefreshRedis() {
    const state = await apiRequest<RedisTelemetry>(
      '/api/admin/redis',
      {},
      true
    );
    setOverview((prev) => (prev ? { ...prev, redis: state } : prev));
    flash('Снимок Redis обновлён');
  }

  async function handleDeleteRedisKey(key: string) {
    await apiRequest(
      '/api/admin/redis/delete-key',
      {
        method: 'POST',
        body: JSON.stringify({ key }),
      },
      true
    );
    flash(`Ключ ${key} удалён`);
    await handleRefreshRedis();
  }

  async function handleFlushRedis() {
    const res = await apiRequest<{ removed: number }>(
      '/api/admin/redis/flush',
      { method: 'POST' },
      true
    );
    flash(`Очищено ключей кэша: ${res.removed}`);
    await handleRefreshRedis();
  }

  const pipelineRub =
    overview?.estimates
      .filter((e) => e.status !== 'archived')
      .reduce((acc, e) => acc + e.estimatedMinRub, 0) ?? 0;

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`modal-card ${authed ? 'wide' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div>
            <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              NEERIRI ENGINEERING CONSOLE · REDIS SESSION AUTH
            </div>
            <strong style={{ fontSize: 15.5 }}>
              {authed
                ? 'Управление заявками, кейсами, ставками и кэшем Redis'
                : 'Вход в консоль администратора'}
            </strong>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            {statusMsg && <span className="badge badge-hit">{statusMsg}</span>}
            {authed && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleLogout}
              >
                Выйти
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onClose}
            >
              Закрыть
            </button>
          </div>
        </div>

        {!authed ? (
          <div className="modal-body">
            <form className="form-stack" onSubmit={handleLogin}>
              <label className="field-label">
                Пароль администратора (задаётся в .env → ADMIN_PASSWORD)
              </label>
              <input
                type="password"
                className="text-input mono"
                placeholder="Введите пароль..."
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus
                required
              />
              {authError && <div className="error-alert">{authError}</div>}
              <button type="submit" className="btn btn-primary">
                Открыть сессию в Redis
              </button>
            </form>
          </div>
        ) : (
          <>
            <div className="admin-tabs">
              <button
                type="button"
                className={`admin-tab ${tab === 'leads' ? 'active' : ''}`}
                onClick={() => setTab('leads')}
              >
                Заявки и КП ({overview?.estimates.length ?? 0})
              </button>
              <button
                type="button"
                className={`admin-tab ${tab === 'cases' ? 'active' : ''}`}
                onClick={() => setTab('cases')}
              >
                Кейсы портфолио ({overview?.cases.length ?? 0})
              </button>
              <button
                type="button"
                className={`admin-tab ${tab === 'settings' ? 'active' : ''}`}
                onClick={() => setTab('settings')}
              >
                Ставки и контакты
              </button>
              <button
                type="button"
                className={`admin-tab ${tab === 'redis' ? 'active' : ''}`}
                onClick={() => setTab('redis')}
              >
                Инспектор Redis ({overview?.redis.keys.length ?? 0} ключей)
              </button>
            </div>

            <div className="modal-body">
              {loading && !overview && (
                <div className="mono" style={{ color: 'var(--text-muted)' }}>
                  Загрузка данных из PostgreSQL 18 и Redis...
                </div>
              )}

              {overview && tab === 'leads' && (
                <div>
                  <div className="admin-stats">
                    <div className="tele-card">
                      <div className="tele-label">ВСЕГО КП В БАЗЕ</div>
                      <div className="tele-value">{overview.estimates.length}</div>
                    </div>
                    <div className="tele-card">
                      <div className="tele-label">НОВЫХ ЗАЯВОК</div>
                      <div className="tele-value">
                        {
                          overview.estimates.filter((e) => e.status === 'new')
                            .length
                        }
                      </div>
                    </div>
                    <div className="tele-card">
                      <div className="tele-label">В РАБОТЕ</div>
                      <div className="tele-value">
                        {
                          overview.estimates.filter(
                            (e) => e.status === 'accepted'
                          ).length
                        }
                      </div>
                    </div>
                    <div className="tele-card">
                      <div className="tele-label">ОБЪЁМ ВОРОНКИ (ОТ)</div>
                      <div className="tele-value">
                        {formatMoney(
                          pipelineRub,
                          'RUB',
                          overview.settings.usdRate
                        )}
                      </div>
                    </div>
                  </div>

                  {overview.estimates.length === 0 ? (
                    <div style={{ color: 'var(--text-muted)', fontSize: 13.5 }}>
                      Пока нет сохранённых заявок. Создайте тестовый расчёт в
                      конструкторе сметы на главной странице.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      {overview.estimates.map((est) => (
                        <LeadRow
                          key={est.id}
                          estimate={est}
                          usdRate={overview.settings.usdRate}
                          onSave={updateLead}
                          onDelete={deleteLead}
                          onOpenKp={() => onOpenEstimate(est)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {overview && tab === 'cases' && (
                <div>
                  {!editingCase ? (
                    <>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          marginBottom: 14,
                        }}
                      >
                        <span style={{ color: 'var(--text-secondary)', fontSize: 13.5 }}>
                          Любое изменение мгновенно сбрасывает кэш витрины в Redis.
                        </span>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => {
                            setEditingCase({
                              title: '',
                              category: 'SaaS / Web System',
                              periodLabel: '4 недели',
                              businessProblem: '',
                              engineeringSolution: '',
                              measurableOutcome: '',
                              metricPrimaryValue: '25 мс',
                              metricPrimaryLabel: 'отклик API',
                              metricSecondaryValue: '+25%',
                              metricSecondaryLabel: 'рост конверсии',
                              presetProjectType: 'saas_mvp',
                              presetModules: ['pg_schema', 'auth_rbac', 'redis_cache'],
                              sortOrder: overview.cases.length + 1,
                              published: true,
                            });
                            setStackInput('React 19, TypeScript, PostgreSQL 18, Redis');
                          }}
                        >
                          + Добавить кейс
                        </button>
                      </div>

                      <div className="data-table-wrap">
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>#</th>
                              <th>Заголовок кейса</th>
                              <th>Метрики</th>
                              <th>Статус</th>
                              <th>Действия</th>
                            </tr>
                          </thead>
                          <tbody>
                            {overview.cases.map((c) => (
                              <tr key={c.id}>
                                <td className="mono">{c.sortOrder}</td>
                                <td className="primary-col">{c.title}</td>
                                <td className="mono">
                                  {c.metricPrimaryValue} / {c.metricSecondaryValue}
                                </td>
                                <td>
                                  <span
                                    className={`badge ${
                                      c.published ? 'badge-hit' : 'badge-neutral'
                                    }`}
                                  >
                                    {c.published ? 'Опубликован' : 'Скрыт'}
                                  </span>
                                </td>
                                <td style={{ display: 'flex', gap: 6 }}>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => {
                                      setEditingCase(c);
                                      setStackInput(c.stack.join(', '));
                                    }}
                                  >
                                    Изменить
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-danger btn-sm"
                                    onClick={() => handleDeleteCase(c.id)}
                                  >
                                    Удалить
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  ) : (
                    <form className="form-stack" onSubmit={handleSaveCase}>
                      <div className="field-grid">
                        <div>
                          <label className="field-label">Название кейса</label>
                          <input
                            className="text-input"
                            value={editingCase.title ?? ''}
                            onChange={(e) =>
                              setEditingCase({ ...editingCase, title: e.target.value })
                            }
                            required
                          />
                        </div>
                        <div>
                          <label className="field-label">Категория и сроки</label>
                          <div style={{ display: 'flex', gap: 8 }}>
                            <input
                              className="text-input"
                              placeholder="Категория"
                              value={editingCase.category ?? ''}
                              onChange={(e) =>
                                setEditingCase({
                                  ...editingCase,
                                  category: e.target.value,
                                })
                              }
                            />
                            <input
                              className="text-input"
                              placeholder="Срок"
                              value={editingCase.periodLabel ?? ''}
                              onChange={(e) =>
                                setEditingCase({
                                  ...editingCase,
                                  periodLabel: e.target.value,
                                })
                              }
                            />
                          </div>
                        </div>
                      </div>

                      <div className="field-grid">
                        <div>
                          <label className="field-label">Главная метрика и подпись</label>
                          <div style={{ display: 'flex', gap: 8 }}>
                            <input
                              className="text-input mono"
                              value={editingCase.metricPrimaryValue ?? ''}
                              onChange={(e) =>
                                setEditingCase({
                                  ...editingCase,
                                  metricPrimaryValue: e.target.value,
                                })
                              }
                            />
                            <input
                              className="text-input"
                              value={editingCase.metricPrimaryLabel ?? ''}
                              onChange={(e) =>
                                setEditingCase({
                                  ...editingCase,
                                  metricPrimaryLabel: e.target.value,
                                })
                              }
                            />
                          </div>
                        </div>
                        <div>
                          <label className="field-label">Вторая метрика и подпись</label>
                          <div style={{ display: 'flex', gap: 8 }}>
                            <input
                              className="text-input mono"
                              value={editingCase.metricSecondaryValue ?? ''}
                              onChange={(e) =>
                                setEditingCase({
                                  ...editingCase,
                                  metricSecondaryValue: e.target.value,
                                })
                              }
                            />
                            <input
                              className="text-input"
                              value={editingCase.metricSecondaryLabel ?? ''}
                              onChange={(e) =>
                                setEditingCase({
                                  ...editingCase,
                                  metricSecondaryLabel: e.target.value,
                                })
                              }
                            />
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="field-label">Задача бизнеса</label>
                        <textarea
                          className="textarea-input"
                          rows={2}
                          value={editingCase.businessProblem ?? ''}
                          onChange={(e) =>
                            setEditingCase({
                              ...editingCase,
                              businessProblem: e.target.value,
                            })
                          }
                          required
                        />
                      </div>

                      <div>
                        <label className="field-label">Инженерное решение</label>
                        <textarea
                          className="textarea-input"
                          rows={2}
                          value={editingCase.engineeringSolution ?? ''}
                          onChange={(e) =>
                            setEditingCase({
                              ...editingCase,
                              engineeringSolution: e.target.value,
                            })
                          }
                          required
                        />
                      </div>

                      <div>
                        <label className="field-label">Измеримый результат</label>
                        <textarea
                          className="textarea-input"
                          rows={2}
                          value={editingCase.measurableOutcome ?? ''}
                          onChange={(e) =>
                            setEditingCase({
                              ...editingCase,
                              measurableOutcome: e.target.value,
                            })
                          }
                          required
                        />
                      </div>

                      <div className="field-grid">
                        <div>
                          <label className="field-label">Стек технологий (через запятую)</label>
                          <input
                            className="text-input mono"
                            value={stackInput}
                            onChange={(e) => setStackInput(e.target.value)}
                          />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 16, paddingTop: 20 }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={editingCase.published !== false}
                              onChange={(e) =>
                                setEditingCase({
                                  ...editingCase,
                                  published: e.target.checked,
                                })
                              }
                            />
                            <span>Показывать на сайте</span>
                          </label>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: 10 }}>
                        <button type="submit" className="btn btn-primary">
                          Сохранить кейс в PostgreSQL
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => setEditingCase(null)}
                        >
                          Отмена
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {overview && settingsDraft && tab === 'settings' && (
                <form className="form-stack" onSubmit={handleSaveSettings}>
                  <div className="field-grid">
                    <div>
                      <label className="field-label">Имя / Бренд</label>
                      <input
                        className="text-input"
                        value={settingsDraft.developerName}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            developerName: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className="field-label">Специализация</label>
                      <input
                        className="text-input"
                        value={settingsDraft.roleLabel}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            roleLabel: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>

                  <div>
                    <label className="field-label">Главный коммерческий заголовок</label>
                    <input
                      className="text-input"
                      value={settingsDraft.headline}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          headline: e.target.value,
                        })
                      }
                    />
                  </div>

                  <div>
                    <label className="field-label">Подзаголовок</label>
                    <textarea
                      className="textarea-input"
                      rows={2}
                      value={settingsDraft.subheadline}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          subheadline: e.target.value,
                        })
                      }
                    />
                  </div>

                  <div className="field-grid">
                    <div>
                      <label className="field-label">
                        Базовая ставка за рабочий день (₽) — влияет на весь калькулятор
                      </label>
                      <input
                        type="number"
                        className="text-input mono"
                        value={settingsDraft.baseDayRateRub}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            baseDayRateRub: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className="field-label">Курс пересчёта USD (₽ за $1)</label>
                      <input
                        type="number"
                        className="text-input mono"
                        value={settingsDraft.usdRate}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            usdRate: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="field-grid">
                    <div>
                      <label className="field-label">Ссылка на Telegram</label>
                      <input
                        className="text-input mono"
                        value={settingsDraft.telegramUrl}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            telegramUrl: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className="field-label">Ссылка на GitHub</label>
                      <input
                        className="text-input mono"
                        value={settingsDraft.githubUrl}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            githubUrl: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="field-grid">
                    <div>
                      <label className="field-label">Статус доступности в шапке</label>
                      <input
                        className="text-input"
                        value={settingsDraft.availabilityText}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            availabilityText: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className="field-label">Контактная почта</label>
                      <input
                        className="text-input mono"
                        value={settingsDraft.email}
                        onChange={(e) =>
                          setSettingsDraft({
                            ...settingsDraft,
                            email: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>

                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={settingsDraft.available}
                      onChange={(e) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          available: e.target.checked,
                        })
                      }
                    />
                    <span>Зелёный индикатор «Свободен для нового проекта»</span>
                  </label>

                  <div>
                    <button type="submit" className="btn btn-primary">
                      Сохранить настройки и обновить кэш
                    </button>
                  </div>
                </form>
              )}

              {overview && tab === 'redis' && (
                <div>
                  <div className="admin-stats">
                    <div className="tele-card">
                      <div className="tele-label">REDIS ENGINE</div>
                      <div className="tele-value">v{overview.redis.version}</div>
                    </div>
                    <div className="tele-card">
                      <div className="tele-label">ПАМЯТЬ В ОЗУ</div>
                      <div className="tele-value">
                        {overview.redis.usedMemoryHuman}
                      </div>
                    </div>
                    <div className="tele-card">
                      <div className="tele-label">CACHE HIT RATIO</div>
                      <div className="tele-value">
                        {overview.redis.hitRatioPercent}%
                      </div>
                    </div>
                    <div className="tele-card">
                      <div className="tele-label">HITS / MISSES</div>
                      <div className="tele-value">
                        {formatNumber(overview.redis.keyspaceHits)} /{' '}
                        {formatNumber(overview.redis.keyspaceMisses)}
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      marginBottom: 12,
                      gap: 10,
                    }}
                  >
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handleRefreshRedis}
                    >
                      Обновить состояние ключей
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={handleFlushRedis}
                    >
                      Сбросить кэш приложения (кроме сессий)
                    </button>
                  </div>

                  <div className="data-table-wrap">
                    <table className="data-table mono">
                      <thead>
                        <tr>
                          <th>Ключ</th>
                          <th>Тип</th>
                          <th>TTL</th>
                          <th>Размер</th>
                          <th>Превью значения</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {overview.redis.keys.map((k) => (
                          <tr key={k.key}>
                            <td className="primary-col">{k.key}</td>
                            <td>{k.type}</td>
                            <td>
                              {k.pttlMs > 0
                                ? `${(k.pttlMs / 1000).toFixed(1)}s`
                                : '∞'}
                            </td>
                            <td>{k.sizeBytes} B</td>
                            <td
                              style={{
                                maxWidth: 320,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {k.preview}
                            </td>
                            <td>
                              {!k.key.includes(':session:') && (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => handleDeleteRedisKey(k.key)}
                                >
                                  DEL
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function LeadRow({
  estimate,
  usdRate,
  onSave,
  onDelete,
  onOpenKp,
}: {
  estimate: SavedEstimate;
  usdRate: number;
  onSave: (
    item: SavedEstimate,
    status: SavedEstimate['status'],
    notes: string
  ) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  onOpenKp: () => void;
}) {
  const [status, setStatus] = useState<SavedEstimate['status']>(
    estimate.status
  );
  const [notes, setNotes] = useState(estimate.adminNotes ?? '');

  return (
    <div
      style={{
        padding: 16,
        border: '1px solid var(--border-default)',
        borderRadius: 'var(--radius-md)',
        background: 'var(--bg-canvas)',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: 10,
          marginBottom: 10,
        }}
      >
        <div>
          <strong>{estimate.clientName}</strong> ·{' '}
          <span className="mono" style={{ color: 'var(--signal-green)' }}>
            {estimate.clientContact}
          </span>{' '}
          ·{' '}
          <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            #{estimate.slug} · {formatDateTime(estimate.createdAt)}
          </span>
        </div>

        <div className="mono" style={{ fontWeight: 600 }}>
          {formatMoney(estimate.estimatedMinRub, estimate.currency, usdRate)} —{' '}
          {formatMoney(estimate.estimatedMaxRub, estimate.currency, usdRate)} (
          {estimate.estimatedDays} дн.)
        </div>
      </div>

      {estimate.projectSummary && (
        <div
          style={{
            fontSize: 13,
            color: 'var(--text-secondary)',
            marginBottom: 10,
          }}
        >
          Задача: {estimate.projectSummary}
        </div>
      )}

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
          alignItems: 'center',
        }}
      >
        <select
          className="select-input"
          value={status}
          onChange={(e) =>
            setStatus(e.target.value as SavedEstimate['status'])
          }
        >
          {(
            Object.keys(STATUS_LABELS) as Array<SavedEstimate['status']>
          ).map((st) => (
            <option key={st} value={st}>
              {STATUS_LABELS[st]}
            </option>
          ))}
        </select>

        <input
          type="text"
          className="text-input"
          style={{ flex: 1, minWidth: 200 }}
          placeholder="Внутренняя заметка по клиенту..."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => onSave(estimate, status, notes)}
        >
          Сохранить
        </button>

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onOpenKp}
        >
          Открыть КП
        </button>

        <button
          type="button"
          className="btn btn-danger btn-sm"
          onClick={() => onDelete(estimate.id)}
        >
          Удалить
        </button>
      </div>
    </div>
  );
}
