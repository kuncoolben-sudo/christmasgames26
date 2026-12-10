import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  SESSION_TITLE_MAX_LENGTH,
  type SessionStatus,
  type SessionSummary,
} from '@reindeer/shared';
import { Badge, type BadgeTone } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { Notice } from '../../components/Notice';
import { PageShell } from '../../components/PageShell';
import { Spinner } from '../../components/Spinner';
import { isApiClientError, isSignedOutError } from '../../lib/api';
import { api } from '../../lib/api-client';
import { describeError } from '../../lib/error-message';
import { t } from '../../i18n';
import { useSignedInTeacher, useTeacherAuth } from './auth-context';
import { phaseLabel } from './phase-groups';

const STATUS_TONE: Record<SessionStatus, BadgeTone> = {
  active: 'ok',
  finished: 'info',
  aborted: 'neutral',
};

type ListState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; sessions: SessionSummary[] };

function formatUpdated(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
}

/** `/teacher` once signed in: the teacher's games and a form to start a new one. */
export default function SessionsPage() {
  const { token, teacher } = useSignedInTeacher();
  const { logout } = useTeacherAuth();
  const navigate = useNavigate();
  const [list, setList] = useState<ListState>({ kind: 'loading' });
  const [title, setTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const titleId = useId();

  const handleFailure = useCallback(
    (failure: unknown): string => {
      if (isSignedOutError(failure)) logout('expired');
      return describeError(isApiClientError(failure) ? failure.code : 'INTERNAL');
    },
    [logout],
  );

  const load = useCallback(() => {
    let cancelled = false;
    api
      .listSessions(token)
      .then((sessions) => {
        if (!cancelled) setList({ kind: 'ready', sessions });
      })
      .catch((failure: unknown) => {
        if (!cancelled) setList({ kind: 'error', message: handleFailure(failure) });
      });
    return () => {
      cancelled = true;
    };
  }, [token, handleFailure]);

  useEffect(() => load(), [load]);

  const create = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const name = title.trim();
    if (!name || creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      const session = await api.createSession(token, name);
      void navigate(`/teacher/sessions/${session.id}`);
    } catch (failure) {
      setCreateError(handleFailure(failure));
      setCreating(false);
    }
  };

  return (
    <PageShell
      actions={
        <Button variant="secondary" icon="logout" onClick={() => logout()}>
          {t('common.signOut')}
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-3xl">{t('teacher.sessions.title')}</h1>
          <p className="mt-1 text-lg text-ink-soft">
            {t('teacher.sessions.welcome', { name: teacher.displayName })}
          </p>
        </div>

        <Card heading={t('teacher.sessions.new.heading')} headingId="new-session">
          <form onSubmit={create} className="flex flex-col gap-4 sm:flex-row sm:items-end">
            <div className="flex flex-1 flex-col gap-2">
              <label htmlFor={titleId} className="font-display text-lg font-semibold">
                {t('teacher.sessions.new.label')}
              </label>
              <input
                id={titleId}
                type="text"
                value={title}
                maxLength={SESSION_TITLE_MAX_LENGTH}
                placeholder={t('teacher.sessions.new.placeholder')}
                onChange={(event) => setTitle(event.target.value)}
                disabled={creating}
                className="clay-inset min-h-12 w-full border-edge bg-white px-4 text-lg text-ink placeholder:text-ink-soft"
              />
            </div>
            <Button type="submit" size="lg" icon="plus" loading={creating} disabled={!title.trim()}>
              {creating ? t('teacher.sessions.new.submitting') : t('teacher.sessions.new.submit')}
            </Button>
          </form>
          {createError ? (
            <Notice tone="error" className="mt-4">
              {createError}
            </Notice>
          ) : null}
        </Card>

        {list.kind === 'loading' ? <Spinner /> : null}
        {list.kind === 'error' ? (
          <Notice
            tone="error"
            title={t('teacher.sessions.loadError')}
            action={
              <Button variant="secondary" icon="refresh" onClick={load}>
                {t('common.retry')}
              </Button>
            }
          >
            {list.message}
          </Notice>
        ) : null}
        {list.kind === 'ready' && list.sessions.length === 0 ? (
          <Notice tone="info">{t('teacher.sessions.empty')}</Notice>
        ) : null}
        {list.kind === 'ready' && list.sessions.length > 0 ? (
          <ul className="grid gap-4 md:grid-cols-2" aria-label={t('teacher.sessions.title')}>
            {list.sessions.map((session) => (
              <li key={session.id}>
                <Card className="flex h-full flex-col gap-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h2 className="min-w-0 text-xl break-words">{session.title}</h2>
                    <Badge tone={STATUS_TONE[session.status]}>
                      {t(`session.status.${session.status}`)}
                    </Badge>
                  </div>
                  <p className="text-lg text-ink-soft">{phaseLabel(session.phase)}</p>
                  <p className="text-base text-ink-soft">
                    {t('teacher.sessions.updated', { time: formatUpdated(session.updatedAt) })}
                  </p>
                  <Link
                    to={`/teacher/sessions/${session.id}`}
                    className="clay clay-pressable mt-auto inline-flex min-h-12 items-center justify-center gap-2 border-holly-800 bg-holly-600 px-5 font-display text-base font-semibold text-white [--edge:var(--color-holly-800)]"
                  >
                    {t('teacher.sessions.open')}
                  </Link>
                </Card>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </PageShell>
  );
}
