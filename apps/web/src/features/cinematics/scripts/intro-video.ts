import type { CinematicScript, Shot } from '../script';
import { INTRO_SCRIPT, type IntroShotId } from './intro';

/** The opening as a video (made with an AI video model), in `apps/web/public/story/`: 1080p, about 24 MB, with its own sound. */
export const INTRO_VIDEO_SRC = '/story/intro.mp4';

/** How long the video is, in seconds (the film stops here; the file itself is a few hundredths longer). */
export const INTRO_VIDEO_SECONDS = 57.6;

/**
 * Where the seven shots begin in the video, in seconds. The cuts of an AI-made video do not fall where the 3D film's do:
 * these were measured on the file (scene detection, then looked at). A new video needs new numbers.
 */
export const INTRO_VIDEO_SHOT_STARTS: readonly number[] = [0, 7.7, 16.2, 21.2, 30, 37.4, 43.4];

const thousandth = (seconds: number) => Math.round(seconds * 1000) / 1000;

/**
 * The opening told by the video: the 3D film's shots and captions on the video's timing. The video carries its own music
 * and noises, so the game adds none: it only switches the lobby music off as the video begins (the lobby's music goes on
 * until something replaces it, and would play under the video's). It is a normal script, so the clock, the captions, the pause and the teacher's
 * "Replay story" work on it as on the 3D film; `IntroVideoFilm` keeps the picture in step with that clock.
 */
export const INTRO_VIDEO_SCRIPT: CinematicScript<IntroShotId> = {
  id: 'intro',
  shots: INTRO_SCRIPT.shots.map((shot, index) => {
    const start = INTRO_VIDEO_SHOT_STARTS[index] ?? 0;
    const end = INTRO_VIDEO_SHOT_STARTS[index + 1] ?? INTRO_VIDEO_SECONDS;
    const sounds: Shot['sounds'] =
      index === 0 ? [{ at: 0, action: { kind: 'music', id: null, fadeMs: 600 } }] : [];
    return { ...shot, seconds: thousandth(end - start), sounds };
  }),
};
