import { CARD_MM, MODULE_MM, QR_ORIGIN_MM } from './layout';
import {
  cardShapes,
  PAPER,
  type CardSpec,
  type CircleShape,
  type RectShape,
  type Shape,
  type TextShape,
} from './drawing';
import { glyphAspect, glyphStrokes } from './glyphs';

/**
 * A synthetic "ink model" of a card: the artwork rasterised straight from the shape list, in grey levels, with no
 * browser and no fonts. It is the stand-in for a scan of the printed card used by the vision tests and benchmarks.
 *
 * What it models faithfully: the QR symbol, the quiet zone, the four badges (ring + a stroke letter), the marker dots
 * and the panels. What it only approximates: text other than the badge letters and the team number — emoji and names
 * are drawn as flat grey blocks of the right size. That is enough: they sit well away from the symbol, and the real
 * artwork is checked separately (the print build decodes the actual PDF pages).
 */

export interface InkRaster {
  width: number;
  height: number;
  pxPerMm: number;
  /** 0 = black … 255 = white, row-major. */
  data: Uint8Array;
}

/** Rec. 601 luma of `#rrggbb`. */
export function lumaOf(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m || m[1] === undefined) throw new RangeError(`Not a #rrggbb colour: ${hex}`);
  const n = parseInt(m[1], 16);
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
}

type Sdf = (x: number, y: number) => number;

class Canvas {
  readonly width: number;
  readonly height: number;
  readonly data: Float32Array;
  constructor(
    readonly pxPerMm: number,
    widthMm: number,
    heightMm: number,
  ) {
    this.width = Math.ceil(widthMm * pxPerMm);
    this.height = Math.ceil(heightMm * pxPerMm);
    this.data = new Float32Array(this.width * this.height).fill(lumaOf(PAPER));
  }

  /** Paints `gray` wherever the signed distance (mm, negative inside) says so, anti-aliased over one pixel. */
  paint(
    sdf: Sdf,
    bbox: { x0: number; y0: number; x1: number; y1: number },
    gray: number,
    alpha: number,
  ): void {
    const s = this.pxPerMm;
    const px0 = Math.max(0, Math.floor(bbox.x0 * s) - 1);
    const py0 = Math.max(0, Math.floor(bbox.y0 * s) - 1);
    const px1 = Math.min(this.width, Math.ceil(bbox.x1 * s) + 1);
    const py1 = Math.min(this.height, Math.ceil(bbox.y1 * s) + 1);
    for (let py = py0; py < py1; py += 1) {
      for (let px = px0; px < px1; px += 1) {
        const d = sdf((px + 0.5) / s, (py + 0.5) / s);
        const cov = Math.min(1, Math.max(0, 0.5 - d * s)) * alpha;
        if (cov <= 0) continue;
        const i = py * this.width + px;
        this.data[i] = (this.data[i] ?? 255) * (1 - cov) + gray * cov;
      }
    }
  }
}

const boxSdf =
  (x0: number, y0: number, x1: number, y1: number): Sdf =>
  (x, y) => {
    const dx = Math.max(x0 - x, 0, x - x1);
    const dy = Math.max(y0 - y, 0, y - y1);
    if (dx > 0 || dy > 0) return Math.hypot(dx, dy);
    return -Math.min(x - x0, x1 - x, y - y0, y1 - y); // inside
  };

const circleSdf =
  (cx: number, cy: number, r: number): Sdf =>
  (x, y) =>
    Math.hypot(x - cx, y - cy) - r;

const segmentSdf =
  (ax: number, ay: number, bx: number, by: number, halfWidth: number): Sdf =>
  (x, y) => {
    const abx = bx - ax;
    const aby = by - ay;
    const t = Math.max(
      0,
      Math.min(1, ((x - ax) * abx + (y - ay) * aby) / (abx * abx + aby * aby || 1)),
    );
    return Math.hypot(x - (ax + t * abx), y - (ay + t * aby)) - halfWidth;
  };

function paintRect(c: Canvas, r: RectShape): void {
  const alpha = r.opacity ?? 1;
  const bbox = { x0: r.x, y0: r.y, x1: r.x + r.w, y1: r.y + r.h };
  c.paint(boxSdf(r.x, r.y, r.x + r.w, r.y + r.h), bbox, lumaOf(r.fill), alpha);
  if (r.stroke) {
    const half = r.stroke.width / 2;
    const outer = boxSdf(r.x - half, r.y - half, r.x + r.w + half, r.y + r.h + half);
    const inner = boxSdf(r.x + half, r.y + half, r.x + r.w - half, r.y + r.h - half);
    c.paint((x, y) => Math.max(outer(x, y), -inner(x, y)), bbox, lumaOf(r.stroke.color), 1);
  }
}

function paintCircle(c: Canvas, s: CircleShape): void {
  const bbox = { x0: s.cx - s.r - 4, y0: s.cy - s.r - 4, x1: s.cx + s.r + 4, y1: s.cy + s.r + 4 };
  c.paint(circleSdf(s.cx, s.cy, s.r), bbox, lumaOf(s.fill), 1);
  if (s.stroke) {
    const half = s.stroke.width / 2;
    c.paint(
      (x, y) => Math.abs(Math.hypot(x - s.cx, y - s.cy) - s.r) - half,
      bbox,
      lumaOf(s.stroke.color),
      1,
    );
  }
}

function paintStrokeText(c: Canvas, t: TextShape): void {
  const glyphH = t.size * 0.72; // cap height
  const strokeHalf = glyphH * 0.09;
  const chars = [...t.text];
  const gap = glyphH * 0.18;
  const widths = chars.map((ch) => glyphAspect(ch) * glyphH);
  const total = widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, chars.length - 1);
  let startX = t.anchor === 'middle' ? t.x - total / 2 : t.anchor === 'end' ? t.x - total : t.x;
  const top = t.y - glyphH;
  const gray = lumaOf(t.fill);
  for (const [i, ch] of chars.entries()) {
    const strokes = glyphStrokes(ch);
    const w = widths[i] ?? 0;
    if (strokes) {
      for (const line of strokes) {
        for (let k = 0; k + 1 < line.length; k += 1) {
          const a = line[k];
          const b = line[k + 1];
          if (!a || !b) continue;
          let ax = startX + a[0] * w;
          let ay = top + a[1] * glyphH;
          let bx = startX + b[0] * w;
          let by = top + b[1] * glyphH;
          if (t.upsideDown) {
            // turn the whole glyph 180° about the text anchor point
            ax = 2 * t.x - ax;
            bx = 2 * t.x - bx;
            ay = 2 * t.y - ay;
            by = 2 * t.y - by;
          }
          c.paint(
            segmentSdf(ax, ay, bx, by, strokeHalf),
            {
              x0: Math.min(ax, bx) - strokeHalf,
              y0: Math.min(ay, by) - strokeHalf,
              x1: Math.max(ax, bx) + strokeHalf,
              y1: Math.max(ay, by) + strokeHalf,
            },
            gray,
            1,
          );
        }
      }
    }
    startX += w + gap;
  }
}

/** Anything without a stroke outline becomes a flat block of roughly the right size and tone. */
function paintBlockText(c: Canvas, t: TextShape): void {
  const isEmoji = t.family === 'emoji';
  const width = Math.min(
    t.maxWidth ?? Number.POSITIVE_INFINITY,
    [...t.text].length * t.size * (isEmoji ? 1 : 0.6),
  );
  const height = t.size * (isEmoji ? 0.82 : 0.72);
  let x0 = t.anchor === 'middle' ? t.x - width / 2 : t.anchor === 'end' ? t.x - width : t.x;
  let y0 = isEmoji ? t.y - height * 0.85 : t.y - height;
  if (t.upsideDown) {
    x0 = 2 * t.x - (x0 + width);
    y0 = 2 * t.y - (y0 + height);
  }
  const gray = isEmoji ? 150 : 90;
  c.paint(
    boxSdf(x0, y0, x0 + width, y0 + height),
    { x0, y0, x1: x0 + width, y1: y0 + height },
    gray,
    isEmoji ? 0.9 : 0.75,
  );
}

function paintShape(c: Canvas, shape: Shape): void {
  switch (shape.kind) {
    case 'rect':
      paintRect(c, shape);
      return;
    case 'circle':
      paintCircle(c, shape);
      return;
    case 'qr': {
      for (const [y, row] of shape.matrix.rows.entries()) {
        for (const [x, dark] of row.entries()) {
          if (!dark) continue;
          paintModule(c, x, y);
        }
      }
      return;
    }
    case 'text':
      if (shape.role === 'badge-letter' || shape.role === 'panel-number') paintStrokeText(c, shape);
      else paintBlockText(c, shape);
      return;
  }
}

function paintModule(c: Canvas, mx: number, my: number): void {
  const x0 = QR_ORIGIN_MM.x + mx * MODULE_MM;
  const y0 = QR_ORIGIN_MM.y + my * MODULE_MM;
  c.paint(
    boxSdf(x0, y0, x0 + MODULE_MM, y0 + MODULE_MM),
    { x0, y0, x1: x0 + MODULE_MM, y1: y0 + MODULE_MM },
    0,
    1,
  );
}

/**
 * Rasterises a whole card (396 × 570 mm) at `pxPerMm` pixels per millimetre. `shapes` replaces the card's own
 * artwork — the tests use it to build deliberately faulty cards (a QR sticker pasted on turned).
 */
export function renderInkRaster(
  spec: CardSpec,
  pxPerMm = 3,
  shapes: readonly Shape[] = cardShapes(spec),
): InkRaster {
  const canvas = new Canvas(pxPerMm, CARD_MM.width, CARD_MM.height);
  for (const shape of shapes) paintShape(canvas, shape);
  const data = new Uint8Array(canvas.data.length);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.round(canvas.data[i] ?? 255);
  return { width: canvas.width, height: canvas.height, pxPerMm, data };
}

/** Grey level at card position (x, y) in millimetres, bilinear; paper white outside the card. */
export function sampleInk(raster: InkRaster, xMm: number, yMm: number): number {
  const fx = xMm * raster.pxPerMm - 0.5;
  const fy = yMm * raster.pxPerMm - 0.5;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const at = (x: number, y: number): number =>
    x < 0 || y < 0 || x >= raster.width || y >= raster.height
      ? 255
      : (raster.data[y * raster.width + x] ?? 255);
  const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
  const bottom = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
  return top * (1 - ty) + bottom * ty;
}
