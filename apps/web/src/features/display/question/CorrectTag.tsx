import { Icon } from '../../../components/Icon';
import { t } from '../../../i18n';

/** The label on the right answer once it is revealed. Text and a tick, so it works without colour. */
export function CorrectTag() {
  return (
    <span
      data-testid="correct-tag"
      className="inline-flex w-fit items-center gap-[0.4vw] rounded-full bg-holly-700 px-[1vw] py-[0.25vw] font-display text-hud-sm font-semibold text-white"
    >
      <Icon name="check" className="size-[1.2em]" />
      {t('display.question.correct')}
    </span>
  );
}
