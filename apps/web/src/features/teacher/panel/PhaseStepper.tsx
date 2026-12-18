import type { FlowView } from '@reindeer/shared';
import { Card } from '../../../components/Card';
import { Icon } from '../../../components/Icon';
import { cx } from '../../../lib/cx';
import { useGameText } from '../../../lib/game';
import { t } from '../../../i18n';
import { PHASE_GROUPS, stepState, type StepState } from '../phase-groups';

const STEP_STYLE: Record<StepState, string> = {
  done: 'bg-holly-100 text-holly-800 border-holly-700',
  current: 'bg-gold-400 text-ink border-ink font-bold',
  upcoming: 'bg-frost text-ink-soft border-mist',
};

export function PhaseStepper({ flow }: { flow: FlowView }) {
  const text = useGameText();
  return (
    <Card heading={t('panel.stepper.heading')} headingId="stepper-heading">
      <ol className="flex flex-col gap-4">
        {PHASE_GROUPS.map((group) => (
          <li key={group.id}>
            <h3 className="mb-2 text-base font-semibold text-ink-soft">
              {text(`group.${group.id}`)}
            </h3>
            <ol className="flex flex-wrap gap-2">
              {group.phases.map((phase) => {
                const state = stepState(phase, flow.phase);
                const progress =
                  state === 'current' && flow.question
                    ? ` ${flow.question.index + 1}/${flow.question.total}`
                    : '';
                return (
                  <li
                    key={phase}
                    aria-current={state === 'current' ? 'step' : undefined}
                    data-step-state={state}
                    className={cx(
                      'inline-flex min-h-10 items-center gap-1.5 rounded-full border-2 px-3 text-base',
                      STEP_STYLE[state],
                    )}
                  >
                    {state === 'done' ? <Icon name="check" className="size-4" /> : null}
                    {state === 'current' ? <Icon name="play" className="size-4" /> : null}
                    <span>
                      {t(`phase.${phase}.title`)}
                      {progress}
                    </span>
                  </li>
                );
              })}
            </ol>
          </li>
        ))}
      </ol>
    </Card>
  );
}
