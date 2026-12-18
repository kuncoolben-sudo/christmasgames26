import { readableTextColor } from '../../../lib/color';
import { cx } from '../../../lib/cx';
import { useGameText } from '../../../lib/game';
import { t } from '../../../i18n';
import type { LaneInfo } from './lanes';
import { MEDAL_STYLE, medalFor } from './medals';
import { nameFontSize, PLATE_FILL, plateMetrics } from './plate-size';

export interface RacePlatesProps {
  lanes: readonly LaneInfo[];
  /** Vertical middle of each lane's reindeer, as a percentage of the canvas height (0 = top). */
  rows: readonly number[];
  /** The smallest distance between two rows, as a percentage of the canvas height. */
  pitch: number;
  /** Height of the canvas in pixels: the plates' lettering is sized from it. */
  canvasHeight: number;
  /** The width of the strip reserved for the plates, as a percentage of the canvas width. */
  widthPercent: number;
}

/**
 * The team name plates, one level with each lane's reindeer. Plain HTML over the canvas (never 3D text) so team names —
 * including Thai — are crisp, selectable and as large as the room needs. The medal marks the top three by published points
 * and is a number as well as a colour.
 */
export function RacePlates({ lanes, rows, pitch, canvasHeight, widthPercent }: RacePlatesProps) {
  const metrics = plateMetrics(((pitch * PLATE_FILL) / 100) * canvasHeight);
  const text = useGameText();
  return (
    <ol
      aria-label={text('display.race.label')}
      className="pointer-events-none absolute inset-y-0 left-[0.7%] m-0 list-none p-0"
      style={{ width: `${widthPercent}%` }}
    >
      {lanes.map((lane) => {
        const medal = medalFor(lane.rank, lane.score);
        const label = medal
          ? `${t('display.race.plateLabel', { name: lane.name, score: lane.score })}, ${t(
              `display.race.medal.${medal}`,
            )}`
          : t('display.race.plateLabel', { name: lane.name, score: lane.score });
        return (
          <li
            key={lane.teamId}
            data-testid="race-plate"
            data-rank={lane.rank}
            aria-label={label}
            className="clay absolute inset-x-0 flex -translate-y-1/2 items-center gap-[4%] bg-white px-[3%] [--edge:var(--color-night-950)]"
            style={{
              top: `${rows[lane.lane] ?? 0}%`,
              height: metrics.height,
              borderColor: lane.color,
            }}
          >
            <span
              aria-hidden="true"
              className="grid shrink-0 place-items-center rounded-full leading-none"
              style={{
                width: metrics.badge,
                height: metrics.badge,
                fontSize: metrics.badge * 0.56,
                backgroundColor: lane.color,
                color: readableTextColor(lane.color),
              }}
            >
              {lane.emoji}
            </span>
            <span
              aria-hidden="true"
              className="line-clamp-2 min-w-0 flex-1 text-balance break-words font-display leading-[1.2] font-semibold text-ink"
              style={{ fontSize: nameFontSize(lane.name, metrics.name) }}
            >
              {lane.name}
            </span>
            <span
              aria-hidden="true"
              className="font-display font-bold text-ink tabular-nums"
              style={{ fontSize: metrics.score }}
            >
              {lane.score}
            </span>
            {medal ? (
              <span
                aria-hidden="true"
                data-testid="race-medal"
                className={cx(
                  'absolute grid place-items-center rounded-full border-3 font-display font-bold',
                  MEDAL_STYLE[medal],
                )}
                style={{
                  width: metrics.medal,
                  height: metrics.medal,
                  fontSize: metrics.medal * 0.6,
                  top: '50%',
                  left: `calc(100% + ${Math.round(metrics.medal * 0.3)}px)`,
                  transform: 'translateY(-50%)',
                }}
              >
                {medal}
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
