import {
  BLEED_MM,
  CARD_MM,
  MODULE_MM,
  QR_ORIGIN_MM,
  SEAM_MM,
  SHEET_MARGIN_MM,
  SHEET_MM,
  tileName,
  tileOffsetOnSheet,
  tileRect,
  type Rect,
  type TileId,
} from './layout';
import { cardShapes, PAPER, type CardSpec, type Shape, type TextShape } from './drawing';

/**
 * SVG artwork of a card — as one picture of the whole card, or as the four A4 sheets that are printed, cut and joined.
 * Output is plain, dependency-free SVG; fonts are named, not embedded (the PDF build embeds them).
 */

export const LABEL_FONT_STACK =
  "'Mali','Fredoka','Noto Sans Thai','DejaVu Sans','Arial',sans-serif";
export const EMOJI_FONT_STACK =
  "'Noto Color Emoji','Apple Color Emoji','Segoe UI Emoji',sans-serif";

/** Millimetre values with at most 3 decimals, no trailing zeros. */
const n = (value: number): string => String(Math.round(value * 1000) / 1000);

const escapeXml = (text: string): string =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c] ?? c,
  );

/** Average advance of the label font, as a fraction of the font size (bold sans). */
const AVERAGE_ADVANCE = 0.62;

function textElement(t: TextShape): string {
  const family = t.family === 'emoji' ? EMOJI_FONT_STACK : LABEL_FONT_STACK;
  const estimated = [...t.text].length * t.size * AVERAGE_ADVANCE;
  const squeeze =
    t.maxWidth !== undefined && t.family === 'label' && estimated > t.maxWidth
      ? ` textLength="${n(t.maxWidth)}" lengthAdjust="spacingAndGlyphs"`
      : '';
  const turn = t.upsideDown ? ` transform="rotate(180 ${n(t.x)} ${n(t.y)})"` : '';
  return `<text x="${n(t.x)}" y="${n(t.y)}" font-family="${family}" font-size="${n(t.size)}" font-weight="${t.weight}" text-anchor="${t.anchor}" fill="${t.fill}"${squeeze}${turn}>${escapeXml(t.text)}</text>`;
}

/** Dark modules as one path; each horizontal run is a single rectangle, grown 0.02 mm so neighbours overlap (no hairlines). */
function qrPath(shape: Extract<Shape, { kind: 'qr' }>): string {
  const grow = 0.02;
  const parts: string[] = [];
  for (const [y, row] of shape.matrix.rows.entries()) {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) {
        x += 1;
        continue;
      }
      let end = x;
      while (end < row.length && row[end]) end += 1;
      const x0 = QR_ORIGIN_MM.x + x * MODULE_MM;
      const y0 = QR_ORIGIN_MM.y + y * MODULE_MM;
      const w = (end - x) * MODULE_MM + grow;
      parts.push(`M${n(x0)} ${n(y0)}h${n(w)}v${n(MODULE_MM + grow)}h${n(-w)}z`);
      x = end;
    }
  }
  return `<path d="${parts.join('')}" fill="#000000"/>`;
}

function shapeElement(shape: Shape): string {
  switch (shape.kind) {
    case 'qr':
      return qrPath(shape);
    case 'text':
      return textElement(shape);
    case 'rect': {
      const stroke = shape.stroke
        ? ` stroke="${shape.stroke.color}" stroke-width="${n(shape.stroke.width)}"`
        : '';
      const radius = shape.radius ? ` rx="${n(shape.radius)}" ry="${n(shape.radius)}"` : '';
      const opacity = shape.opacity !== undefined ? ` fill-opacity="${shape.opacity}"` : '';
      return `<rect x="${n(shape.x)}" y="${n(shape.y)}" width="${n(shape.w)}" height="${n(shape.h)}"${radius} fill="${shape.fill}"${opacity}${stroke}/>`;
    }
    case 'circle': {
      const stroke = shape.stroke
        ? ` stroke="${shape.stroke.color}" stroke-width="${n(shape.stroke.width)}"`
        : '';
      return `<circle cx="${n(shape.cx)}" cy="${n(shape.cy)}" r="${n(shape.r)}" fill="${shape.fill}"${stroke}/>`;
    }
  }
}

export interface SvgOptions {
  /** CSS to put in the SVG (e.g. `@font-face` rules the PDF build embeds). */
  css?: string;
}

function styleBlock(options: SvgOptions): string {
  return options.css ? `<style>${options.css}</style>` : '';
}

/** The whole assembled card, 396 × 570 mm, with a white background. */
export function renderCardSvg(spec: CardSpec, options: SvgOptions = {}): string {
  const body = cardShapes(spec).map(shapeElement).join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CARD_MM.width} ${CARD_MM.height}" ` +
    `width="${CARD_MM.width}mm" height="${CARD_MM.height}mm">${styleBlock(options)}` +
    `<rect width="${CARD_MM.width}" height="${CARD_MM.height}" fill="${PAPER}"/>${body}</svg>`
  );
}

/** Where the printed artwork of one sheet lies, in sheet millimetres (the inner edges include the bleed). */
export function pieceOnSheet(tile: TileId): Rect {
  const r = tileRect(tile);
  const o = tileOffsetOnSheet(tile);
  return {
    x0: r.x0 + o.x - (tile.col === 1 ? BLEED_MM : 0),
    y0: r.y0 + o.y - (tile.row === 1 ? BLEED_MM : 0),
    x1: r.x1 + o.x + (tile.col === 0 ? BLEED_MM : 0),
    y1: r.y1 + o.y + (tile.row === 0 ? BLEED_MM : 0),
  };
}

/** Sheet position of the two cut lines of a tile. */
export function cutLinesOnSheet(tile: TileId): { x: number; y: number } {
  return {
    x: tile.col === 0 ? SEAM_MM.x : SHEET_MARGIN_MM,
    y: tile.row === 0 ? SEAM_MM.y : SHEET_MARGIN_MM,
  };
}

const MARK = 'stroke="#000000" stroke-width="0.25" fill="none"';

function cutMarks(tile: TileId): string {
  const cut = cutLinesOnSheet(tile);
  const lines: string[] = [];
  const vTop = tile.row === 0 ? [6, 11] : [5.5, 9.5];
  const vBottom = tile.row === 0 ? [288.5, 292] : [286, 291];
  const hLeft = tile.col === 0 ? [6, 11] : [5.5, 9.5];
  const hRight = tile.col === 0 ? [201.5, 205] : [199, 204];
  for (const [a, b] of [vTop, vBottom]) {
    lines.push(
      `<line x1="${n(cut.x)}" y1="${n(a ?? 0)}" x2="${n(cut.x)}" y2="${n(b ?? 0)}" ${MARK}/>`,
    );
  }
  for (const [a, b] of [hLeft, hRight]) {
    lines.push(
      `<line x1="${n(a ?? 0)}" y1="${n(cut.y)}" x2="${n(b ?? 0)}" y2="${n(cut.y)}" ${MARK}/>`,
    );
  }
  return lines.join('');
}

const TILE_LABEL: Record<string, string> = {
  'top-left': 'บนซ้าย',
  'top-right': 'บนขวา',
  'bottom-left': 'ล่างซ้าย',
  'bottom-right': 'ล่างขวา',
};

/** Label and a 100 mm ruler in the margin that is cut off, so a wrong print scale is easy to spot. */
function sheetCaption(spec: CardSpec, tile: TileId, sheetNo: number): string {
  const y = tile.row === 0 ? 291 : 9;
  const label = `${spec.cardCode} ${spec.name} ${sheetNo}/4 ${TILE_LABEL[tileName(tile)] ?? ''}`;
  const rulerY = y - 1.2;
  const ruler =
    `<line x1="70" y1="${n(rulerY)}" x2="170" y2="${n(rulerY)}" ${MARK}/>` +
    `<line x1="70" y1="${n(y - 2.4)}" x2="70" y2="${n(y)}" ${MARK}/>` +
    `<line x1="170" y1="${n(y - 2.4)}" x2="170" y2="${n(y)}" ${MARK}/>`;
  return (
    `<text x="24" y="${y}" font-family="${LABEL_FONT_STACK}" font-size="2.8" fill="#000000">${escapeXml(label)}</text>` +
    ruler +
    `<text x="173" y="${y}" font-family="${LABEL_FONT_STACK}" font-size="2.8" fill="#000000">100 mm</text>`
  );
}

/**
 * One A4 sheet (portrait, 210 × 297 mm). Print at 100 % ("actual size"), cut along the marks, join the four sheets.
 * `sheetNo` is 1…4 in reading order.
 */
export function renderSheetSvg(spec: CardSpec, tile: TileId, options: SvgOptions = {}): string {
  const piece = pieceOnSheet(tile);
  const o = tileOffsetOnSheet(tile);
  const sheetNo = tile.row * 2 + tile.col + 1;
  const body = cardShapes(spec).map(shapeElement).join('');
  const clipId = `piece-${tile.col}${tile.row}`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SHEET_MM.width} ${SHEET_MM.height}" ` +
    `width="${SHEET_MM.width}mm" height="${SHEET_MM.height}mm">${styleBlock(options)}` +
    `<defs><clipPath id="${clipId}"><rect x="${n(piece.x0)}" y="${n(piece.y0)}" width="${n(piece.x1 - piece.x0)}" height="${n(piece.y1 - piece.y0)}"/></clipPath></defs>` +
    `<rect width="${SHEET_MM.width}" height="${SHEET_MM.height}" fill="${PAPER}"/>` +
    `<g clip-path="url(#${clipId})"><g transform="translate(${n(o.x)} ${n(o.y)})">` +
    `<rect width="${CARD_MM.width}" height="${CARD_MM.height}" fill="${PAPER}"/>${body}</g></g>` +
    cutMarks(tile) +
    sheetCaption(spec, tile, sheetNo) +
    `</svg>`
  );
}
