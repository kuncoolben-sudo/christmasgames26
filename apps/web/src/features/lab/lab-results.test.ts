import type { OptionKey } from '@reindeer/shared';
import type { TrackerEvent } from '@reindeer/vision';
import { describe, expect, it } from 'vitest';
import { trackedCard } from '../../../test/scan-fixtures';
import {
  EMPTY_LAB,
  LAB_DISTANCES_M,
  LAB_LETTERS,
  TRIAL_TIMEOUT_MS,
  acceptance,
  formatReport,
  labReducer,
  nextTarget,
  summarize,
  type LabAction,
  type LabState,
  type Trial,
} from './lab-results';

const run = (actions: LabAction[], from: LabState = EMPTY_LAB): LabState =>
  actions.reduce(labReducer, from);

const steady = (cardCode: string, option: OptionKey, px = 8): TrackerEvent => ({
  type: 'steady',
  card: trackedCard(cardCode, 'steady', option, { moduleSizePx: px }),
});

function trial(
  distanceM: number,
  expected: OptionKey,
  outcome: Trial['outcome'] = 'correct',
  overrides: Partial<Trial> = {},
): Trial {
  return {
    id: 1,
    distanceM,
    expected,
    outcome,
    read: outcome === 'none' ? null : outcome === 'wrong' ? 'D' : expected,
    cardCode: outcome === 'none' ? null : 'T07',
    readMs: outcome === 'none' ? null : 600,
    moduleSizePx: outcome === 'none' ? null : 8,
    hints: [],
    ...overrides,
  };
}

/** A complete grid: every letter at every distance. */
const grid = (outcome: (d: number, l: OptionKey) => Trial['outcome'] = () => 'correct'): Trial[] =>
  LAB_DISTANCES_M.flatMap((d) => LAB_LETTERS.map((l) => trial(d, l, outcome(d, l))));

describe('a trial', () => {
  it('is settled by the next steady reading, and is right when the letter matches', () => {
    const state = run([
      { type: 'arm', distanceM: 2, expected: 'C', nowMs: 1_000 },
      { type: 'event', event: steady('T07', 'C', 7.5), nowMs: 1_640 },
    ]);
    expect(state.armed).toBeNull();
    expect(state.trials).toEqual([
      {
        id: 1,
        distanceM: 2,
        expected: 'C',
        outcome: 'correct',
        read: 'C',
        cardCode: 'T07',
        readMs: 640,
        moduleSizePx: 7.5,
        hints: [],
      },
    ]);
  });

  it('is wrong when the scanner commits to another letter', () => {
    const state = run([
      { type: 'arm', distanceM: 1, expected: 'A', nowMs: 0 },
      { type: 'event', event: steady('T03', 'B'), nowMs: 500 },
    ]);
    expect(state.trials[0]).toMatchObject({ outcome: 'wrong', expected: 'A', read: 'B' });
  });

  it('ignores everything that is not a card becoming steady', () => {
    const card = trackedCard('T07', 'steady', 'C');
    const armed = run([{ type: 'arm', distanceM: 2, expected: 'C', nowMs: 0 }]);
    expect(labReducer(armed, { type: 'event', event: { type: 'lost', card }, nowMs: 100 })).toBe(
      armed,
    );
    expect(
      labReducer(armed, {
        type: 'event',
        event: { type: 'unsteady', card, from: 'C' },
        nowMs: 100,
      }),
    ).toBe(armed);
  });

  it('ignores steady cards while no trial is waiting', () => {
    expect(labReducer(EMPTY_LAB, { type: 'event', event: steady('T07', 'C'), nowMs: 1 })).toBe(
      EMPTY_LAB,
    );
  });

  it('runs out of time after eight seconds, keeping the advice the scanner was giving', () => {
    const armed = run([{ type: 'arm', distanceM: 4, expected: 'B', nowMs: 10_000 }]);
    const early = labReducer(armed, {
      type: 'tick',
      nowMs: 10_000 + TRIAL_TIMEOUT_MS - 1,
      hints: [],
    });
    expect(early).toBe(armed);
    const late = labReducer(armed, {
      type: 'tick',
      nowMs: 10_000 + TRIAL_TIMEOUT_MS,
      hints: ['far'],
    });
    expect(late.armed).toBeNull();
    expect(late.trials[0]).toMatchObject({
      outcome: 'none',
      read: null,
      readMs: null,
      distanceM: 4,
      expected: 'B',
      hints: ['far'],
    });
  });

  it('can be cancelled, and a new one replaces one that is waiting', () => {
    const armed = run([{ type: 'arm', distanceM: 1, expected: 'A', nowMs: 0 }]);
    expect(labReducer(armed, { type: 'cancel' }).armed).toBeNull();
    const again = labReducer(armed, { type: 'arm', distanceM: 3, expected: 'D', nowMs: 50 });
    expect(again.armed).toEqual({ distanceM: 3, expected: 'D', armedAtMs: 50 });
    expect(again.trials).toHaveLength(0);
  });

  it('numbers trials in order, and undo removes only the last', () => {
    const state = run([
      { type: 'arm', distanceM: 1, expected: 'A', nowMs: 0 },
      { type: 'event', event: steady('T07', 'A'), nowMs: 400 },
      { type: 'arm', distanceM: 1, expected: 'B', nowMs: 1_000 },
      { type: 'event', event: steady('T07', 'B'), nowMs: 1_400 },
    ]);
    expect(state.trials.map((t) => t.id)).toEqual([1, 2]);
    const undone = labReducer(state, { type: 'undo' });
    expect(undone.trials.map((t) => t.id)).toEqual([1]);
    expect(labReducer(EMPTY_LAB, { type: 'undo' })).toBe(EMPTY_LAB);
  });

  it('clearing empties the table but never reuses a number', () => {
    const state = run([
      { type: 'arm', distanceM: 1, expected: 'A', nowMs: 0 },
      { type: 'event', event: steady('T07', 'A'), nowMs: 400 },
      { type: 'clear' },
    ]);
    expect(state.trials).toEqual([]);
    expect(state.armed).toBeNull();
    expect(state.nextId).toBe(2);
  });
});

describe('nextTarget', () => {
  it('goes through the letters, then on to the next distance', () => {
    expect(nextTarget(1, 'A')).toEqual({ distanceM: 1, expected: 'B' });
    expect(nextTarget(1, 'D')).toEqual({ distanceM: 2, expected: 'A' });
    expect(nextTarget(3, 'D')).toEqual({ distanceM: 4, expected: 'A' });
  });

  it('stays at the end of the grid', () => {
    expect(nextTarget(4, 'D')).toEqual({ distanceM: 4, expected: 'D' });
  });
});

describe('summarize', () => {
  it('counts per distance, with medians of the times and the symbol sizes', () => {
    const trials = [
      trial(1, 'A', 'correct', { readMs: 400, moduleSizePx: 20 }),
      trial(1, 'B', 'correct', { readMs: 800, moduleSizePx: 22 }),
      trial(1, 'C', 'none'),
      trial(2, 'A', 'wrong'),
    ];
    const [one, two, three] = summarize(trials);
    expect(one).toEqual({
      distanceM: 1,
      attempts: 3,
      correct: 2,
      wrong: 0,
      none: 1,
      medianReadMs: 600,
      medianModulePx: 21,
    });
    expect(two).toMatchObject({ distanceM: 2, attempts: 1, wrong: 1 });
    expect(three).toMatchObject({ distanceM: 3, attempts: 0, medianReadMs: null });
  });

  it('lists every distance of the grid even when nothing was tried there', () => {
    expect(summarize([]).map((s) => s.distanceM)).toEqual([...LAB_DISTANCES_M]);
  });
});

describe('acceptance', () => {
  it('has nothing to say before the first trial', () => {
    expect(acceptance([])).toEqual({ status: 'no-data' });
  });

  it('passes a full grid with no wrong letter and every reading right', () => {
    expect(acceptance(grid())).toEqual({ status: 'pass', rate: 1 });
  });

  it('fails on a single wrong letter, at any distance, however good the rest is', () => {
    const trials = grid((d, l) => (d === 4 && l === 'B' ? 'wrong' : 'correct'));
    expect(acceptance(trials)).toEqual({ status: 'wrong-letter', count: 1 });
  });

  it('is not finished until all four letters were tried at 1, 2 and 3 m', () => {
    const trials = grid().filter((t) => !(t.distanceM === 3 && t.expected === 'D'));
    expect(acceptance(trials)).toEqual({ status: 'incomplete', missingDistancesM: [3] });
  });

  it('does not need the 4 m distance for a pass', () => {
    const trials = grid().filter((t) => t.distanceM <= 3);
    expect(acceptance(trials)).toEqual({ status: 'pass', rate: 1 });
  });

  it('fails when too many readings at 1–3 m found nothing', () => {
    const trials = grid((d, l) => (d === 2 && l === 'C' ? 'none' : 'correct'));
    const result = acceptance(trials);
    expect(result.status).toBe('too-many-misses');
  });

  it('allows one miss in twenty (95 %) once enough readings were made', () => {
    const repeated = [...grid(), ...grid(), ...grid().slice(0, 4)].map((t, i) => ({ ...t, id: i }));
    // 1–3 m: 12 + 12 + 4 = 28 readings; one miss is 96.4 %.
    const withMiss = repeated.map((t, i) => (i === 0 ? { ...t, outcome: 'none' as const } : t));
    expect(acceptance(withMiss).status).toBe('pass');
    const withTwoMisses = withMiss.map((t, i) =>
      i === 1 ? { ...t, outcome: 'none' as const } : t,
    );
    expect(acceptance(withTwoMisses).status).toBe('too-many-misses');
  });
});

describe('formatReport', () => {
  const info = {
    when: '2026-12-10T08:00:00.000Z',
    userAgent: 'iPhone Safari test agent',
    cameraLabel: 'Back Camera',
    cameraSize: '1920×1080 @ 30 fps',
    decoder: 'zxing',
    analysed: '1920×1080',
    speed: '12 pictures per second, 14 ms each',
    cleanUp: 'automatic, off',
  };

  it('states the device, the camera, the verdict, a row per distance and every trial', () => {
    const text = formatReport(info, [
      trial(1, 'A', 'correct', { id: 1, readMs: 500, moduleSizePx: 20.04 }),
      trial(4, 'B', 'none', { id: 2, hints: ['far'] }),
    ]);
    expect(text).toContain('Scanner Lab report');
    expect(text).toContain('Device: iPhone Safari test agent');
    expect(text).toContain('Camera: Back Camera (1920×1080 @ 30 fps)');
    expect(text).toContain('Reader: zxing, analysing 1920×1080; extra clean-up automatic, off');
    expect(text).toContain('Speed: 12 pictures per second, 14 ms each');
    expect(text).toContain('Not finished: try all four letters at 1, 2, 3 m.');
    expect(text).toContain(
      '1 m | tries 1 | right 1 | wrong 0 | no reading 0 | median 0.5 s | 20.0 px per square',
    );
    expect(text).toContain('#1 1 m, letter A: read A · 0.5 s · 20.0 px per square');
    expect(text).toContain('#2 4 m, letter B: no reading · – · – px per square · advice: far');
  });

  it('says plainly when a wrong letter was read', () => {
    const text = formatReport(info, [trial(2, 'C', 'wrong', { id: 3 })]);
    expect(text).toContain('FAIL: 1 wrong letter(s) read.');
    expect(text).toContain('#3 2 m, letter C: WRONG, read D');
  });

  it('is short and clear before anything was tried', () => {
    expect(formatReport(info, [])).toContain('No trials yet.');
  });
});
