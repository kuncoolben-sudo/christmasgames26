import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { cx } from '../lib/cx';
import { t } from '../i18n';
import { BrandMark } from './BrandMark';

export interface PageShellProps {
  children: ReactNode;
  /** Right-hand side of the header (status badges, sign-out …). */
  actions?: ReactNode;
  /** `narrow` is for forms (sign in), `wide` for dashboards. */
  width?: 'narrow' | 'wide';
}

/** Light page frame for the teacher tools and the landing page: skip link, brand, content column. */
export function PageShell({ children, actions, width = 'wide' }: PageShellProps) {
  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only z-50 rounded-clay-sm bg-gold-400 px-4 py-2 font-semibold text-ink focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        {t('common.skip')}
      </a>
      <header className="border-b-3 border-mist bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link to="/" className="rounded-clay-sm">
            <BrandMark />
          </Link>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      </header>
      <main
        id="main"
        className={cx(
          'mx-auto w-full px-4 py-6 sm:px-6 sm:py-8',
          width === 'narrow' ? 'max-w-lg' : 'max-w-7xl',
        )}
      >
        {children}
      </main>
    </div>
  );
}
