import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from '../lib/cx';

export interface CardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  /** Visible heading; also names the region for assistive technology. */
  heading?: ReactNode;
  headingId?: string;
  actions?: ReactNode;
}

/** A raised "clay" panel. Used for every dashboard section so the teacher UI reads as one system. */
export function Card({ heading, headingId, actions, className, children, ...rest }: CardProps) {
  return (
    <section
      aria-labelledby={heading && headingId ? headingId : undefined}
      className={cx('clay bg-white border-mist [--edge:var(--color-mist)] p-5 sm:p-6', className)}
      {...rest}
    >
      {heading ? (
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 id={headingId} className="text-xl text-ink">
            {heading}
          </h2>
          {actions}
        </header>
      ) : null}
      {children}
    </section>
  );
}
