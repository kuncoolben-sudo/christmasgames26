import { create } from 'qrcode';
import { QR_MODULES } from './layout';

/** The module grid of a QR symbol: `rows[y][x]` is true for a dark module. */
export interface QrMatrix {
  size: number;
  rows: readonly (readonly boolean[])[];
}

/**
 * Encodes `payload` as a version-1 symbol at the strongest error correction (H, ~30 % of the codewords can be wrong).
 * Version 1 is the smallest symbol (21 × 21), which is what lets the modules be as large as possible on the card; the
 * ECC level does not change the module count, so the strongest level is free. Throws if the text does not fit.
 */
export function qrMatrixFor(payload: string): QrMatrix {
  const symbol = create(payload, { errorCorrectionLevel: 'H', version: 1 });
  const { size, data } = symbol.modules;
  if (size !== QR_MODULES) {
    throw new Error(
      `Card payload "${payload}" does not fit a version-1 symbol (got ${size} modules)`,
    );
  }
  const rows: boolean[][] = [];
  for (let y = 0; y < size; y += 1) {
    const row: boolean[] = [];
    for (let x = 0; x < size; x += 1) row.push(data[y * size + x] === 1);
    rows.push(row);
  }
  return { size, rows };
}
