import { readableTextColor } from '../../../lib/color';
import { cx } from '../../../lib/cx';
import { t } from '../../../i18n';
import { MEDAL_STYLE, medalFor } from '../race/medals';
import type { PodiumTeam } from './podium-layout';

/**
 * The final ranking of all ten teams, best first, beside the 3D podium. Plain HTML (never 3D text) so names — Thai
 * included — are crisp and as large as the room needs. A medal marks the top three by number AND colour; teams on equal
 * points share a place and show the same number.
 */
export function PodiumRanking({
  teams,
  nobody = false,
}: {
  teams: readonly PodiumTeam[];
  /** Nobody has any points: every team would be "first", so no place is shown. */
  nobody?: boolean;
}) {
  return (
    <section
      aria-label={t('display.podium.ranking')}
      className="absolute inset-y-[1.5%] right-[0.8%] flex w-[23.5%] flex-col gap-[0.5vw]"
    >
      <h2
        aria-hidden="true"
        className="clay shrink-0 bg-gold-400 px-[1vw] py-[0.35vw] text-center font-display text-hud-md font-bold text-ink [--edge:var(--color-night-950)]"
      >
        {t('display.podium.ranking')}
      </h2>
      <ol className="m-0 flex min-h-0 flex-1 list-none flex-col gap-[0.4vw] p-0">
        {teams.map((team) => {
          const medal = medalFor(team.rank, team.score);
          return (
            <li
              key={team.teamId}
              data-testid="podium-row"
              data-rank={team.rank}
              aria-label={
                nobody
                  ? `${team.name}: ${t('display.podium.points', { score: team.score })}`
                  : t('display.podium.row', { rank: team.rank, name: team.name, score: team.score })
              }
              className="clay flex min-h-0 flex-1 items-center gap-[0.6vw] bg-white px-[0.7vw] [--edge:var(--color-night-950)]"
              style={{ borderColor: team.color }}
            >
              <span
                aria-hidden="true"
                data-testid="podium-place"
                className={cx(
                  'grid aspect-square h-[78%] max-h-[2.6vw] shrink-0 place-items-center rounded-full border-3 font-display text-hud-sm font-bold',
                  medal ? MEDAL_STYLE[medal] : 'border-night-700 bg-frost text-ink',
                )}
              >
                {nobody ? '–' : team.rank}
              </span>
              <span
                aria-hidden="true"
                className="grid aspect-square h-[78%] max-h-[2.6vw] shrink-0 place-items-center rounded-full text-hud-sm leading-none"
                style={{ backgroundColor: team.color, color: readableTextColor(team.color) }}
              >
                {team.emoji}
              </span>
              <span
                aria-hidden="true"
                className="min-w-0 flex-1 truncate font-display text-hud-sm font-semibold text-ink"
              >
                {team.name}
              </span>
              <span
                aria-hidden="true"
                className="font-display text-hud-md font-bold text-ink tabular-nums"
              >
                {team.score}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
