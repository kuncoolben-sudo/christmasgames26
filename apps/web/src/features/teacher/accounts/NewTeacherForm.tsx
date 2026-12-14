import { useId, useState, type FormEvent } from 'react';
import {
  TEACHER_DISPLAY_NAME_MAX_LENGTH,
  TEACHER_USERNAME_PATTERN,
  type CreateTeacherRequest,
} from '@reindeer/shared';
import { Button } from '../../../components/Button';
import { Card } from '../../../components/Card';
import { Notice } from '../../../components/Notice';
import { t } from '../../../i18n';
import { isPasswordLongEnough } from './password-rules';
import { PasswordField } from './PasswordField';

export interface NewTeacherFormProps {
  /** Resolves once the account exists, or rejects with the message to show. */
  onCreate: (request: CreateTeacherRequest) => Promise<void>;
}

const INPUT =
  'clay-inset min-h-12 w-full border-edge bg-white px-4 text-lg text-ink placeholder:text-ink-soft';

/** "Add a teacher": username, name shown on screen and a first password. */
export function NewTeacherForm({ onCreate }: NewTeacherFormProps) {
  const usernameId = useId();
  const usernameHintId = useId();
  const nameId = useId();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const cleanUsername = username.trim().toLowerCase();
  const ready =
    TEACHER_USERNAME_PATTERN.test(cleanUsername) &&
    displayName.trim().length > 0 &&
    isPasswordLongEnough(password);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await onCreate({ username: cleanUsername, displayName: displayName.trim(), password });
      setDone(t('accounts.new.done', { username: cleanUsername }));
      setUsername('');
      setDisplayName('');
      setPassword('');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card heading={t('accounts.new.heading')} headingId="new-teacher">
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <label htmlFor={usernameId} className="font-display text-lg font-semibold">
              {t('accounts.username')}
            </label>
            <input
              id={usernameId}
              type="text"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              maxLength={40}
              aria-describedby={usernameHintId}
              disabled={busy}
              onChange={(event) => setUsername(event.target.value)}
              className={INPUT}
            />
            <p id={usernameHintId} className="text-base text-ink-soft">
              {t('accounts.username.hint')}
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor={nameId} className="font-display text-lg font-semibold">
              {t('accounts.displayName')}
            </label>
            <input
              id={nameId}
              type="text"
              autoComplete="off"
              value={displayName}
              maxLength={TEACHER_DISPLAY_NAME_MAX_LENGTH}
              disabled={busy}
              onChange={(event) => setDisplayName(event.target.value)}
              className={INPUT}
            />
          </div>
        </div>
        <div className="md:max-w-md">
          <PasswordField value={password} onChange={setPassword} disabled={busy} />
        </div>
        <div>
          <Button type="submit" size="lg" icon="plus" loading={busy} disabled={!ready}>
            {busy ? t('accounts.new.submitting') : t('accounts.new.submit')}
          </Button>
        </div>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {done ? <Notice tone="ok">{done}</Notice> : null}
      </form>
    </Card>
  );
}
