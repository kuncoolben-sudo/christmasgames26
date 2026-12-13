import { INTRO_SCRIPT } from '../../cinematics/scripts/intro';
import { INTRO_VIDEO_SHOT_STARTS, INTRO_VIDEO_SRC } from '../../cinematics/scripts/intro-video';

/** The video, as the opening the game tells (`cinematics/scripts/intro-video.ts` has its timing). */
export const TEST_VIDEO_SRC = INTRO_VIDEO_SRC;

/** Where the seven shots begin in the video, in seconds. */
export const TEST_SHOT_STARTS: readonly number[] = INTRO_VIDEO_SHOT_STARTS;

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
