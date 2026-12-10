import type { ScoredTeamView } from '@reindeer/shared';
import { readableTextColor } from '../../lib/color';
import { t } from '../../i18n';

function TeamChip({ team }: { team: ScoredTeamView }) {
  return (
    <li
      data-testid="team-chip"
      aria-label={t('display.team.chipLabel', {
        no: team.teamNo,
        name: team.name,
        score: team.score,
      })}
      className="clay flex min-w-0 items-center gap-[0.6vw] bg-white p-[0.5vw] [--edge:var(--color-night-950)]"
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
        <span className="block text-hud-xs text-ink-soft">
          {t('display.team.score', { score: team.score })}
        </span>
      </span>
      <span aria-hidden="true" className="font-display text-hud-lg font-bold text-ink tabular-nums">
        {team.score}
      </span>
    </li>
  );
}

export interface TeamStripProps {
  teams: readonly ScoredTeamView[];
}

/** The ten team chips: colour, badge, name and score. Ordered by team number so positions never jump around. */
export function TeamStrip({ teams }: TeamStripProps) {
  const ordered = [...teams].sort((a, b) => a.teamNo - b.teamNo);
  return (
    <ul className="grid grid-cols-2 gap-[0.7vw] sm:grid-cols-5">
      {ordered.map((team) => (
        <TeamChip key={team.id} team={team} />
      ))}
    </ul>
  );
}
