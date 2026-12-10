import { OPTION_KEYS, type OptionKey } from '@reindeer/shared';

/**
 * The geometry of the printed answer card — the ONE place the artwork, the synthetic test images and the phone's
 * marker check all take their numbers from. Pure data and arithmetic, no dependencies (the scanner bundles this file).
 *
 * Physical card: four A4 sheets (portrait, 2 × 2) joined into one card. Every sheet keeps a white margin
 * (printers cannot print to the paper edge); the margin is cut off the INNER edges and left on the OUTER ones, so the
 * assembled card is 396 × 570 mm. Coordinates below are millimetres in the assembled card: origin top-left, x right,
 * y down. See docs/CARDS.md for the printing and assembly guide.
 */

// ---- sheets and assembly -------------------------------------------------------------------------------------

export const SHEET_MM = { width: 210, height: 297 } as const;
/** White margin on every sheet edge. Cut off the inner edges, kept on the outer ones. */
export const SHEET_MARGIN_MM = 12;
/** Artwork continues this far past each inner cut line, so a cut that lands a hair outside leaves ink, not a white gap. */
export const BLEED_MM = 2;

export const CARD_MM = {
  width: 2 * (SHEET_MM.width - SHEET_MARGIN_MM),
  height: 2 * (SHEET_MM.height - SHEET_MARGIN_MM),
} as const;

/** The two cut lines cross here; the joins (seams) run along x = SEAM.x and y = SEAM.y. */
export const SEAM_MM = { x: CARD_MM.width / 2, y: CARD_MM.height / 2 } as const;

/** Where artwork may be placed: inside the white outer margin. */
export const DESIGN_MM = {
  x0: SHEET_MARGIN_MM,
  y0: SHEET_MARGIN_MM,
  x1: CARD_MM.width - SHEET_MARGIN_MM,
  y1: CARD_MM.height - SHEET_MARGIN_MM,
} as const;

export interface TileId {
  col: 0 | 1;
  row: 0 | 1;
}
export const TILES: readonly TileId[] = [
  { col: 0, row: 0 },
  { col: 1, row: 0 },
  { col: 0, row: 1 },
  { col: 1, row: 1 },
];

// ---- the QR symbol -------------------------------------------------------------------------------------------

/** Version 1 (21 × 21 modules) is the smallest QR symbol, so its modules are the biggest for a given card. */
export const QR_MODULES = 21;
export const MODULE_MM = 10.5;
export const QR_SIZE_MM = QR_MODULES * MODULE_MM;
/** The symbol is surrounded by at least this many modules of plain paper (the standard asks for 4, decoders accept 2). */
export const QR_QUIET_MODULES = 3;
/**
 * How many whole modules of the symbol lie on the left of / above a seam. 10 of 21 puts both seams on a boundary
 * BETWEEN modules (not through the middle of one) and keeps them clear of all three finder patterns (which occupy
 * modules 0–6 and 14–20), so a hair-line gap in the join can only ever touch data the error correction can restore.
 */
export const QR_MODULES_BEFORE_SEAM = 10;

export const QR_ORIGIN_MM = {
  x: SEAM_MM.x - QR_MODULES_BEFORE_SEAM * MODULE_MM,
  y: SEAM_MM.y - QR_MODULES_BEFORE_SEAM * MODULE_MM,
} as const;

export const SYMBOL_CENTER_MM = {
  x: QR_ORIGIN_MM.x + QR_SIZE_MM / 2,
  y: QR_ORIGIN_MM.y + QR_SIZE_MM / 2,
} as const;

/** The clean (white) square around the symbol that no artwork may enter. */
export const QUIET_ZONE_MM = {
  x0: QR_ORIGIN_MM.x - QR_QUIET_MODULES * MODULE_MM,
  y0: QR_ORIGIN_MM.y - QR_QUIET_MODULES * MODULE_MM,
  x1: QR_ORIGIN_MM.x + QR_SIZE_MM + QR_QUIET_MODULES * MODULE_MM,
  y1: QR_ORIGIN_MM.y + QR_SIZE_MM + QR_QUIET_MODULES * MODULE_MM,
} as const;

// ---- the four edges: letter badge + marker dots --------------------------------------------------------------

export interface Vec {
  x: number;
  y: number;
}

/**
 * Each edge has its own frame: `u` runs clockwise along the edge, `v` points into the card. Everything on an edge is
 * placed in that frame, so the four edges are the same design turned by quarter turns.
 */
export interface EdgeFrame {
  option: OptionKey;
  /** Middle of the edge, on the boundary of the design area. */
  mid: Vec;
  u: Vec;
  v: Vec;
}

const EDGE_FRAMES: Readonly<Record<OptionKey, EdgeFrame>> = {
  A: {
    option: 'A',
    mid: { x: SYMBOL_CENTER_MM.x, y: DESIGN_MM.y0 },
    u: { x: 1, y: 0 },
    v: { x: 0, y: 1 },
  },
  B: {
    option: 'B',
    mid: { x: DESIGN_MM.x1, y: SYMBOL_CENTER_MM.y },
    u: { x: 0, y: 1 },
    v: { x: -1, y: 0 },
  },
  C: {
    option: 'C',
    mid: { x: SYMBOL_CENTER_MM.x, y: DESIGN_MM.y1 },
    u: { x: -1, y: 0 },
    v: { x: 0, y: -1 },
  },
  D: {
    option: 'D',
    mid: { x: DESIGN_MM.x0, y: SYMBOL_CENTER_MM.y },
    u: { x: 0, y: -1 },
    v: { x: 1, y: 0 },
  },
};

export function edgeFrame(option: OptionKey): EdgeFrame {
  return EDGE_FRAMES[option];
}

/** A point at distance `du` along the edge (clockwise) and `dv` into the card. */
export function edgePoint(option: OptionKey, du: number, dv: number): Vec {
  const f = EDGE_FRAMES[option];
  return { x: f.mid.x + f.u.x * du + f.v.x * dv, y: f.mid.y + f.u.y * du + f.v.y * dv };
}

export const BADGE = {
  diameter: 26,
  /** Gap between the badge and the edge of the design area. */
  inset: 4,
  ringWidth: 2.4,
  letterSize: 19,
} as const;
/** Distance of the badge (and the dot row) from the edge, measured to the centre. */
export const EDGE_ROW_MM = BADGE.inset + BADGE.diameter / 2;

export const BADGE_CENTER_MM: Readonly<Record<OptionKey, Vec>> = {
  A: edgePoint('A', 0, EDGE_ROW_MM),
  B: edgePoint('B', 0, EDGE_ROW_MM),
  C: edgePoint('C', 0, EDGE_ROW_MM),
  D: edgePoint('D', 0, EDGE_ROW_MM),
};

/**
 * Marker dots: next to each badge, a row of four. A has one dot filled, B two, C three, D four — an asymmetric code
 * the phone can read to confirm which edge is which, independently of the QR symbol itself.
 */
export const PIP = { size: 14, pitch: 20, firstOffset: 32, slots: 4, outline: 1.6 } as const;

export function pipFilled(option: OptionKey, slot: number): boolean {
  return slot <= OPTION_KEYS.indexOf(option);
}

export function pipCenter(option: OptionKey, slot: number): Vec {
  return edgePoint(option, PIP.firstOffset + PIP.pitch * slot, EDGE_ROW_MM);
}

// ---- the identity panels (team number, emoji, name) ----------------------------------------------------------

/** Two panels of the same size, one above and one below the quiet zone (the lower one is turned 180° when drawn). */
export const PANEL_MM = { width: 268, height: 80, gapToQuietZone: 6 } as const;

export interface PanelRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function panelRects(): { top: PanelRect; bottom: PanelRect } {
  const x = SYMBOL_CENTER_MM.x - PANEL_MM.width / 2;
  return {
    top: {
      x,
      y: QUIET_ZONE_MM.y0 - PANEL_MM.gapToQuietZone - PANEL_MM.height,
      w: PANEL_MM.width,
      h: PANEL_MM.height,
    },
    bottom: {
      x,
      y: QUIET_ZONE_MM.y1 + PANEL_MM.gapToQuietZone,
      w: PANEL_MM.width,
      h: PANEL_MM.height,
    },
  };
}

// ---- conversions between card millimetres and symbol modules --------------------------------------------------

/** Card millimetres → symbol module coordinates (0…21 across the symbol; negative or above 21 = outside it). */
export function mmToModule(p: Vec): Vec {
  return { x: (p.x - QR_ORIGIN_MM.x) / MODULE_MM, y: (p.y - QR_ORIGIN_MM.y) / MODULE_MM };
}

export function moduleToMm(p: Vec): Vec {
  return { x: QR_ORIGIN_MM.x + p.x * MODULE_MM, y: QR_ORIGIN_MM.y + p.y * MODULE_MM };
}

// ---- what the phone samples to confirm the printed artwork ----------------------------------------------------

export interface MarkerSite {
  option: OptionKey;
  slot: number;
  /** The expected state of this dot on a correct card. */
  filled: boolean;
  /** Centre, in symbol module coordinates. */
  at: Vec;
  /** Radius of the patch to average, in modules (well inside the dot, so a small misalignment still lands on it). */
  radius: number;
}

export function markerSites(): MarkerSite[] {
  const sites: MarkerSite[] = [];
  for (const option of OPTION_KEYS) {
    for (let slot = 0; slot < PIP.slots; slot += 1) {
      sites.push({
        option,
        slot,
        filled: pipFilled(option, slot),
        at: mmToModule(pipCenter(option, slot)),
        radius: (PIP.size * 0.3) / MODULE_MM,
      });
    }
  }
  return sites;
}

/** Spots that are certainly ink / certainly paper on every card, to calibrate the dot check against lighting. */
export interface ReferenceSites {
  black: Vec[];
  white: Vec[];
}
export function referenceSites(): ReferenceSites {
  return {
    // centres of the 3 × 3 black blocks inside the three finder patterns
    black: [
      { x: 3.5, y: 3.5 },
      { x: QR_MODULES - 3.5, y: 3.5 },
      { x: 3.5, y: QR_MODULES - 3.5 },
    ],
    // the middle of the quiet zone on all four sides
    white: [
      { x: QR_MODULES / 2, y: -QR_QUIET_MODULES / 2 },
      { x: QR_MODULES / 2, y: QR_MODULES + QR_QUIET_MODULES / 2 },
      { x: -QR_QUIET_MODULES / 2, y: QR_MODULES / 2 },
      { x: QR_MODULES + QR_QUIET_MODULES / 2, y: QR_MODULES / 2 },
    ],
  };
}

// ---- tiles (sheets) ------------------------------------------------------------------------------------------

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The part of the assembled card that one sheet carries (its margin on the inner edges already cut off). */
export function tileRect(tile: TileId): Rect {
  const w = SEAM_MM.x;
  const h = SEAM_MM.y;
  return { x0: tile.col * w, y0: tile.row * h, x1: (tile.col + 1) * w, y1: (tile.row + 1) * h };
}

/**
 * Translation that puts the assembled card on the sheet: the card's own left/top margin is the sheet's, while on
 * the inner side the sheet's margin (to be cut off) lies beyond the cut line.
 */
export function tileOffsetOnSheet(tile: TileId): Vec {
  return {
    x: tile.col === 0 ? 0 : SHEET_MARGIN_MM - SEAM_MM.x,
    y: tile.row === 0 ? 0 : SHEET_MARGIN_MM - SEAM_MM.y,
  };
}

export function tileName(tile: TileId): string {
  const row = tile.row === 0 ? 'top' : 'bottom';
  const col = tile.col === 0 ? 'left' : 'right';
  return `${row}-${col}`;
}
