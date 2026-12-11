import type { RaceCaption } from './race-caption';

/** The lower third of the race screen: who is in front, and the award of the leg that has just been run. */
export function RaceCaptionBar({ caption }: { caption: RaceCaption }) {
  if (!caption.headline && !caption.outcome) return null;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none absolute inset-x-0 bottom-[2%] flex flex-col items-center gap-[0.5vw]"
    >
      {caption.outcome ? (
        <p
          data-testid="race-outcome"
          className="clay bg-gold-400 px-[1.6vw] py-[0.5vw] font-display text-hud-md font-bold text-ink [--edge:var(--color-night-950)]"
        >
          {caption.outcome}
        </p>
      ) : null}
      {caption.headline ? (
        <p
          data-testid="race-headline"
          className="clay bg-white px-[1.6vw] py-[0.5vw] font-display text-hud-md font-bold text-ink [--edge:var(--color-night-950)]"
        >
          {caption.headline}
        </p>
      ) : null}
      {caption.award ? (
        <p
          data-testid="race-award"
          className="clay bg-cherry-700 px-[1.2vw] py-[0.3vw] font-display text-hud-sm font-semibold text-white [--edge:var(--color-night-950)]"
        >
          {caption.award}
        </p>
      ) : null}
    </div>
  );
}
