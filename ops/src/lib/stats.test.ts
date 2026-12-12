import { describe, expect, it } from 'vitest';
import { formatMs, percentile, round, summarize, waitFor } from './stats';

describe('percentile', () => {
  it('uses the nearest rank', () => {
    const sorted = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    expect(percentile(sorted, 50)).toBe(5);
    expect(percentile(sorted, 90)).toBe(9);
    expect(percentile(sorted, 95)).toBe(10);
    expect(percentile(sorted, 100)).toBe(10);
    expect(percentile(sorted, 0)).toBe(1);
  });

  it('is NaN for nothing', () => {
    expect(percentile([], 50)).toBeNaN();
  });
});

describe('summarize', () => {
  it('sorts, and reports the spread', () => {
    const s = summarize([30, 10, 20, 100, 40]);
    expect(s).toMatchObject({ n: 5, min: 10, max: 100, p50: 30, mean: 40 });
  });

  it('copes with an empty list', () => {
    const s = summarize([]);
    expect(s.n).toBe(0);
    expect(s.p95).toBeNaN();
  });
});

describe('formatting', () => {
  it('shows one decimal below ten milliseconds and whole milliseconds above', () => {
    expect(formatMs(3.456)).toBe('3.5 ms');
    expect(formatMs(12.6)).toBe('13 ms');
    expect(formatMs(Number.NaN)).toBe('—');
  });

  it('rounds', () => {
    expect(round(1.2345, 2)).toBe(1.23);
    expect(round(Number.NaN)).toBeNaN();
  });
});

describe('waitFor', () => {
  it('resolves once the condition holds', async () => {
    let n = 0;
    await waitFor(() => ++n >= 3, 'three polls', { intervalMs: 1 });
    expect(n).toBe(3);
  });

  it('names what it was waiting for when it gives up', async () => {
    await expect(
      waitFor(() => false, 'the moon', { timeoutMs: 30, intervalMs: 5 }),
    ).rejects.toThrow(/the moon/);
  });
});
