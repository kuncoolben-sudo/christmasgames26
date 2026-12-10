import type { ChangeEvent } from 'react';
import { normalizePairingCode } from '../lib/pairing-code';
import { cx } from '../lib/cx';

export interface CodeInputProps {
  id: string;
  value: string;
  onChange: (code: string) => void;
  label: string;
  describedBy?: string;
  invalid?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
}

/**
 * One text field instead of six boxes: it works with the phone keyboard, paste and password managers.
 * Whatever is typed or pasted is normalised on every change (see `normalizePairingCode`).
 */
export function CodeInput({
  id,
  value,
  onChange,
  label,
  describedBy,
  invalid = false,
  disabled = false,
  autoFocus = false,
}: CodeInputProps) {
  const handleChange = (event: ChangeEvent<HTMLInputElement>): void => {
    onChange(normalizePairingCode(event.target.value));
  };
  return (
    <input
      id={id}
      type="text"
      value={value}
      onChange={handleChange}
      aria-label={label}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      disabled={disabled}
      autoFocus={autoFocus}
      inputMode="text"
      autoCapitalize="characters"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      enterKeyHint="go"
      placeholder="ABC234"
      className={cx(
        'clay-inset min-h-16 w-full bg-white px-4 text-center font-display text-4xl font-semibold tracking-[0.3em] text-ink uppercase placeholder:font-normal placeholder:text-ink-soft',
        invalid ? 'border-cherry-700' : 'border-edge',
      )}
    />
  );
}
