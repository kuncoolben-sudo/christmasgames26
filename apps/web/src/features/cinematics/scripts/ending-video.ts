/**
 * The ending as a video (made with an AI video model), in `apps/web/public/story/`: 1344×768, 24 fps, about 20 MB, with
 * its own sound (raised 6.8 dB to the opening video's loudness). Only the `/story-test?film=ending` test page plays it:
 * the game still plays the 3D ending film.
 */
export const ENDING_VIDEO_SRC = '/story/ending.mp4';

/**
 * Where the seven shots of the ending (`endingScript`) begin in the video, in seconds. Measured on the file (scene
 * detection at 9.96, 15.08, 21.92, 31.58, 36.04 and 50.08 s, then looked at). A new video needs new numbers.
 */
export const ENDING_VIDEO_SHOT_STARTS: readonly number[] = [0, 10, 15.1, 21.9, 31.6, 36.1, 50.1];
