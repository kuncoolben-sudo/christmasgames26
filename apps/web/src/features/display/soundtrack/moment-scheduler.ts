import type { SoundMoment } from './moments';

export interface SchedulerTimers {
  setTimer?: (callback: () => void, milliseconds: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/**
 * Plays sound moments at their time. A moment that is due now is played at once; the others wait on a timer, and
 * `cancel` drops every one that has not played yet (the screen has moved on, so they no longer belong to it).
 */
export class MomentScheduler {
  private readonly pending = new Set<unknown>();
  private readonly setTimer: NonNullable<SchedulerTimers['setTimer']>;
  private readonly clearTimer: NonNullable<SchedulerTimers['clearTimer']>;

  constructor(
    private readonly play: (moment: SoundMoment) => void,
    timers: SchedulerTimers = {},
  ) {
    this.setTimer = timers.setTimer ?? ((callback, ms) => globalThis.setTimeout(callback, ms));
    this.clearTimer = timers.clearTimer ?? ((handle) => globalThis.clearTimeout(handle as number));
  }

  /** How many moments are waiting for their time. */
  get waiting(): number {
    return this.pending.size;
  }

  /** `elapsedMs` is how long ago the moments' delays started counting (a show already under way). */
  schedule(moments: readonly SoundMoment[], elapsedMs = 0): void {
    for (const moment of moments) {
      const wait = moment.delayMs - elapsedMs;
      if (wait <= 0) {
        this.play(moment);
        continue;
      }
      const handle = this.setTimer(() => {
        this.pending.delete(handle);
        this.play(moment);
      }, wait);
      this.pending.add(handle);
    }
  }

  cancel(): void {
    for (const handle of this.pending) this.clearTimer(handle);
    this.pending.clear();
  }
}
