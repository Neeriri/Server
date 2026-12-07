import type { SiteSettings } from '../types/api';

interface FooterProps {
  settings: SiteSettings;
  onOpenAdmin: () => void;
}

export function Footer({ settings, onOpenAdmin }: FooterProps) {
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <div>
          <strong style={{ color: 'var(--text-primary)' }}>
            {settings.developerName}
          </strong>{' '}
          · Fullstack TypeScript (React, Node.js, PostgreSQL, Redis)
        </div>

        <div className="footer-links">
          <a href={settings.githubUrl} target="_blank" rel="noreferrer">
            GitHub
          </a>
          {settings.telegramUrl && (
            <a href={settings.telegramUrl} target="_blank" rel="noreferrer">
              Telegram
            </a>
          )}
          {settings.email && <a href={`mailto:${settings.email}`}>{settings.email}</a>}
          <button
            type="button"
            className="console-trigger"
            onClick={onOpenAdmin}
            title="Панель управления (Ctrl + Shift + A)"
          >
            [Консоль]
          </button>
        </div>
      </div>
    </footer>
  );
}
