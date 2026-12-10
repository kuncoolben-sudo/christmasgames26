import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { OPTION_KEYS } from '@reindeer/shared';
import { CARD_MM, SEAM_MM, SHEET_MM, TILES, tileOffsetOnSheet } from '@reindeer/cards';
import {
  assemblePrintedCard,
  buildMipRaster,
  hasPoppler,
  parsePgm,
  pdfFonts,
  pdfInfo,
  printedCardRaster,
  rasterisePrintedSheets,
  spinForOption,
  type GrayImage,
} from '../src/testing';
import { roster, shoot, team } from './helpers';

/** A synthetic sheet at 2 px/mm, white except for what `paint` draws (in sheet millimetres). */
function sheet(paint: (xMm: number, yMm: number) => number): GrayImage {
  const s = 2;
  const width = SHEET_MM.width * s;
  const height = SHEET_MM.height * s;
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) data[y * width + x] = paint((x + 0.5) / s, (y + 0.5) / s);
  }
  return { width, height, data };
}

describe('parsePgm', () => {
  it('reads a binary greyscale image, comments included', () => {
    const header = new TextEncoder().encode('P5\n# a comment\n3 2\n255\n');
    const bytes = new Uint8Array(header.length + 6);
    bytes.set(header);
    bytes.set([0, 64, 128, 192, 255, 7], header.length);
    const image = parsePgm(bytes);
    expect([image.width, image.height]).toEqual([3, 2]);
    expect(Array.from(image.data)).toEqual([0, 64, 128, 192, 255, 7]);
  });

  it('refuses anything else', () => {
    expect(() => parsePgm(new TextEncoder().encode('P6\n1 1\n255\n\0\0\0'))).toThrow(/P5/);
    expect(() => parsePgm(new TextEncoder().encode('P5\n2 2\n255\n\0'))).toThrow(/truncated/);
  });
});

describe('assemblePrintedCard', () => {
  it('puts each sheet where the layout says: a mark drawn on a sheet appears at its place on the card', () => {
    // On sheet k draw a black 20 mm square at the card position `at(k)` (converted to sheet coordinates).
    const at = (k: number): { x: number; y: number } => {
      const tile = TILES[k];
      if (!tile) throw new Error('no such tile');
      return {
        x: tile.col === 0 ? SEAM_MM.x / 2 : SEAM_MM.x * 1.5,
        y: tile.row === 0 ? SEAM_MM.y / 2 : SEAM_MM.y * 1.5,
      };
    };
    const sheets = TILES.map((tile, k) => {
      const offset = tileOffsetOnSheet(tile);
      const c = at(k);
      return sheet((x, y) =>
        Math.abs(x - (c.x + offset.x)) < 10 && Math.abs(y - (c.y + offset.y)) < 10 ? 0 : 255,
      );
    });
    const card = assemblePrintedCard(sheets, { dpi: 50.8 }); // 2 px per mm
    const px = card.pxPerMm;
    expect(px).toBeCloseTo(2, 6);
    expect(card.width).toBe(Math.ceil(CARD_MM.width * px));
    expect(card.height).toBe(Math.ceil(CARD_MM.height * px));
    const valueAt = (xMm: number, yMm: number): number =>
      card.data[Math.floor(yMm * px) * card.width + Math.floor(xMm * px)] ?? -1;
    TILES.forEach((_, k) => {
      const c = at(k);
      expect(valueAt(c.x, c.y)).toBe(0);
      expect(valueAt(c.x + 8, c.y - 8)).toBe(0);
      expect(valueAt(c.x + 12, c.y)).toBe(255);
    });
    // and nothing else on the card is dark
    let dark = 0;
    for (let i = 0; i < card.data.length; i += 1) if ((card.data[i] ?? 255) < 128) dark += 1;
    expect(dark / (card.width * card.height)).toBeCloseTo(
      (4 * 20 * 20) / (CARD_MM.width * CARD_MM.height),
      3,
    );
  });

  it('loses a strip of the stated width along both seams and nowhere else', () => {
    const black = TILES.map(() => sheet(() => 0));
    const card = assemblePrintedCard(black, { dpi: 50.8, gapMm: 4, gapShade: 150 });
    const px = card.pxPerMm;
    const valueAt = (xMm: number, yMm: number): number =>
      card.data[Math.floor(yMm * px) * card.width + Math.floor(xMm * px)] ?? -1;
    expect(valueAt(SEAM_MM.x + 1.5, 100)).toBe(150);
    expect(valueAt(SEAM_MM.x - 1.5, 100)).toBe(150);
    expect(valueAt(SEAM_MM.x + 2.6, 100)).toBe(0);
    expect(valueAt(100, SEAM_MM.y - 1.5)).toBe(150);
    expect(valueAt(100, SEAM_MM.y + 2.6)).toBe(0);
    expect(valueAt(50, 50)).toBe(0);
  });
});

const printDir = fileURLToPath(new URL('../../../print/cards', import.meta.url));
const canRead = hasPoppler() && existsSync(printDir);
const STALE = 'print/cards is out of date or damaged — run `npm run cards:build`';
const fileOf = (teamNo: number, slugName: string): string =>
  `${printDir}/team-${String(teamNo).padStart(2, '0')}-${slugName}.pdf`;
const slug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

describe.skipIf(!canRead)('the print files in print/cards', () => {
  it('are four A4 pages each (forty in all-teams.pdf), with every font embedded', () => {
    for (const spec of roster) {
      const path = fileOf(spec.teamNo, slug(spec.name));
      const info = pdfInfo(path);
      expect(info.pages, `${path}: ${STALE}`).toBe(4);
      expect(info.widthPt).toBeCloseTo(595.276, 0);
      expect(info.heightPt).toBeCloseTo(841.89, 0);
      expect(pdfFonts(path).filter((f) => !f.embedded)).toEqual([]);
    }
    expect(pdfInfo(`${printDir}/all-teams.pdf`).pages).toBe(40);
  });

  it('read as the right letter, with the printed dots agreeing, once cut and joined — also with a lost strip at the seams', async () => {
    for (const teamNo of [1, 7, 10]) {
      const spec = team(teamNo);
      const sheets = rasterisePrintedSheets(fileOf(teamNo, slug(spec.name)), 100);
      for (const gapMm of [0, 2]) {
        const raster = buildMipRaster(assemblePrintedCard(sheets, { dpi: 100, gapMm }));
        for (const option of OPTION_KEYS) {
          const shot = await shoot(
            spec,
            { moduleSizePx: 10, spinDeg: spinForOption(option) },
            { noise: 3 },
            { item: { raster } },
          );
          const label = `${spec.cardCode} turned to ${option}, gap ${gapMm} mm`;
          expect(shot.result.outcome, `${label}: ${STALE}`).toBe('correct');
          expect(shot.result.detection?.cardCode, label).toBe(spec.cardCode);
          expect(shot.result.detection?.option, label).toBe(option);
          expect(shot.result.detection?.marker.status, label).toBe('confirmed');
        }
      }
    }
  }, 120_000);

  it('has every card of all-teams.pdf on the pages its number says', async () => {
    for (const teamNo of [2, 9]) {
      const spec = team(teamNo);
      const raster = printedCardRaster(`${printDir}/all-teams.pdf`, {
        dpi: 100,
        firstPage: 4 * teamNo - 3,
      });
      const shot = await shoot(
        spec,
        { moduleSizePx: 10, spinDeg: spinForOption('C') },
        {},
        { item: { raster } },
      );
      expect(shot.result.detection?.cardCode, STALE).toBe(spec.cardCode);
      expect(shot.result.outcome).toBe('correct');
    }
  }, 120_000);
});
