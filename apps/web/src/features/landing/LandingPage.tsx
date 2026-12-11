import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Badge } from '../../components/Badge';
import { BrandMark } from '../../components/BrandMark';
import { Icon, type IconName } from '../../components/Icon';
import { api } from '../../lib/api-client';
import { t, type MessageKey } from '../../i18n';

interface RoleCard {
  to: string;
  icon: IconName;
  title: MessageKey;
  body: MessageKey;
  accent: string;
}

const ROLES: readonly RoleCard[] = [
  {
    to: '/teacher',
    icon: 'clipboard',
    title: 'landing.teacher.title',
    body: 'landing.teacher.body',
    accent: 'bg-holly-100 text-holly-800',
  },
  {
    to: '/display',
    icon: 'monitor',
    title: 'landing.display.title',
    body: 'landing.display.body',
    accent: 'bg-ice-100 text-ice-700',
  },
  {
    to: '/scanner',
    icon: 'phone',
    title: 'landing.scanner.title',
    body: 'landing.scanner.body',
    accent: 'bg-gold-100 text-gold-700',
  },
];

type ServerStatus =
  { state: 'checking' } | { state: 'online'; version: string } | { state: 'offline' };

function useServerStatus(): ServerStatus {
  const [status, setStatus] = useState<ServerStatus>({ state: 'checking' });
  useEffect(() => {
    let cancelled = false;
    api
      .health()
      .then((health) => {
        if (!cancelled) setStatus({ state: 'online', version: health.version });
      })
      .catch(() => {
        if (!cancelled) setStatus({ state: 'offline' });
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return status;
}

/** `/` — role chooser. Also shows whether the game server is reachable, the first thing to check in a classroom. */
export default function LandingPage() {
  const server = useServerStatus();
  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-10 px-4 py-10 sm:px-6">
      <header className="flex flex-col items-start gap-4">
        <BrandMark size="lg" />
        <p className="max-w-2xl text-xl text-ink-soft">{t('landing.lead')}</p>
      </header>

      <main id="main" className="flex flex-col gap-4">
        <h1 className="text-2xl">{t('landing.choose')}</h1>
        <ul className="grid gap-5 sm:grid-cols-3">
          {ROLES.map((role) => (
            <li key={role.to}>
              <Link
                to={role.to}
                className="clay clay-pressable flex h-full flex-col gap-3 border-mist bg-white p-6 [--edge:var(--color-mist)]"
              >
                <span className={`grid size-14 place-items-center rounded-full ${role.accent}`}>
                  <Icon name={role.icon} className="size-8" />
                </span>
                <span className="font-display text-2xl font-semibold text-ink">
                  {t(role.title)}
                </span>
                <span className="text-lg text-ink-soft">{t(role.body)}</span>
              </Link>
            </li>
          ))}
        </ul>
        <Link to="/lab" className="self-start text-lg font-semibold text-ice-700 underline">
          {t('landing.lab')}
        </Link>
        <Link to="/sounds" className="self-start text-lg font-semibold text-ice-700 underline">
          {t('landing.sounds')}
        </Link>
        <Link to="/story" className="self-start text-lg font-semibold text-ice-700 underline">
          {t('landing.story')}
        </Link>
      </main>

      <footer className="mt-auto flex flex-wrap items-center gap-3 text-ink-soft">
        {server.state === 'checking' ? (
          <Badge tone="info" icon="refresh">
            {t('landing.server.checking')}
          </Badge>
        ) : server.state === 'online' ? (
          <Badge tone="ok" icon="check">
            {t('landing.server.online', { version: server.version })}
          </Badge>
        ) : (
          <Badge tone="error" icon="wifi-off">
            {t('landing.server.offline')}
          </Badge>
        )}
        <span>{t('landing.footer')}</span>
      </footer>
    </div>
  );
}
