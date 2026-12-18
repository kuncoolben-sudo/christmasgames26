import { PHASES, type Phase } from '@reindeer/shared';
import type { Translate } from '../../i18n/game-text';

export type GroupId = 'start' | 'emoji' | 'picture' | 'boss' | 'finale';

export interface PhaseGroup {
  id: GroupId;
  phases: readonly Phase[];
}

/** The lesson as the teacher thinks of it: opening → three activities → finale. Covers every phase exactly once. */
export const PHASE_GROUPS: readonly PhaseGroup[] = [
  { id: 'start', phases: ['lobby', 'intro'] },
  { id: 'emoji', phases: ['emoji_intro', 'emoji_question', 'emoji_race'] },
  { id: 'picture', phases: ['picture_intro', 'picture_question', 'picture_race'] },
  { id: 'boss', phases: ['boss_intro', 'boss_question', 'boss_result'] },
  { id: 'finale', phases: ['ending', 'podium', 'finished'] },
];

export function groupOf(phase: Phase): PhaseGroup {
  return PHASE_GROUPS.find((group) => group.phases.includes(phase)) ?? PHASE_GROUPS[0]!;
}

/**
 * "Christmas Emoji Challenge · Questions" — unambiguous out of context (event feed, games list). `text` is the words of the
 * game it belongs to (`textFor(game)`): the activities have other names in game 2.
 */
export function phaseLabel(phase: Phase, text: Translate): string {
  const group = groupOf(phase);
  const title = text(`phase.${phase}.title`);
  return group.id === 'start' || group.id === 'finale'
    ? title
    : `${text(`group.${group.id}`)} · ${title}`;
}

export type StepState = 'done' | 'current' | 'upcoming';

export function stepState(phase: Phase, current: Phase): StepState {
  const a = PHASES.indexOf(phase);
  const b = PHASES.indexOf(current);
  if (a === b) return 'current';
  return a < b ? 'done' : 'upcoming';
}

export function isPhase(value: unknown): value is Phase {
  return typeof value === 'string' && (PHASES as readonly string[]).includes(value);
}
