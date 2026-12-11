import { t } from '../../../i18n';

/** The awards of the activities, one pill each, under the podium. */
export function PodiumAwards({ lines }: { lines: readonly string[] }) {
  if (lines.length === 0) return null;
  return (
    <ul
      aria-label={t('display.podium.awards')}
      className="pointer-events-none absolute right-[25%] bottom-[2.5%] left-0 m-0 flex list-none flex-col items-center gap-[0.5vw] p-0"
    >
      {lines.map((line) => (
        <li
          key={line}
          data-testid="podium-award"
          className="clay bg-cherry-700 px-[1.2vw] py-[0.3vw] text-center font-display text-hud-sm font-semibold text-white [--edge:var(--color-night-950)]"
        >
          {line}
        </li>
      ))}
    </ul>
  );
}
