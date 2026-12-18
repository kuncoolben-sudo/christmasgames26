import { useState } from 'react';
import { DEFAULT_GAME_ID, type DisplayView, type Phase } from '@reindeer/shared';
import { BrandMark } from '../../components/BrandMark';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ConnectionBadge } from '../../components/ConnectionBadge';
import { GameProvider } from '../../components/GameProvider';
import { Icon } from '../../components/Icon';
import { Notice } from '../../components/Notice';
import { cx } from '../../lib/cx';
import type { RealtimeSnapshot } from '../../lib/realtime';
import { storyVideoFor } from '../cinematics/scripts';
import { StoryVideoFilm, type StoryVideoStatus } from '../cinematics/StoryVideoFilm';
import { StoryCaptions } from '../cinematics/StoryCaptions';
import { useStory } from '../cinematics/use-story';
import { useBattle } from '../scene3d/boss/use-battle';
import { sceneForPhase } from '../scene3d/scene-manager';
import { SceneHost, type SceneStatus } from '../scene3d/SceneHost';
import { t } from '../../i18n';
import { textFor } from '../../i18n/game-text';
import { bannerFor } from './banner';
import { BossMeter } from './BossMeter';
import { PauseOverlay } from './PauseOverlay';
import { PhaseBanner } from './PhaseBanner';
import { QuestionStage } from './question/QuestionStage';
import { SoundControl } from './SoundControl';
import { useSoundtrack } from './soundtrack/use-soundtrack';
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
  // Everything on the projector speaks in the words of the game being played (game 1 until the first view arrives).
  const game = view?.game ?? DEFAULT_GAME_ID;
  const { director, shownHp } = useBattle(view);
  // The music of the phase and a sound for what happens on the screen (the sound itself waits for "Enable sound").
  useSoundtrack(view, director);
  // Set when the 3D scene had to give way to the static picture; then the screen shows the teams itself.
  const [sceneFailed, setSceneFailed] = useState(false);
  // The opening and the ending are films: they begin once the picture is up (or the static one has taken its place), and
  // their sounds and words go on whatever happens to the 3D.
  const [sceneStatus, setSceneStatus] = useState<SceneStatus>('loading');
  const sceneId = view ? sceneForPhase(view.flow.phase) : null;
  // Game 1's opening and ending are videos, unless one cannot be loaded (then the 3D film tells it, as before); game 2's
  // are 3D films.
  const [videoStatus, setVideoStatus] = useState<StoryVideoStatus>('loading');
  const [failedVideos, setFailedVideos] = useState<ReadonlySet<string>>(() => new Set());
  const filmId = sceneId === 'intro' || sceneId === 'ending' ? sceneId : null;
  const storyVideo = filmId && !failedVideos.has(filmId) ? storyVideoFor(game, filmId) : null;
  // The video keeps the latest of this in a ref, so it need not be the same function from one render to the next.
  const handleVideoStatus = (status: StoryVideoStatus) => {
    setVideoStatus(status);
    if (status === 'failed' && filmId) {
      setFailedVideos((failed) => new Set(failed).add(filmId));
    }
  };
  const story = useStory(view, {
    ready: (storyVideo ? videoStatus : sceneStatus) !== 'loading',
    video: storyVideo !== null,
  });
  const filmPlaying = story !== null && (sceneId === 'intro' || sceneId === 'ending');
  const question = view?.activeQuestion ?? null;
  // A boss question is shown beside the arena; any other question takes the place of the 3D scene.
  const splitWithArena = question !== null && sceneId === 'boss';
  const questionOnly = question !== null && !splitWithArena;
  // On the race screen the team name plates are part of the picture (level with each lane), and on the podium the ranking
  // list is, so the strip is not repeated; in the opening and the ending the picture is a film and has the whole stage. Unless
  // the picture could not be drawn: the names and scores must stay on the projector whatever happens to the 3D.
  const platesOnScene =
    view !== null &&
    question === null &&
    !sceneFailed &&
    (sceneId === 'race' || sceneId === 'podium' || filmPlaying);

  return (
    <GameProvider game={game}>
      <div className="surface-night relative flex h-dvh flex-col gap-[1vw] overflow-hidden bg-night-900 p-[1.4vw] text-white">
        <header className="grid grid-cols-[minmax(0,1fr)_minmax(0,2.2fr)_minmax(0,1fr)] items-start gap-[1vw]">
          <BrandMark surface="night" />
          {view ? (
            <PhaseBanner
              banner={bannerFor(view.flow, textFor(game))}
              compact={view.activeQuestion !== null}
            />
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

        <main
          className={cx(
            'relative min-h-0 flex-1',
            splitWithArena && 'grid grid-cols-[minmax(0,54fr)_minmax(0,46fr)] gap-[1vw]',
          )}
        >
          {/* The scene keeps its place in this list, so the arena is not rebuilt when the question appears beside it. */}
          {question ? <QuestionStage question={question} /> : null}
          {view && !questionOnly && storyVideo ? (
            <StoryVideoFilm
              key={storyVideo.id}
              video={storyVideo}
              director={story}
              onStatusChange={handleVideoStatus}
            />
          ) : null}
          {view && !questionOnly && !storyVideo ? (
            <SceneHost
              view={view}
              battle={director}
              story={story}
              onFailedChange={setSceneFailed}
              onStatusChange={setSceneStatus}
            />
          ) : null}
          {filmPlaying ? <StoryCaptions director={story} /> : null}
          {view ? null : (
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
            {BOSS_PHASES.includes(view.flow.phase) ? (
              <BossMeter boss={view.boss} shownHp={shownHp ?? view.boss.hp} />
            ) : null}
            {platesOnScene ? null : <TeamStrip teams={view.teams} question={view.activeQuestion} />}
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
    </GameProvider>
  );
}
