import { useLayoutEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { cx } from '../../lib/cx';
import { usePrefersReducedMotion } from '../../lib/hooks';
import type { Banner } from './banner';

export interface PhaseBannerProps {
  banner: Banner;
  /** A smaller headline, so the question on the screen gets the room. Headline and detail are meant to fit one line each. */
  compact?: boolean;
}

/**
 * Headline + detail line. Both parts spring in whenever the banner key changes (new phase, next question, answers
 * opened …). With `prefers-reduced-motion` nothing moves: the text simply changes.
 */
export function PhaseBanner({ banner, compact = false }: PhaseBannerProps) {
  const root = useRef<HTMLDivElement>(null);
  const reducedMotion = usePrefersReducedMotion();

  useLayoutEffect(() => {
    const element = root.current;
    if (!element || reducedMotion) return;
    const context = gsap.context(() => {
      gsap.fromTo(
        '[data-banner-part]',
        { y: 28, opacity: 0, scale: 0.96 },
        { y: 0, opacity: 1, scale: 1, duration: 0.45, ease: 'back.out(1.4)', stagger: 0.08 },
      );
    }, element);
    return () => context.revert();
  }, [banner.key, reducedMotion]);

  return (
    <div ref={root} className="min-w-0 text-center" aria-live="polite">
      <h1
        data-banner-part
        data-testid="phase-headline"
        className={cx(
          'font-display font-bold text-balance text-white',
          compact ? 'text-hud-md' : 'text-hud-lg',
        )}
      >
        {banner.headline}
      </h1>
      <p data-banner-part data-testid="phase-detail" className="text-hud-sm text-gold-400">
        {banner.detail}
      </p>
    </div>
  );
}
