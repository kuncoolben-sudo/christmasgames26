import type { ReactNode } from 'react';
import { TEAM_COUNT, type DisplayQuestionView } from '@reindeer/shared';
import { t } from '../../../i18n';

export interface StageFooterProps {
  question: DisplayQuestionView;
  /** Controls that belong to the stage, shown at the right (the "hear the words" button). */
  children?: ReactNode;
}

/**
 * The line under the tiles. While answers come in: how many teams have answered (never WHICH answer — the key stays
 * on the server until the reveal). After the reveal: the right letter and how many teams got it.
 */
export function StageFooter({ question, children }: StageFooterProps) {
  const { reveal } = question;
  const gotIt = reveal ? reveal.results.filter((result) => result.outcome === 'correct').length : 0;
  return (
    <div className="flex min-h-[3.4vw] flex-none items-center justify-between gap-[1.4vw]">
      {reveal ? (
        <p
          role="status"
          data-testid="question-answer"
          className="font-display text-hud-md font-semibold text-gold-400"
        >
          {t('display.question.isCorrect', { letter: reveal.correct })}
          {' · '}
          {t('display.question.correctSummary', { count: gotIt, total: reveal.results.length })}
        </p>
      ) : (
        <p data-testid="question-progress" className="text-hud-md text-white">
          {t('display.question.progress', {
            count: question.answeredTeamIds.length,
            total: TEAM_COUNT,
          })}
        </p>
      )}
      {children}
    </div>
  );
}
