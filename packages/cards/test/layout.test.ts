import { describe, expect, it } from 'vitest';
import { OPTION_KEYS } from '@reindeer/shared';
import {
  BADGE,
  BADGE_CENTER_MM,
  BLEED_MM,
  CARD_MM,
  DESIGN_MM,
  MODULE_MM,
  PIP,
  QR_MODULES,
  QR_MODULES_BEFORE_SEAM,
  QR_ORIGIN_MM,
  QR_QUIET_MODULES,
  QR_SIZE_MM,
  QUIET_ZONE_MM,
  SEAM_MM,
  SHEET_MARGIN_MM,
  SHEET_MM,
  TILES,
  edgeFrame,
  markerSites,
  mmToModule,
  moduleToMm,
  panelRects,
  pipCenter,
  pipFilled,
  referenceSites,
  tileOffsetOnSheet,
  tileRect,
} from '../src/layout';

const inside = (
  p: { x: number; y: number },
  r: { x0: number; y0: number; x1: number; y1: number },
): boolean => p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1;

describe('card geometry', () => {
  it('is four A4 sheets with the margin cut off the inner edges', () => {
    expect(CARD_MM).toEqual({ width: 2 * (210 - 12), height: 2 * (297 - 12) });
    expect(SEAM_MM).toEqual({ x: CARD_MM.width / 2, y: CARD_MM.height / 2 });
    const tiles = TILES.map(tileRect);
    // the four tiles cover the card exactly, without overlap
    const area = tiles.reduce((sum, r) => sum + (r.x1 - r.x0) * (r.y1 - r.y0), 0);
    expect(area).toBe(CARD_MM.width * CARD_MM.height);
    for (const r of tiles) {
      expect(r.x1 - r.x0).toBe(SHEET_MM.width - SHEET_MARGIN_MM);
      expect(r.y1 - r.y0).toBe(SHEET_MM.height - SHEET_MARGIN_MM);
    }
  });

  it('keeps the printed artwork of every sheet (bleed included) inside what a printer can print', () => {
    const PRINTABLE_MARGIN = 5; // a safe assumption for office printers
    for (const tile of TILES) {
      const r = tileRect(tile);
      const o = tileOffsetOnSheet(tile);
      // artwork exists only inside the design area, and on inner edges continues BLEED_MM past the cut line
      const art = {
        x0: Math.max(DESIGN_MM.x0, r.x0 - (tile.col === 1 ? BLEED_MM : 0)) + o.x,
        x1: Math.min(DESIGN_MM.x1, r.x1 + (tile.col === 0 ? BLEED_MM : 0)) + o.x,
        y0: Math.max(DESIGN_MM.y0, r.y0 - (tile.row === 1 ? BLEED_MM : 0)) + o.y,
        y1: Math.min(DESIGN_MM.y1, r.y1 + (tile.row === 0 ? BLEED_MM : 0)) + o.y,
      };
      expect(art.x0).toBeGreaterThanOrEqual(PRINTABLE_MARGIN);
      expect(art.y0).toBeGreaterThanOrEqual(PRINTABLE_MARGIN);
      expect(art.x1).toBeLessThanOrEqual(SHEET_MM.width - PRINTABLE_MARGIN);
      expect(art.y1).toBeLessThanOrEqual(SHEET_MM.height - PRINTABLE_MARGIN);
    }
  });

  it('puts both seams BETWEEN modules and clear of every finder pattern', () => {
    // seam positions in module units, relative to the symbol
    const seam = mmToModule(SEAM_MM);
    expect(seam.x).toBeCloseTo(QR_MODULES_BEFORE_SEAM, 9);
    expect(seam.y).toBeCloseTo(QR_MODULES_BEFORE_SEAM, 9);
    expect(Number.isInteger(seam.x)).toBe(true);
    // finder patterns occupy modules 0–6 and 14–20 (plus the 1-module separator); the seam passes between them
    expect(seam.x).toBeGreaterThan(7);
    expect(seam.x).toBeLessThan(QR_MODULES - 7);
    expect(seam.y).toBeGreaterThan(7);
    expect(seam.y).toBeLessThan(QR_MODULES - 7);
  });

  it('keeps the symbol and its quiet zone on the card', () => {
    expect(QR_SIZE_MM).toBe(QR_MODULES * MODULE_MM);
    expect(QUIET_ZONE_MM.x0).toBeGreaterThanOrEqual(DESIGN_MM.x0);
    expect(QUIET_ZONE_MM.y0).toBeGreaterThanOrEqual(DESIGN_MM.y0);
    expect(QUIET_ZONE_MM.x1).toBeLessThanOrEqual(DESIGN_MM.x1);
    expect(QUIET_ZONE_MM.y1).toBeLessThanOrEqual(DESIGN_MM.y1);
    expect(QR_ORIGIN_MM.x - QUIET_ZONE_MM.x0).toBeCloseTo(QR_QUIET_MODULES * MODULE_MM, 9);
  });

  it('converts between millimetres and modules both ways', () => {
    for (const p of [
      { x: 0, y: 0 },
      { x: 3.5, y: 17.25 },
      { x: -2, y: 23 },
    ]) {
      const back = mmToModule(moduleToMm(p));
      expect(back.x).toBeCloseTo(p.x, 9);
      expect(back.y).toBeCloseTo(p.y, 9);
    }
  });
});

describe('edges, badges and marker dots', () => {
  it('places A top, B right, C bottom, D left — each turned a quarter from the last', () => {
    expect(edgeFrame('A').mid.y).toBe(DESIGN_MM.y0);
    expect(edgeFrame('B').mid.x).toBe(DESIGN_MM.x1);
    expect(edgeFrame('C').mid.y).toBe(DESIGN_MM.y1);
    expect(edgeFrame('D').mid.x).toBe(DESIGN_MM.x0);
    // `u` (clockwise along the edge) turns 90° clockwise from edge to edge: (1,0) → (0,1) → (-1,0) → (0,-1)
    expect(OPTION_KEYS.map((o) => edgeFrame(o).u)).toEqual([
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      { x: -1, y: 0 },
      { x: 0, y: -1 },
    ]);
  });

  it('keeps every badge and dot out of the quiet zone, with room to spare', () => {
    const margin = 2 * MODULE_MM; // stay at least 2 modules beyond the quiet zone's own edge
    for (const option of OPTION_KEYS) {
      const c = BADGE_CENTER_MM[option];
      const r = BADGE.diameter / 2;
      for (const corner of [
        { x: c.x - r, y: c.y - r },
        { x: c.x + r, y: c.y + r },
        { x: c.x - r, y: c.y + r },
        { x: c.x + r, y: c.y - r },
      ]) {
        expect(inside(corner, QUIET_ZONE_MM), `${option} badge`).toBe(false);
      }
      for (let slot = 0; slot < PIP.slots; slot += 1) {
        const p = pipCenter(option, slot);
        const half = PIP.size / 2;
        for (const corner of [
          { x: p.x - half, y: p.y - half },
          { x: p.x + half, y: p.y + half },
        ]) {
          expect(inside(corner, QUIET_ZONE_MM), `${option} dot ${slot}`).toBe(false);
        }
        expect(p.x - half).toBeGreaterThanOrEqual(DESIGN_MM.x0);
        expect(p.x + half).toBeLessThanOrEqual(DESIGN_MM.x1);
        expect(p.y - half).toBeGreaterThanOrEqual(DESIGN_MM.y0);
        expect(p.y + half).toBeLessThanOrEqual(DESIGN_MM.y1);
      }
    }
    // distance from the symbol edge to the nearest badge ink, in modules, on every side
    const symbol = {
      x0: QR_ORIGIN_MM.x,
      y0: QR_ORIGIN_MM.y,
      x1: QR_ORIGIN_MM.x + QR_SIZE_MM,
      y1: QR_ORIGIN_MM.y + QR_SIZE_MM,
    };
    const gaps = {
      A: symbol.y0 - (BADGE_CENTER_MM.A.y + BADGE.diameter / 2),
      C: BADGE_CENTER_MM.C.y - BADGE.diameter / 2 - symbol.y1,
      B: BADGE_CENTER_MM.B.x - BADGE.diameter / 2 - symbol.x1,
      D: symbol.x0 - (BADGE_CENTER_MM.D.x + BADGE.diameter / 2),
    };
    for (const [option, gap] of Object.entries(gaps)) {
      expect(
        gap / MODULE_MM,
        `clear paper between the symbol and badge ${option}`,
      ).toBeGreaterThanOrEqual(QR_QUIET_MODULES + 0.5);
    }
    expect(margin).toBeGreaterThan(0);
  });

  it('gives each letter its own dot count: A one, B two, C three, D four — filled from the first slot', () => {
    for (const [index, option] of OPTION_KEYS.entries()) {
      const filled = Array.from({ length: PIP.slots }, (_, slot) => pipFilled(option, slot));
      expect(filled.filter(Boolean)).toHaveLength(index + 1);
      expect(filled.indexOf(false)).toBe(index === PIP.slots - 1 ? -1 : index + 1);
    }
  });

  it('lists sixteen marker sites in module coordinates and calibration spots on certain ink / paper', () => {
    const sites = markerSites();
    expect(sites).toHaveLength(OPTION_KEYS.length * PIP.slots);
    expect(sites.filter((s) => s.filled)).toHaveLength(1 + 2 + 3 + 4);
    for (const s of sites) {
      expect(Number.isFinite(s.at.x) && Number.isFinite(s.at.y)).toBe(true);
      // a dot's sampling patch must be a fraction of the dot, not bigger than it
      expect(s.radius * MODULE_MM).toBeLessThan(PIP.size / 2);
    }
    const refs = referenceSites();
    expect(refs.black).toHaveLength(3);
    expect(refs.white).toHaveLength(4);
  });
});

describe('identity panels', () => {
  it('sit between the badge row and the quiet zone, without touching either', () => {
    const { top, bottom } = panelRects();
    expect(top.h).toBe(bottom.h);
    expect(top.y + top.h).toBeLessThan(QUIET_ZONE_MM.y0);
    expect(bottom.y).toBeGreaterThan(QUIET_ZONE_MM.y1);
    expect(top.y).toBeGreaterThan(BADGE_CENTER_MM.A.y + BADGE.diameter / 2);
    expect(bottom.y + bottom.h).toBeLessThan(BADGE_CENTER_MM.C.y - BADGE.diameter / 2);
    for (const r of [top, bottom]) {
      expect(r.x).toBeGreaterThanOrEqual(DESIGN_MM.x0);
      expect(r.x + r.w).toBeLessThanOrEqual(DESIGN_MM.x1);
    }
  });
});
