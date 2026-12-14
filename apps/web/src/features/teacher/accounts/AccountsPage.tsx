import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { CreateTeacherRequest, TeacherAccount } from '@reindeer/shared';
import { Button } from '../../../components/Button';
import { Notice } from '../../../components/Notice';
import { PageShell } from '../../../components/PageShell';
import { Spinner } from '../../../components/Spinner';
import { isApiClientError, isSignedOutError } from '../../../lib/api';
import { api } from '../../../lib/api-client';
import { describeError } from '../../../lib/error-message';
import { t } from '../../../i18n';
import { useSignedInTeacher, useTeacherAuth } from '../auth-context';
import { NewTeacherForm } from './NewTeacherForm';
import { TeacherAccountCard } from './TeacherAccountCard';

type ListState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; teachers: TeacherAccount[] };

const BACK_LINK =
  'inline-flex min-h-12 items-center rounded-clay-sm px-1 font-display text-lg font-semibold underline underline-offset-4';

/** `/teacher/accounts`: an admin teacher adds teachers, sets their passwords and turns accounts off or on. */
export default function AccountsPage() {
  const { token, teacher } = useSignedInTeacher();
  const { logout } = useTeacherAuth();
  const [list, setList] = useState<ListState>({ kind: 'loading' });

  const describe = useCallback(
    (failure: unknown): string => {
      if (isSignedOutError(failure)) logout('expired');
      return describeError(isApiClientError(failure) ? failure.code : 'INTERNAL');
    },
    [logout],
  );

  const load = useCallback(() => {
    let cancelled = false;
    api
      .listTeachers(token)
      .then((teachers) => {
        if (!cancelled) setList({ kind: 'ready', teachers });
      })
      .catch((failure: unknown) => {
        if (!cancelled) setList({ kind: 'error', message: describe(failure) });
      });
    return () => {
      cancelled = true;
    };
  }, [token, describe]);

  useEffect(() => {
    if (teacher.isAdmin) return load();
    return undefined;
  }, [teacher.isAdmin, load]);

  /** Runs one change; a failure becomes an Error carrying the message to show next to it. */
  const attempt = useCallback(
    async <T,>(action: () => Promise<T>): Promise<T> => {
      try {
        return await action();
      } catch (failure) {
        throw new Error(describe(failure), { cause: failure });
      }
    },
    [describe],
  );

  const replace = (updated: TeacherAccount): void => {
    setList((current) =>
      current.kind === 'ready'
        ? {
            kind: 'ready',
            teachers: current.teachers.map((each) => (each.id === updated.id ? updated : each)),
          }
        : current,
    );
  };

  const create = async (request: CreateTeacherRequest): Promise<void> => {
    const created = await attempt(() => api.createTeacher(token, request));
    setList((current) =>
      current.kind === 'ready'
        ? { kind: 'ready', teachers: [...current.teachers, created] }
        : current,
    );
  };

  const setPassword = async (account: TeacherAccount, password: string): Promise<void> => {
    await attempt(() => api.setTeacherPassword(token, account.id, password));
  };

  const setActive = async (account: TeacherAccount, active: boolean): Promise<void> => {
    replace(await attempt(() => api.setTeacherActive(token, account.id, active)));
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
          <Link to="/teacher" className={BACK_LINK}>
            ← {t('accounts.back')}
          </Link>
          <h1 className="mt-2 text-3xl">{t('accounts.title')}</h1>
          <p className="mt-1 text-lg text-ink-soft">{t('accounts.intro')}</p>
        </div>

        {!teacher.isAdmin ? (
          <Notice tone="warn">{t('accounts.notAdmin')}</Notice>
        ) : (
          <>
            <NewTeacherForm onCreate={create} />

            {list.kind === 'loading' ? <Spinner /> : null}
            {list.kind === 'error' ? (
              <Notice
                tone="error"
                title={t('accounts.loadError')}
                action={
                  <Button
                    variant="secondary"
                    icon="refresh"
                    onClick={() => {
                      setList({ kind: 'loading' });
                      load();
                    }}
                  >
                    {t('common.retry')}
                  </Button>
                }
              >
                {list.message}
              </Notice>
            ) : null}
            {list.kind === 'ready' ? (
              <ul className="grid gap-4 md:grid-cols-2" aria-label={t('accounts.title')}>
                {list.teachers.map((account) => (
                  <li key={account.id}>
                    <TeacherAccountCard
                      account={account}
                      isSelf={account.id === teacher.id}
                      onSetPassword={setPassword}
                      onSetActive={setActive}
                    />
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        )}
      </div>
    </PageShell>
  );
}
