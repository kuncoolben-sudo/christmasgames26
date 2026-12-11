import type { DisplayQuestionView } from '@reindeer/shared';
import type { IconName } from '../../components/Icon';
import { t } from '../../i18n';

export type ChipStatusKind = 'answered' | 'correct' | 'wrong' | 'none';

/** Colours of the tick / cross / dash on the corner of a chip. Each pair is checked in `test/theme-contrast.test.ts`. */
export const CHIP_STICKER: Record<ChipStatusKind, string> = {
  answered: 'border-holly-800 bg-holly-600 text-white',
  correct: 'border-holly-800 bg-holly-600 text-white',
  wrong: 'border-cherry-800 bg-cherry-700 text-white',
  none: 'border-edge bg-mist text-ink',
};

/** Colour of the sentence under the team's name (the chip itself is white). */
export const CHIP_STATUS_TEXT: Record<ChipStatusKind, string> = {
  answered: 'text-holly-800',
  correct: 'text-holly-800',
  wrong: 'text-cherry-800',
  none: 'text-ink-soft',
};

/** What a team's chip says about the question on the screen, in a sentence and a shape. */
export interface ChipStatus {
  kind: ChipStatusKind;
  text: string;
  icon: IconName;
}

/**
 * Before the reveal a team is only "answered" or not — never right or wrong, because the projector faces the pupils.
 * After the reveal every team has a result. With no question on the screen there is nothing to say.
 */
export function chipStatus(
  teamId: string,
  question: DisplayQuestionView | null,
): ChipStatus | null {
  if (!question) return null;
  if (question.reveal) {
    const result = question.reveal.results.find((r) => r.teamId === teamId);
    if (!result) return null;
    switch (result.outcome) {
      case 'correct':
        return {
          kind: 'correct',
          text: t('display.team.result.correct', { points: result.points }),
          icon: 'check',
        };
      case 'wrong':
        return { kind: 'wrong', text: t('display.team.result.wrong'), icon: 'x' };
      case 'none':
        return { kind: 'none', text: t('display.team.result.none'), icon: 'minus' };
    }
  }
  return question.answeredTeamIds.includes(teamId)
    ? { kind: 'answered', text: t('display.team.answered'), icon: 'check' }
    : null;
}
