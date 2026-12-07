import type { SiteSettings } from '../types/api';

interface HeroProps {
  settings: SiteSettings;
}

export function Hero({ settings }: HeroProps) {
  return (
    <section id="top" className="hero">
      <div className="container">
        <div className="availability-row">
          <span
            className={`status-dot ${settings.available ? '' : 'amber'}`}
            aria-hidden="true"
          />
          <span>{settings.availabilityText}</span>
        </div>

        <div className="hero-role">{settings.roleLabel}</div>
        <h1 className="hero-title">{settings.headline}</h1>
        <p className="hero-sub">{settings.subheadline}</p>

        <div className="hero-cta-row">
          <a href="#estimate" className="btn btn-primary btn-lg">
            Собрать смету и КП онлайн
          </a>
          <a href="#lab" className="btn btn-secondary btn-lg">
            Проверить PostgreSQL vs Redis вживую
          </a>
          <a
            href={settings.githubUrl}
            target="_blank"
            rel="noreferrer"
            className="btn btn-ghost btn-lg mono"
          >
            GitHub · Исходный код
          </a>
          {settings.telegramUrl && (
            <a
              href={settings.telegramUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost btn-lg"
            >
              Написать в Telegram
            </a>
          )}
        </div>

        <div className="hero-pillars">
          <div className="pillar-cell">
            <div className="pillar-index">01 / ЭКОНОМИКА ПРОЕКТА</div>
            <h2 className="pillar-title">Без наценки студии ×3</h2>
            <p className="pillar-desc">
              Вы общаетесь напрямую с инженером, который проектирует базу, пишет
              код и отвечает за деплой. Весь бюджет идёт в продукт, а не в цепочку
              менеджеров.
            </p>
          </div>

          <div className="pillar-cell">
            <div className="pillar-index">02 / ИНЖЕНЕРНЫЙ ЗАПАС</div>
            <h2 className="pillar-title">Скорость отклика до 15 мс</h2>
            <p className="pillar-desc">
              Сразу закладываю индексы PostgreSQL, слой кэширования Redis и защиту
              API от спама. Продукт не упадёт в день запуска платной рекламы.
            </p>
          </div>

          <div className="pillar-cell">
            <div className="pillar-index">03 / ПРОЗРАЧНАЯ СДАЧА</div>
            <h2 className="pillar-title">Оплата по этапам и код в Git</h2>
            <p className="pillar-desc">
              Работаем спринтами по 5–7 дней с демонстрацией на стенде. Доступ к
              репозиторию и схеме БД у вас с первого дня разработки.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
