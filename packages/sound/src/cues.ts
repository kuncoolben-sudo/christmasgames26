/**
 * The cue registry: the ONE list of every sound the game can play.
 *
 * It is data only, so the web app can import it without pulling in the synthesis code. The generator (`scripts/build-audio.ts`)
 * renders exactly these ids to `apps/web/public/audio/<id>.ogg|mp3`, the game plays them by id, and the tests check that
 * all three agree (a cue without a composition, a composition without a cue and a cue without a file are all failures).
 *
 * To use recorded or licensed audio instead of the synthesized files, replace the files of the same name — nothing else
 * needs to change. Keep the length close to `seconds` (the soundtrack's timing is built on it) and loop points clean.
 */

export const SFX_IDS = [
  'sfx-question',
  'sfx-answer-in',
  'sfx-lock',
  'sfx-reveal',
  'sfx-race-start',
  'sfx-race-finish',
  'sfx-boss-sting',
  'sfx-throw',
  'sfx-hit',
  'sfx-boss-down',
  'sfx-victory',
  'sfx-confetti',
  'sfx-crash',
  'sfx-sneer',
  'sfx-sad',
  'sfx-sack',
  'sfx-footsteps',
  'sfx-heart',
  'sfx-lights',
  'sfx-firework',
  'sfx-sleigh-bells',
  'amb-wind',
] as const;

export const MUSIC_IDS = [
  'music-lobby',
  'music-quiz',
  'music-story-dark',
  'music-story-sad',
  'music-race',
  'music-boss',
  'music-ending',
  'music-victory',
  'music-ny-lobby',
  'music-ny-quiz',
  'music-ny-race',
  'music-ny-victory',
] as const;

export type SfxId = (typeof SFX_IDS)[number];
export type MusicId = (typeof MUSIC_IDS)[number];
export type CueId = SfxId | MusicId;

export const CUE_IDS: readonly CueId[] = [...SFX_IDS, ...MUSIC_IDS];

export interface CueSpec {
  readonly kind: 'sfx' | 'music';
  /** How long the file plays once. A loop's length is exactly a whole number of bars. */
  readonly seconds: number;
  /** Repeats until stopped. */
  readonly loop: boolean;
  /**
   * The cue's place in the mix, 0 – 1, applied on top of the master volume. Music sits well below the effects so that a
   * spoken word or a sting is always on top of it.
   */
  readonly gain: number;
  /** What it is, in plain words (the sound check page lists these). */
  readonly label: string;
}

const sfx = (seconds: number, gain: number, label: string): CueSpec => ({
  kind: 'sfx',
  seconds,
  loop: false,
  gain,
  label,
});
const music = (seconds: number, gain: number, label: string): CueSpec => ({
  kind: 'music',
  seconds,
  loop: true,
  gain,
  label,
});

export const CUES: Readonly<Record<CueId, CueSpec>> = {
  'sfx-question': sfx(0.7, 0.8, 'A question appears'),
  'sfx-answer-in': sfx(0.25, 0.6, "A team's answer arrives (the pitch climbs with each team)"),
  'sfx-lock': sfx(0.5, 0.8, 'Answers are closed'),
  'sfx-reveal': sfx(1.6, 0.9, 'The answer is revealed'),
  'sfx-race-start': sfx(1.8, 0.9, 'The race begins'),
  'sfx-race-finish': sfx(1.4, 0.9, 'The reindeer reach their places'),
  'sfx-boss-sting': sfx(2.2, 0.9, 'The Grinch appears'),
  'sfx-throw': sfx(0.45, 0.7, 'Baubles are thrown'),
  'sfx-hit': sfx(0.4, 0.9, 'A bauble hits the Grinch'),
  'sfx-boss-down': sfx(1.9, 0.9, 'The Grinch falls'),
  'sfx-victory': sfx(2.4, 0.9, 'Victory fanfare'),
  'sfx-confetti': sfx(1, 0.7, 'Confetti pops'),
  'sfx-crash': sfx(1.9, 0.9, 'The sleigh crashes (opening story)'),
  'sfx-sneer': sfx(1.4, 0.8, 'The Grinch schemes (opening story)'),
  'sfx-sad': sfx(1.5, 0.8, 'Santa is sad (opening story)'),
  'sfx-sack': sfx(1.3, 0.8, 'Presents are stuffed into a sack (opening story)'),
  'sfx-footsteps': sfx(2.4, 0.7, 'Footsteps in the snow (ending story)'),
  'sfx-heart': sfx(2.6, 0.9, "The Grinch's heart grows (ending story)"),
  'sfx-lights': sfx(1.2, 0.7, 'The village lights switch on (ending story)'),
  'sfx-firework': sfx(1.5, 0.8, 'A firework (ending story)'),
  'sfx-sleigh-bells': sfx(3.2, 0.8, 'Sleigh bells fly by (story)'),
  'amb-wind': {
    kind: 'sfx',
    seconds: 8,
    loop: true,
    gain: 0.35,
    label: 'Wind over the snow (story)',
  },

  'music-lobby': music(24, 0.5, 'Calm music-box tune for waiting and for the story’s start'),
  'music-quiz': music(19.2, 0.28, 'A light "thinking" groove under the questions'),
  'music-story-dark': music(16, 0.5, 'Ominous: the Grinch’s scheme (opening story)'),
  'music-story-sad': music(16, 0.5, 'Sad: Santa is left with nothing (opening story)'),
  'music-race': music(30, 0.5, 'Jingle Bells, lively — the race and the rally'),
  'music-boss': music(20, 0.5, 'Tense battle theme'),
  'music-ending': music(24, 0.5, 'Warm: forgiveness (ending story)'),
  'music-victory': music(24, 0.55, 'Celebration — the podium and the finale'),
  // Game 2 (the New Year Countdown Race): the same moments, with nothing that sounds of Christmas.
  'music-ny-lobby': music(24, 0.5, 'New Year: waiting for midnight — warm piano and strings'),
  'music-ny-quiz': music(19.2, 0.28, 'New Year: a light "thinking" groove with a ticking clock'),
  'music-ny-race': music(
    30,
    0.5,
    'New Year: an upbeat party groove — the race through the block town',
  ),
  'music-ny-victory': music(32, 0.55, 'New Year: "Auld Lang Syne", festive — the podium'),
};

/** The folder the files are served from (`apps/web/public/audio`). */
export const AUDIO_BASE_PATH = '/audio';

/** The formats rendered for every cue, best first: Vorbis loops without a gap, MP3 is the fallback for browsers without it. */
export const AUDIO_FORMATS = ['ogg', 'mp3'] as const;
export type AudioFormat = (typeof AUDIO_FORMATS)[number];

/** Where each file of a cue is served from, in the order a browser should try them. */
export function cueSources(id: CueId, base: string = AUDIO_BASE_PATH): readonly string[] {
  return AUDIO_FORMATS.map((format) => `${base}/${id}.${format}`);
}

export function isCueId(value: string): value is CueId {
  return Object.hasOwn(CUES, value);
}
