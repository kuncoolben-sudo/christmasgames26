import jsQR from 'jsqr';
import { grayToRgba, toGray, type GrayImage } from '../luma';
import type { ImageDataLike, Point, QrDecoder, Quad, RawSymbol } from '../types';

/**
 * The pure-JavaScript fallback (jsQR). It is used when the WebAssembly decoder cannot start — an old browser, a
 * blocked `wasm-unsafe-eval`, a failed download — and in tests as an independent cross-check.
 *
 * jsQR on its own is brittle in exactly the conditions a classroom has: it fails outright under sensor noise
 * (its binariser has no smoothing) and on symbols whose modules are very large in the image. Two steps make it
 * usable: a 3 × 3 smoothing pass before decoding, and retrying at half and quarter size when the first try fails.
 */
export interface JsqrDecoderOptions {
  /** Retry at smaller scales when the full-size frame does not decode. Default [2, 4]. */
  downscaleFactors?: readonly number[];
}

/** 3 × 3 box blur, separable, with clamped borders. */
export function boxBlur3(src: GrayImage): GrayImage {
  const { width, height, data } = src;
  const tmp = new Uint16Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * width;
    for (let x = 0; x < width; x += 1) {
      const l = data[row + (x > 0 ? x - 1 : 0)] ?? 0;
      const c = data[row + x] ?? 0;
      const r = data[row + (x < width - 1 ? x + 1 : x)] ?? 0;
      tmp[row + x] = l + c + r;
    }
  }
  const out = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y += 1) {
    const up = (y > 0 ? y - 1 : 0) * width;
    const mid = y * width;
    const down = (y < height - 1 ? y + 1 : y) * width;
    for (let x = 0; x < width; x += 1) {
      out[mid + x] = ((tmp[up + x] ?? 0) + (tmp[mid + x] ?? 0) + (tmp[down + x] ?? 0)) / 9;
    }
  }
  return { data: out, width, height };
}

/** Averages `factor` × `factor` blocks. */
export function downscaleGray(src: GrayImage, factor: number): GrayImage {
  const width = Math.floor(src.width / factor);
  const height = Math.floor(src.height / factor);
  const out = new Uint8ClampedArray(width * height);
  const area = factor * factor;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let sum = 0;
      for (let dy = 0; dy < factor; dy += 1) {
        const row = (y * factor + dy) * src.width + x * factor;
        for (let dx = 0; dx < factor; dx += 1) sum += src.data[row + dx] ?? 0;
      }
      out[y * width + x] = sum / area;
    }
  }
  return { data: out, width, height };
}

function scalePoint(p: Point, factor: number): Point {
  return { x: p.x * factor, y: p.y * factor };
}

function decodeOnce(gray: GrayImage, factor: number, maxSymbols: number): RawSymbol[] {
  const work: GrayImage = { data: gray.data.slice(), width: gray.width, height: gray.height };
  const rgba = grayToRgba(work);
  const found: RawSymbol[] = [];
  while (found.length < maxSymbols) {
    const hit = jsQR(rgba.data, rgba.width, rgba.height, { inversionAttempts: 'dontInvert' });
    if (!hit) break;
    const loc = hit.location;
    const quad: Quad = {
      tl: scalePoint(loc.topLeftCorner, factor),
      tr: scalePoint(loc.topRightCorner, factor),
      br: scalePoint(loc.bottomRightCorner, factor),
      bl: scalePoint(loc.bottomLeftCorner, factor),
    };
    found.push({ text: hit.data, quad, decoder: 'jsqr', mirrored: false });
    // jsQR reports one symbol per call: paint this one white and look again for the next card.
    const xs = [
      loc.topLeftCorner.x,
      loc.topRightCorner.x,
      loc.bottomRightCorner.x,
      loc.bottomLeftCorner.x,
    ];
    const ys = [
      loc.topLeftCorner.y,
      loc.topRightCorner.y,
      loc.bottomRightCorner.y,
      loc.bottomLeftCorner.y,
    ];
    const pad =
      Math.max(...xs) - Math.min(...xs) > 0 ? (Math.max(...xs) - Math.min(...xs)) * 0.1 : 4;
    const x0 = Math.max(0, Math.floor(Math.min(...xs) - pad));
    const x1 = Math.min(rgba.width - 1, Math.ceil(Math.max(...xs) + pad));
    const y0 = Math.max(0, Math.floor(Math.min(...ys) - pad));
    const y1 = Math.min(rgba.height - 1, Math.ceil(Math.max(...ys) + pad));
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const i = (y * rgba.width + x) * 4;
        rgba.data[i] = 255;
        rgba.data[i + 1] = 255;
        rgba.data[i + 2] = 255;
      }
    }
  }
  return found;
}

export function createJsqrDecoder(options: JsqrDecoderOptions = {}): QrDecoder {
  const factors = options.downscaleFactors ?? [2, 4];
  return {
    name: 'jsqr',
    decode(frame: ImageDataLike, maxSymbols: number): Promise<RawSymbol[]> {
      const smooth = boxBlur3(toGray(frame));
      let found = decodeOnce(smooth, 1, maxSymbols);
      for (const factor of factors) {
        if (found.length > 0 || smooth.width / factor < 160) break;
        found = decodeOnce(downscaleGray(smooth, factor), factor, maxSymbols);
      }
      return Promise.resolve(found);
    },
  };
}
