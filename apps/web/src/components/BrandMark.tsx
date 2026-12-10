import { cx } from '../lib/cx';
import { t } from '../i18n';
import { Icon } from './Icon';

export interface BrandMarkProps {
  /** `night` is for the dark projector surface. */
  surface?: 'snow' | 'night';
  size?: 'md' | 'lg';
  className?: string;
}

export function BrandMark({ surface = 'snow', size = 'md', className }: BrandMarkProps) {
  const large = size === 'lg';
  return (
    <div className={cx('flex items-center gap-3', className)}>
      <span
        className={cx(
          'grid shrink-0 place-items-center rounded-full border-3 border-cherry-800 bg-cherry-600 text-gold-400',
          large ? 'size-16' : 'size-11',
        )}
      >
        <Icon name="star" className={cx('fill-current', large ? 'size-9' : 'size-6')} />
      </span>
      <span className="min-w-0">
        <span
          className={cx(
            'block font-display leading-none font-bold',
            large ? 'text-3xl sm:text-4xl' : 'text-xl',
            surface === 'night' ? 'text-white' : 'text-ink',
          )}
        >
          {t('app.title')}
        </span>
        <span
          className={cx(
            'mt-1 block leading-none',
            large ? 'text-lg' : 'text-sm',
            surface === 'night' ? 'text-ice-400' : 'text-ink-soft',
          )}
        >
          {t('app.subtitle')}
        </span>
      </span>
    </div>
  );
}
