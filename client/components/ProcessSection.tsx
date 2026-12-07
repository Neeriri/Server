export function ProcessSection() {
  return (
    <section id="process" className="section">
      <div className="container">
        <div className="section-header">
          <div>
            <div className="section-kicker">04 / Организация работы и гарантии</div>
            <h2 className="section-title">Предсказуемая разработка без срыва сроков</h2>
            <p className="section-lead">
              Понятный цикл сделки: фиксируем объём работ до старта, двигаемся
              короткими этапами и передаём вам чистую кодовую базу без привязки к
              разработчику.
            </p>
          </div>
        </div>

        <div className="process-grid">
          <div className="process-card">
            <div className="process-step">ЭТАП 01 · 1–2 ДНЯ</div>
            <h3>Декомпозиция и схема БД</h3>
            <p>
              Фиксируем бизнес-логику, роли пользователей, таблицы PostgreSQL и
              контракты API. Вы точно знаете состав работ и итоговую смету до начала
              кодинга.
            </p>
          </div>

          <div className="process-card">
            <div className="process-step">ЭТАП 02 · ЯДРО API</div>
            <h3>Бэкенд, кэш и транзакции</h3>
            <p>
              Поднимаем серверную часть на TypeScript, авторизацию, интеграции,
              кэширование Redis и защиту эндпоинтов. Показываю работу на тестовом
              стенде.
            </p>
          </div>

          <div className="process-card">
            <div className="process-step">ЭТАП 03 · ИНТЕРФЕЙС</div>
            <h3>Клиентская часть React</h3>
            <p>
              Собираем быстрый адаптивный интерфейс и панель управления: без лишних
              перерендеров, с мгновенным откликом форм и аккуратной типографикой.
            </p>
          </div>

          <div className="process-card">
            <div className="process-step">ЭТАП 04 · ЗАПУСК</div>
            <h3>Деплой, бэкапы и передача</h3>
            <p>
              Настраиваем боевой VPS, SSL, автоматические резервные копии БД,
              передаём документацию и сопровождаем запуск на реальных клиентах.
            </p>
          </div>
        </div>

        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Критерий для заказчика</th>
                <th>Прямая работа со мной (Neeriri)</th>
                <th>Типовая веб-студия</th>
                <th>Случайный джун на бирже</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="primary-col">Стоимость разработки</td>
                <td className="primary-col">100% бюджета идёт в инженерную работу</td>
                <td>Наценка ×2.5–3.5 на офис, продажи и аккаунтов</td>
                <td>Дёшево на старте, дорого при переписывании с нуля</td>
              </tr>
              <tr>
                <td className="primary-col">Работа под нагрузкой</td>
                <td className="primary-col">Индексы PostgreSQL, транзакции и Redis из коробки</td>
                <td>Зависит от того, какого разработчика поставят</td>
                <td>Падение базы при первых 50 одновременных клиентах</td>
              </tr>
              <tr>
                <td className="primary-col">Коммуникация</td>
                <td className="primary-col">Прямой контакт в Telegram, решение вопросов за минуты</td>
                <td>Через менеджера проекта с задержкой 1–2 дня</td>
                <td>Риск потери связи на середине сложной задачи</td>
              </tr>
              <tr>
                <td className="primary-col">Владение кодом</td>
                <td className="primary-col">Строгий TypeScript в вашем GitHub с первого дня</td>
                <td>Передача архива только после закрытия всех актов</td>
                <td>Неструктурированный код без типизации и миграций</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
