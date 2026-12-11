import { describe, expect, it } from 'vitest';
import { adaptDpr, DPR_RANGE, qualityFromSearch, type AdaptiveState } from './quality';

describe('qualityFromSearch', () => {
  it('is automatic unless the screen is opened with ?quality=high', () => {
    expect(qualityFromSearch('')).toBe('auto');
    expect(qualityFromSearch('?quality=high')).toBe('high');
    expect(qualityFromSearch('?foo=1&quality=high')).toBe('high');
    expect(qualityFromSearch('?quality=ultra')).toBe('auto');
  });
});

describe('adaptDpr', () => {
  const fast = 1 / 60;
  const slow = 1 / 12;

  it('leaves a fast computer at full sharpness', () => {
    expect(adaptDpr({ dpr: 1.75, slowWindows: 0 }, fast)).toEqual({ dpr: 1.75, slowWindows: 0 });
  });

  it('ignores one slow window (a shader compiling, a tab switch) but not two in a row', () => {
    const once = adaptDpr({ dpr: 1.75, slowWindows: 0 }, slow);
    expect(once).toEqual({ dpr: 1.75, slowWindows: 1 });
    expect(adaptDpr(once, slow)).toEqual({ dpr: 1.5, slowWindows: 0 });
  });

  it('forgets earlier slow windows after a fast one', () => {
    const once = adaptDpr({ dpr: 1.75, slowWindows: 0 }, slow);
    expect(adaptDpr(once, fast).slowWindows).toBe(0);
  });

  it('never goes below the lowest resolution', () => {
    let state: AdaptiveState = { dpr: DPR_RANGE.min, slowWindows: 0 };
    for (let i = 0; i < 6; i += 1) state = adaptDpr(state, slow);
    expect(state.dpr).toBe(DPR_RANGE.min);
  });

  it('steps down one notch at a time until it is smooth enough', () => {
    let state: AdaptiveState = { dpr: DPR_RANGE.max, slowWindows: 0 };
    const seen: number[] = [];
    for (let i = 0; i < 12; i += 1) {
      state = adaptDpr(state, slow);
      seen.push(state.dpr);
    }
    expect(Math.min(...seen)).toBe(DPR_RANGE.min);
    for (let i = 1; i < seen.length; i += 1) {
      expect((seen[i - 1] ?? 0) - (seen[i] ?? 0)).toBeLessThanOrEqual(0.25 + 1e-9);
    }
  });
});
