import { CUES, type MusicId, type SfxId } from '@reindeer/sound';

/**
 * A film script, as data: which shots there are, how long each lasts, what the captions say and which sounds play when.
 * Nothing about HOW a shot looks lives here (that is the 3D stage's business); the script is what the sound, the
 * captions and the tests agree on.
 *
 * Captions are in English and Thai at once: the class reads the English line and has the Thai one under it.
 */

export interface Caption {
  readonly en: string;
  readonly th: string;
}

export type SoundAction =
  | { readonly kind: 'cue'; readonly id: SfxId; readonly rate?: number; readonly volume?: number }
  | { readonly kind: 'music'; readonly id: MusicId | null; readonly fadeMs?: number }
  | { readonly kind: 'stop'; readonly id: SfxId; readonly fadeMs?: number };

export interface TimedSound {
  /** Seconds from the start of the SHOT. */
  readonly at: number;
  readonly action: SoundAction;
}

export interface TimedCaption {
  /** Seconds from the start of the shot. A caption stays until the next one starts or the shot ends. */
  readonly at: number;
  readonly caption: Caption;
}

export interface Shot<Id extends string = string> {
  readonly id: Id;
  /** What happens, in plain words: for the tests, the story preview and the log. */
  readonly summary: string;
  readonly seconds: number;
  /** The moment of the shot that stands for it when nothing moves (reduced motion, thumbnails), in seconds into the shot. */
  readonly still: number;
  readonly captions: readonly TimedCaption[];
  readonly sounds: readonly TimedSound[];
}

export type ScriptId = 'intro' | 'ending';

export interface CinematicScript<Id extends string = string> {
  readonly id: ScriptId;
  readonly shots: readonly Shot<Id>[];
}

/** The film's length in seconds. */
export function scriptSeconds(script: CinematicScript): number {
  return script.shots.reduce((sum, shot) => sum + shot.seconds, 0);
}

/** When each shot starts, in seconds from the start of the film. */
export function shotStarts(script: CinematicScript): number[] {
  let at = 0;
  return script.shots.map((shot) => {
    const start = at;
    at += shot.seconds;
    return start;
  });
}

export interface Located {
  readonly index: number;
  /** Seconds into that shot. */
  readonly local: number;
  /** The film has played to its end: the last shot holds. */
  readonly finished: boolean;
}

/** Which shot a moment of the film falls in. Before the start is the start; after the end is the last frame, held. */
export function locate(script: CinematicScript, time: number): Located {
  const starts = shotStarts(script);
  const last = script.shots.length - 1;
  if (last < 0) return { index: 0, local: 0, finished: true };
  const total = scriptSeconds(script);
  if (time >= total) {
    const shot = script.shots[last] as Shot;
    return { index: last, local: shot.seconds, finished: true };
  }
  const clamped = Math.max(0, time);
  let index = 0;
  while (index < last && (starts[index + 1] as number) <= clamped) index += 1;
  return { index, local: clamped - (starts[index] as number), finished: false };
}

/** Which of the shot's captions is up at `local` seconds into it (`-1` before the first). */
export function captionIndexAt(shot: Shot, local: number): number {
  let found = -1;
  shot.captions.forEach((entry, index) => {
    if (entry.at <= local) found = index;
  });
  return found;
}

/** A sound that belongs to a moment of the whole film. */
export interface FilmSound {
  readonly at: number;
  readonly action: SoundAction;
}

/** Every sound of the film, at its time from the start of the film, in the order they play. */
export function filmSounds(script: CinematicScript): FilmSound[] {
  const starts = shotStarts(script);
  const all = script.shots.flatMap((shot, index) =>
    shot.sounds.map((sound, order) => ({
      at: (starts[index] as number) + sound.at,
      action: sound.action,
      order: index * 1000 + order,
    })),
  );
  return all
    .sort((a, b) => a.at - b.at || a.order - b.order)
    .map(({ at, action }) => ({ at, action }));
}

/** How long a caption needs on the screen for a child who is learning English to read it. */
export function readingSeconds(caption: Caption): number {
  const words = caption.en.trim().split(/\s+/).length;
  return 1.5 + words * 0.4;
}

/** The longest Thai line that still fits the caption bar on two lines at the smallest projector size. */
export const MAX_THAI_CHARACTERS = 110;
/** The longest English line, for the same reason. */
export const MAX_ENGLISH_CHARACTERS = 96;

/**
 * Checks a script against the rules that keep a film watchable; returns what is wrong, in words (empty = fine). A film that
 * fails these is a mistake in the data, so the tests run it on both scripts.
 */
export function scriptProblems(script: CinematicScript): string[] {
  const problems: string[] = [];
  const say = (shot: Shot, message: string) => problems.push(`${script.id}/${shot.id}: ${message}`);
  const ids = new Set<string>();

  for (const shot of script.shots) {
    if (ids.has(shot.id)) say(shot, 'the id is used twice');
    ids.add(shot.id);
    if (!(shot.seconds > 0)) say(shot, 'must last more than 0 seconds');
    if (shot.still < 0 || shot.still > shot.seconds) say(shot, 'the still is outside the shot');

    if (shot.captions.length === 0) say(shot, 'has no caption');
    shot.captions.forEach((entry, index) => {
      const next = shot.captions[index + 1];
      if (index === 0 && entry.at > 1) say(shot, 'the first caption comes later than 1 second');
      if (next && next.at <= entry.at) say(shot, 'captions must come in time order');
      if (entry.at < 0 || entry.at >= shot.seconds)
        say(shot, `caption ${index} is outside the shot`);
      const shown = (next?.at ?? shot.seconds) - entry.at;
      const needed = readingSeconds(entry.caption);
      if (shown < needed) {
        say(
          shot,
          `caption ${index} is up for ${shown.toFixed(1)} s but needs ${needed.toFixed(1)} s to read`,
        );
      }
      if (entry.caption.en.length > MAX_ENGLISH_CHARACTERS)
        say(shot, `caption ${index} is too long in English`);
      if (entry.caption.th.length > MAX_THAI_CHARACTERS)
        say(shot, `caption ${index} is too long in Thai`);
      if (entry.caption.en.trim() === '' || entry.caption.th.trim() === '') {
        say(shot, `caption ${index} is missing a language`);
      }
    });

    for (const sound of shot.sounds) {
      if (sound.at < 0 || sound.at >= shot.seconds)
        say(shot, `a sound is outside the shot (at ${sound.at})`);
      const { action } = sound;
      if (action.kind === 'cue' && CUES[action.id].kind !== 'sfx')
        say(shot, `${action.id} is not an effect`);
      if (action.kind === 'music' && action.id !== null && CUES[action.id].kind !== 'music') {
        say(shot, `${action.id} is not music`);
      }
    }
  }

  return problems;
}
