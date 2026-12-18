import { isQuestionPhase, type FlowView } from '@reindeer/shared';
import { t } from '../../i18n';
import type { Translate } from '../../i18n/game-text';

export interface Banner {
  /** Changes whenever the banner should animate in again. */
  key: string;
  headline: string;
  detail: string;
}

/**
 * What the projector announces for the current game state, in the words of the game being played (`text`, from
 * `textFor(view.game)`). Pure: the strings come from the i18n catalogue.
 */
export function bannerFor(flow: Pick<FlowView, 'phase' | 'question'>, text: Translate): Banner {
  const { phase, question } = flow;
  if (isQuestionPhase(phase) && question) {
    return {
      key: `${phase}:${question.index}:${question.status}`,
      headline: text(`phase.${phase}.headline`),
      detail: `${t('panel.question', { n: question.index + 1, total: question.total })} · ${t(
        `question.status.${question.status}`,
      )}`,
    };
  }
  return {
    key: phase,
    headline: text(`phase.${phase}.headline`),
    detail: text(`phase.${phase}.subtitle`),
  };
}
