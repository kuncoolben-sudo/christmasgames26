import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { Phase } from '@reindeer/shared';

/**
 * 3D Scene Manager — the registry that decides which 3D scene the projector shows for a game phase.
 *
 * Phase 1 only has the *stack-verification scene* (documented placeholder, docs/ARCHITECTURE.md §9). Phase 4 adds the
 * race track and the boss arena, Phase 5 the opening/ending cinematics: each is one new id here, one new entry in
 * `SCENE_BY_PHASE` (the `Record<Phase, …>` type makes forgetting a phase a compile error) and one lazy component.
 * Scenes are code-split, so the teacher dashboard and the scanner phone never download three.js.
 */
export const SCENE_IDS = ['stack-check'] as const;
export type SceneId = (typeof SCENE_IDS)[number];

export interface SceneProps {
  phase: Phase;
  /** The game is paused: stop animating (and rendering) until it resumes. */
  paused: boolean;
  /** Called once the WebGL context exists and the first frame is queued. */
  onReady: () => void;
  /** The GPU context was lost (`true`) or restored (`false`). */
  onContextLost: (lost: boolean) => void;
}

const SCENE_BY_PHASE: Record<Phase, SceneId> = {
  lobby: 'stack-check',
  intro: 'stack-check',
  emoji_intro: 'stack-check',
  emoji_question: 'stack-check',
  emoji_race: 'stack-check',
  picture_intro: 'stack-check',
  picture_question: 'stack-check',
  picture_race: 'stack-check',
  boss_intro: 'stack-check',
  boss_question: 'stack-check',
  boss_result: 'stack-check',
  ending: 'stack-check',
  podium: 'stack-check',
  finished: 'stack-check',
};

export function sceneForPhase(phase: Phase): SceneId {
  return SCENE_BY_PHASE[phase];
}

export const SCENE_COMPONENTS: Record<SceneId, LazyExoticComponent<ComponentType<SceneProps>>> = {
  'stack-check': lazy(() => import('./StackCheckScene')),
};
