import type { TrackedCard } from '@reindeer/vision';
import { Icon, type IconName } from '../../components/Icon';
import { cx } from '../../lib/cx';
import { describeError } from '../../lib/error-message';
import { t } from '../../i18n';
import { hasAnswer, tileStatus, type TileStatus } from './tile-status';
import type { ShownAnswer, Submission } from './use-answer-submission';

export interface TeamInfo {
  teamNo: number;
  name: string;
  emoji: string;
  color: string;
}

/** What the tiles need to show the answers (Phase 3). Without it the tiles only show what the cards say. */
export interface AnswerTiles {
  /** What this phone sent and what came back, by team number. */
  submissions: ReadonlyMap<number, Submission>;
  /** Teams the server says have answered this question (team numbers). */
  answered: ReadonlySet<number>;
  /** Teams the teacher let answer once more (team numbers). */
  reopened: ReadonlySet<number>;
  /** Teams the server would take an answer from right now, as far as the phone can tell (team numbers). */
  canAnswer: ReadonlySet<number>;
  /** Sends the letter a team's card shows now. */
  onSend(card: ShownAnswer): void;
}

export interface TeamReadingsProps {
  teams: readonly TeamInfo[];
  cards: readonly TrackedCard[];
  /** Teams whose card the game server has recognised (`scan:check`). */
  verified?: ReadonlySet<number>;
  answering?: AnswerTiles;
  /**
   * Hide the letters (Plickers style): a tile says that a card is read and that the team has answered, never which
   * letter. The class may see the teacher's phone; the projector keeps the answers secret until the reveal too.
   */
  hideLetters?: boolean;
  /** Five small tiles to a row, for the full-screen camera. */
  compact?: boolean;
}

interface Look {
  box: string;
  text: string;
  label: string;
  /** Screen-reader sentence. */
  spoken: string;
}

function lookOf(team: TeamInfo, card: TrackedCard | undefined, hideLetters: boolean): Look {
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
  if (card.state === 'steady' && card.option && hideLetters) {
    return {
      box: `bg-holly-100 border-holly-700 text-holly-800${faded}`,
      text: '•',
      label: t('scanner.team.seenShort'),
      spoken: t('scanner.team.seen', params),
    };
  }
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
      text: hideLetters ? '…' : (card.latest ?? '…'),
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

type Tone = 'ok' | 'warn' | 'error' | 'info';

const TONE: Record<Tone, string> = {
  ok: 'text-holly-800',
  warn: 'text-gold-700',
  error: 'text-cherry-800',
  info: 'text-ice-700',
};

interface StatusLine {
  tone: Tone;
  icon: IconName;
  text: string;
  /** Screen-reader sentence; empty when the status says nothing more than the reading does. */
  spoken: string;
}

function statusLine(
  team: TeamInfo,
  status: TileStatus,
  tappable: boolean,
  hideLetters: boolean,
): StatusLine | null {
  const params = { no: team.teamNo, name: team.name };
  if (hideLetters && (status.kind === 'sent' || status.kind === 'already')) {
    return {
      tone: status.kind === 'sent' ? 'ok' : 'warn',
      icon: 'check',
      text: t('scanner.tile.answered'),
      spoken: t('scanner.team.answeredSpoken', params),
    };
  }
  switch (status.kind) {
    case 'sending':
      return { tone: 'info', icon: 'loader', text: t('scanner.tile.sending'), spoken: '' };
    case 'sent':
      return {
        tone: 'ok',
        icon: 'check',
        text: t('scanner.tile.sent', { letter: status.letter }),
        spoken: t('scanner.team.sentSpoken', { ...params, letter: status.letter }),
      };
    case 'already':
      return {
        tone: 'warn',
        icon: 'check',
        text: status.letter
          ? t('scanner.tile.already', { letter: status.letter })
          : t('scanner.tile.answered'),
        spoken: status.letter
          ? t('scanner.team.alreadySpoken', { ...params, letter: status.letter })
          : t('scanner.team.answeredSpoken', params),
      };
    case 'answered':
      return {
        tone: 'ok',
        icon: 'check',
        text: t('scanner.tile.answered'),
        spoken: t('scanner.team.answeredSpoken', params),
      };
    case 'refused':
      return {
        tone: 'error',
        icon: 'x',
        text: t('scanner.tile.refused'),
        spoken: '', // the reason is added by `refusalSpoken`
      };
    case 'failed':
      return {
        tone: 'error',
        icon: 'warning',
        text: t('scanner.tile.failed'),
        spoken: t('scanner.team.failedSpoken', params),
      };
    case 'reopened':
      return {
        tone: 'warn',
        icon: 'refresh',
        text: t('scanner.tile.reopened'),
        spoken: t('scanner.team.reopenedSpoken', params),
      };
    case 'none':
      return tappable
        ? { tone: 'info', icon: 'play', text: t('scanner.tile.tap'), spoken: '' }
        : null;
  }
}

/** The letter a card is holding still on, if it is (and is in the picture): what a tap on its tile would send. */
function shownAnswer(card: TrackedCard | undefined): ShownAnswer | null {
  if (!card || !card.visible || card.state !== 'steady' || !card.option) return null;
  return { cardCode: card.cardCode, teamNo: card.teamNo, option: card.option };
}

function refusalSpoken(team: TeamInfo, submission: Submission | undefined): string {
  return submission?.status === 'refused'
    ? t('scanner.team.refusedSpoken', {
        no: team.teamNo,
        name: team.name,
        message: describeError(submission.code),
      })
    : '';
}

/** Ten tiles, one per team, each showing the letter that team's card is turned to right now — and its answer. */
export function TeamReadings({
  teams,
  cards,
  verified,
  answering,
  hideLetters = false,
  compact = false,
}: TeamReadingsProps) {
  const byTeam = new Map(cards.map((card) => [card.teamNo, card]));
  return (
    <ul
      className={cx('grid gap-2', compact ? 'grid-cols-5 gap-1.5' : 'grid-cols-2')}
      data-testid="team-readings"
      data-letters={hideLetters ? 'hidden' : 'shown'}
    >
      {[...teams]
        .sort((a, b) => a.teamNo - b.teamNo)
        .map((team) => {
          const card = byTeam.get(team.teamNo);
          const look = lookOf(team, card, hideLetters);
          const checked = verified?.has(team.teamNo) === true;
          const submission = answering?.submissions.get(team.teamNo);
          const status = answering
            ? tileStatus({
                submission,
                answered: answering.answered.has(team.teamNo),
                reopened: answering.reopened.has(team.teamNo),
              })
            : ({ kind: 'none' } as const);
          const shown = shownAnswer(card);
          // A tap sends the letter on the card — only where that can do something: the team has no answer yet (or was
          // reopened), nothing is on its way, and the game is taking answers. (The server has the last word anyway.)
          const canTap =
            answering !== undefined &&
            shown !== null &&
            status.kind !== 'sending' &&
            !hasAnswer(status) &&
            answering.canAnswer.has(team.teamNo);
          const line = statusLine(team, status, canTap, hideLetters);
          const spoken =
            status.kind === 'refused'
              ? refusalSpoken(team, submission)
              : line?.spoken
                ? line.spoken
                : look.spoken;
          const label = checked ? `${spoken} ${t('scanner.team.verified')}` : spoken;

          const content = compact ? (
            <>
              <span
                aria-hidden="true"
                className="flex items-center gap-0.5 text-xs font-bold text-ink"
              >
                {team.teamNo}
                <span>{team.emoji}</span>
                {checked ? <Icon name="check" className="size-3 text-holly-800" /> : null}
              </span>
              <span aria-hidden="true" className="font-display text-2xl leading-none font-bold">
                {look.text}
              </span>
              {line ? (
                <span
                  aria-hidden="true"
                  data-testid={`answer-line-${team.teamNo}`}
                  className={cx(
                    'flex max-w-full items-center gap-0.5 text-[0.7rem] leading-tight font-semibold',
                    TONE[line.tone],
                  )}
                >
                  <Icon
                    name={line.icon}
                    className={cx('size-3 shrink-0', status.kind === 'sending' && 'animate-spin')}
                  />
                  <span className="truncate">{line.text}</span>
                </span>
              ) : null}
            </>
          ) : (
            <>
              <span aria-hidden="true">{team.emoji}</span>
              <span aria-hidden="true" className="min-w-0 flex-1 text-left leading-tight">
                <span className="block truncate font-semibold text-ink">{team.name}</span>
                {line ? (
                  <span
                    data-testid={`answer-line-${team.teamNo}`}
                    className={cx('flex items-center gap-1 text-xs font-semibold', TONE[line.tone])}
                  >
                    <Icon
                      name={line.icon}
                      className={cx('size-4 shrink-0', status.kind === 'sending' && 'animate-spin')}
                    />
                    <span className="truncate">{line.text}</span>
                  </span>
                ) : null}
              </span>
              {checked ? (
                <Icon name="check" aria-hidden="true" className="size-5 shrink-0 text-holly-800" />
              ) : null}
              <span aria-hidden="true" className="flex flex-col items-center leading-none">
                <span className="font-display text-3xl font-bold">{look.text}</span>
                {look.label ? <span className="text-xs font-semibold">{look.label}</span> : null}
              </span>
            </>
          );
          const boxClass = cx(
            compact
              ? 'flex min-h-16 w-full flex-col items-center justify-center gap-0.5 rounded-clay-sm border-2 px-0.5 py-1'
              : 'flex min-h-14 w-full items-center gap-2 rounded-clay-sm border-2 px-3 py-1',
            look.box,
          );

          return (
            <li
              key={team.teamNo}
              aria-label={canTap ? undefined : label}
              data-testid={`reading-${team.teamNo}`}
              data-verified={checked}
              data-answer={status.kind}
              data-letter={shown?.option ?? ''}
            >
              {canTap && shown ? (
                <button
                  type="button"
                  onClick={() => answering?.onSend(shown)}
                  aria-label={t(
                    status.kind === 'failed' || status.kind === 'refused'
                      ? hideLetters
                        ? 'scanner.tile.retryLabelHidden'
                        : 'scanner.tile.retryLabel'
                      : hideLetters
                        ? 'scanner.tile.sendLabelHidden'
                        : 'scanner.tile.sendLabel',
                    { no: team.teamNo, name: team.name, letter: shown.option },
                  )}
                  className={cx(boxClass, 'clay-pressable cursor-pointer touch-manipulation')}
                >
                  {content}
                </button>
              ) : (
                <div className={boxClass}>{content}</div>
              )}
            </li>
          );
        })}
    </ul>
  );
}
