import type { ImageDataLike, Point } from './types';

/** One grey level per pixel, row-major. 0 = black … 255 = white. */
export interface GrayImage {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;
}

/** RGBA → grey (Rec. 601 weights, integer arithmetic). */
export function toGray(frame: ImageDataLike): GrayImage {
  const { data, width, height } = frame;
  const out = new Uint8ClampedArray(width * height);
  for (let i = 0, p = 0; i < out.length; i += 1, p += 4) {
    out[i] = ((data[p] ?? 0) * 77 + (data[p + 1] ?? 0) * 150 + (data[p + 2] ?? 0) * 29) >> 8;
  }
  return { data: out, width, height };
}

/** Grey → RGBA (opaque), for decoders that insist on colour input. */
export function grayToRgba(gray: GrayImage): ImageDataLike {
  const rgba = new Uint8ClampedArray(gray.width * gray.height * 4);
  for (let i = 0, p = 0; i < gray.data.length; i += 1, p += 4) {
    const v = gray.data[i] ?? 0;
    rgba[p] = v;
    rgba[p + 1] = v;
    rgba[p + 2] = v;
    rgba[p + 3] = 255;
  }
  return { data: rgba, width: gray.width, height: gray.height };
}

/**
 * Bilinear grey level at (x, y). Coordinates follow the decoders: pixel (i, j) covers [i, i+1) × [j, j+1), so its
 * centre is (i + 0.5, j + 0.5). Positions outside the image are clamped to the border — callers that care whether a
 * position is inside must check `insideImage` first.
 */
export function sampleGray(img: GrayImage, x: number, y: number): number {
  const fx = x - 0.5;
  const fy = y - 0.5;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const { width, height, data } = img;
  const at = (xx: number, yy: number): number => {
    const cx = xx < 0 ? 0 : xx >= width ? width - 1 : xx;
    const cy = yy < 0 ? 0 : yy >= height ? height - 1 : yy;
    return data[cy * width + cx] ?? 0;
  };
  const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
  const bottom = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
  return top * (1 - ty) + bottom * ty;
}

export function insideImage(img: { width: number; height: number }, p: Point, margin = 0): boolean {
  return p.x >= margin && p.y >= margin && p.x <= img.width - margin && p.y <= img.height - margin;
}

/** Mean grey level over a disc of `radiusPx` around `centre`: the middle sample plus one ring of eight. */
export function meanOverDisc(img: GrayImage, centre: Point, radiusPx: number): number {
  const r = Math.max(0.5, radiusPx);
  let sum = sampleGray(img, centre.x, centre.y) * 2;
  let weight = 2;
  for (let k = 0; k < 8; k += 1) {
    const a = (k * Math.PI) / 4;
    const ring = k % 2 === 0 ? 0.55 : 0.8;
    sum += sampleGray(img, centre.x + Math.cos(a) * r * ring, centre.y + Math.sin(a) * r * ring);
    weight += 1;
  }
  return sum / weight;
}

/** The median of a short list (the list is copied, not sorted in place). */
export function median(values: readonly number[]): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1
    ? (sorted[mid] ?? 0)
    : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}
