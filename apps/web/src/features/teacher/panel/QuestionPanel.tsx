import { useState } from 'react';
import {
  TEAM_COUNT,
  type OptionKey,
  type QuestionCursorView,
  type TeacherQuestionView,
  type TeacherTeamView,
} from '@reindeer/shared';
import { Card } from '../../../components/Card';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { cx } from '../../../lib/cx';
import { describeError } from '../../../lib/error-message';
import type { CommandResult } from '../../../lib/realtime';
import { t } from '../../../i18n';
import { questionText } from '../question-text';
import { ANSWER_COLUMNS, AnswerRow } from './AnswerRow';
import { EnterAnswerDialog } from './EnterAnswerDialog';
import { QuestionSummary } from './QuestionSummary';

export interface QuestionPanelProps {
  question: TeacherQuestionView;
  /** Where the question stands (presenting, open, closed, revealed). */
  cursor: QuestionCursorView | null;
  teams: readonly TeacherTeamView[];
  /** The dashboard is connected, the game is running and not paused: the server would take a command now. */
  canAct: boolean;
  onReopen: (teamId: string) => Promise<CommandResult>;
  onEnterAnswer: (teamId: string, option: OptionKey) => Promise<CommandResult>;
}

type Feedback = { key: string; tone: 'ok' | 'error'; text: string };

/**
 * The teacher's view of the question that is on the projector: the question and its key, what every team answered
 * (and whether it was right), who is still missing, and the two things a teacher may do about an answer — take it
 * back so the team can answer again, or type it in when a card could not be scanned.
 *
 * Both actions are commands: the server decides, this panel only asks and shows what came back.
 */
export function QuestionPanel({
  question,
  cursor,
  teams,
  canAct,
  onReopen,
  onEnterAnswer,
}: QuestionPanelProps) {
  const [reopening, setReopening] = useState<string | null>(null);
  const [entering, setEntering] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const text = questionText(question.content);
  const questionKey = cursor ? `${cursor.activity}:${cursor.index}` : '';
  const status = cursor?.status ?? null;
  const answered = question.answers.filter((a) => a.option !== null).length;
  const teamOf = (teamId: string): TeacherTeamView | undefined =>
    teams.find((team) => team.id === teamId);
  const labelOf = (key: OptionKey | null): string =>
    key === null ? '' : (text.options.find((o) => o.key === key)?.label ?? '');

  const reopeningTeam = reopening ? teamOf(reopening) : undefined;
  const reopeningAnswer = question.answers.find((a) => a.teamId === reopening);
  const enteringTeam = entering ? teamOf(entering) : undefined;

  const run = async (
    action: () => Promise<CommandResult>,
    success: string,
    onDone: () => void,
  ): Promise<void> => {
    setBusy(true);
    const result = await action();
    setBusy(false);
    onDone();
    setFeedback(
      result.ok
        ? { key: questionKey, tone: 'ok', text: success }
        : {
            key: questionKey,
            tone: 'error',
            text: t('panel.answers.failed', { message: describeError(result.error.code) }),
          },
    );
  };

  const visibleFeedback = feedback?.key === questionKey ? feedback : null;

  return (
    <Card heading={t('panel.answers.heading')} headingId="answers-heading">
      <div className="flex flex-col gap-4" data-testid="question-panel">
        <QuestionSummary text={text} correct={question.correct} />

        <p className="text-lg font-semibold" data-testid="answers-progress">
          {t('panel.answers.progress', { count: answered, total: TEAM_COUNT })}
        </p>

        <div className="@container">
          <div
            aria-hidden="true"
            className={cx(
              'hidden gap-x-3 px-3 pb-1 text-base font-semibold text-ink-soft @min-[40rem]:grid',
              ANSWER_COLUMNS,
            )}
          >
            <span>{t('panel.answers.team')}</span>
            <span>{t('panel.answers.answer')}</span>
            <span>{t('panel.answers.status')}</span>
            <span />
          </div>
          <ul aria-label={t('panel.answers.heading')} className="flex flex-col gap-1.5">
            {question.answers.map((answer) => {
              const team = teamOf(answer.teamId);
              if (!team) return null;
              return (
                <AnswerRow
                  key={answer.teamId}
                  team={team}
                  answer={answer}
                  optionLabel={labelOf(answer.option)}
                  canReopen={canAct && !busy && status !== 'presenting'}
                  canEnter={canAct && !busy && (status === 'open' || answer.reopened)}
                  onReopen={() => setReopening(answer.teamId)}
                  onEnter={() => setEntering(answer.teamId)}
                />
              );
            })}
          </ul>
        </div>

        <p className="text-base text-ink-soft">
          {t(status === 'open' ? 'panel.answers.hint.open' : 'panel.answers.hint.closed')}
        </p>
        {visibleFeedback ? (
          <p
            role={visibleFeedback.tone === 'error' ? 'alert' : 'status'}
            data-testid="answers-feedback"
            className={cx(
              'text-lg font-semibold',
              visibleFeedback.tone === 'error' ? 'text-cherry-800' : 'text-holly-800',
            )}
          >
            {visibleFeedback.text}
          </p>
        ) : null}
      </div>

      <ConfirmDialog
        open={reopeningTeam !== undefined}
        title={t('panel.answers.reopen.title', { no: reopeningTeam?.teamNo ?? '' })}
        body={t('panel.answers.reopen.body', { letter: reopeningAnswer?.option ?? '' })}
        confirmLabel={t('panel.answers.reopen.confirm')}
        tone="primary"
        busy={busy}
        onCancel={() => setReopening(null)}
        onConfirm={() => {
          const team = reopeningTeam;
          if (!team) return;
          void run(
            () => onReopen(team.id),
            t('panel.answers.reopened', { no: team.teamNo }),
            () => setReopening(null),
          );
        }}
      />
      <EnterAnswerDialog
        team={enteringTeam ?? null}
        options={text.options}
        busy={busy}
        onCancel={() => setEntering(null)}
        onPick={(option) => {
          const team = enteringTeam;
          if (!team) return;
          void run(
            () => onEnterAnswer(team.id, option),
            t('panel.answers.entered', { letter: option, no: team.teamNo }),
            () => setEntering(null),
          );
        }}
      />
    </Card>
  );
}
