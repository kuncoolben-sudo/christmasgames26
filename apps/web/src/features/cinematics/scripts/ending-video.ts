import type { CinematicScript } from '../script';
import { endingScript, type EndingShotId, type EndingVariant } from './ending';
import { retimeForVideo, type StoryVideo } from './story-video';

/**
 * The ending as a video (made with an AI video model), in `apps/web/public/story/`: 1344×768, 24 fps, about 20 MB, with
 * its own sound (raised 6.8 dB to the opening video's loudness).
 */
export const ENDING_VIDEO_SRC = '/story/ending.mp4';

/** How long the video is, in seconds. */
export const ENDING_VIDEO_SECONDS = 57.6;

/**
 * Where the seven shots of the ending (`endingScript`) begin in the video, in seconds. Scene detection found cuts at 9.96,
 * 15.08, 21.92, 31.58, 36.04 and 50.08 s; looked at, two shots start a little after their cut: the heart only begins to
 * glow at about 23 s, and the village is still dark for half a second after 36 s. Those two starts also give the captions
 * before them the time they need. A new video needs new numbers.
 */
export const ENDING_VIDEO_SHOT_STARTS: readonly number[] = [0, 10, 15.1, 23.2, 31.6, 36.5, 50.1];

export const ENDING_VIDEO: StoryVideo = {
  id: 'ending',
  src: ENDING_VIDEO_SRC,
  seconds: ENDING_VIDEO_SECONDS,
  shotStarts: ENDING_VIDEO_SHOT_STARTS,
  // The video's shots are shorter than the 3D film's: the captions come up sooner, and each still is a frame of the video.
  shotTiming: [
    { still: 4 }, // the Grinch dazed among the reindeer
    { still: 3.5 }, // Santa walks up with the present
    { still: 4, captionsAt: [0.2, 4.15] }, // the Grinch holds the present
    { still: 3 }, // the glowing heart
    { still: 2, captionsAt: [0.1] }, // the presents fly into the sleigh
    { still: 9 }, // the lit village and the fireworks
    { still: 3, captionsAt: [0.3, 4.5] }, // everyone before the tree
  ],
};

/**
 * The ending told by the video: the 3D film's shots and captions on the video's timing, with no sounds of its own. The
 * picture is the same whether the Grinch was beaten or only worn out; the first caption says which (GDD Q4).
 */
export function endingVideoScript(variant: EndingVariant): CinematicScript<EndingShotId> {
  return retimeForVideo(endingScript(variant), ENDING_VIDEO);
}
