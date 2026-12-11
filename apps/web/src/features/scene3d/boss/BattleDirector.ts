import type { DisplayView } from '@reindeer/shared';
import { prefersReducedMotion } from '../../../lib/hooks';
import { planRound, publishedBattle, type BattlePlan, type BattleSource } from './battle';

/** What the screen needs to know about the battle right now. Replaced (never mutated) whenever it changes. */
export interface BattleSnapshot {
  /** The round being played out, or `null` when the picture simply shows the published state. */
  plan: BattlePlan | null;
  /** The strength the meter shows while `plan` plays: it steps down as each blow lands. */
  displayedHp: number;
  /** How many blows of the plan have landed so far. */
  landed: number;
  /** Counts the rounds played since the screen opened — a scene keys its per-round things (damage numbers) on it. */
  round: number;
}

export interface BattleDirectorOptions {
  /** Milliseconds on a clock that only moves forward. */
  now?: () => number;
  setTimer?: (callback: () => void, milliseconds: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  /** With reduced motion nothing is played: the meter and the Grinch simply show the published state. */
  reducedMotion?: () => boolean;
}

const IDLE: BattleSnapshot = { plan: null, displayedHp: 0, landed: 0, round: 0 };

/**
 * Turns the PUBLISHED game state into a short show. It watches the views the display receives and, at the moment a boss
 * question is revealed, starts a `BattlePlan`: from then on it schedules the moments the blows land (the strength meter
 * steps down there) and, a little after the show, lets go of the plan so the screen goes back to the published state.
 *
 * A round is played once, and only when its reveal is seen live: opening the screen mid-battle, reconnecting, or the
 * teacher reopening an answer all just show the published state without a replay. The 3D scene reads the plan and the
 * time since it started (`elapsed()`) every frame; React is only told about the few discrete changes.
 */
export class BattleDirector {
  private readonly now: () => number;
  private readonly setTimer: (callback: () => void, milliseconds: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private readonly reducedMotion: () => boolean;

  private snapshot: BattleSnapshot = IDLE;
  private listeners = new Set<() => void>();
  private timers: unknown[] = [];
  private startedAt = 0;
  private last: ReturnType<typeof publishedBattle> | null = null;
  private played = new Set<string>();

  constructor(options: BattleDirectorOptions = {}) {
    this.now = options.now ?? (() => performance.now());
    this.setTimer = options.setTimer ?? ((callback, ms) => globalThis.setTimeout(callback, ms));
    this.clearTimer = options.clearTimer ?? ((handle) => globalThis.clearTimeout(handle as number));
    this.reducedMotion = options.reducedMotion ?? prefersReducedMotion;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getSnapshot = (): BattleSnapshot => this.snapshot;

  /** Seconds since the round being played began (0 when none is). */
  elapsed(): number {
    return this.snapshot.plan ? Math.max(0, (this.now() - this.startedAt) / 1000) : 0;
  }

  /** Stops the timers (the screen is closing). Listeners remove themselves when they unsubscribe. */
  dispose(): void {
    this.cancelTimers();
  }

  /** Feed every published view in, in order. */
  observe(view: DisplayView | BattleSource): void {
    const next = publishedBattle(view);
    const previous = this.last;
    this.last = next;

    const revealedNow = next.round?.revealed === true;
    const justRevealed =
      revealedNow &&
      previous !== null &&
      !(previous.round?.key === next.round?.key && previous.round?.revealed === true);
    const round = next.round;

    if (justRevealed && round && !this.played.has(round.key) && !this.reducedMotion()) {
      const plan = planRound(round, previous.hp, next.hp, next.maxHp);
      if (plan.hits.length > 0 || plan.cheers.length > 0) {
        this.played.add(round.key);
        this.play(plan);
        return;
      }
    }

    // Anything else: show the published state. A change in the middle of a show (a reopened answer) ends the show.
    if (this.snapshot.plan) {
      const plan = this.snapshot.plan;
      const unchanged = round?.key === plan.key && next.hp === plan.hpEnd;
      if (unchanged) return;
      this.stop();
    }
    if (!revealedNow || !round) return;
    if (previous === null || previous.round?.key !== round.key) this.played.add(round.key);
  }

  private play(plan: BattlePlan): void {
    this.cancelTimers();
    this.startedAt = this.now();
    this.replace({ plan, displayedHp: plan.hpStart, landed: 0, round: this.snapshot.round + 1 });
    plan.hits.forEach((hit, index) => {
      this.after(hit.impactAt, () => {
        this.replace({ ...this.snapshot, displayedHp: hit.hpAfter, landed: index + 1 });
      });
    });
    this.after(plan.endsAt, () => this.stop());
  }

  private stop(): void {
    this.cancelTimers();
    if (this.snapshot.plan) this.replace({ ...this.snapshot, plan: null });
  }

  private after(seconds: number, callback: () => void): void {
    const delay = Math.max(0, seconds * 1000 - (this.now() - this.startedAt));
    this.timers.push(this.setTimer(callback, delay));
  }

  private cancelTimers(): void {
    for (const handle of this.timers) this.clearTimer(handle);
    this.timers = [];
  }

  private replace(snapshot: BattleSnapshot): void {
    this.snapshot = snapshot;
    for (const listener of [...this.listeners]) listener();
  }
}
