import { describe, expect, it } from 'vitest';
import { plateColumn } from './track-layout';

describe('the column of name plates', () => {
  it('has one row per team, evenly spaced from top to bottom in team order', () => {
    const { rows, pitch } = plateColumn();
    expect(rows).toHaveLength(10);
    for (let i = 1; i < rows.length; i += 1) {
      expect((rows[i] ?? 0) - (rows[i - 1] ?? 0)).toBeCloseTo(pitch, 6);
    }
    expect(rows[0]).toBeCloseTo(4 + pitch / 2, 6);
    expect(rows[9]).toBeCloseTo(95 - pitch / 2, 6);
  });

  it('keeps every plate inside the canvas', () => {
    const { rows, pitch } = plateColumn();
    expect((rows[0] ?? 0) - pitch / 2).toBeGreaterThanOrEqual(0);
    expect((rows[9] ?? 0) + pitch / 2).toBeLessThanOrEqual(100);
  });

  it('leaves plates tall enough to read: well over the 4.5 % spacing of the lanes themselves', () => {
    expect(plateColumn().pitch).toBeGreaterThan(8);
  });
});
