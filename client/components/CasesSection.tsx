import type { PortfolioCase } from '../types/api';

interface CasesSectionProps {
  cases: PortfolioCase[];
  cacheSource: 'redis' | 'postgres';
  cacheMs: number;
  onSelectPreset: (item: PortfolioCase) => void;
}

export function CasesSection({
  cases,
  cacheSource,
  cacheMs,
  onSelectPreset,
}: CasesSectionProps) {
  return (
    <section id="cases" className="section">
      <div className="container">
        <div className="section-header">
          <div>
            <div className="section-kicker">01 / Практика и коммерческий эффект</div>
            <h2 className="section-title">Системы, которые экономят часы и приносят выручку</h2>
            <p className="section-lead">
              Реальные архитектурные задачи: от ускорения тяжёлых B2B-каталогов до
              транзакционного биллинга и внутренних операционных панелей.
            </p>
          </div>
          <div className="badge badge-neutral">
            Источник витрины: {cacheSource === 'redis' ? 'Redis Cache' : 'PostgreSQL'} ·{' '}
            {cacheMs} мс
          </div>
        </div>

        <div className="cases-list">
          {cases.map((item) => (
            <article key={item.id} className="case-card">
              <div className="case-top">
                <div>
                  <div className="case-meta-line">
                    <span>{item.category}</span>
                    <span>·</span>
                    <span>{item.periodLabel}</span>
                  </div>
                  <h3 className="case-title">{item.title}</h3>
                </div>

                <div className="case-kpis">
                  <div className="kpi-box">
                    <div className="kpi-val">{item.metricPrimaryValue}</div>
                    <div className="kpi-lbl">{item.metricPrimaryLabel}</div>
                  </div>
                  <div className="kpi-box">
                    <div className="kpi-val">{item.metricSecondaryValue}</div>
                    <div className="kpi-lbl">{item.metricSecondaryLabel}</div>
                  </div>
                </div>
              </div>

              <div className="case-columns">
                <div className="case-col">
                  <div className="case-col-label">Задача бизнеса</div>
                  <p>{item.businessProblem}</p>
                </div>
                <div className="case-col">
                  <div className="case-col-label">Архитектурное решение</div>
                  <p>{item.engineeringSolution}</p>
                </div>
                <div className="case-col">
                  <div className="case-col-label">Результат в цифрах</div>
                  <p>{item.measurableOutcome}</p>
                </div>
              </div>

              <div className="case-footer">
                <div className="stack-tags">
                  {item.stack.map((tech) => (
                    <span key={tech} className="stack-tag">
                      {tech}
                    </span>
                  ))}
                </div>

                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onSelectPreset(item)}
                >
                  Рассчитать похожую архитектуру →
                </button>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
