import { describe, expect, it } from 'vitest';
import { CONFETTI_COLORS, confettiAt, confettiPieces, type ConfettiArea } from './confetti';

const AREA: ConfettiArea = { width: 20, depth: 8, centerZ: 0, top: 9, bottom: 0 };

describe('confetti', () => {
  it('makes the same pieces every time, each inside the area', () => {
    const a = confettiPieces(80, AREA);
    expect(confettiPieces(80, AREA)).toEqual(a);
    for (const piece of a) {
      expect(Math.abs(piece.x)).toBeLessThanOrEqual(AREA.width / 2);
      expect(Math.abs(piece.z - AREA.centerZ)).toBeLessThanOrEqual(AREA.depth / 2);
      expect(piece.color).toBeGreaterThanOrEqual(0);
      expect(piece.color).toBeLessThan(CONFETTI_COLORS.length);
      expect(piece.speed).toBeGreaterThan(0);
    }
  });

  it('keeps every piece between the top and the bottom, at any time', () => {
    for (const piece of confettiPieces(60, AREA)) {
      for (const time of [0, 0.4, 3, 17.3, 1234.5]) {
        const { y } = confettiAt(piece, AREA, time);
        expect(y).toBeLessThanOrEqual(AREA.top);
        expect(y).toBeGreaterThan(AREA.bottom - 1e-9);
      }
    }
  });

  it('lets pieces fall, and start again at the top after landing', () => {
    const [piece] = confettiPieces(1, AREA);
    if (!piece) throw new Error('no piece');
    const early = confettiAt(piece, AREA, 0).y;
    const later = confettiAt(piece, AREA, 0.5).y;
    expect(later).toBeLessThan(early);
    // After a full cycle it is back where it was.
    const cycle = (AREA.top - AREA.bottom) / piece.speed;
    expect(confettiAt(piece, AREA, cycle).y).toBeCloseTo(early, 6);
  });

  it('sways sideways only a little', () => {
    for (const piece of confettiPieces(40, AREA)) {
      const drift = Math.abs(confettiAt(piece, AREA, 5).x - piece.x);
      expect(drift).toBeLessThanOrEqual(0.7 + 1e-9);
    }
  });
});
