import type { TrackedCard } from '@reindeer/vision';
import { Icon } from '../../components/Icon';
import { cx } from '../../lib/cx';
import { t } from '../../i18n';

export interface TeamInfo {
  teamNo: number;
  name: string;
  emoji: string;
  color: string;
}

export interface TeamReadingsProps {
  teams: readonly TeamInfo[];
  cards: readonly TrackedCard[];
  /** Teams whose card the game server has recognised (`scan:check`). */
  verified?: ReadonlySet<number>;
}

interface Look {
  box: string;
  text: string;
  label: string;
  /** Screen-reader sentence. */
  spoken: string;
}

function lookOf(team: TeamInfo, card: TrackedCard | undefined): Look {
  const params = { no: team.teamNo, name: team.name };
  if (!card) {
    return {
      box: 'bg-snow border-mist text-ink-soft',
      text: '–',
      label: t('scanner.team.noneShort'),
      spoken: t('scanner.team.none', params),
    };
  }
  const faded = card.visible ? '' : ' opacity-60';
  if (card.state === 'steady' && card.option) {
    return {
      box: `bg-holly-100 border-holly-700 text-holly-800${faded}`,
      text: card.option,
      label: '',
      spoken: t('scanner.team.answer', { ...params, letter: card.option }),
    };
  }
  if (card.state === 'settling') {
    return {
      box: `bg-gold-100 border-gold-700 text-gold-700${faded}`,
      text: card.latest ?? '…',
      label: t('scanner.team.readingShort'),
      spoken: t('scanner.team.reading', params),
    };
  }
  return {
    box: `bg-cherry-100 border-cherry-700 text-cherry-800${faded}`,
    text: '?',
    label: t('scanner.team.betweenShort'),
    spoken: t('scanner.team.between', params),
  };
}

/** Ten tiles, one per team, each showing the letter that team's card is turned to right now. */
export function TeamReadings({ teams, cards, verified }: TeamReadingsProps) {
  const byTeam = new Map(cards.map((card) => [card.teamNo, card]));
  return (
    <ul className="grid grid-cols-2 gap-2" data-testid="team-readings">
      {[...teams]
        .sort((a, b) => a.teamNo - b.teamNo)
        .map((team) => {
          const look = lookOf(team, byTeam.get(team.teamNo));
          const checked = verified?.has(team.teamNo) === true;
          return (
            <li
              key={team.teamNo}
              aria-label={checked ? `${look.spoken} ${t('scanner.team.verified')}` : look.spoken}
              data-testid={`reading-${team.teamNo}`}
              data-verified={checked}
              className={cx(
                'flex min-h-14 items-center gap-2 rounded-clay-sm border-2 px-3 py-1',
                look.box,
              )}
            >
              <span aria-hidden="true">{team.emoji}</span>
              <span aria-hidden="true" className="min-w-0 flex-1 truncate font-semibold text-ink">
                {team.name}
              </span>
              {checked ? (
                <Icon name="check" aria-hidden="true" className="size-5 shrink-0 text-holly-800" />
              ) : null}
              <span aria-hidden="true" className="flex flex-col items-center leading-none">
                <span className="font-display text-3xl font-bold">{look.text}</span>
                {look.label ? <span className="text-xs font-semibold">{look.label}</span> : null}
              </span>
            </li>
          );
        })}
    </ul>
  );
}
