import type { BossView } from '@reindeer/shared';
import { t } from '../../i18n';
import { useGameText } from '../../lib/game';

export interface BossMeterProps {
  boss: BossView;
  /**
   * The strength to show. It is the published one, except while a round plays out on the screen: then it steps down as
   * each bauble lands, and arrives at the published number when the last one has.
   */
  shownHp?: number;
}

/** The boss's shared HP bar (the Grinch, or Gloomy in game 2). The number is always printed next to the bar (never colour/length alone). */
export function BossMeter({ boss, shownHp = boss.hp }: BossMeterProps) {
  const text = useGameText();
  const percent = boss.maxHp > 0 ? Math.round((shownHp / boss.maxHp) * 100) : 0;
  return (
    <div className="flex items-center gap-[1vw]">
      <span className="font-display text-hud-md font-semibold whitespace-nowrap text-white">
        {text('display.boss.title')}
      </span>
      <div
        role="meter"
        aria-label={text('display.boss.title')}
        aria-valuemin={0}
        aria-valuemax={boss.maxHp}
        aria-valuenow={shownHp}
        aria-valuetext={t('display.boss.hp', { hp: shownHp, max: boss.maxHp })}
        className="h-[2.4vw] min-h-8 flex-1 overflow-hidden rounded-full border-3 border-night-700 bg-night-800"
      >
        <div
          className="h-full rounded-full border-r-3 border-cherry-800 bg-cherry-600 transition-[width] duration-500 ease-out"
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className="font-display text-hud-md font-bold whitespace-nowrap text-white tabular-nums">
        {t('display.boss.hp', { hp: shownHp, max: boss.maxHp })}
      </span>
    </div>
  );
}
