/**
 * Token bucket for socket packets: `capacity` events may burst, then `refillPerSecond` are allowed on average.
 * The clock is injectable so tests do not need to sleep.
 */
export class TokenBucket {
  private tokens: number;
  private lastRefill: number;

  constructor(
    private readonly capacity: number,
    private readonly refillPerSecond: number,
    private readonly now: () => number = Date.now,
  ) {
    this.tokens = capacity;
    this.lastRefill = now();
  }

  /** Takes `cost` tokens; returns `false` (and takes nothing) when the bucket is empty. */
  take(cost = 1): boolean {
    const current = this.now();
    const elapsedSeconds = Math.max(0, current - this.lastRefill) / 1000;
    this.tokens = Math.min(this.capacity, this.tokens + elapsedSeconds * this.refillPerSecond);
    this.lastRefill = current;
    if (this.tokens < cost) return false;
    this.tokens -= cost;
    return true;
  }
}
