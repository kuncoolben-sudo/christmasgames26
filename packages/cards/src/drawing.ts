import { OPTION_KEYS, encodeCardPayload, type OptionKey } from '@reindeer/shared';
import { BADGE, BADGE_CENTER_MM, DESIGN_MM, PIP, panelRects, pipCenter, pipFilled } from './layout';
import { qrMatrixFor, type QrMatrix } from './qr';

/**
 * The artwork of one card as a list of shapes, in painter's order. Both renderers (SVG for print, the ink model for
 * synthetic test images) walk this one list, so what is printed and what is tested cannot drift apart.
 */

export interface CardSpec {
  teamNo: number;
  /** `T01`…`T10`. */
  cardCode: string;
  /** The team's name: used for the file names only, never printed (a team can be renamed in the dashboard). */
  name: string;
  emoji: string;
  /** `#rrggbb`. */
  color: string;
}

export type ShapeRole =
  | 'qr'
  | 'badge'
  | 'badge-letter'
  | 'pip'
  | 'panel'
  | 'panel-number'
  | 'panel-emoji'
  | 'corner-emoji';

export interface Stroke {
  color: string;
  width: number;
}

export interface RectShape {
  kind: 'rect';
  role: ShapeRole;
  x: number;
  y: number;
  w: number;
  h: number;
  radius?: number;
  fill: string;
  opacity?: number;
  stroke?: Stroke;
}

export interface CircleShape {
  kind: 'circle';
  role: ShapeRole;
  cx: number;
  cy: number;
  r: number;
  fill: string;
  stroke?: Stroke;
}

export interface TextShape {
  kind: 'text';
  role: ShapeRole;
  text: string;
  /** Baseline position. */
  x: number;
  y: number;
  size: number;
  weight: 400 | 700 | 800;
  anchor: 'start' | 'middle' | 'end';
  fill: string;
  family: 'label' | 'emoji';
  /** The text is turned 180° about its anchor point (bottom panel). */
  upsideDown?: boolean;
  /** Longest the text may be; longer names are squeezed to fit. */
  maxWidth?: number;
}

export interface QrShape {
  kind: 'qr';
  role: 'qr';
  matrix: QrMatrix;
}

export type Shape = RectShape | CircleShape | TextShape | QrShape;

export const INK = '#000000';
export const PAPER = '#ffffff';
const TEXT_INK = '#111111';
const CORNER_EMOJI_SIZE_MM = 26;

export function cardPayload(spec: CardSpec): string {
  return encodeCardPayload(spec.cardCode);
}

function badgeShapes(option: OptionKey, color: string): Shape[] {
  const c = BADGE_CENTER_MM[option];
  const r = BADGE.diameter / 2;
  return [
    {
      kind: 'circle',
      role: 'badge',
      cx: c.x,
      cy: c.y,
      r: r - BADGE.ringWidth / 2,
      fill: PAPER,
      stroke: { color, width: BADGE.ringWidth },
    },
    {
      kind: 'text',
      role: 'badge-letter',
      text: option,
      x: c.x,
      // alphabetic baseline: cap height of the label font is about 0.72 em
      y: c.y + BADGE.letterSize * 0.36,
      size: BADGE.letterSize,
      weight: 800,
      anchor: 'middle',
      fill: INK,
      family: 'label',
    },
  ];
}

function pipShapes(option: OptionKey): Shape[] {
  const shapes: Shape[] = [];
  for (let slot = 0; slot < PIP.slots; slot += 1) {
    const c = pipCenter(option, slot);
    const filled = pipFilled(option, slot);
    const inset = PIP.outline / 2;
    shapes.push({
      kind: 'rect',
      role: 'pip',
      x: c.x - PIP.size / 2 + (filled ? 0 : inset),
      y: c.y - PIP.size / 2 + (filled ? 0 : inset),
      w: PIP.size - (filled ? 0 : PIP.outline),
      h: PIP.size - (filled ? 0 : PIP.outline),
      fill: filled ? INK : PAPER,
      ...(filled ? {} : { stroke: { color: INK, width: PIP.outline } }),
    });
  }
  return shapes;
}

/**
 * Team number and emoji on a tinted panel. No name: teams are renamed in the dashboard, and one card set serves every
 * class. `rect` is where the panel goes; when `upsideDown` the content is turned 180° so it reads upright when the card
 * is held with C on top.
 */
function panelShapes(
  spec: CardSpec,
  rect: { x: number; y: number; w: number; h: number },
  upsideDown: boolean,
): Shape[] {
  const { x, y, w, h } = rect;
  const midY = y + h / 2;
  // Laid out left → right for the upright panel, then every anchor point is mirrored through the panel centre. The
  // text itself is turned 180° about its anchor point, which reverses its direction, so anchors keep their meaning.
  const place = (px: number, py: number): { x: number; y: number } =>
    upsideDown ? { x: 2 * (x + w / 2) - px, y: 2 * midY - py } : { x: px, y: py };

  const twoDigits = spec.teamNo >= 10;
  const number = place(x + 46, midY + (twoDigits ? 20 : 25));
  // The right-hand part of the panel stays empty where the team name used to be. Keep the number and the emoji where
  // they were: the marker cross-check's wrong-way-round guesses land in that part, and a dark shape there would blur
  // the difference between a well-made and a misassembled card (packages/vision/test/markers.test.ts).
  const emoji = place(x + w * 0.4, midY + 19);
  return [
    {
      kind: 'rect',
      role: 'panel',
      x,
      y,
      w,
      h,
      radius: 8,
      fill: spec.color,
      opacity: 0.16,
      stroke: { color: spec.color, width: 2 },
    },
    {
      kind: 'text',
      role: 'panel-number',
      text: String(spec.teamNo),
      x: number.x,
      y: number.y,
      size: twoDigits ? 56 : 70,
      weight: 800,
      anchor: 'middle',
      fill: TEXT_INK,
      family: 'label',
      upsideDown,
    },
    {
      kind: 'text',
      role: 'panel-emoji',
      text: spec.emoji,
      x: emoji.x,
      y: emoji.y,
      size: 54,
      weight: 400,
      anchor: 'middle',
      fill: TEXT_INK,
      family: 'emoji',
      upsideDown,
    },
  ];
}

/** The team emoji in all four corners: a glance tells the teams' cards apart, whichever way the card is turned. */
function cornerShapes(spec: CardSpec): Shape[] {
  const inset = 4 + CORNER_EMOJI_SIZE_MM / 2;
  const xs = [DESIGN_MM.x0 + inset, DESIGN_MM.x1 - inset];
  const ys = [DESIGN_MM.y0 + inset, DESIGN_MM.y1 - inset];
  return xs.flatMap((cx) =>
    ys.map((cy, row): Shape => {
      // The two lower corners are turned like the lower panel, so each corner reads upright from the nearest edge.
      // A glyph's centre sits 0.35 em above its baseline; turned 180° it hangs below the baseline instead.
      const upsideDown = row === 1;
      return {
        kind: 'text',
        role: 'corner-emoji',
        text: spec.emoji,
        x: cx,
        y: cy + CORNER_EMOJI_SIZE_MM * (upsideDown ? -0.35 : 0.35),
        size: CORNER_EMOJI_SIZE_MM,
        weight: 400,
        anchor: 'middle',
        fill: TEXT_INK,
        family: 'emoji',
        upsideDown,
      };
    }),
  );
}

/** Every shape of the card, back to front. */
export function cardShapes(spec: CardSpec): Shape[] {
  const matrix = qrMatrixFor(cardPayload(spec));
  const shapes: Shape[] = [{ kind: 'qr', role: 'qr', matrix }];

  for (const option of OPTION_KEYS) {
    shapes.push(...badgeShapes(option, spec.color), ...pipShapes(option));
  }

  const panels = panelRects();
  shapes.push(...panelShapes(spec, panels.top, false), ...panelShapes(spec, panels.bottom, true));
  shapes.push(...cornerShapes(spec));
  return shapes;
}
