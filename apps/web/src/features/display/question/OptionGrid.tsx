import type { ReactNode } from 'react';
import { cx } from '../../../lib/cx';
import { t } from '../../../i18n';

export interface OptionGridProps {
  /**
   * `grid`: two by two, for answers made of words. `row`: all four side by side, for pictures — the pictures are
   * square, so a single row lets each one fill the height the question leaves, instead of a thin strip of a wide tile.
   */
  layout?: 'grid' | 'row';
  children: ReactNode;
}

/** The four tiles, taking whatever height the prompt leaves. */
export function OptionGrid({ layout = 'grid', children }: OptionGridProps) {
  return (
    <ol
      aria-label={t('display.question.options')}
      data-layout={layout}
      className={cx(
        'grid min-h-0 flex-1 gap-[1.2vw]',
        layout === 'row' ? 'grid-cols-4 grid-rows-1' : 'grid-cols-2 grid-rows-2',
      )}
    >
      {children}
    </ol>
  );
}
