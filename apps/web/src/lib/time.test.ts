import { describe, expect, it } from 'vitest';
import { formatClockTime, formatCountdown, secondsSince } from './time';

describe('formatCountdown', () => {
  it('formats as m:ss, rounds up and never goes negative', () => {
    expect(formatCountdown(75_000)).toBe('1:15');
    expect(formatCountdown(61_001)).toBe('1:02'); // the code is still valid at 1:01.001
    expect(formatCountdown(0)).toBe('0:00');
    expect(formatCountdown(-5_000)).toBe('0:00');
  });
});

describe('formatClockTime', () => {
  it('formats the local clock time and survives garbage', () => {
    expect(formatClockTime('2026-12-10T08:09:07')).toBe('08:09:07');
    expect(formatClockTime('not a date')).toBe('--:--:--');
  });
});

describe('secondsSince', () => {
  it('counts whole seconds, or null when unknown, and never goes negative', () => {
    expect(secondsSince(null, 10_000)).toBeNull();
    expect(secondsSince(7_000, 10_000)).toBe(3);
    expect(secondsSince(12_000, 10_000)).toBe(0);
  });
});
