/**
 * A picture of something flat (a card, a poster) with a known size in millimetres, prepared for being looked at from
 * any distance: a pyramid of ever smaller copies, so a card seen from four metres is sampled from a copy that is
 * already averaged down to about the right size — the same thing a camera's pixel area does, without aliasing.
 */
export interface MipRaster {
  readonly widthMm: number;
  readonly heightMm: number;
  /** Pixels per millimetre of level 0. */
  readonly pxPerMm: number;
  /** Level 0 is full size; each following level is half the width and height. */
  readonly levels: readonly { width: number; height: number; data: Float32Array }[];
}

export interface FlatRaster {
  width: number;
  height: number;
  pxPerMm: number;
  /** 0 = black … 255 = white, row-major. */
  data: ArrayLike<number>;
}

export function buildMipRaster(source: FlatRaster, maxLevels = 8): MipRaster {
  const base = new Float32Array(source.width * source.height);
  for (let i = 0; i < base.length; i += 1) base[i] = source.data[i] ?? 255;
  const levels: { width: number; height: number; data: Float32Array }[] = [
    { width: source.width, height: source.height, data: base },
  ];
  while (levels.length < maxLevels) {
    const prev = levels[levels.length - 1];
    if (!prev || prev.width < 4 || prev.height < 4) break;
    const width = prev.width >> 1;
    const height = prev.height >> 1;
    const data = new Float32Array(width * height);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const a = y * 2 * prev.width + x * 2;
        data[y * width + x] =
          ((prev.data[a] ?? 0) +
            (prev.data[a + 1] ?? 0) +
            (prev.data[a + prev.width] ?? 0) +
            (prev.data[a + prev.width + 1] ?? 0)) /
          4;
      }
    }
    levels.push({ width, height, data });
  }
  return {
    widthMm: source.width / source.pxPerMm,
    heightMm: source.height / source.pxPerMm,
    pxPerMm: source.pxPerMm,
    levels,
  };
}

/** Bilinear sample of one pyramid level at a position in millimetres; paper white outside the picture. */
function sampleLevel(r: MipRaster, level: number, xMm: number, yMm: number): number {
  const l = r.levels[level];
  if (!l) return 255;
  const s = r.pxPerMm / (1 << level);
  const fx = xMm * s - 0.5;
  const fy = yMm * s - 0.5;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const at = (x: number, y: number): number => {
    const cx = x < 0 ? 0 : x >= l.width ? l.width - 1 : x;
    const cy = y < 0 ? 0 : y >= l.height ? l.height - 1 : y;
    return l.data[cy * l.width + cx] ?? 255;
  };
  const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
  const bottom = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
  return top * (1 - ty) + bottom * ty;
}

/**
 * Trilinear sample: `mmPerPx` is how many millimetres of the picture one output pixel covers (the footprint), which
 * picks the blend of two pyramid levels.
 */
export function sampleMip(r: MipRaster, xMm: number, yMm: number, mmPerPx: number): number {
  const lod = Math.log2(Math.max(1e-6, mmPerPx * r.pxPerMm));
  if (lod <= 0) return sampleLevel(r, 0, xMm, yMm);
  const top = r.levels.length - 1;
  if (lod >= top) return sampleLevel(r, top, xMm, yMm);
  const lo = Math.floor(lod);
  const t = lod - lo;
  return sampleLevel(r, lo, xMm, yMm) * (1 - t) + sampleLevel(r, lo + 1, xMm, yMm) * t;
}
