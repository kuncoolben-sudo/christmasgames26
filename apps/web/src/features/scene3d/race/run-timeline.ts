import { WORLD_PER_TRACK_UNIT } from './track-layout';

/**
 * The run of one race leg, as a pure function of time. The reindeer start one lane after another ("lane by lane"),
 * ease into a gallop, ease out, and stop; the further a team has to go, the longer it runs, so the leader is still
 * galloping when the others have stopped. Time is in seconds since the race screen appeared.
 */

/** Pause before the first reindeer starts, so the screen can settle. */
export const RUN_LEAD_SECONDS = 0.6;
/** Delay between one lane starting and the next. */
export const RUN_STAGGER_SECONDS = 0.14;
/** A reindeer that has only a little way to go still runs this long … */
export const RUN_MIN_SECONDS = 1.3;
/** … and one that runs a whole leg (40 units) this much longer. */
export const RUN_EXTRA_SECONDS = 1.9;
const FULL_LEG_UNITS = 40;

export interface LaneRun {
  from: number;
  to: number;
  lane: number;
}

export interface RunSchedule {
  start: number;
  duration: number;
  end: number;
}

export function scheduleOf(run: LaneRun): RunSchedule {
  const distance = Math.abs(run.to - run.from);
  const start = RUN_LEAD_SECONDS + run.lane * RUN_STAGGER_SECONDS;
  const duration =
    distance === 0
      ? 0
      : RUN_MIN_SECONDS + RUN_EXTRA_SECONDS * Math.min(1, distance / FULL_LEG_UNITS);
  return { start, duration, end: start + duration };
}

/** Ease in, ease out (cubic). */
export function easeInOut(u: number): number {
  const x = Math.min(1, Math.max(0, u));
  return x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2;
}

/** The slope of `easeInOut`: 0 at both ends, 3 in the middle. */
function easeInOutSlope(u: number): number {
  if (u <= 0 || u >= 1) return 0;
  return u < 0.5 ? 12 * u * u : 12 * (1 - u) * (1 - u);
}

export interface RunState {
  /** Track position (0 … 100, fractional while running). */
  position: number;
  /** Ground speed in world units per second (0 when standing). */
  speed: number;
  /** The reindeer is between its start and its stop. */
  running: boolean;
  /** The reindeer has stopped at its destination (or has nowhere to go). */
  done: boolean;
}

/** Where one reindeer is, and how fast it moves, `t` seconds into the leg. `Infinity` means "all runs finished". */
export function stateAt(run: LaneRun, t: number): RunState {
  const { start, duration, end } = scheduleOf(run);
  if (duration === 0 || t >= end) return { position: run.to, speed: 0, running: false, done: true };
  if (t <= start) return { position: run.from, speed: 0, running: false, done: false };
  const u = (t - start) / duration;
  const position = run.from + (run.to - run.from) * easeInOut(u);
  const speed = (Math.abs(run.to - run.from) * easeInOutSlope(u) * WORLD_PER_TRACK_UNIT) / duration;
  return { position, speed, running: true, done: false };
}

/** The moment the last reindeer stops (0 when nobody has to move). */
export function runEndsAt(runs: readonly LaneRun[]): number {
  return runs.reduce((latest, run) => {
    const { duration, end } = scheduleOf(run);
    return duration === 0 ? latest : Math.max(latest, end);
  }, 0);
}
