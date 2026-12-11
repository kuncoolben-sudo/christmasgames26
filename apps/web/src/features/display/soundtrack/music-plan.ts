import type { Phase, SessionStatus } from '@reindeer/shared';
import type { MusicId } from '@reindeer/sound';

/**
 * What the music should be, as a function of where the lesson is. `'cinematic'` means "not decided here": the opening
 * and the ending are told as stories, shot by shot, and the story chooses its own music.
 */
export type MusicPlan = MusicId | null | 'cinematic';

const BY_PHASE: Readonly<Record<Phase, MusicPlan>> = {
  lobby: 'music-lobby',
  intro: 'cinematic',
  emoji_intro: 'music-lobby',
  emoji_question: 'music-quiz',
  emoji_race: 'music-race',
  picture_intro: 'music-lobby',
  picture_question: 'music-quiz',
  picture_race: 'music-race',
  boss_intro: 'music-boss',
  boss_question: 'music-boss',
  boss_result: 'music-race',
  ending: 'cinematic',
  podium: 'music-victory',
  // The lesson is over; the teacher is about to speak.
  finished: null,
};

export function musicForPhase(phase: Phase, status: SessionStatus = 'active'): MusicPlan {
  if (status === 'aborted') return null;
  return BY_PHASE[phase];
}
