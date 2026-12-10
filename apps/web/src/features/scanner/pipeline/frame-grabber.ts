import type { FramePixels } from '../vision/vision-client';

/** Copies the picture currently shown by a `<video>` into RGBA bytes the vision worker can read. */
export interface FrameGrabber {
  /**
   * Returns the current frame scaled down (never up) so its longer side is at most `maxLongSide`, or `null` when the
   * video has no picture yet. The returned buffer is the caller's to hand over to the worker.
   */
  grab(video: GrabbableVideo, maxLongSide: number): FramePixels | null;
}

/** The part of `HTMLVideoElement` the grabber reads. */
export interface GrabbableVideo {
  readonly videoWidth: number;
  readonly videoHeight: number;
  readonly readyState: number;
}

/** `HTMLMediaElement.HAVE_CURRENT_DATA`: at least one frame is available. */
const HAVE_CURRENT_DATA = 2;

export function createFrameGrabber(
  createCanvas: () => HTMLCanvasElement = () => document.createElement('canvas'),
): FrameGrabber {
  let canvas: HTMLCanvasElement | null = null;
  let context: CanvasRenderingContext2D | null = null;

  return {
    grab(video, maxLongSide) {
      const sourceWidth = video.videoWidth;
      const sourceHeight = video.videoHeight;
      if (sourceWidth === 0 || sourceHeight === 0 || video.readyState < HAVE_CURRENT_DATA) {
        return null;
      }
      const scale = Math.min(1, maxLongSide / Math.max(sourceWidth, sourceHeight));
      const width = Math.max(1, Math.round(sourceWidth * scale));
      const height = Math.max(1, Math.round(sourceHeight * scale));

      canvas ??= createCanvas();
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        context = null;
      }
      // `willReadFrequently` keeps the canvas in main memory: we read every frame back, so a GPU canvas would be slower.
      context ??= canvas.getContext('2d', { willReadFrequently: true });
      if (!context) return null;

      context.drawImage(video as unknown as CanvasImageSource, 0, 0, width, height);
      const image = context.getImageData(0, 0, width, height);
      return { width, height, pixels: image.data.buffer as ArrayBuffer };
    },
  };
}
