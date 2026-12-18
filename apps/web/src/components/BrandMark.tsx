import { cx } from '../lib/cx';
import { useGameText } from '../lib/game';

export interface BrandMarkProps {
  /** `night` is for the dark projector surface. */
  surface?: 'snow' | 'night';
  size?: 'md' | 'lg';
  className?: string;
}

/** The school's logo and the game's title: the title of the game the screen shows (`GameProvider`), game 1 elsewhere. */
export function BrandMark({ surface = 'snow', size = 'md', className }: BrandMarkProps) {
  const text = useGameText();
  const large = size === 'lg';
  return (
    <div className={cx('flex items-center gap-3', className)}>
      <img
        src="/images/school-logo.webp"
        alt=""
        width={640}
        height={512}
        className={cx(
          'shrink-0 rounded-clay-sm border-3 border-cherry-800 bg-snow-50 object-cover',
          large ? 'h-16 w-20' : 'h-11 w-14',
        )}
      />
      <span className="min-w-0">
        <span
          className={cx(
            'block font-display leading-none font-bold',
            large ? 'text-3xl sm:text-4xl' : 'text-xl',
            surface === 'night' ? 'text-white' : 'text-ink',
          )}
        >
          {text('app.title')}
        </span>
        <span
          className={cx(
            'mt-1 block leading-none',
            large ? 'text-lg' : 'text-sm',
            surface === 'night' ? 'text-ice-400' : 'text-ink-soft',
          )}
        >
          {text('app.subtitle')}
        </span>
      </span>
    </div>
  );
}
