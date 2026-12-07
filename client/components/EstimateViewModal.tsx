import { useState } from 'react';
import { formatDateTime, formatMoney, pluralizeDays } from '../lib/format';
import type {
  ModuleSpec,
  ProjectTypeSpec,
  SavedEstimate,
  SiteSettings,
  UrgencySpec,
} from '../types/api';

interface EstimateViewModalProps {
  estimate: SavedEstimate;
  cacheSource?: 'redis' | 'postgres';
  settings: SiteSettings;
  projectTypes: ProjectTypeSpec[];
  modules: ModuleSpec[];
  urgencies: UrgencySpec[];
  onClose: () => void;
}

export function EstimateViewModal({
  estimate,
  cacheSource,
  settings,
  projectTypes,
  modules,
  urgencies,
  onClose,
}: EstimateViewModalProps) {
  const [copied, setCopied] = useState(false);

  const shareUrl = `${window.location.origin}/?kp=${encodeURIComponent(
    estimate.slug
  )}`;

  const pt = projectTypes.find((p) => p.id === estimate.projectType);
  const urg = urgencies.find((u) => u.id === estimate.urgency);
  const chosenMods = modules.filter((m) =>
    estimate.selectedModules.includes(m.id)
  );

  function handleCopy() {
    navigator.clipboard.writeText(shareUrl).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    });
  }

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card printable-kp" role="dialog" aria-modal="true">
        <div className="modal-header">
          <div>
            <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              КОММЕРЧЕСКАЯ СПЕЦИФИКАЦИЯ · #{estimate.slug.toUpperCase()}
              {cacheSource ? ` · загружено из ${cacheSource.toUpperCase()}` : ''}
            </div>
            <strong style={{ fontSize: 16 }}>
              Расчёт проекта для {estimate.clientName}
            </strong>
          </div>

          <div className="no-print" style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopy}>
              {copied ? 'Ссылка скопирована ✓' : 'Копировать ссылку на КП'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => window.print()}
            >
              Печать / PDF
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
              Закрыть
            </button>
          </div>
        </div>

        <div className="modal-body">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 12,
              marginBottom: 22,
            }}
          >
            <div className="tele-card">
              <div className="tele-label">ОЦЕНКА БЮДЖЕТА</div>
              <div className="tele-value" style={{ fontSize: 16 }}>
                {formatMoney(
                  estimate.estimatedMinRub,
                  estimate.currency,
                  settings.usdRate
                )}{' '}
                —{' '}
                {formatMoney(
                  estimate.estimatedMaxRub,
                  estimate.currency,
                  settings.usdRate
                )}
              </div>
            </div>

            <div className="tele-card">
              <div className="tele-label">СРОК РЕАЛИЗАЦИИ</div>
              <div className="tele-value" style={{ fontSize: 16 }}>
                {pluralizeDays(estimate.estimatedDays)}
              </div>
            </div>

            <div className="tele-card">
              <div className="tele-label">ДАТА ФИКСАЦИИ В БД</div>
              <div className="tele-value" style={{ fontSize: 14 }}>
                {formatDateTime(estimate.createdAt)}
              </div>
            </div>
          </div>

          <div style={{ marginBottom: 18 }}>
            <div className="field-label">Формат и график</div>
            <div style={{ fontSize: 14.5 }}>
              <strong>{pt?.title ?? estimate.projectType}</strong> ·{' '}
              <span style={{ color: 'var(--text-secondary)' }}>
                {urg?.title ?? estimate.urgency}
              </span>
            </div>
          </div>

          <div style={{ marginBottom: 20 }}>
            <div className="field-label">Включённые архитектурные модули и артефакты сдачи</div>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Модуль</th>
                    <th>Что передаётся заказчику</th>
                    <th>Трудоёмкость</th>
                  </tr>
                </thead>
                <tbody>
                  {chosenMods.length === 0 ? (
                    <tr>
                      <td colSpan={3}>Базовое ядро проекта без дополнительных модулей</td>
                    </tr>
                  ) : (
                    chosenMods.map((m) => (
                      <tr key={m.id}>
                        <td className="primary-col">{m.title}</td>
                        <td>{m.deliverable}</td>
                        <td className="mono">{m.days} дн.</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {estimate.projectSummary && (
            <div style={{ marginBottom: 20 }}>
              <div className="field-label">Комментарий к задаче</div>
              <div
                style={{
                  padding: '12px 14px',
                  background: 'var(--bg-canvas)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  fontSize: 13.5,
                  color: 'var(--text-secondary)',
                }}
              >
                {estimate.projectSummary}
              </div>
            </div>
          )}

          <div
            style={{
              padding: '14px 16px',
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-default)',
              borderRadius: 'var(--radius-md)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div style={{ fontSize: 13 }}>
              <div>
                Заявка сохранена в базе данных. Постоянная ссылка:{' '}
                <span className="mono" style={{ color: 'var(--text-primary)' }}>
                  {shareUrl}
                </span>
              </div>
              <div style={{ color: 'var(--text-muted)', marginTop: 2 }}>
                Исполнитель: {settings.developerName} ({settings.githubUrl})
              </div>
            </div>

            {settings.telegramUrl && (
              <a
                href={settings.telegramUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-primary btn-sm no-print"
              >
                Обсудить КП #{estimate.slug} в Telegram →
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
