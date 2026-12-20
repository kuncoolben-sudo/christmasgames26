import { DEFAULT_GAME_ID, type GameId, type Phase, type SessionStatus } from '@reindeer/shared';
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

/**
 * Game 2 (the New Year Countdown Race) has its own music for the moments that sound of Christmas in game 1 (the music
 * box, Jingle Bells, the carol at the podium); the battle music has nothing of Christmas and is shared.
 */
const NEW_YEAR_MUSIC: Partial<Record<MusicId, MusicId>> = {
  'music-lobby': 'music-ny-lobby',
  'music-quiz': 'music-ny-quiz',
  'music-race': 'music-ny-race',
  'music-victory': 'music-ny-victory',
};

/** A game's version of a piece of game 1's music. */
export function musicForGame(music: MusicId, game: GameId = DEFAULT_GAME_ID): MusicId {
  return game === 'new_year' ? (NEW_YEAR_MUSIC[music] ?? music) : music;
}

export function musicForPhase(
  phase: Phase,
  status: SessionStatus = 'active',
  game: GameId = DEFAULT_GAME_ID,
): MusicPlan {
  if (status === 'aborted') return null;
  const plan = BY_PHASE[phase];
  return plan === null || plan === 'cinematic' ? plan : musicForGame(plan, game);
}
