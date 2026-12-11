/**
 * The film's clock: seconds since the film began, not counting the time it was paused.
 *
 * It does not tick. It subtracts two readings of a clock the caller supplies (the browser's, or a fake in a test), so the
 * 3D stage can ask "what time is it in the film?" on every frame and the captions and sounds can ask it 20 times a second,
 * and they all get the same answer.
 */
export class StoryClock {
  private base = 0;
  private startedAt: number | null = null;

  constructor(private readonly now: () => number = () => performance.now()) {}

  get running(): boolean {
    return this.startedAt !== null;
  }

  /** Seconds of film played so far. */
  get seconds(): number {
    return this.startedAt === null ? this.base : this.base + (this.now() - this.startedAt) / 1000;
  }

  /** Runs the clock (and does nothing if it already runs). */
  start(): void {
    this.startedAt ??= this.now();
  }

  /** Holds the clock where it is. */
  pause(): void {
    if (this.startedAt === null) return;
    this.base = this.seconds;
    this.startedAt = null;
  }

  /** Jumps to a moment of the film; keeps running if it was running. */
  seek(seconds: number): void {
    this.base = Math.max(0, seconds);
    if (this.startedAt !== null) this.startedAt = this.now();
  }
}
