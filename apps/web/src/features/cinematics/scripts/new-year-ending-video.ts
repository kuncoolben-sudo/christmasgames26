import type { CinematicScript } from '../script';
import type { EndingVariant } from './ending';
import { newYearEndingScript, type NewYearEndingShotId } from './new-year-ending';
import { retimeForVideo, type StoryVideo } from './story-video';

/**
 * Game 2's ending as a video (made with an AI video model), in `apps/web/public/story/`: 1344×768, 24 fps, about 23 MB,
 * with its own sound (raised 4.4 dB to the other films' loudness, -25 LUFS). The model put a cross on top of the clock tower
 * (about 33.5–42.9, 45.2–48.1 and 52.5–57.6 s); it is painted out frame by frame with the sky around it, so where fireworks
 * burst behind it a soft patch remains. Only the test page plays it (`/story-test`);
 * the game still tells game 2's ending with the 3D film.
 */
export const NEW_YEAR_ENDING_VIDEO_SRC = '/story/new-year-ending.mp4';

/** How long the video is, in seconds. */
export const NEW_YEAR_ENDING_VIDEO_SECONDS = 57.6;

/**
 * Where the seven shots of game 2's ending (`newYearEndingScript`) begin in the video, in seconds. Scene detection found
 * cuts at 7.42, 21.90, 29.25, 36.71 and 48.13 s; looked at, Gloomy starts to turn into a rainbow at about 16.2 s and the
 * clock strikes twelve at about 43 s (both joins with no cut), and the cut at 48.13 s is inside the celebration. A new
 * video needs new numbers.
 */
export const NEW_YEAR_ENDING_VIDEO_SHOT_STARTS: readonly number[] = [
  0, 7.4, 16.2, 21.9, 29.25, 36.7, 43,
];

export const NEW_YEAR_ENDING_VIDEO: StoryVideo = {
  id: 'ending',
  src: NEW_YEAR_ENDING_VIDEO_SRC,
  seconds: NEW_YEAR_ENDING_VIDEO_SECONDS,
  shotStarts: NEW_YEAR_ENDING_VIDEO_SHOT_STARTS,
  shotTiming: [
    { still: 3 }, // tired Gloomy among the kids
    { still: 3 }, // Grandpa Tock gives him the hat
    { still: 2 }, // the rainbow
    { still: 4 }, // the fireworks fly out of him
    { still: 3 }, // the clock and the lights
    { still: 3 }, // everybody faces the clock
    { still: 9 }, // the celebration
  ],
};

/**
 * Game 2's ending told by the video: the 3D film's shots and captions on the video's timing, with no sounds of its own.
 * The picture is the same whether Gloomy was beaten or only worn out; the first caption says which.
 */
export function newYearEndingVideoScript(
  variant: EndingVariant,
): CinematicScript<NewYearEndingShotId> {
  return retimeForVideo(newYearEndingScript(variant), NEW_YEAR_ENDING_VIDEO);
}
