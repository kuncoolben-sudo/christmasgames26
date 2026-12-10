import type { ButtonHTMLAttributes } from 'react';
import { cx } from '../lib/cx';
import { Icon, type IconName } from './Icon';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'accent';
export type ButtonSize = 'md' | 'lg' | 'xl';

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-holly-600 text-white border-holly-800 [--edge:var(--color-holly-800)] disabled:bg-mist disabled:text-ink-soft disabled:border-edge disabled:[--edge:var(--color-edge)]',
  secondary:
    'bg-white text-ink border-ink [--edge:var(--color-edge)] disabled:bg-frost disabled:text-ink-soft disabled:border-edge',
  danger:
    'bg-cherry-700 text-white border-cherry-800 [--edge:var(--color-cherry-800)] disabled:bg-mist disabled:text-ink-soft disabled:border-edge disabled:[--edge:var(--color-edge)]',
  accent:
    'bg-gold-400 text-ink border-gold-700 [--edge:var(--color-gold-700)] disabled:bg-mist disabled:text-ink-soft disabled:border-edge disabled:[--edge:var(--color-edge)]',
};

/** Every size meets the 44 px minimum touch target (md = 48 px). */
const SIZES: Record<ButtonSize, string> = {
  md: 'min-h-12 px-5 text-base',
  lg: 'min-h-14 px-6 text-lg',
  xl: 'min-h-16 px-8 text-2xl',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  /** Shows a spinner and blocks clicks while an action is in flight. */
  loading?: boolean;
  fullWidth?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  fullWidth = false,
  type = 'button',
  disabled,
  className,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        'clay clay-pressable inline-flex items-center justify-center gap-2 font-display font-semibold select-none',
        SIZES[size],
        VARIANTS[variant],
        fullWidth && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading ? (
        <Icon name="loader" className="size-5 animate-spin" />
      ) : icon ? (
        <Icon name={icon} className="size-5" />
      ) : null}
      {children}
    </button>
  );
}
