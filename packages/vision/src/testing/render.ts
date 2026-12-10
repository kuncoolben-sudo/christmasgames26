import { applyHomography, jacobianAt, type Mat3 } from '../geometry';
import type { ImageDataLike, Point } from '../types';
import { invertHomography, planeToImage, type CameraModel, type PlanePose } from './camera';
import { createRng } from './rng';
import { sampleMip, type MipRaster } from './raster';

/** One flat thing in the scene: a card, a poster. */
export interface SceneItem {
  raster: MipRaster;
  pose: PlanePose;
  /** The point of the item the pose's rotations turn about (millimetres from its top-left corner). */
  pivotMm: Point;
  /**
   * A hairline gap along the seams of a card made of four sheets: strips this wide (mm) are painted `seamShade`
   * along x = `seamMm.x` and y = `seamMm.y`, as the board or tape behind shows through a join that is not perfect.
   */
  seam?: { gapMm: number; shade: number; atMm: Point };
}

export interface Glare {
  /** Centre and radius (image pixels) of a soft bright patch, e.g. a window reflecting off glossy paper. */
  center: Point;
  radiusPx: number;
  /** Grey levels added at the centre (before clipping). */
  strength: number;
}

export interface Shadow {
  /** Pixels on one side of this line are darkened: the line passes through `point` with this direction (degrees). */
  point: Point;
  angleDeg: number;
  /** Width of the soft edge (pixels). */
  softnessPx: number;
  /** Brightness multiplier on the dark side (0 = black … 1 = none). */
  factor: number;
}

/** A thing in front of the card in the image — a thumb, a sleeve, a strip of tape — painted over everything. */
export interface Occluder {
  shape: 'ellipse' | 'rect';
  center: Point;
  /** Half-width and half-height in pixels, before rotation. */
  halfWidthPx: number;
  halfHeightPx: number;
  angleDeg: number;
  /** Grey level of the occluder (skin and sleeves are mid-greys). */
  level: number;
}

export interface Degradation {
  /** Lens blur, Gaussian sigma in pixels (applied after the scene is shaded, before noise). */
  blurPx?: number;
  /** Straight-line smear, as from a moving hand: length in pixels along the given direction. */
  motion?: { lengthPx: number; angleDeg: number };
  occluders?: Occluder[];
  /** Sensor noise, standard deviation in grey levels. */
  noise?: number;
  /** Contrast about mid-grey (1 = unchanged) and brightness offset, applied last. */
  gain?: number;
  bias?: number;
  glare?: Glare;
  shadow?: Shadow;
  seed?: number;
}

export interface SceneSpec {
  camera: CameraModel;
  items: SceneItem[];
  /** Background grey level (default 120) and a gentle top-to-bottom ramp added to it. */
  background?: { level?: number; ramp?: number };
  degradation?: Degradation;
  /** Sub-samples per pixel along each axis (default 2). */
  supersample?: number;
}

export interface RenderedScene {
  frame: ImageDataLike;
  /** Image-from-plane homography of every item, in the order given. */
  homographies: Mat3[];
}

function gaussianBlur(
  src: Float32Array,
  width: number,
  height: number,
  sigma: number,
): Float32Array {
  const radius = Math.max(1, Math.ceil(sigma * 3));
  const kernel = new Float32Array(radius * 2 + 1);
  let sum = 0;
  for (let i = -radius; i <= radius; i += 1) {
    const v = Math.exp(-(i * i) / (2 * sigma * sigma));
    kernel[i + radius] = v;
    sum += v;
  }
  for (let i = 0; i < kernel.length; i += 1) kernel[i] = (kernel[i] ?? 0) / sum;
  const tmp = new Float32Array(width * height);
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let acc = 0;
      for (let i = -radius; i <= radius; i += 1) {
        const xx = Math.min(width - 1, Math.max(0, x + i));
        acc += (src[y * width + xx] ?? 0) * (kernel[i + radius] ?? 0);
      }
      tmp[y * width + x] = acc;
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let acc = 0;
      for (let i = -radius; i <= radius; i += 1) {
        const yy = Math.min(height - 1, Math.max(0, y + i));
        acc += (tmp[yy * width + x] ?? 0) * (kernel[i + radius] ?? 0);
      }
      out[y * width + x] = acc;
    }
  }
  return out;
}

/** Averages the image along a straight line (a box kernel `lengthPx` long), with bilinear taps. */
function motionBlur(
  src: Float32Array,
  width: number,
  height: number,
  motion: { lengthPx: number; angleDeg: number },
): Float32Array {
  const taps = Math.max(2, Math.ceil(motion.lengthPx) + 1);
  const dx = Math.cos((motion.angleDeg * Math.PI) / 180);
  const dy = Math.sin((motion.angleDeg * Math.PI) / 180);
  const at = (x: number, y: number): number => {
    const cx = x < 0 ? 0 : x > width - 1 ? width - 1 : x;
    const cy = y < 0 ? 0 : y > height - 1 ? height - 1 : y;
    const x0 = Math.floor(cx);
    const y0 = Math.floor(cy);
    const x1 = Math.min(width - 1, x0 + 1);
    const y1 = Math.min(height - 1, y0 + 1);
    const tx = cx - x0;
    const ty = cy - y0;
    const top = (src[y0 * width + x0] ?? 0) * (1 - tx) + (src[y0 * width + x1] ?? 0) * tx;
    const bottom = (src[y1 * width + x0] ?? 0) * (1 - tx) + (src[y1 * width + x1] ?? 0) * tx;
    return top * (1 - ty) + bottom * ty;
  };
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let acc = 0;
      for (let k = 0; k < taps; k += 1) {
        const t = (k / (taps - 1) - 0.5) * motion.lengthPx;
        acc += at(x + dx * t, y + dy * t);
      }
      out[y * width + x] = acc / taps;
    }
  }
  return out;
}

/**
 * Renders what a phone camera would record of the scene: perspective projection of every item through a pinhole
 * camera, area-averaged sampling (supersampling + mip levels), then shading, optical blur, sensor noise, gain and
 * 8-bit quantisation — in that physical order. Deterministic for a given `degradation.seed`.
 */
export function renderScene(spec: SceneSpec): RenderedScene {
  const { camera, items } = spec;
  const { width, height } = camera;
  const ss = Math.max(1, Math.floor(spec.supersample ?? 2));
  const level = spec.background?.level ?? 120;
  const ramp = spec.background?.ramp ?? 0;

  const lum = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const v = level + ramp * (y / height - 0.5);
    lum.fill(v, y * width, (y + 1) * width);
  }

  const homographies: Mat3[] = [];
  for (const item of items) {
    const h = planeToImage(camera, item.pose, item.pivotMm);
    homographies.push(h);
    const inv = invertHomography(h);
    const w = item.raster.widthMm;
    const hh = item.raster.heightMm;

    // Bounding box of the projected rectangle, to avoid visiting the whole frame.
    const corners = [
      applyHomography(h, { x: 0, y: 0 }),
      applyHomography(h, { x: w, y: 0 }),
      applyHomography(h, { x: w, y: hh }),
      applyHomography(h, { x: 0, y: hh }),
    ];
    const x0 = Math.max(0, Math.floor(Math.min(...corners.map((c) => c.x))) - 1);
    const x1 = Math.min(width - 1, Math.ceil(Math.max(...corners.map((c) => c.x))) + 1);
    const y0 = Math.max(0, Math.floor(Math.min(...corners.map((c) => c.y))) - 1);
    const y1 = Math.min(height - 1, Math.ceil(Math.max(...corners.map((c) => c.y))) + 1);

    for (let v = y0; v <= y1; v += 1) {
      for (let u = x0; u <= x1; u += 1) {
        // Footprint of this pixel on the item, from the local scale of the inverse map.
        const jac = jacobianAt(inv, { x: u + 0.5, y: v + 0.5 });
        const mmPerPx = Math.sqrt(Math.abs(jac.a * jac.d - jac.b * jac.c));
        const under = lum[v * width + u] ?? level;
        let acc = 0;
        for (let sy = 0; sy < ss; sy += 1) {
          for (let sx = 0; sx < ss; sx += 1) {
            const uu = u + (sx + 0.5) / ss;
            const vv = v + (sy + 0.5) / ss;
            const den = inv[6] * uu + inv[7] * vv + inv[8];
            if (!(den > 0)) {
              acc += under;
              continue;
            }
            const x = (inv[0] * uu + inv[1] * vv + inv[2]) / den;
            const y = (inv[3] * uu + inv[4] * vv + inv[5]) / den;
            if (x < 0 || y < 0 || x >= w || y >= hh) {
              acc += under;
              continue;
            }
            const seam = item.seam;
            if (
              seam &&
              (Math.abs(x - seam.atMm.x) < seam.gapMm / 2 ||
                Math.abs(y - seam.atMm.y) < seam.gapMm / 2)
            ) {
              acc += seam.shade;
              continue;
            }
            acc += sampleMip(item.raster, x, y, mmPerPx);
          }
        }
        lum[v * width + u] = acc / (ss * ss);
      }
    }
  }

  const deg = spec.degradation ?? {};

  for (const o of deg.occluders ?? []) {
    const cos = Math.cos((o.angleDeg * Math.PI) / 180);
    const sin = Math.sin((o.angleDeg * Math.PI) / 180);
    const reach = Math.hypot(o.halfWidthPx, o.halfHeightPx) + 2;
    const x0 = Math.max(0, Math.floor(o.center.x - reach));
    const x1 = Math.min(width - 1, Math.ceil(o.center.x + reach));
    const y0 = Math.max(0, Math.floor(o.center.y - reach));
    const y1 = Math.min(height - 1, Math.ceil(o.center.y + reach));
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const dx = x + 0.5 - o.center.x;
        const dy = y + 0.5 - o.center.y;
        const lx = (dx * cos + dy * sin) / o.halfWidthPx;
        const ly = (-dx * sin + dy * cos) / o.halfHeightPx;
        const inside =
          o.shape === 'ellipse' ? lx * lx + ly * ly <= 1 : Math.abs(lx) <= 1 && Math.abs(ly) <= 1;
        if (inside) lum[y * width + x] = o.level;
      }
    }
  }

  // Lighting: a soft shadow edge (multiplicative) and a glare patch (additive).
  if (deg.shadow) {
    const { point, angleDeg, softnessPx, factor } = deg.shadow;
    const nx = -Math.sin((angleDeg * Math.PI) / 180);
    const ny = Math.cos((angleDeg * Math.PI) / 180);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const side = ((x - point.x) * nx + (y - point.y) * ny) / Math.max(1e-6, softnessPx);
        const t = 1 / (1 + Math.exp(-side)); // 0 on the lit side, 1 on the dark side
        lum[y * width + x] = (lum[y * width + x] ?? 0) * (1 - t * (1 - factor));
      }
    }
  }
  if (deg.glare) {
    const { center, radiusPx, strength } = deg.glare;
    const x0 = Math.max(0, Math.floor(center.x - radiusPx * 3));
    const x1 = Math.min(width - 1, Math.ceil(center.x + radiusPx * 3));
    const y0 = Math.max(0, Math.floor(center.y - radiusPx * 3));
    const y1 = Math.min(height - 1, Math.ceil(center.y + radiusPx * 3));
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const d2 = (x - center.x) ** 2 + (y - center.y) ** 2;
        lum[y * width + x] =
          (lum[y * width + x] ?? 0) + strength * Math.exp(-d2 / (2 * radiusPx * radiusPx));
      }
    }
  }

  const smeared =
    deg.motion && deg.motion.lengthPx > 0 ? motionBlur(lum, width, height, deg.motion) : lum;
  const blurred =
    deg.blurPx && deg.blurPx > 0 ? gaussianBlur(smeared, width, height, deg.blurPx) : smeared;

  const rng = createRng(deg.seed ?? 1);
  const gain = deg.gain ?? 1;
  const bias = deg.bias ?? 0;
  const noise = deg.noise ?? 0;
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0, p = 0; i < width * height; i += 1, p += 4) {
    let g = ((blurred[i] ?? 0) - 128) * gain + 128 + bias;
    if (noise > 0) g += rng.gauss() * noise;
    rgba[p] = g;
    rgba[p + 1] = g;
    rgba[p + 2] = g;
    rgba[p + 3] = 255;
  }
  return { frame: { data: rgba, width, height }, homographies };
}
