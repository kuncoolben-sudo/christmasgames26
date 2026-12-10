import { Icon } from '../../components/Icon';
import { t } from '../../i18n';

/** Covers the projector while the teacher has paused the game. */
export function PauseOverlay() {
  return (
    <div
      role="status"
      data-testid="pause-overlay"
      className="absolute inset-0 z-40 grid place-items-center bg-night-950/85 p-8 text-center"
    >
      <div className="flex flex-col items-center gap-[1.5vw]">
        <span className="grid size-[9vw] min-h-24 min-w-24 place-items-center rounded-full border-3 border-gold-400 bg-night-800 text-gold-400">
          <Icon name="pause" className="size-1/2" />
        </span>
        <p className="font-display text-hud-xl font-bold text-white">{t('display.paused.title')}</p>
        <p className="text-hud-md text-ice-400">{t('display.paused.body')}</p>
      </div>
    </div>
  );
}
