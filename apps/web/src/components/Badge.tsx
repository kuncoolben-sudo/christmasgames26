import type { ReactNode } from 'react';
import { cx } from '../lib/cx';
import { Icon, type IconName } from './Icon';

export type BadgeTone = 'ok' | 'warn' | 'error' | 'info' | 'neutral';

const TONES: Record<BadgeTone, string> = {
  ok: 'bg-holly-100 text-holly-800 border-holly-700',
  warn: 'bg-gold-100 text-gold-700 border-gold-700',
  error: 'bg-cherry-100 text-cherry-800 border-cherry-700',
  info: 'bg-ice-100 text-ice-700 border-ice-700',
  neutral: 'bg-frost text-ink border-edge',
};

export interface BadgeProps {
  tone?: BadgeTone;
  /** Status is never conveyed by colour alone: every badge carries a word, and usually an icon. */
  icon?: IconName;
  children: ReactNode;
  title?: string;
  className?: string;
}

export function Badge({ tone = 'neutral', icon, children, title, className }: BadgeProps) {
  return (
    <span
      title={title}
      className={cx(
        'inline-flex min-h-8 items-center gap-1.5 rounded-full border-2 px-3 text-sm font-semibold whitespace-nowrap',
        TONES[tone],
        className,
      )}
    >
      {icon ? <Icon name={icon} className="size-4" /> : null}
      {children}
    </span>
  );
}
