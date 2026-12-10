import { Suspense, useState } from 'react';
import type { Phase } from '@reindeer/shared';
import { t } from '../../i18n';
import { SCENE_COMPONENTS, sceneForPhase } from './scene-manager';
import { SceneErrorBoundary } from './SceneErrorBoundary';
import { SceneFallback } from './SceneFallback';
import { isWebGLAvailable } from './webgl';

export interface SceneHostProps {
  phase: Phase;
  paused: boolean;
}

type SceneStatus = 'loading' | 'ready' | 'failed';

/**
 * Mounts the scene chosen by the Scene Manager and guarantees the screen never goes blank: no WebGL, a crashing scene
 * or a slow download all end in the static fallback. `data-scene` reports the outcome (used by the e2e smoke test).
 */
export function SceneHost({ phase, paused }: SceneHostProps) {
  const [webgl] = useState(isWebGLAvailable);
  const [status, setStatus] = useState<SceneStatus>(webgl ? 'loading' : 'failed');
  const [contextLost, setContextLost] = useState(false);
  const Scene = SCENE_COMPONENTS[sceneForPhase(phase)];
  const failed = status === 'failed';

  return (
    <div className="relative size-full overflow-hidden rounded-clay border-3 border-night-700 bg-night-900">
      <div
        role="img"
        aria-label={t('display.scene.label')}
        data-scene={failed ? 'fallback' : status === 'ready' ? 'webgl' : 'loading'}
        className="size-full"
      >
        {failed ? (
          <SceneFallback />
        ) : (
          <SceneErrorBoundary fallback={<SceneFallback />} onError={() => setStatus('failed')}>
            <Suspense fallback={<SceneFallback quiet />}>
              <Scene
                phase={phase}
                paused={paused}
                onReady={() => setStatus((current) => (current === 'failed' ? current : 'ready'))}
                onContextLost={setContextLost}
              />
            </Suspense>
          </SceneErrorBoundary>
        )}
      </div>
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
