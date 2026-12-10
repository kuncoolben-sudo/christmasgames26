import { cx } from '../lib/cx';
import { t } from '../i18n';
import { Icon } from './Icon';

export interface SpinnerProps {
  label?: string;
  className?: string;
}

export function Spinner({ label = t('common.loading'), className }: SpinnerProps) {
  return (
    <div
      role="status"
      className={cx('flex items-center justify-center gap-3 p-6 text-ink-soft', className)}
    >
      <Icon name="loader" className="size-7 animate-spin" />
      <span className="text-lg">{label}</span>
    </div>
  );
}
