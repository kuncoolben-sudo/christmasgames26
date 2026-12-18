import { useEffect, useMemo, type ReactNode } from 'react';
import { useThree } from '@react-three/fiber';
import type { StoryDirector } from '../../../cinematics/director';
import type { CinematicScript } from '../../../cinematics/script';
import { makeStillTime } from '../../../cinematics/still';
import { veilAt } from '../../../cinematics/veil';
import { SceneCanvas } from '../../core/SceneCanvas';
import type { CameraState } from '../choreography/camera';
import { StoryLights } from '../parts/StoryLights';
import { Veil } from '../parts/Veil';
import { StoryCamera } from './StoryCamera';
import { StageTimeContext, useStageTime, type StageTime } from './stage-time';

const NIGHT = '#0d1f45';
/** The story's world is wide (a village, a field, a mountain): the camera sees much further than the race scenes' does. */
const SEEN_DISTANCE = 230;

export interface StoryStageProps {
  /** What the picture shows, in words. */
  label: string;
  script: CinematicScript;
  /** The film's clock. `null` while the screen is not telling the story yet: the first picture is drawn, dark. */
  director: StoryDirector | null;
  /** Hold the picture where it is: the game is paused. */
  paused: boolean;
  /** Show each shot as one still picture instead of moving. */
  reducedMotion: boolean;
  camera: (time: number) => CameraState;
  /** 0 = the usual night … 1 = as dim and blue as the sad moment gets. */
  dim: (time: number) => number;
  onReady: () => void;
  onContextLost: (lost: boolean) => void;
  /** The colour of the night sky and its fog (game 2's night is a little more violet). */
  night?: string;
  children: ReactNode;
}

/**
 * Redraws when the film's time has moved while the canvas is resting (paused, reduced motion, a scrub in the story
 * preview): the loop is `demand` then, and nothing else would ask for a new picture. Checking costs a clock reading.
 */
function RedrawWhenTimeMoves() {
  const now = useStageTime();
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    let last = Number.NaN;
    const timer = window.setInterval(() => {
      const time = now();
      if (time !== last) {
        last = time;
        invalidate();
      }
    }, 80);
    return () => window.clearInterval(timer);
  }, [now, invalidate]);
  return null;
}

/**
 * The stage every film is played on: the canvas, the film's clock for the actors below, the camera the choreography
 * moves, the night light that dims for sad moments and the dip to black between shots. The actors of a film are its
 * children; they read the same clock, so the picture, the captions and the sound can never disagree.
 */
export function StoryStage({
  label,
  script,
  director,
  paused,
  reducedMotion,
  camera,
  dim,
  onReady,
  onContextLost,
  night = NIGHT,
  children,
}: StoryStageProps) {
  const now = useMemo<StageTime>(() => {
    const still = makeStillTime(script);
    return () => {
      const seconds = director ? director.seconds : 0;
      return reducedMotion ? still(seconds) : seconds;
    };
  }, [script, director, reducedMotion]);
  const veil = useMemo(() => (time: number) => veilAt(script, time), [script]);
  const animate = !paused && !reducedMotion;

  return (
    <SceneCanvas
      label={label}
      animate={animate}
      background={night}
      fog={{ color: night, near: 60, far: 210 }}
      camera={{ position: [0, 4, 16], fov: 50 }}
      far={SEEN_DISTANCE}
      onReady={onReady}
      onContextLost={onContextLost}
    >
      <StageTimeContext.Provider value={now}>
        <RedrawWhenTimeMoves />
        <StoryCamera camera={camera} />
        <StoryLights dim={dim} />
        {children}
        <Veil dark={veil} />
      </StageTimeContext.Provider>
    </SceneCanvas>
  );
}
