import { useState, type FormEvent } from 'react';
import type { TeacherAccount } from '@reindeer/shared';
import { Badge } from '../../../components/Badge';
import { Button } from '../../../components/Button';
import { Card } from '../../../components/Card';
import { Notice } from '../../../components/Notice';
import { t } from '../../../i18n';
import { isPasswordLongEnough } from './password-rules';
import { PasswordField } from './PasswordField';

export interface TeacherAccountCardProps {
  account: TeacherAccount;
  /** The signed-in admin's own account: it cannot be turned off. */
  isSelf: boolean;
  /** Each resolves when done, or rejects with the message to show. */
  onSetPassword: (account: TeacherAccount, password: string) => Promise<void>;
  onSetActive: (account: TeacherAccount, active: boolean) => Promise<void>;
}

type Mode = 'idle' | 'password' | 'confirm-off';

function formatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
}

/** One teacher account: who it is, whether it can sign in, and the admin's actions on it. */
export function TeacherAccountCard({
  account,
  isSelf,
  onSetPassword,
  onSetActive,
}: TeacherAccountCardProps) {
  const [mode, setMode] = useState<Mode>('idle');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const name = account.displayName;

  const run = async (action: () => Promise<void>, doneMessage: string | null): Promise<void> => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await action();
      setMode('idle');
      setPassword('');
      setDone(doneMessage);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  };

  const savePassword = (event: FormEvent): void => {
    event.preventDefault();
    if (!isPasswordLongEnough(password) || busy) return;
    void run(() => onSetPassword(account, password), t('accounts.setPassword.done'));
  };

  const cancel = (): void => {
    setMode('idle');
    setPassword('');
    setError(null);
  };

  return (
    <Card className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-xl break-words">{name}</h2>
          <p className="font-mono text-base break-all text-ink-soft">{account.username}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isSelf ? <Badge tone="info">{t('accounts.you')}</Badge> : null}
          {account.isAdmin ? <Badge tone="info">{t('accounts.admin')}</Badge> : null}
          {account.isActive ? (
            <Badge tone="ok">{t('accounts.active')}</Badge>
          ) : (
            <Badge tone="neutral">{t('accounts.inactive')}</Badge>
          )}
        </div>
      </div>
      <p className="text-base text-ink-soft">
        {account.lastLoginAt
          ? t('accounts.lastLogin', { time: formatTime(account.lastLoginAt) })
          : t('accounts.neverLoggedIn')}
      </p>

      {mode === 'password' ? (
        <form
          onSubmit={savePassword}
          aria-label={t('accounts.setPasswordLabel', { name })}
          className="flex flex-col gap-3 rounded-clay-sm border-2 border-mist p-3"
          noValidate
        >
          <PasswordField
            value={password}
            onChange={setPassword}
            disabled={busy}
            label={t('accounts.setPassword')}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              icon="check"
              loading={busy}
              disabled={!isPasswordLongEnough(password)}
            >
              {t('accounts.setPassword.save')}
            </Button>
            <Button variant="secondary" icon="x" disabled={busy} onClick={cancel}>
              {t('common.cancel')}
            </Button>
          </div>
        </form>
      ) : null}

      {mode === 'confirm-off' ? (
        <div
          role="group"
          aria-label={t('accounts.turnOffLabel', { name })}
          className="flex flex-col gap-3 rounded-clay-sm border-2 border-cherry-700 bg-cherry-100 p-3"
        >
          <p className="text-base font-semibold text-cherry-800">
            {t('accounts.turnOff.confirm', { name })}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="danger"
              icon="power"
              loading={busy}
              onClick={() => void run(() => onSetActive(account, false), null)}
            >
              {t('accounts.turnOff.yes')}
            </Button>
            <Button variant="secondary" icon="x" disabled={busy} onClick={cancel}>
              {t('common.cancel')}
            </Button>
          </div>
        </div>
      ) : null}

      {error ? <Notice tone="error">{error}</Notice> : null}
      {done ? <Notice tone="ok">{done}</Notice> : null}

      {mode === 'idle' ? (
        <div className="mt-auto flex flex-wrap gap-2">
          <Button
            variant="secondary"
            icon="lock"
            aria-label={t('accounts.setPasswordLabel', { name })}
            onClick={() => {
              setDone(null);
              setMode('password');
            }}
          >
            {t('accounts.setPassword')}
          </Button>
          {!isSelf && account.isActive ? (
            <Button
              variant="secondary"
              icon="power"
              aria-label={t('accounts.turnOffLabel', { name })}
              onClick={() => {
                setDone(null);
                setMode('confirm-off');
              }}
            >
              {t('accounts.turnOff')}
            </Button>
          ) : null}
          {!account.isActive ? (
            <Button
              variant="secondary"
              icon="power"
              loading={busy}
              aria-label={t('accounts.turnOnLabel', { name })}
              onClick={() => void run(() => onSetActive(account, true), null)}
            >
              {t('accounts.turnOn')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
