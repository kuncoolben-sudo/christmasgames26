import { useLayoutEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { usePrefersReducedMotion } from '../../lib/hooks';
import { t } from '../../i18n';
import type { StoryDirector } from './director';
import { useStorySnapshot } from './use-story';

export interface StoryCaptionsProps {
  director: StoryDirector | null;
}

/**
 * The words of the story: the English line big, the Thai line under it. Plain HTML over the picture (never 3D text), so it
 * is crisp at any size, readable by a screen reader, and still there when the 3D picture is not.
 *
 * `data-shot` and `data-caption` say where the film is (the end-to-end run reads them).
 */
export function StoryCaptions({ director }: StoryCaptionsProps) {
  const snapshot = useStorySnapshot(director);
  const reducedMotion = usePrefersReducedMotion();
  const plate = useRef<HTMLDivElement>(null);
  const { caption, captionKey } = snapshot;

  useLayoutEffect(() => {
    const element = plate.current;
    if (!element || reducedMotion || !caption) return;
    const tween = gsap.fromTo(
      element,
      { y: 22, opacity: 0, scale: 0.97 },
      { y: 0, opacity: 1, scale: 1, duration: 0.45, ease: 'back.out(1.4)' },
    );
    return () => {
      tween.kill();
    };
  }, [captionKey, caption, reducedMotion]);

  return (
    <div
      data-testid="story-captions"
      data-shot={snapshot.started ? snapshot.shotId : ''}
      data-caption={snapshot.started ? captionKey : ''}
      data-finished={snapshot.finished ? 'true' : 'false'}
      role="region"
      aria-label={t('story.region')}
      className="pointer-events-none absolute inset-x-0 bottom-[3%] z-10 flex justify-center px-[5%]"
    >
      <div aria-live="polite" className="contents">
        {caption ? (
          <div
            key={captionKey}
            ref={plate}
            className="clay max-w-[92%] bg-night-950/85 px-[2vw] py-[0.9vw] text-center text-white [--edge:var(--color-night-950)]"
          >
            <p lang="en" className="font-display text-hud-lg font-bold text-balance">
              {caption.en}
            </p>
            <p
              lang="th"
              className="mt-[0.3vw] text-hud-md font-semibold text-balance text-gold-400"
            >
              {caption.th}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
