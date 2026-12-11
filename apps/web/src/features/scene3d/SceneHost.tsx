import { Suspense, useEffect, useState } from 'react';
import type { DisplayView } from '@reindeer/shared';
import { t } from '../../i18n';
import type { StoryDirector } from '../cinematics/director';
import type { BattleDirector } from './boss/BattleDirector';
import { SCENE_COMPONENTS, sceneForPhase, type SceneId } from './scene-manager';
import { SceneErrorBoundary } from './SceneErrorBoundary';
import { SceneFallback } from './SceneFallback';
import { isWebGLAvailable } from './webgl';

export interface SceneHostProps {
  view: DisplayView;
  battle: BattleDirector;
  /** The film being told over the opening and the ending (`null` when there is none yet). */
  story?: StoryDirector | null;
  /**
   * Told whether the 3D scene has had to give way to the static picture (no WebGL, a crash). The race and the podium
   * carry the team names and scores as part of their picture, so without it the screen must show them itself.
   */
  onFailedChange?: (failed: boolean) => void;
  /**
   * Told how the scene is getting on: `loading` until its first picture is drawn, `ready` after, `failed` when the static
   * picture has taken its place. The opening and the ending wait for it before they begin to speak. A scene that goes away
   * reports `loading` again, so the next one starts from a clean slate.
   */
  onStatusChange?: (status: SceneStatus) => void;
}

export type SceneStatus = 'loading' | 'ready' | 'failed';

interface SceneSlotProps extends SceneHostProps {
  sceneId: SceneId;
  webgl: boolean;
}

/**
 * One scene, from its first download to its last frame. The host mounts it with `key={sceneId}`, so a new scene starts
 * from a clean "loading" state and an old scene's failure does not follow the game into the next one.
 */
function SceneSlot({
  view,
  battle,
  story = null,
  sceneId,
  webgl,
  onFailedChange,
  onStatusChange,
}: SceneSlotProps) {
  const [status, setStatus] = useState<SceneStatus>(webgl ? 'loading' : 'failed');
  const [contextLost, setContextLost] = useState(false);
  const Scene = SCENE_COMPONENTS[sceneId];
  const failed = status === 'failed';

  // The screen around the scene is told, and told again when this scene goes away: a failure is this scene's, not the
  // next one's.
  useEffect(() => {
    onFailedChange?.(failed);
    return () => onFailedChange?.(false);
  }, [failed, onFailedChange]);

  useEffect(() => {
    onStatusChange?.(status);
  }, [status, onStatusChange]);
  useEffect(() => () => onStatusChange?.('loading'), [onStatusChange]);

  return (
    <div
      data-scene={failed ? 'fallback' : status === 'ready' ? 'webgl' : 'loading'}
      data-scene-id={sceneId}
      className="size-full"
    >
      {failed ? (
        <SceneFallback />
      ) : (
        <SceneErrorBoundary fallback={<SceneFallback />} onError={() => setStatus('failed')}>
          <Suspense fallback={<SceneFallback quiet />}>
            <Scene
              view={view}
              battle={battle}
              story={story}
              paused={view.flow.paused}
              onReady={() => setStatus((current) => (current === 'failed' ? current : 'ready'))}
              onContextLost={setContextLost}
            />
          </Suspense>
        </SceneErrorBoundary>
      )}
      {contextLost && !failed ? (
        <p
          role="status"
          className="absolute inset-x-0 top-1/2 -translate-y-1/2 bg-night-950/80 py-3 text-center text-hud-md font-semibold text-white"
        >
          {t('display.scene.restoring')}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Mounts the scene chosen by the Scene Manager and guarantees the screen never goes blank: no WebGL, a crashing scene
 * or a slow download all end in the static fallback. `data-scene` reports the outcome and `data-scene-id` which scene
 * it is (both used by the end-to-end run).
 */
export function SceneHost({ view, battle, story, onFailedChange, onStatusChange }: SceneHostProps) {
  const [webgl] = useState(isWebGLAvailable);
  const sceneId = sceneForPhase(view.flow.phase);
  return (
    <div className="relative size-full overflow-hidden rounded-clay border-3 border-night-700 bg-night-900">
      <SceneSlot
        key={sceneId}
        sceneId={sceneId}
        view={view}
        battle={battle}
        story={story}
        webgl={webgl}
        onFailedChange={onFailedChange}
        onStatusChange={onStatusChange}
      />
    </div>
  );
}
