import type { CurrencyCode, HealthResponse, SiteSettings } from '../types/api';
import { formatNumber } from '../lib/format';

interface HeaderProps {
  settings: SiteSettings;
  health: HealthResponse | null;
  currency: CurrencyCode;
  onCurrencyChange: (next: CurrencyCode) => void;
}

export function Header({
  settings,
  health,
  currency,
  onCurrencyChange,
}: HeaderProps) {
  return (
    <header className="topbar">
      <div className="container topbar-inner">
        <div className="brand-group">
          <a href="#top" className="brand-mark">
            {settings.developerName}
          </a>
          <span className="brand-tag">TS / PG / REDIS</span>
          {health && (
            <a
              href="#lab"
              className="infra-pill"
              title="Нажмите, чтобы перейти к живому стенду PostgreSQL + Redis"
            >
              <span
                className={`status-dot ${health.ok ? '' : 'amber'}`}
                aria-hidden="true"
              />
              <span>
                PG {health.postgresVersion.split(' ')[0]} · Redis{' '}
                {health.redisVersion} · {formatNumber(health.benchmarkRows)} строк
              </span>
            </a>
          )}
        </div>

        <nav className="nav-links" aria-label="Основная навигация">
          <a href="#cases">Кейсы</a>
          <a href="#lab">Стенд БД + Redis</a>
          <a href="#estimate">Расчёт сметы</a>
          <a href="#process">Формат работы</a>
        </nav>

        <div className="topbar-actions">
          <div className="segmented" role="group" aria-label="Валюта расчёта">
            <button
              type="button"
              className={currency === 'RUB' ? 'active' : ''}
              onClick={() => onCurrencyChange('RUB')}
            >
              RUB ₽
            </button>
            <button
              type="button"
              className={currency === 'USD' ? 'active' : ''}
              onClick={() => onCurrencyChange('USD')}
            >
              USD $
            </button>
          </div>
          <a href="#estimate" className="btn btn-primary btn-sm">
            Рассчитать проект
          </a>
        </div>
      </div>
    </header>
  );
}
