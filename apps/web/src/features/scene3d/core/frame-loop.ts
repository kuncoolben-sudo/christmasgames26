import { hasArea, type ElementSize } from '../../../lib/use-element-size';

/** How a canvas draws: every frame, only when something changes, or not at all. */
export type FrameLoop = 'always' | 'demand' | 'never';

/**
 * A canvas with no room to be seen in draws nothing. Left alone it would carry on, hidden and with nothing to hold its
 * frames back, and ask a slow graphics driver for sixty a second: the driver's queue grows without end, and when the
 * window has its size again the page waits for the whole backlog (half a minute with the software renderer of the
 * end-to-end run) — frozen, and the projector's link to the game drops meanwhile. It happened when the sound buttons made
 * the header of a very small window taller than the window, which left the scene no height at all.
 */
export function frameLoopFor({
  animate,
  size,
}: {
  /** Whether the scene moves (`always`), or only changes now and then (`demand`). */
  animate: boolean;
  /** The size of the element around the canvas. */
  size: ElementSize;
}): FrameLoop {
  if (!hasArea(size)) return 'never';
  return animate ? 'always' : 'demand';
}
