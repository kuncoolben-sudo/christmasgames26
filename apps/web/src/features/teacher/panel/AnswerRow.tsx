import type { OptionKey, TeacherAnswerView, TeacherTeamView } from '@reindeer/shared';
import { Button } from '../../../components/Button';
import { Icon, type IconName } from '../../../components/Icon';
import { cx } from '../../../lib/cx';
import { readableTextColor } from '../../../lib/color';
import { t } from '../../../i18n';

/**
 * Columns of the answers list: team | answer | status | action. The action column has a fixed width so that the
 * columns line up from one team to the next (every row is its own grid). When the list is narrow there are only two
 * columns, team and action, and the answer and its status drop to a line of their own beneath them.
 *
 * "Narrow" is the width of the LIST (a container query), not of the window: on a laptop the panel sits in the left
 * column of the dashboard and is much narrower than the window.
 */
export const ANSWER_COLUMNS =
  'grid-cols-[minmax(0,1fr)_auto] @min-[40rem]:grid-cols-[minmax(8.5rem,1.1fr)_minmax(0,1.2fr)_minmax(0,1.3fr)_11rem]';

interface RowStatus {
  tone: 'ok' | 'bad' | 'wait' | 'idle';
  icon: IconName;
  text: string;
}

const STATUS_TONE: Record<RowStatus['tone'], string> = {
  ok: 'text-holly-800',
  bad: 'text-cherry-800',
  wait: 'text-gold-700',
  idle: 'text-ink-soft',
};

/** Right, wrong, waiting for a second try or missing: always an icon and a word, never a colour alone. */
function statusOf(answer: TeacherAnswerView): RowStatus {
  if (answer.option !== null) {
    return answer.correct
      ? { tone: 'ok', icon: 'check', text: t('panel.answers.correct') }
      : { tone: 'bad', icon: 'x', text: t('panel.answers.wrong') };
  }
  return answer.reopened
    ? { tone: 'wait', icon: 'refresh', text: t('panel.answers.mayAnswer') }
    : { tone: 'idle', icon: 'minus', text: t('panel.answers.noAnswer') };
}

export interface AnswerRowProps {
  team: TeacherTeamView;
  answer: TeacherAnswerView;
  /** What the chosen letter stands for, so the teacher reads "B · Christmas tree" and not just "B". */
  optionLabel: string;
  /** The teacher may take this team's answer back. */
  canReopen: boolean;
  /** The teacher may type an answer in for this team. */
  canEnter: boolean;
  onReopen: () => void;
  onEnter: () => void;
}

/** One team: who, what it answered (and whether that was right), how the answer arrived, and what can be done. */
export function AnswerRow({
  team,
  answer,
  optionLabel,
  canReopen,
  canEnter,
  onReopen,
  onEnter,
}: AnswerRowProps) {
  const status = statusOf(answer);
  const option: OptionKey | null = answer.option;

  return (
    <li
      data-testid={`answer-row-${team.teamNo}`}
      data-status={option === null ? 'none' : answer.correct ? 'correct' : 'wrong'}
      className={cx(
        'grid items-center gap-x-3 gap-y-1 rounded-clay-sm bg-snow px-3 py-2',
        ANSWER_COLUMNS,
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-full border-2 border-ink text-lg"
          style={{ backgroundColor: team.color, color: readableTextColor(team.color) }}
        >
          {team.emoji}
        </span>
        <span className="min-w-0 truncate font-display text-lg font-semibold">{team.name}</span>
      </div>

      {/* Without its icon in a narrow list, so that the team's name still fits next to the button. */}
      <div className="col-start-2 row-start-1 justify-self-end @min-[40rem]:col-start-4 @max-[24rem]:[&_svg]:hidden">
        {option !== null ? (
          <Button
            variant="secondary"
            icon="refresh"
            disabled={!canReopen}
            aria-label={t('panel.answers.reopenLabel', { no: team.teamNo, name: team.name })}
            onClick={onReopen}
          >
            {t('panel.answers.reopen')}
          </Button>
        ) : (
          <Button
            variant="secondary"
            icon="pencil"
            disabled={!canEnter}
            aria-label={t('panel.answers.enterLabel', { no: team.teamNo, name: team.name })}
            onClick={onEnter}
          >
            {t('panel.answers.enter')}
          </Button>
        )}
      </div>

      {/* Beneath the team on a narrow screen; two grid cells of their own on a wide one. */}
      <div className="col-span-2 flex flex-wrap items-start gap-x-5 gap-y-1 @min-[40rem]:contents">
        <div className="min-w-0 text-lg @min-[40rem]:col-start-2 @min-[40rem]:row-start-1">
          <span className="sr-only">{t('panel.answers.answer')}: </span>
          {option !== null ? (
            <span data-testid={`answer-letter-${team.teamNo}`}>
              <span className="font-display text-2xl font-bold">{option}</span>
              <span className="ml-2 text-base break-words text-ink-soft">{optionLabel}</span>
            </span>
          ) : (
            <span aria-hidden="true">–</span>
          )}
        </div>
        <div className="min-w-0 @min-[40rem]:col-start-3 @min-[40rem]:row-start-1">
          <span className="sr-only">{t('panel.answers.status')}: </span>
          <span
            data-testid={`answer-status-${team.teamNo}`}
            className={cx(
              'inline-flex items-center gap-1.5 text-lg font-semibold',
              STATUS_TONE[status.tone],
            )}
          >
            <Icon name={status.icon} className="size-5 shrink-0" />
            {status.text}
          </span>
          {answer.source ? (
            <span className="block text-base text-ink-soft">
              {t(`answer.source.${answer.source}`)}
            </span>
          ) : null}
        </div>
      </div>
    </li>
  );
}
