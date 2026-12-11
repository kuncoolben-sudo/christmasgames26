import type { BattlePlan } from './battle';
import { t } from '../../../i18n';
import { popSlot } from './pop-slot';

export interface DamagePopsProps {
  plan: BattlePlan | null;
  /** How many blows of the plan have landed. */
  landed: number;
  /** Which round it is (so a new round's numbers are new elements). */
  round: number;
  /** Where the numbers rise from, as a percentage of the scene's width and height. */
  anchor: { x: number; y: number };
}

/** The floating "Hit! −10" for every blow that has landed. Plain HTML over the canvas, animated by CSS. */
export function DamagePops({ plan, landed, round, anchor }: DamagePopsProps) {
  if (!plan) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {plan.hits.slice(0, landed).map((hit, index) => {
        const { dx, dy } = popSlot(index);
        return (
          <span
            key={`${round}:${hit.teamId}`}
            data-testid="damage-pop"
            className="damage-pop absolute font-display text-hud-md font-bold whitespace-nowrap text-gold-400"
            style={{ left: `${anchor.x + dx}%`, top: `${anchor.y + dy}%` }}
          >
            {t('display.boss.hit', { damage: hit.hpBefore - hit.hpAfter })}
          </span>
        );
      })}
    </div>
  );
}
