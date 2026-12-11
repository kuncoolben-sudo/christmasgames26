/**
 * How sharp the 3D picture is allowed to be.
 *
 * `auto` (the default) lets the scene lower its resolution when the computer cannot keep up — a school PC with an
 * integrated GPU should still show a smooth, slightly softer picture rather than a slideshow. `high` keeps the full
 * resolution whatever the speed (used by the end-to-end run, whose software renderer is slow by design, and handy
 * for a powerful machine on a large projector): open the screen with `?quality=high`.
 */
export type Quality = 'auto' | 'high';

export function qualityFromSearch(search: string): Quality {
  return new URLSearchParams(search).get('quality') === 'high' ? 'high' : 'auto';
}

/** The pixel ratios the canvas may use: the screen's own, but never more than `max` nor less than `min`. */
export const DPR_RANGE = { min: 0.75, max: 1.75 } as const;

/** What the scene does about its own speed, from the length of a frame (seconds). Pure, so it can be tested. */
export interface AdaptiveState {
  dpr: number;
  /** Consecutive measuring windows that were too slow. */
  slowWindows: number;
}

/** A window is "slow" below about 22 frames per second. */
const SLOW_FRAME_SECONDS = 1 / 22;
/** Two slow windows in a row are needed, so one long frame (shader compiling, a tab switch) changes nothing. */
const SLOW_WINDOWS_TO_STEP_DOWN = 2;
const DPR_STEP = 0.25;

/** Feeds one measuring window (the average frame time) into the policy; returns the new state. */
export function adaptDpr(
  state: AdaptiveState,
  averageFrameSeconds: number,
  range: { min: number; max: number } = DPR_RANGE,
): AdaptiveState {
  if (averageFrameSeconds <= SLOW_FRAME_SECONDS) return { ...state, slowWindows: 0 };
  const slowWindows = state.slowWindows + 1;
  if (slowWindows < SLOW_WINDOWS_TO_STEP_DOWN || state.dpr <= range.min) {
    return { ...state, slowWindows };
  }
  return { dpr: Math.max(range.min, state.dpr - DPR_STEP), slowWindows: 0 };
}
