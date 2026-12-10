/** Small, locale-neutral time formatting helpers (pure, unit-tested). */

/** `75_000` → `1:15`. Negative values clamp to `0:00`. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

/** Local `HH:MM:SS` of an ISO timestamp; `--:--:--` if it cannot be parsed. */
export function formatClockTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--:--';
  const pad = (n: number): string => n.toString().padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** Whole seconds between two epoch-ms values, never negative. */
export function secondsSince(thenMs: number | null, nowMs: number): number | null {
  if (thenMs === null) return null;
  return Math.max(0, Math.round((nowMs - thenMs) / 1000));
}
