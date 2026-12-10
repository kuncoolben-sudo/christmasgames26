import { useEffect, useId, useState, type FormEvent } from 'react';
import { useLocation } from 'react-router';
import type { DeviceRole } from '@reindeer/shared';
import { BrandMark } from '../../components/BrandMark';
import { Button } from '../../components/Button';
import { CodeInput } from '../../components/CodeInput';
import { Icon } from '../../components/Icon';
import { Notice } from '../../components/Notice';
import { isApiClientError } from '../../lib/api';
import { cx } from '../../lib/cx';
import { describeError } from '../../lib/error-message';
import { isCompletePairingCode, normalizePairingCode } from '../../lib/pairing-code';
import type { FailureCode } from '../../lib/realtime';
import { t } from '../../i18n';

export interface PairGateProps {
  role: DeviceRole;
  /** Set when the device was sent back here (revoked, session ended …). */
  notice: FailureCode | null;
  onRedeem: (code: string) => Promise<void>;
}

/**
 * Pairing screen of the main screen and the scanner phone. The teacher dashboard shows a 6-character code (and a QR
 * code that opens this page with `?code=` filled in); a code is single-use and expires after five minutes.
 */
export function PairGate({ role, notice, onRedeem }: PairGateProps) {
  const location = useLocation();
  const [code, setCode] = useState(() =>
    normalizePairingCode(new URLSearchParams(location.search).get('code') ?? ''),
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();
  const helpId = useId();
  const night = role === 'display';

  // The code is single-use; do not leave it in the address bar or the browser history.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('code')) {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
  }, []);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (submitting) return;
    if (!isCompletePairingCode(code)) {
      setError(t('pair.tooShort'));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onRedeem(code);
    } catch (failure) {
      setError(describeError(isApiClientError(failure) ? failure.code : 'INTERNAL'));
      setSubmitting(false);
    }
  };

  return (
    <div
      className={cx(
        'grid min-h-dvh place-items-center p-4',
        night ? 'surface-night bg-night-900' : 'bg-snow',
      )}
    >
      <div className="flex w-full max-w-lg flex-col gap-6">
        <BrandMark size="lg" surface={night ? 'night' : 'snow'} />
        <form
          onSubmit={submit}
          noValidate
          className="clay flex flex-col gap-5 border-mist bg-white p-6 [--edge:var(--color-mist)] sm:p-8"
        >
          <div className="flex items-center gap-3">
            <span className="grid size-12 place-items-center rounded-full bg-ice-100 text-ice-700">
              <Icon name={role === 'display' ? 'monitor' : 'phone'} className="size-7" />
            </span>
            <h1 className="text-2xl sm:text-3xl">{t(`pair.title.${role}`)}</h1>
          </div>
          <p className="text-lg text-ink-soft">{t('pair.lead')}</p>

          {notice ? <Notice tone="warn">{describeError(notice)}</Notice> : null}

          <div className="flex flex-col gap-2">
            <label htmlFor={inputId} className="font-display text-lg font-semibold">
              {t('pair.code.label')}
            </label>
            <CodeInput
              id={inputId}
              label={t('pair.code.label')}
              value={code}
              onChange={(next) => {
                setCode(next);
                setError(null);
              }}
              describedBy={helpId}
              invalid={error !== null}
              disabled={submitting}
              autoFocus
            />
            <p id={helpId} className="text-base text-ink-soft">
              {t('pair.code.help')}
            </p>
          </div>

          {error ? <Notice tone="error">{error}</Notice> : null}

          <Button type="submit" size="xl" fullWidth loading={submitting}>
            {submitting ? t('pair.submitting') : t('pair.submit')}
          </Button>
        </form>
      </div>
    </div>
  );
}
