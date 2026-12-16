import type { CinematicScript } from '../../cinematics/script';
import { ENDING_VIDEO_SHOT_STARTS, ENDING_VIDEO_SRC } from '../../cinematics/scripts/ending-video';
import { endingScript } from '../../cinematics/scripts/ending';
import { INTRO_SCRIPT } from '../../cinematics/scripts/intro';
import { INTRO_VIDEO_SHOT_STARTS, INTRO_VIDEO_SRC } from '../../cinematics/scripts/intro-video';

export type TestFilmId = 'intro' | 'ending';

/** A video the test page can play, with the film whose captions it tells. */
export interface TestFilm {
  readonly id: TestFilmId;
  /** "Opening" or "Ending", for the page's headings. */
  readonly name: string;
  readonly src: string;
  readonly script: CinematicScript<string>;
  /** Where each shot of the script begins in the video, in seconds. */
  readonly starts: readonly number[];
  /** The 3D film the game plays now, to compare. */
  readonly compareHref: string;
}

export const TEST_FILMS: Readonly<Record<TestFilmId, TestFilm>> = {
  intro: {
    id: 'intro',
    name: 'Opening',
    src: INTRO_VIDEO_SRC,
    script: INTRO_SCRIPT,
    starts: INTRO_VIDEO_SHOT_STARTS,
    compareHref: '/story?film=intro&play=1',
  },
  ending: {
    id: 'ending',
    name: 'Ending',
    src: ENDING_VIDEO_SRC,
    script: endingScript('beaten'),
    starts: ENDING_VIDEO_SHOT_STARTS,
    compareHref: '/story?film=ending&play=1',
  },
};

/** The film a `?film=` value asks for; the opening when it names none (or one that does not exist). */
export function testFilmFor(value: string | null): TestFilm {
  return value === 'ending' ? TEST_FILMS.ending : TEST_FILMS.intro;
}

export interface VideoCue {
  /** Seconds into the video at which the line appears. */
  readonly at: number;
  readonly shotId: string;
  readonly shotNumber: number;
  readonly en: string;
  readonly th: string;
}

/** The captions of a film, placed at their shot's measured start (plus the caption's own offset in the shot). */
export function buildCues(film: TestFilm): VideoCue[] {
  const cues: VideoCue[] = [];
  film.script.shots.forEach((shot, index) => {
    const start = film.starts[index];
    if (start === undefined) return;
    for (const timed of shot.captions) {
      cues.push({
        at: start + timed.at,
        shotId: shot.id,
        shotNumber: index + 1,
        en: timed.caption.en,
        th: timed.caption.th,
      });
    }
  });
  return cues.sort((a, b) => a.at - b.at);
}

/** The line to show at `time`: the latest one that has started. `null` before the first. */
export function cueAt(cues: readonly VideoCue[], time: number): VideoCue | null {
  let found: VideoCue | null = null;
  for (const cue of cues) {
    if (cue.at <= time) found = cue;
  }
  return found;
}

/** Which shot (0-based) the video is in at `time`. */
export function shotIndexAt(starts: readonly number[], time: number): number {
  let index = 0;
  starts.forEach((start, i) => {
    if (start <= time) index = i;
  });
  return index;
}
