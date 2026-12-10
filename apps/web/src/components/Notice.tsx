import type { ReactNode } from 'react';
import { cx } from '../lib/cx';
import { Icon, type IconName } from './Icon';

export type NoticeTone = 'error' | 'warn' | 'info' | 'ok';

const TONES: Record<NoticeTone, { box: string; icon: IconName }> = {
  error: { box: 'bg-cherry-100 text-cherry-800 border-cherry-700', icon: 'warning' },
  warn: { box: 'bg-gold-100 text-gold-700 border-gold-700', icon: 'warning' },
  info: { box: 'bg-ice-100 text-ice-700 border-ice-700', icon: 'info' },
  ok: { box: 'bg-holly-100 text-holly-800 border-holly-700', icon: 'check' },
};

export interface NoticeProps {
  tone?: NoticeTone;
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/** Inline message. Errors are announced immediately (`role="alert"`), everything else politely (`status`). */
export function Notice({ tone = 'info', title, children, action, className }: NoticeProps) {
  const style = TONES[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cx(
        'flex items-start gap-3 rounded-clay-sm border-2 p-4 text-base',
        style.box,
        className,
      )}
    >
      <Icon name={style.icon} className="mt-0.5 size-6" />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-display text-lg font-semibold">{title}</p> : null}
        {children ? <div className={title ? 'mt-1' : undefined}>{children}</div> : null}
        {action ? <div className="mt-3">{action}</div> : null}
      </div>
    </div>
  );
}
