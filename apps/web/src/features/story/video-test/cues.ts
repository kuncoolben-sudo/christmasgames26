import type { CinematicScript } from '../../cinematics/script';
import {
  ENDING_VIDEO_SHOT_STARTS,
  ENDING_VIDEO_SRC,
  endingVideoScript,
} from '../../cinematics/scripts/ending-video';
import {
  INTRO_VIDEO_SCRIPT,
  INTRO_VIDEO_SHOT_STARTS,
  INTRO_VIDEO_SRC,
} from '../../cinematics/scripts/intro-video';
import {
  NEW_YEAR_ENDING_VIDEO_SHOT_STARTS,
  NEW_YEAR_ENDING_VIDEO_SRC,
  newYearEndingVideoScript,
} from '../../cinematics/scripts/new-year-ending-video';
import {
  NEW_YEAR_INTRO_VIDEO_SCRIPT,
  NEW_YEAR_INTRO_VIDEO_SHOT_STARTS,
  NEW_YEAR_INTRO_VIDEO_SRC,
} from '../../cinematics/scripts/new-year-intro-video';

export type TestFilmId = 'intro' | 'ending' | 'new-year-intro' | 'new-year-ending';

/** A video the test page can play, with the film whose captions it tells. */
export interface TestFilm {
  readonly id: TestFilmId;
  /** The film's name ("Opening", "New Year ending", …), for the page's headings. */
  readonly name: string;
  readonly src: string;
  readonly script: CinematicScript<string>;
  /** Where each shot of the script begins in the video, in seconds. */
  readonly starts: readonly number[];
  /** The 3D film, to compare. */
  readonly compareHref: string;
}

export const TEST_FILMS: Readonly<Record<TestFilmId, TestFilm>> = {
  intro: {
    id: 'intro',
    name: 'Opening',
    src: INTRO_VIDEO_SRC,
    script: INTRO_VIDEO_SCRIPT,
    starts: INTRO_VIDEO_SHOT_STARTS,
    compareHref: '/story?film=intro&play=1',
  },
  ending: {
    id: 'ending',
    name: 'Ending',
    src: ENDING_VIDEO_SRC,
    script: endingVideoScript('beaten'),
    starts: ENDING_VIDEO_SHOT_STARTS,
    compareHref: '/story?film=ending&play=1',
  },
  // Game 2's videos are only on this page: the game still tells game 2's story with the 3D films.
  'new-year-intro': {
    id: 'new-year-intro',
    name: 'New Year opening',
    src: NEW_YEAR_INTRO_VIDEO_SRC,
    script: NEW_YEAR_INTRO_VIDEO_SCRIPT,
    starts: NEW_YEAR_INTRO_VIDEO_SHOT_STARTS,
    compareHref: '/story?game=new_year&film=intro&play=1',
  },
  'new-year-ending': {
    id: 'new-year-ending',
    name: 'New Year ending',
    src: NEW_YEAR_ENDING_VIDEO_SRC,
    script: newYearEndingVideoScript('beaten'),
    starts: NEW_YEAR_ENDING_VIDEO_SHOT_STARTS,
    compareHref: '/story?game=new_year&film=ending&play=1',
  },
};

const isTestFilmId = (value: string): value is TestFilmId => Object.hasOwn(TEST_FILMS, value);

/** The film a `?film=` value asks for; the opening when it names none (or one that does not exist). */
export function testFilmFor(value: string | null): TestFilm {
  return value !== null && isTestFilmId(value) ? TEST_FILMS[value] : TEST_FILMS.intro;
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
