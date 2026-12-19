import type { CinematicScript } from '../script';
import { NEW_YEAR_INTRO_SCRIPT, type NewYearIntroShotId } from './new-year-intro';
import { retimeForVideo, type StoryVideo } from './story-video';

/**
 * Game 2's opening as a video (made with an AI video model), in `apps/web/public/story/`: 1344×768, 24 fps, about 19 MB,
 * with its own sound (lowered to the other films' loudness, -25 LUFS). Only the test page plays it (`/story-test`); the
 * game still tells game 2's opening with the 3D film. Its sixth shot (the dark town) does not fill the frame: the picture
 * shrinks inside black borders, so that part of the video has to be made again before the game can use it.
 */
export const NEW_YEAR_INTRO_VIDEO_SRC = '/story/new-year-intro.mp4';

/** How long the video is, in seconds. */
export const NEW_YEAR_INTRO_VIDEO_SECONDS = 57.6;

/**
 * Where the seven shots of game 2's opening (`NEW_YEAR_INTRO_SCRIPT`) begin in the video, in seconds. Scene detection
 * found cuts at 7.67, 15.08, 21.17, 31.71, 36.08, 43.42 and 48.25 s; looked at, the frozen clock begins where Gloomy
 * starts to blow (29.6 s, a join with no cut), the cut at 31.71 s is inside that shot and the one at 48.25 s is inside the
 * rally. A new video needs new numbers.
 */
export const NEW_YEAR_INTRO_VIDEO_SHOT_STARTS: readonly number[] = [
  0, 7.7, 15.1, 21.2, 29.6, 36.1, 43.4,
];

export const NEW_YEAR_INTRO_VIDEO: StoryVideo = {
  id: 'intro',
  src: NEW_YEAR_INTRO_VIDEO_SRC,
  seconds: NEW_YEAR_INTRO_VIDEO_SECONDS,
  shotStarts: NEW_YEAR_INTRO_VIDEO_SHOT_STARTS,
  shotTiming: [
    { still: 4 }, // the kids watch the fireworks before the tower
    { still: 4 }, // Grandpa Tock and the clock
    { still: 3 }, // Gloomy scowls at the fireworks
    { still: 4 }, // the rockets fly into Gloomy
    { still: 3 }, // the frozen clock
    { still: 0.5 }, // the dark town (the start is the least shrunk frame)
    { still: 9 }, // the ten kids in a row beside Grandpa Tock
  ],
};

/** Game 2's opening told by the video: the 3D film's shots and captions on the video's timing, with no sounds of its own. */
export const NEW_YEAR_INTRO_VIDEO_SCRIPT: CinematicScript<NewYearIntroShotId> = retimeForVideo(
  NEW_YEAR_INTRO_SCRIPT,
  NEW_YEAR_INTRO_VIDEO,
);
