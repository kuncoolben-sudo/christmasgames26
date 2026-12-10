import type { OptionKey } from '@reindeer/shared';
import type { ScanHint, TrackerEvent } from '@reindeer/vision';

/**
 * The Scanner Lab's record of a phone test: for each distance and each letter, did the phone read the card, how
 * fast, and how large did the printed squares look. Pure functions only (the page owns the state), so the rules —
 * what counts as a trial, when the verdict is "pass" — are tested without a camera.
 *
 * A trial is: the tester holds a card still with letter X at the top, taps "Read now", and the lab waits for the
 * scanner's next *steady* reading of any card. The tracker's reset on arming makes the card count as newly seen, so a
 * trial measures a cold read ("how long until this phone commits to a letter, and is it the right one").
 */

export const LAB_DISTANCES_M: readonly number[] = [1, 2, 3, 4];
export const LAB_LETTERS: readonly OptionKey[] = ['A', 'B', 'C', 'D'];

/** A trial waits this long (ms) for a steady reading before it counts as "no reading". */
export const TRIAL_TIMEOUT_MS = 8_000;

/** The acceptance rule of `docs/CARDS.md` §8 covers these distances; the longest one is reported but not required. */
export const REQUIRED_DISTANCES_M: readonly number[] = [1, 2, 3];
export const REQUIRED_CORRECT_RATE = 0.95;

export type TrialOutcome = 'correct' | 'wrong' | 'none';

export interface Trial {
  id: number;
  distanceM: number;
  expected: OptionKey;
  outcome: TrialOutcome;
  /** The letter the scanner settled on; `null` when it never did. */
  read: OptionKey | null;
  cardCode: string | null;
  /** From "Read now" to the steady reading (ms); `null` when there was none. */
  readMs: number | null;
  /** How large one square of the QR symbol looked to the camera (pixels) — the real measure of "how far". */
  moduleSizePx: number | null;
  /** What the scanner was advising when the trial ended, so a miss comes with its likely reason. */
  hints: readonly ScanHint[];
}

export interface ArmedTrial {
  distanceM: number;
  expected: OptionKey;
  armedAtMs: number;
}

export interface LabState {
  trials: readonly Trial[];
  armed: ArmedTrial | null;
  nextId: number;
}

export const EMPTY_LAB: LabState = { trials: [], armed: null, nextId: 1 };

export type LabAction =
  | { type: 'arm'; distanceM: number; expected: OptionKey; nowMs: number }
  | { type: 'cancel' }
  | { type: 'event'; event: TrackerEvent; nowMs: number }
  | { type: 'tick'; nowMs: number; hints: readonly ScanHint[] }
  | { type: 'undo' }
  | { type: 'clear' };

function settle(state: LabState, result: Omit<Trial, 'id'>): LabState {
  return {
    trials: [...state.trials, { id: state.nextId, ...result }],
    armed: null,
    nextId: state.nextId + 1,
  };
}

export function labReducer(state: LabState, action: LabAction): LabState {
  switch (action.type) {
    case 'arm':
      return {
        ...state,
        armed: {
          distanceM: action.distanceM,
          expected: action.expected,
          armedAtMs: action.nowMs,
        },
      };
    case 'cancel':
      return state.armed ? { ...state, armed: null } : state;
    case 'event': {
      const { armed } = state;
      // Only a card becoming steady settles a trial; a card turned away or leaving the picture does not.
      if (!armed || action.event.type !== 'steady') return state;
      const { card } = action.event;
      const read = card.option;
      if (read === null) return state;
      return settle(state, {
        distanceM: armed.distanceM,
        expected: armed.expected,
        outcome: read === armed.expected ? 'correct' : 'wrong',
        read,
        cardCode: card.cardCode,
        readMs: Math.max(0, action.nowMs - armed.armedAtMs),
        moduleSizePx: card.moduleSizePx,
        hints: card.hints,
      });
    }
    case 'tick': {
      const { armed } = state;
      if (!armed || action.nowMs - armed.armedAtMs < TRIAL_TIMEOUT_MS) return state;
      return settle(state, {
        distanceM: armed.distanceM,
        expected: armed.expected,
        outcome: 'none',
        read: null,
        cardCode: null,
        readMs: null,
        moduleSizePx: null,
        hints: action.hints,
      });
    }
    case 'undo':
      return state.trials.length === 0 ? state : { ...state, trials: state.trials.slice(0, -1) };
    case 'clear':
      return { ...EMPTY_LAB, nextId: state.nextId };
  }
}

/** What to test next: the next letter, and after D the next distance. At the end of the grid it stays put. */
export function nextTarget(
  distanceM: number,
  expected: OptionKey,
): { distanceM: number; expected: OptionKey } {
  const letter = LAB_LETTERS.indexOf(expected);
  const next = LAB_LETTERS[letter + 1];
  if (next) return { distanceM, expected: next };
  const farther = LAB_DISTANCES_M[LAB_DISTANCES_M.indexOf(distanceM) + 1];
  const first = LAB_LETTERS[0];
  if (farther !== undefined && first) return { distanceM: farther, expected: first };
  return { distanceM, expected };
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const low = sorted[middle - 1];
  const high = sorted[middle];
  if (high === undefined) return null;
  return sorted.length % 2 === 1 || low === undefined ? high : (low + high) / 2;
}

export interface DistanceSummary {
  distanceM: number;
  attempts: number;
  correct: number;
  wrong: number;
  none: number;
  medianReadMs: number | null;
  medianModulePx: number | null;
}

export function summarize(trials: readonly Trial[]): DistanceSummary[] {
  const distances = [...new Set([...LAB_DISTANCES_M, ...trials.map((t) => t.distanceM)])].sort(
    (a, b) => a - b,
  );
  return distances.map((distanceM) => {
    const here = trials.filter((t) => t.distanceM === distanceM);
    return {
      distanceM,
      attempts: here.length,
      correct: here.filter((t) => t.outcome === 'correct').length,
      wrong: here.filter((t) => t.outcome === 'wrong').length,
      none: here.filter((t) => t.outcome === 'none').length,
      medianReadMs: median(here.flatMap((t) => (t.readMs === null ? [] : [t.readMs]))),
      medianModulePx: median(
        here.flatMap((t) => (t.moduleSizePx === null ? [] : [t.moduleSizePx])),
      ),
    };
  });
}

export type Acceptance =
  | { status: 'no-data' }
  /** A wrong letter was read. The cardinal failure: a team would be scored for an answer it did not give. */
  | { status: 'wrong-letter'; count: number }
  /** Not every letter has been tried at each required distance yet. */
  | { status: 'incomplete'; missingDistancesM: number[] }
  | { status: 'too-many-misses'; rate: number }
  | { status: 'pass'; rate: number };

/**
 * `docs/CARDS.md` §8: no wrong letter anywhere, and at least 95 % of the readings at 1–3 m correct, with all four
 * letters tried at each of those distances.
 */
export function acceptance(trials: readonly Trial[]): Acceptance {
  if (trials.length === 0) return { status: 'no-data' };
  const wrong = trials.filter((t) => t.outcome === 'wrong').length;
  if (wrong > 0) return { status: 'wrong-letter', count: wrong };

  const missing = REQUIRED_DISTANCES_M.filter((distanceM) => {
    const letters = new Set(trials.filter((t) => t.distanceM === distanceM).map((t) => t.expected));
    return LAB_LETTERS.some((letter) => !letters.has(letter));
  });
  if (missing.length > 0) return { status: 'incomplete', missingDistancesM: missing };

  const required = trials.filter((t) => REQUIRED_DISTANCES_M.includes(t.distanceM));
  const rate = required.filter((t) => t.outcome === 'correct').length / required.length;
  return rate >= REQUIRED_CORRECT_RATE
    ? { status: 'pass', rate }
    : { status: 'too-many-misses', rate };
}

export interface LabDeviceInfo {
  /** ISO time of the report. */
  when: string;
  userAgent: string;
  cameraLabel: string;
  /** What the camera delivers, e.g. `1920×1080 @ 30 fps`. */
  cameraSize: string;
  decoder: string;
  /** Size of the frames the reader analysed, e.g. `1920×1080`. */
  analysed: string;
  /** How fast the phone read them, e.g. `12 pictures per second, 14 ms each`. */
  speed: string;
  /** The extra clean-up: mode and state, e.g. `automatic, off`. */
  cleanUp: string;
}

const seconds = (ms: number | null): string => (ms === null ? '–' : `${(ms / 1000).toFixed(1)} s`);
const squares = (px: number | null): string => (px === null ? '–' : px.toFixed(1));
const percent = (rate: number): string => `${Math.round(rate * 100)} %`;

function verdictLine(result: Acceptance): string {
  switch (result.status) {
    case 'no-data':
      return 'No trials yet.';
    case 'wrong-letter':
      return `FAIL: ${result.count} wrong letter(s) read. A wrong letter must never happen.`;
    case 'incomplete':
      return `Not finished: try all four letters at ${result.missingDistancesM.join(', ')} m.`;
    case 'too-many-misses':
      return `FAIL: only ${percent(result.rate)} of the readings at 1–3 m were right (95 % needed).`;
    case 'pass':
      return `PASS: no wrong letter, ${percent(result.rate)} of the readings at 1–3 m were right.`;
  }
}

/** The text of "Copy results": easy to paste into a message, with everything needed to judge the test. */
export function formatReport(info: LabDeviceInfo, trials: readonly Trial[]): string {
  const rows = summarize(trials)
    .filter((s) => s.attempts > 0)
    .map(
      (s) =>
        `${s.distanceM} m | tries ${s.attempts} | right ${s.correct} | wrong ${s.wrong} | no reading ${s.none} | median ${seconds(s.medianReadMs)} | ${squares(s.medianModulePx)} px per square`,
    );
  const lines = trials.map(
    (t) =>
      `#${t.id} ${t.distanceM} m, letter ${t.expected}: ${
        t.outcome === 'correct'
          ? `read ${t.read}`
          : t.outcome === 'wrong'
            ? `WRONG, read ${t.read}`
            : 'no reading'
      } · ${seconds(t.readMs)} · ${squares(t.moduleSizePx)} px per square${
        t.hints.length > 0 ? ` · advice: ${t.hints.join(', ')}` : ''
      }`,
  );
  return [
    'Christmas Reindeer Race — Scanner Lab report',
    `Time: ${info.when}`,
    `Device: ${info.userAgent}`,
    `Camera: ${info.cameraLabel} (${info.cameraSize})`,
    `Reader: ${info.decoder}, analysing ${info.analysed}; extra clean-up ${info.cleanUp}`,
    `Speed: ${info.speed}`,
    '',
    verdictLine(acceptance(trials)),
    '',
    ...rows,
    '',
    ...lines,
  ].join('\n');
}
