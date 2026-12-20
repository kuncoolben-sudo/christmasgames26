import { CUE_IDS, type CueId } from './cues';
import { lobby, quiz } from './music/calm';
import { boss } from './music/battle';
import { victory } from './music/celebration';
import { race } from './music/race';
import { storyDark, storySad } from './music/story';
import { ending } from './music/warm';
import { newYearLobby, newYearQuiz, newYearRace, newYearVictory } from './music/new-year';
import { bossEffects } from './sfx/boss';
import { raceEffects } from './sfx/race';
import { storyEffects } from './sfx/story';
import { uiEffects } from './sfx/ui';

/**
 * The composition of every cue, by id. The type makes this list exhaustive: adding a cue to the registry without a
 * composition (or the other way round) does not compile.
 */
export const COMPOSITIONS: Readonly<Record<CueId, () => Float32Array>> = {
  ...uiEffects,
  ...raceEffects,
  ...bossEffects,
  ...storyEffects,
  'music-lobby': lobby,
  'music-quiz': quiz,
  'music-story-dark': storyDark,
  'music-story-sad': storySad,
  'music-race': race,
  'music-boss': boss,
  'music-ending': ending,
  'music-victory': victory,
  'music-ny-lobby': newYearLobby,
  'music-ny-quiz': newYearQuiz,
  'music-ny-race': newYearRace,
  'music-ny-victory': newYearVictory,
};

/** Renders one cue to mono samples at `SAMPLE_RATE`. */
export function renderCue(id: CueId): Float32Array {
  return COMPOSITIONS[id]();
}

export { CUE_IDS };
