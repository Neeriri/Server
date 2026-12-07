import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import { formatMoney, formatMs, formatNumber } from '../lib/format';
import type {
  BenchmarkResponse,
  BurstBenchmarkResponse,
  CurrencyCode,
} from '../types/api';

interface BenchmarkLabProps {
  currency: CurrencyCode;
  usdRate: number;
}

interface RunRecord {
  id: number;
  source: 'redis' | 'postgres';
  region: string;
  durationMs: number;
  scannedRows: number;
  at: string;
}

const REGIONS = [
  { value: 'all', label: 'Все регионы (60 000 записей)' },
  { value: 'RU-MOW', label: 'RU-MOW · Москва' },
  { value: 'RU-SPE', label: 'RU-SPE · Санкт-Петербург' },
  { value: 'KZ-ALA', label: 'KZ-ALA · Алматы' },
  { value: 'EU-CENTRAL', label: 'EU-CENTRAL · Европа' },
  { value: 'MENA-DXB', label: 'MENA-DXB · Дубай' },
];

export function BenchmarkLab({ currency, usdRate }: BenchmarkLabProps) {
  const [region, setRegion] = useState('all');
  const [data, setData] = useState<BenchmarkResponse | null>(null);
  const [livePttlMs, setLivePttlMs] = useState(0);
  const [loadingMode, setLoadingMode] = useState<'cache' | 'pg' | 'inv' | 'burst' | null>(null);
  const [history, setHistory] = useState<RunRecord[]>([]);
  const [lastPgBaselineMs, setLastPgBaselineMs] = useState<number | null>(null);
  const [burst, setBurst] = useState<BurstBenchmarkResponse | null>(null);
  const [showSql, setShowSql] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function executeRun(mode: 'cache' | 'postgres', targetRegion = region) {
    setErrorMsg(null);
    setLoadingMode(mode === 'cache' ? 'cache' : 'pg');
    try {
      const res = await apiRequest<BenchmarkResponse>(
        `/api/benchmark?region=${encodeURIComponent(targetRegion)}&mode=${mode}`
      );
      setData(res);
      setLivePttlMs(res.pttlMs);
      if (res.source === 'postgres') {
        setLastPgBaselineMs(res.durationMs);
      }
      setHistory((prev) => [
        {
          id: Date.now() + Math.random(),
          source: res.source,
          region: targetRegion,
          durationMs: res.durationMs,
          scannedRows: res.result.scannedRows,
          at: new Date().toLocaleTimeString('ru-RU'),
        },
        ...prev.slice(0, 6),
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка запроса');
    } finally {
      setLoadingMode(null);
    }
  }

  async function handleInvalidate() {
    setErrorMsg(null);
    setLoadingMode('inv');
    try {
      await apiRequest('/api/benchmark/invalidate', {
        method: 'POST',
        body: JSON.stringify({ region }),
      });
      setLivePttlMs(0);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка сброса кэша');
    } finally {
      setLoadingMode(null);
    }
  }

  async function handleBurst() {
    setErrorMsg(null);
    setLoadingMode('burst');
    try {
      const res = await apiRequest<BurstBenchmarkResponse>('/api/benchmark/burst', {
        method: 'POST',
        body: JSON.stringify({ region, concurrency: 15 }),
      });
      setBurst(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка нагрузочного залпа');
    } finally {
      setLoadingMode(null);
    }
  }

  useEffect(() => {
    void executeRun('postgres', 'all');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (livePttlMs <= 0) return;
    const timer = window.setInterval(() => {
      setLivePttlMs((prev) => Math.max(0, prev - 250));
    }, 250);
    return () => window.clearInterval(timer);
  }, [livePttlMs > 0]);

  const speedup =
    data && data.source === 'redis' && lastPgBaselineMs
      ? (lastPgBaselineMs / Math.max(0.05, data.durationMs)).toFixed(0)
      : null;

  const ttlPercent =
    data && data.ttlSeconds > 0
      ? Math.min(100, (livePttlMs / (data.ttlSeconds * 1000)) * 100)
      : 0;

  return (
    <section id="lab" className="section">
      <div className="container">
        <div className="section-header">
          <div>
            <div className="section-kicker">02 / Живой инженерный стенд (не симуляция)</div>
            <h2 className="section-title">
              Проверьте связку PostgreSQL 18 + Redis в реальном времени
            </h2>
            <p className="section-lead">
              Ниже подключена реальная таблица на 60 000 транзакций с расчётом
              95-го перцентиля и когорт выручки. Сравните прямой аналитический SQL и
              чтение из оперативной памяти Redis с автоматическим TTL.
            </p>
          </div>
        </div>

        <div className="lab-shell">
          <div className="lab-toolbar">
            <div className="lab-controls">
              <select
                className="select-input mono"
                value={region}
                onChange={(e) => {
                  const next = e.target.value;
                  setRegion(next);
                  void executeRun('cache', next);
                }}
                aria-label="Выбор выборки региона"
              >
                {REGIONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={loadingMode !== null}
                onClick={() => executeRun('cache')}
              >
                {loadingMode === 'cache'
                  ? 'Выполняется...'
                  : 'Запрос через Redis (Cache-Aside)'}
              </button>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={loadingMode !== null}
                onClick={() => executeRun('postgres')}
              >
                {loadingMode === 'pg'
                  ? 'SQL-агрегация...'
                  : 'Прямой SQL в PostgreSQL'}
              </button>

              <button
                type="button"
                className="btn btn-ghost btn-sm mono"
                disabled={loadingMode !== null || livePttlMs <= 0}
                onClick={handleInvalidate}
              >
                DEL ключ Redis
              </button>
            </div>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={loadingMode !== null}
              onClick={handleBurst}
            >
              {loadingMode === 'burst'
                ? 'Залп 15×2 запросов...'
                : 'Нагрузочный залп (15 параллельных)'}
            </button>
          </div>

          {errorMsg && (
            <div style={{ padding: '12px 22px 0' }}>
              <div className="error-alert">{errorMsg}</div>
            </div>
          )}

          <div className="lab-grid">
            <div className="lab-main">
              {data && (
                <>
                  <div className="telemetry-strip">
                    <div className="tele-card">
                      <div className="tele-label">ИСТОЧНИК ОТВЕТА</div>
                      <div>
                        <span
                          className={`badge ${
                            data.source === 'redis' ? 'badge-hit' : 'badge-miss'
                          }`}
                        >
                          {data.source === 'redis'
                            ? 'REDIS HIT'
                            : 'POSTGRESQL SQL'}
                        </span>
                      </div>
                    </div>

                    <div className="tele-card">
                      <div className="tele-label">ВРЕМЯ НА СЕРВЕРЕ</div>
                      <div className="tele-value">
                        {formatMs(data.durationMs)}
                        {speedup && (
                          <span
                            style={{
                              fontSize: 12,
                              color: 'var(--signal-green)',
                              marginLeft: 6,
                            }}
                          >
                            ×{speedup} быстрее
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="tele-card">
                      <div className="tele-label">ОБРАБОТАНО СТРОК</div>
                      <div className="tele-value">
                        {formatNumber(data.result.scannedRows)}
                      </div>
                    </div>

                    <div className="tele-card">
                      <div className="tele-label">TTL КЛЮЧА В REDIS</div>
                      <div className="tele-value">
                        {livePttlMs > 0
                          ? `${(livePttlMs / 1000).toFixed(1)} с`
                          : 'холодный'}
                      </div>
                      <div className="ttl-bar-track">
                        <div
                          className="ttl-bar-fill"
                          style={{ width: `${ttlPercent}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="data-table-wrap">
                    <table className="data-table tabular">
                      <thead>
                        <tr>
                          <th>Сегмент выручки</th>
                          <th>Транзакций</th>
                          <th>Клиентов</th>
                          <th>Оборот (settled)</th>
                          <th>Средний чек</th>
                          <th>P95 ядра</th>
                          <th>Конверсия</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.result.segments.map((row) => (
                          <tr key={row.segment}>
                            <td className="primary-col">{row.segment}</td>
                            <td className="mono">{formatNumber(row.totalTx)}</td>
                            <td className="mono">{formatNumber(row.uniqueCustomers)}</td>
                            <td className="mono primary-col">
                              {formatMoney(row.settledVolumeRub, currency, usdRate)}
                            </td>
                            <td className="mono">
                              {formatMoney(row.avgTicketRub, currency, usdRate)}
                            </td>
                            <td className="mono">{row.p95ProcessingMs} мс</td>
                            <td className="mono">{row.conversionRatePct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div
                    style={{
                      marginTop: 14,
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      fontSize: 12,
                      color: 'var(--text-muted)',
                    }}
                  >
                    <span className="mono">
                      Ключ: {data.redisKey} · Payload: {formatNumber(data.payloadBytes)} байт
                    </span>
                    <button
                      type="button"
                      className="console-trigger"
                      onClick={() => setShowSql((v) => !v)}
                    >
                      {showSql
                        ? 'Скрыть SQL-запрос ↑'
                        : 'Показать выполняемый SQL-запрос ↓'}
                    </button>
                  </div>
                </>
              )}
            </div>

            <div className="lab-side">
              <div className="burst-box">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 6,
                  }}
                >
                  <strong style={{ fontSize: 13.5 }}>
                    Что это даёт бизнесу заказчика
                  </strong>
                  {burst && (
                    <span className="badge badge-hit">
                      ×{burst.speedupFactor} быстрее под нагрузкой
                    </span>
                  )}
                </div>
                <p
                  style={{
                    margin: 0,
                    fontSize: 12.8,
                    color: 'var(--text-secondary)',
                    lineHeight: 1.5,
                  }}
                >
                  При одновременном заходе клиентов с рекламы тяжёлые выборки без
                  Redis выстраиваются в очередь к диску БД. Грамотный слой
                  Cache-Aside позволяет держать кратный трафик на недорогом VPS.
                </p>

                {burst && (
                  <div style={{ marginTop: 12 }}>
                    <div className="compare-bar-row">
                      <div className="compare-bar-head">
                        <span>{burst.concurrency}× PostgreSQL напрямую</span>
                        <span>{formatMs(burst.postgres.totalWallMs)}</span>
                      </div>
                      <div className="compare-track">
                        <div className="compare-fill-pg" style={{ width: '100%' }} />
                      </div>
                    </div>

                    <div className="compare-bar-row">
                      <div className="compare-bar-head">
                        <span>{burst.concurrency}× через Redis Cache</span>
                        <span>{formatMs(burst.redis.totalWallMs)}</span>
                      </div>
                      <div className="compare-track">
                        <div
                          className="compare-fill-redis"
                          style={{
                            width: `${Math.max(
                              2,
                              Math.min(
                                100,
                                (burst.redis.totalWallMs /
                                  Math.max(1, burst.postgres.totalWallMs)) *
                                  100
                              )
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <div
                  className="mono"
                  style={{
                    fontSize: 11,
                    color: 'var(--text-muted)',
                    marginBottom: 8,
                    textTransform: 'uppercase',
                  }}
                >
                  Журнал последних вызовов API
                </div>
                <div className="run-log">
                  {history.map((h) => (
                    <div key={h.id} className="run-log-item">
                      <span
                        style={{
                          color:
                            h.source === 'redis'
                              ? 'var(--signal-green)'
                              : 'var(--signal-amber)',
                        }}
                      >
                        {h.source === 'redis' ? 'HIT ' : 'SQL '}
                      </span>
                      <span style={{ color: 'var(--text-secondary)' }}>
                        {h.region} ({formatNumber(h.scannedRows)})
                      </span>
                      <span style={{ color: 'var(--text-primary)' }}>
                        {formatMs(h.durationMs)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {showSql && data && (
            <div className="sql-drawer">
              <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                Реальный SQL-запрос PostgreSQL 18 (без искусственных задержек sleep):
              </div>
              <pre className="sql-pre">{data.sqlPreview}</pre>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
