import { INTRO_SCRIPT } from '../../cinematics/scripts/intro';

/** The test video, in `apps/web/public/story/`. */
export const TEST_VIDEO_SRC = '/story/intro-test.mp4';

/**
 * Where the seven shots of INTRO_SCRIPT begin in the test video, in seconds. The video was made by an AI video model, so its
 * cuts do not fall where the 3D film's do; these were measured on the file (scene detection, then looked at). A new video
 * needs new numbers.
 */
export const TEST_SHOT_STARTS: readonly number[] = [0, 7.7, 16.2, 21.2, 30, 37.4, 43.4];

export interface VideoCue {
  /** Seconds into the video at which the line appears. */
  readonly at: number;
  readonly shotId: string;
  readonly shotNumber: number;
  readonly en: string;
  readonly th: string;
}

/** The captions of the opening film, placed at their shot's measured start (plus the caption's own offset in the shot). */
export function buildCues(starts: readonly number[] = TEST_SHOT_STARTS): VideoCue[] {
  const cues: VideoCue[] = [];
  INTRO_SCRIPT.shots.forEach((shot, index) => {
    const start = starts[index];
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
