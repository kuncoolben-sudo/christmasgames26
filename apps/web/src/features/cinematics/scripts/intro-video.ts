import type { CinematicScript } from '../script';
import { INTRO_SCRIPT, type IntroShotId } from './intro';
import { retimeForVideo, type StoryVideo } from './story-video';

/** The opening as a video (made with an AI video model), in `apps/web/public/story/`: 1080p, about 24 MB, with its own sound. */
export const INTRO_VIDEO_SRC = '/story/intro.mp4';

/** How long the video is, in seconds (the film stops here; the file itself is a few hundredths longer). */
export const INTRO_VIDEO_SECONDS = 57.6;

/** Where the seven shots begin in the video, in seconds (measured on the file). */
export const INTRO_VIDEO_SHOT_STARTS: readonly number[] = [0, 7.7, 16.2, 21.2, 30, 37.4, 43.4];

export const INTRO_VIDEO: StoryVideo = {
  id: 'intro',
  src: INTRO_VIDEO_SRC,
  seconds: INTRO_VIDEO_SECONDS,
  shotStarts: INTRO_VIDEO_SHOT_STARTS,
};

/** The opening told by the video: the 3D film's shots and captions on the video's timing, with no sounds of its own. */
export const INTRO_VIDEO_SCRIPT: CinematicScript<IntroShotId> = retimeForVideo(
  INTRO_SCRIPT,
  INTRO_VIDEO,
);
