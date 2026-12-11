import { useState } from 'react';
import type { DisplayView, Phase } from '@reindeer/shared';
import { BrandMark } from '../../components/BrandMark';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ConnectionBadge } from '../../components/ConnectionBadge';
import { Icon } from '../../components/Icon';
import { Notice } from '../../components/Notice';
import type { RealtimeSnapshot } from '../../lib/realtime';
import { SceneHost } from '../scene3d/SceneHost';
import { t } from '../../i18n';
import { bannerFor } from './banner';
import { BossMeter } from './BossMeter';
import { PauseOverlay } from './PauseOverlay';
import { PhaseBanner } from './PhaseBanner';
import { QuestionStage } from './question/QuestionStage';
import { SoundControl } from './SoundControl';
import { TeamStrip } from './TeamStrip';

const BOSS_PHASES: readonly Phase[] = ['boss_intro', 'boss_question', 'boss_result'];

export interface DisplayScreenProps {
  state: RealtimeSnapshot<DisplayView>;
  onUnpair: () => void;
}

/**
 * The classroom projector. Layout is sized in viewport units (`vw`, `text-hud-*`) so it looks the same at 720p, 1080p
 * and 4K, and every status is text + icon, not colour alone. The last view stays on screen while reconnecting.
 *
 * While a question is on the screen it takes the place of the 3D scene (Phase 3); between questions the scene is back.
 */
export function DisplayScreen({ state, onUnpair }: DisplayScreenProps) {
  const [confirmingUnpair, setConfirmingUnpair] = useState(false);
  const view = state.view;
  const live = state.status === 'connected';

  return (
    <div className="surface-night relative flex h-dvh flex-col gap-[1vw] overflow-hidden bg-night-900 p-[1.4vw] text-white">
      <header className="grid grid-cols-[minmax(0,1fr)_minmax(0,2.2fr)_minmax(0,1fr)] items-start gap-[1vw]">
        <BrandMark surface="night" />
        {view ? (
          <PhaseBanner banner={bannerFor(view.flow)} compact={view.activeQuestion !== null} />
        ) : (
          <div />
        )}
        <div className="flex flex-col items-end gap-2">
          <ConnectionBadge state={state} />
          <SoundControl />
          <button
            type="button"
            onClick={() => setConfirmingUnpair(true)}
            className="min-h-11 cursor-pointer rounded-clay-sm px-3 text-hud-xs text-ice-400 underline underline-offset-4"
          >
            {t('pair.unpair')}
          </button>
        </div>
      </header>

      {view && !live ? (
        <Notice tone="warn" className="mx-auto w-full max-w-3xl">
          {t('display.reconnecting')}
        </Notice>
      ) : null}

      <main className="relative min-h-0 flex-1">
        {view?.activeQuestion ? (
          <QuestionStage question={view.activeQuestion} />
        ) : view ? (
          <SceneHost phase={view.flow.phase} paused={view.flow.paused} />
        ) : (
          <div
            role="status"
            className="grid size-full place-items-center rounded-clay border-3 border-night-700 bg-night-800"
          >
            <p className="flex items-center gap-4 font-display text-hud-lg text-white">
              <Icon name="loader" className="size-[1.2em] animate-spin" />
              {t('display.connecting')}
            </p>
          </div>
        )}
      </main>

      {view ? (
        <footer className="flex flex-col gap-[0.8vw]">
          {BOSS_PHASES.includes(view.flow.phase) ? <BossMeter boss={view.boss} /> : null}
          <TeamStrip teams={view.teams} question={view.activeQuestion} />
        </footer>
      ) : null}

      {view?.flow.paused ? <PauseOverlay /> : null}

      <ConfirmDialog
        open={confirmingUnpair}
        title={t('display.unpair.title')}
        body={t('display.unpair.body')}
        confirmLabel={t('display.unpair.confirm')}
        onCancel={() => setConfirmingUnpair(false)}
        onConfirm={() => {
          setConfirmingUnpair(false);
          onUnpair();
        }}
      />
    </div>
  );
}
