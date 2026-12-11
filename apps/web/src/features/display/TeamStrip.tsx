import type { DisplayQuestionView, ScoredTeamView } from '@reindeer/shared';
import { Icon } from '../../components/Icon';
import { cx } from '../../lib/cx';
import { readableTextColor } from '../../lib/color';
import { t } from '../../i18n';
import { CHIP_STATUS_TEXT, CHIP_STICKER, chipStatus, type ChipStatus } from './team-status';

function Sticker({ status }: { status: ChipStatus }) {
  return (
    <span
      aria-hidden="true"
      data-testid="team-sticker"
      className={cx(
        'absolute -top-[1vw] -right-[0.7vw] grid size-[2vw] min-h-7 min-w-7 place-items-center rounded-full border-3',
        CHIP_STICKER[status.kind],
      )}
    >
      <Icon name={status.icon} className="size-[70%]" />
    </span>
  );
}

function TeamChip({ team, status }: { team: ScoredTeamView; status: ChipStatus | null }) {
  const label = status
    ? t('display.team.chipLabelStatus', {
        no: team.teamNo,
        name: team.name,
        score: team.score,
        status: status.text,
      })
    : t('display.team.chipLabel', { no: team.teamNo, name: team.name, score: team.score });
  return (
    <li
      data-testid="team-chip"
      data-status={status?.kind ?? 'none-yet'}
      aria-label={label}
      className="clay relative flex min-w-0 items-center gap-[0.6vw] bg-white p-[0.5vw] [--edge:var(--color-night-950)]"
      style={{ borderColor: team.color }}
    >
      <span
        aria-hidden="true"
        className="grid aspect-square w-[2.8vw] min-w-9 shrink-0 place-items-center rounded-full text-hud-md"
        style={{ backgroundColor: team.color, color: readableTextColor(team.color) }}
      >
        {team.emoji}
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate font-display text-hud-sm font-semibold text-ink">
          {team.name}
        </span>
        {status ? (
          <span
            data-testid="team-status"
            className={cx(
              'block truncate text-hud-xs font-semibold',
              CHIP_STATUS_TEXT[status.kind],
            )}
          >
            {status.text}
          </span>
        ) : (
          <span className="block text-hud-xs text-ink-soft">
            {t('display.team.score', { score: team.score })}
          </span>
        )}
      </span>
      <span aria-hidden="true" className="font-display text-hud-lg font-bold text-ink tabular-nums">
        {team.score}
      </span>
      {status ? <Sticker status={status} /> : null}
    </li>
  );
}

export interface TeamStripProps {
  teams: readonly ScoredTeamView[];
  /** The question on the screen: its answer ticks before the reveal, each team's result after it. */
  question?: DisplayQuestionView | null;
}

/**
 * The ten team chips: colour, badge, name and score. Ordered by team number so positions never jump around. While a
 * question is on the screen each chip also says whether its team has answered and, after the reveal, how it did.
 * The score on a chip is the PUBLISHED one: a question's points appear in it at the reveal, not before.
 */
export function TeamStrip({ teams, question = null }: TeamStripProps) {
  const ordered = [...teams].sort((a, b) => a.teamNo - b.teamNo);
  return (
    <ul className="grid grid-cols-2 gap-[0.7vw] sm:grid-cols-5">
      {ordered.map((team) => (
        <TeamChip key={team.id} team={team} status={chipStatus(team.id, question)} />
      ))}
    </ul>
  );
}
