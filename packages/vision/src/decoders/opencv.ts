import type { Enhancer, EnhancedFrame } from '../engine';
import { grayToRgba, toGray, type GrayImage } from '../luma';
import type { ImageDataLike } from '../types';

/**
 * The "rescue" stage, built on OpenCV.js. It does not decode anything itself: when the plain frame yields no card it
 * produces cleaned-up copies of the frame for the main decoder to try again. OpenCV.js is large (about 13 MB, 3.7 MB
 * compressed) so the host loads it lazily — only after the scanner has been pointed at something for a while without
 * reading it — and passes the loaded module in through `loadOpenCv`.
 *
 * Only the handful of OpenCV functions used here are described below, instead of importing the library's very large
 * generated typings: this keeps the engine buildable (and testable) without it.
 */
export interface CvMat {
  readonly rows: number;
  readonly cols: number;
  readonly data: Uint8Array;
  delete(): void;
}

export interface CvApi {
  Mat: new (rows?: number, cols?: number, type?: number) => CvMat;
  Size: new (width: number, height: number) => unknown;
  CV_8UC1: number;
  BORDER_DEFAULT: number;
  INTER_CUBIC: number;
  GaussianBlur(
    src: CvMat,
    dst: CvMat,
    ksize: unknown,
    sigmaX: number,
    sigmaY?: number,
    borderType?: number,
  ): void;
  addWeighted(a: CvMat, alpha: number, b: CvMat, beta: number, gamma: number, dst: CvMat): void;
  resize(
    src: CvMat,
    dst: CvMat,
    dsize: unknown,
    fx?: number,
    fy?: number,
    interpolation?: number,
  ): void;
}

/**
 * The ways a frame can be cleaned up, in the order they are tried.
 *  - `sharp`: unsharp mask, which gives back the edge contrast that blur took away;
 *  - `up2`: enlarge 2× (cubic) and sharpen, for symbols so small that the decoder runs out of pixels.
 * Measured on synthetic frames (docs/PHASE2_REPORT.md §3): together they read symbols of 2–3 pixels per module that
 * the plain decoder misses once there is about a pixel of blur. Two other cleanups — dividing out the lighting
 * (`flat`) and stronger sharpening / 3× enlargement — made no measurable difference and were dropped. None of them
 * can undo motion blur.
 */
export type EnhancementName = 'sharp' | 'up2';

export interface OpenCvEnhancerOptions {
  loadOpenCv: () => Promise<CvApi>;
  /** Which cleanups to try, in order. Default `['sharp', 'up2']`. */
  variants?: readonly EnhancementName[];
}

function toMat(cv: CvApi, gray: GrayImage): CvMat {
  const mat = new cv.Mat(gray.height, gray.width, cv.CV_8UC1);
  mat.data.set(gray.data);
  return mat;
}

function fromMat(mat: CvMat): GrayImage {
  return { data: Uint8ClampedArray.from(mat.data), width: mat.cols, height: mat.rows };
}

/** Unsharp mask: `src + k · (src − blur(src, sigma))`, which restores the edge contrast that blur took away. */
function sharpen(cv: CvApi, src: CvMat, sigma: number, amount: number): CvMat {
  const blur = new cv.Mat();
  const out = new cv.Mat();
  try {
    cv.GaussianBlur(src, blur, new cv.Size(0, 0), sigma, sigma, cv.BORDER_DEFAULT);
    cv.addWeighted(src, 1 + amount, blur, -amount, 0, out);
    return out;
  } finally {
    blur.delete();
  }
}

export function createOpenCvEnhancer(options: OpenCvEnhancerOptions): Enhancer {
  const names = options.variants ?? (['sharp', 'up2'] as const);
  let loaded: Promise<CvApi> | null = null;
  const load = (): Promise<CvApi> => {
    loaded ??= options.loadOpenCv();
    loaded.catch(() => {
      loaded = null;
    });
    return loaded;
  };

  return {
    name: 'opencv',
    async *variants(frame: ImageDataLike): AsyncGenerator<EnhancedFrame> {
      const cv = await load();
      const source = toMat(cv, toGray(frame));
      try {
        for (const name of names) {
          let result: CvMat;
          let scale = 1;
          if (name === 'sharp') {
            result = sharpen(cv, source, 1.2, 2);
          } else {
            const big = new cv.Mat();
            try {
              cv.resize(
                source,
                big,
                new cv.Size(source.cols * 2, source.rows * 2),
                0,
                0,
                cv.INTER_CUBIC,
              );
              result = sharpen(cv, big, 1.8, 1.5);
            } finally {
              big.delete();
            }
            scale = 2;
          }
          try {
            yield { frame: grayToRgba(fromMat(result)), scale, label: name };
          } finally {
            result.delete();
          }
        }
      } finally {
        source.delete();
      }
    },
  };
}
