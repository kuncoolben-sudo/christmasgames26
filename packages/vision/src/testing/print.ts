import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CARD_MM, SEAM_MM, SHEET_MM, TILES, tileOffsetOnSheet } from '@reindeer/cards';
import { buildMipRaster, type FlatRaster, type MipRaster } from './raster';

/**
 * The real print files, looked at the way a camera would see them: the PDF pages are rasterised with poppler, cut
 * along the cut lines, laid together into one card and handed to the synthetic camera as the card's picture. This is
 * what proves that the files in `print/cards` — not just the shape list they were drawn from — read correctly.
 * Node only (it runs `pdftoppm`); nothing here ships to the phone.
 */

export interface GrayImage {
  width: number;
  height: number;
  /** 0 = black … 255 = white, row-major. */
  data: Uint8Array;
}

const WHITESPACE = new Set([0x20, 0x09, 0x0a, 0x0d]);

/** Parses a binary greyscale PGM ("P5"), which is what `pdftoppm -gray` writes. */
export function parsePgm(bytes: Uint8Array): GrayImage {
  let pos = 0;
  const token = (): string => {
    for (;;) {
      const c = bytes[pos];
      if (c === undefined) throw new Error('PGM: unexpected end of file');
      if (c === 0x23) {
        while (pos < bytes.length && bytes[pos] !== 0x0a) pos += 1; // a comment runs to the end of the line
      } else if (WHITESPACE.has(c)) {
        pos += 1;
      } else {
        break;
      }
    }
    const start = pos;
    while (pos < bytes.length && !WHITESPACE.has(bytes[pos] as number)) pos += 1;
    return String.fromCharCode(...bytes.subarray(start, pos));
  };
  const magic = token();
  if (magic !== 'P5') throw new Error(`PGM: expected "P5", found "${magic}"`);
  const width = Number(token());
  const height = Number(token());
  const maxValue = Number(token());
  if (!(width > 0 && height > 0)) throw new Error('PGM: bad size');
  if (maxValue !== 255) throw new Error('PGM: only 8-bit images are supported');
  pos += 1; // the one whitespace byte after the maximum value
  const data = bytes.subarray(pos, pos + width * height);
  if (data.length !== width * height) throw new Error('PGM: the file is truncated');
  return { width, height, data };
}

/** True when poppler's `pdftoppm` is installed (the print checks are skipped without it). */
export function hasPoppler(): boolean {
  try {
    execFileSync('pdftoppm', ['-v'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/** One PDF page (1-based) as a greyscale image at `dpi`. */
export function rasterisePdfPage(pdfPath: string, page: number, dpi: number): GrayImage {
  const dir = mkdtempSync(join(tmpdir(), 'rr-pdf-'));
  try {
    execFileSync(
      'pdftoppm',
      [
        '-gray',
        '-r',
        String(dpi),
        '-f',
        String(page),
        '-l',
        String(page),
        '-singlefile',
        pdfPath,
        join(dir, 'page'),
      ],
      { stdio: 'ignore' },
    );
    return parsePgm(readFileSync(join(dir, 'page.pgm')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export interface PdfInfo {
  pages: number;
  /** Page size in PostScript points (1/72 inch) of the first page. */
  widthPt: number;
  heightPt: number;
}

export function pdfInfo(pdfPath: string): PdfInfo {
  const text = execFileSync('pdfinfo', [pdfPath], { encoding: 'utf8' });
  const pages = /^Pages:\s+(\d+)/m.exec(text);
  const size = /^Page size:\s+([\d.]+) x ([\d.]+) pts/m.exec(text);
  if (!pages?.[1] || !size?.[1] || !size[2])
    throw new Error(`pdfinfo: unreadable output for ${pdfPath}`);
  return { pages: Number(pages[1]), widthPt: Number(size[1]), heightPt: Number(size[2]) };
}

export interface PdfFont {
  name: string;
  embedded: boolean;
}

/** The fonts a PDF uses and whether each is embedded (so the file prints the same on any computer). */
export function pdfFonts(pdfPath: string): PdfFont[] {
  const text = execFileSync('pdffonts', [pdfPath], { encoding: 'utf8' });
  return text
    .split('\n')
    .slice(2)
    .filter((line) => line.trim() !== '')
    .map((line) => {
      const columns = /\s(yes|no)\s+(yes|no)\s+(yes|no)\s+\d+\s+\d+\s*$/.exec(line);
      return { name: line.trim().split(/\s+/)[0] ?? '', embedded: columns?.[1] === 'yes' };
    });
}

function bilinear(image: GrayImage, x: number, y: number): number {
  const fx = x - 0.5;
  const fy = y - 0.5;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const at = (px: number, py: number): number => {
    const cx = px < 0 ? 0 : px >= image.width ? image.width - 1 : px;
    const cy = py < 0 ? 0 : py >= image.height ? image.height - 1 : py;
    return image.data[cy * image.width + cx] ?? 255;
  };
  const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
  const bottom = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
  return top * (1 - ty) + bottom * ty;
}

export interface AssembleOptions {
  /** Resolution of the output, pixels per inch. */
  dpi: number;
  /** Width (mm) of the strip lost where the four pieces meet (a cut that is a little off, tape, a gap). Default 0. */
  gapMm?: number;
  /** The grey seen through that strip (the board behind the paper). Default 150. */
  gapShade?: number;
}

/**
 * The four rasterised sheets of one card, in `TILES` order (top-left, top-right, bottom-left, bottom-right), cut at
 * the cut lines and laid together into the assembled card (origin top-left, millimetres as in `layout.ts`).
 */
export function assemblePrintedCard(
  sheets: readonly GrayImage[],
  options: AssembleOptions,
): FlatRaster {
  if (sheets.length !== TILES.length) throw new Error('A card is four sheets');
  const pxPerMm = options.dpi / 25.4;
  const width = Math.ceil(CARD_MM.width * pxPerMm);
  const height = Math.ceil(CARD_MM.height * pxPerMm);
  const halfGap = (options.gapMm ?? 0) / 2;
  const shade = options.gapShade ?? 150;
  const data = new Uint8Array(width * height);
  for (let py = 0; py < height; py += 1) {
    const yMm = (py + 0.5) / pxPerMm;
    const row = yMm < SEAM_MM.y ? 0 : 1;
    const inGapY = Math.abs(yMm - SEAM_MM.y) < halfGap;
    for (let px = 0; px < width; px += 1) {
      const xMm = (px + 0.5) / pxPerMm;
      const col = xMm < SEAM_MM.x ? 0 : 1;
      if (inGapY || Math.abs(xMm - SEAM_MM.x) < halfGap) {
        data[py * width + px] = shade;
        continue;
      }
      const index = TILES.findIndex((t) => t.col === col && t.row === row);
      const sheet = sheets[index];
      const tile = TILES[index];
      if (!sheet || !tile) throw new Error('unreachable: tile lookup');
      const offset = tileOffsetOnSheet(tile);
      const sx = ((xMm + offset.x) / SHEET_MM.width) * sheet.width;
      const sy = ((yMm + offset.y) / SHEET_MM.height) * sheet.height;
      data[py * width + px] = Math.round(bilinear(sheet, sx, sy));
    }
  }
  return { width, height, pxPerMm, data };
}

export interface PrintedCardOptions extends Partial<AssembleOptions> {
  /** The page of the PDF that holds the card's top-left sheet (1-based). Default 1; team N of all-teams.pdf: 4N−3. */
  firstPage?: number;
}

/** The four sheets of one card, rasterised (in `TILES` order). Slow; keep the result when trying several gaps. */
export function rasterisePrintedSheets(pdfPath: string, dpi: number, firstPage = 1): GrayImage[] {
  return TILES.map((_, i) => rasterisePdfPage(pdfPath, firstPage + i, dpi));
}

/** The assembled picture of one printed card, ready to be looked at by the synthetic camera. */
export function printedCardRaster(pdfPath: string, options: PrintedCardOptions = {}): MipRaster {
  const dpi = options.dpi ?? 150;
  const sheets = rasterisePrintedSheets(pdfPath, dpi, options.firstPage ?? 1);
  const assembleOptions: AssembleOptions = { dpi };
  if (options.gapMm !== undefined) assembleOptions.gapMm = options.gapMm;
  if (options.gapShade !== undefined) assembleOptions.gapShade = options.gapShade;
  return buildMipRaster(assemblePrintedCard(sheets, assembleOptions));
}
