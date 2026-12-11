import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { DisplayView, Phase } from '@reindeer/shared';
import type { StoryDirector } from '../cinematics/director';
import type { BattleDirector } from './boss/BattleDirector';

/**
 * 3D Scene Manager — the registry that decides which 3D scene the projector shows for a game phase.
 *
 *  - `intro`    the opening film: the Grinch robs Santa and the ten reindeer rally to chase him;
 *  - `race`     the ten lanes, the reindeer running and the Grinch's lair (lobby, the two race screens, the result);
 *  - `boss`     the arena where the ten reindeer fight the Grinch (the battle's introduction and its questions);
 *  - `podium`   the final screen: the best three teams on the podium, everybody cheering, the ranking of all ten;
 *  - `stack-check` the Phase 1 placeholder, kept for the opening and the ending until their cinematics (Phase 5).
 *
 * Every scene is one id here, one entry in `SCENE_BY_PHASE` (the `Record<Phase, …>` type makes forgetting a phase a
 * compile error) and one lazy component. Scenes are code-split, so the teacher dashboard and the scanner phone never
 * download three.js.
 */
export const SCENE_IDS = ['stack-check', 'intro', 'race', 'boss', 'podium'] as const;
export type SceneId = (typeof SCENE_IDS)[number];

export interface SceneProps {
  /** The published state of the game: teams, scores, race positions, boss HP. Scenes only draw it. */
  view: DisplayView;
  /** The game is paused: stop animating (and rendering) until it resumes. */
  paused: boolean;
  /** Plays out the published result of a boss question (baubles, falling strength); the boss arena reads it. */
  battle: BattleDirector;
  /**
   * The film being told, for the two scenes that tell one (the opening and the ending): they draw the picture at the film's
   * time. `null` until the film has begun. The other scenes ignore it.
   */
  story: StoryDirector | null;
  /** Called once the WebGL context exists and the first frame is queued. */
  onReady: () => void;
  /** The GPU context was lost (`true`) or restored (`false`). */
  onContextLost: (lost: boolean) => void;
}

const SCENE_BY_PHASE: Record<Phase, SceneId> = {
  lobby: 'race',
  intro: 'intro',
  emoji_intro: 'race',
  emoji_question: 'race',
  emoji_race: 'race',
  picture_intro: 'race',
  picture_question: 'race',
  picture_race: 'race',
  boss_intro: 'boss',
  boss_question: 'boss',
  boss_result: 'race',
  ending: 'stack-check',
  podium: 'podium',
  finished: 'podium',
};

export function sceneForPhase(phase: Phase): SceneId {
  return SCENE_BY_PHASE[phase];
}

export const SCENE_COMPONENTS: Record<SceneId, LazyExoticComponent<ComponentType<SceneProps>>> = {
  'stack-check': lazy(() => import('./StackCheckScene')),
  intro: lazy(() => import('./story/IntroScene')),
  race: lazy(() => import('./race/RaceScene')),
  boss: lazy(() => import('./boss/BossScene')),
  podium: lazy(() => import('./podium/PodiumScene')),
};
