import { useId, useState, type FormEvent } from 'react';
import { Button } from '../../components/Button';
import { Notice } from '../../components/Notice';
import { PageShell } from '../../components/PageShell';
import { isApiClientError } from '../../lib/api';
import { describeError } from '../../lib/error-message';
import { t } from '../../i18n';
import { useTeacherAuth } from './auth-context';

const FIELD =
  'clay-inset min-h-12 w-full border-edge bg-white px-4 text-lg text-ink placeholder:text-ink-soft';

export default function LoginPage() {
  const { login, expired } = useTeacherAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const userId = useId();
  const passwordId = useId();

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await login(username.trim(), password);
    } catch (failure) {
      setError(describeError(isApiClientError(failure) ? failure.code : 'INTERNAL'));
      setSubmitting(false);
    }
  };

  return (
    <PageShell width="narrow">
      <form
        onSubmit={submit}
        className="clay flex flex-col gap-5 border-mist bg-white p-6 [--edge:var(--color-mist)] sm:p-8"
      >
        <div>
          <h1 className="text-3xl">{t('teacher.login.title')}</h1>
          <p className="mt-1 text-lg text-ink-soft">{t('teacher.login.lead')}</p>
        </div>

        {expired && !error ? <Notice tone="warn">{t('teacher.login.expired')}</Notice> : null}

        <div className="flex flex-col gap-2">
          <label htmlFor={userId} className="font-display text-lg font-semibold">
            {t('teacher.login.username')}
          </label>
          <input
            id={userId}
            name="username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            disabled={submitting}
            className={FIELD}
          />
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor={passwordId} className="font-display text-lg font-semibold">
            {t('teacher.login.password')}
          </label>
          <input
            id={passwordId}
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            disabled={submitting}
            className={FIELD}
          />
        </div>

        {error ? <Notice tone="error">{error}</Notice> : null}

        <Button type="submit" size="lg" fullWidth loading={submitting}>
          {submitting ? t('teacher.login.submitting') : t('teacher.login.submit')}
        </Button>
      </form>
    </PageShell>
  );
}
