import { isQuestionPhase, type FlowView } from '@reindeer/shared';
import { t } from '../../i18n';

export interface Banner {
  /** Changes whenever the banner should animate in again. */
  key: string;
  headline: string;
  detail: string;
}

/** What the projector announces for the current game state (pure: strings come from the i18n catalogue). */
export function bannerFor(flow: Pick<FlowView, 'phase' | 'question'>): Banner {
  const { phase, question } = flow;
  if (isQuestionPhase(phase) && question) {
    return {
      key: `${phase}:${question.index}:${question.status}`,
      headline: t(`phase.${phase}.headline`),
      detail: `${t('panel.question', { n: question.index + 1, total: question.total })} · ${t(
        `question.status.${question.status}`,
      )}`,
    };
  }
  return {
    key: phase,
    headline: t(`phase.${phase}.headline`),
    detail: t(`phase.${phase}.subtitle`),
  };
}
