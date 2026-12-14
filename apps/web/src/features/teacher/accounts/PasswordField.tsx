import { useId, useState } from 'react';
import { TEACHER_PASSWORD_MAX_LENGTH, TEACHER_PASSWORD_MIN_LENGTH } from '@reindeer/shared';
import { t } from '../../../i18n';

export interface PasswordFieldProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Visible label; defaults to "Password". */
  label?: string;
}

/** A new password for a teacher account, with its rule spelled out and a "Show password" switch. */
export function PasswordField({ value, onChange, disabled, label }: PasswordFieldProps) {
  const id = useId();
  const hintId = useId();
  const [shown, setShown] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="font-display text-lg font-semibold">
        {label ?? t('accounts.password')}
      </label>
      <input
        id={id}
        type={shown ? 'text' : 'password'}
        autoComplete="new-password"
        value={value}
        minLength={TEACHER_PASSWORD_MIN_LENGTH}
        maxLength={TEACHER_PASSWORD_MAX_LENGTH}
        aria-describedby={hintId}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="clay-inset min-h-12 w-full border-edge bg-white px-4 text-lg text-ink"
      />
      <p id={hintId} className="text-base text-ink-soft">
        {t('accounts.password.hint', { min: TEACHER_PASSWORD_MIN_LENGTH })}
      </p>
      <label className="inline-flex min-h-11 items-center gap-2 text-base">
        <input
          type="checkbox"
          checked={shown}
          onChange={(event) => setShown(event.target.checked)}
          className="size-5"
        />
        {t('accounts.password.show')}
      </label>
    </div>
  );
}
