import { capRms, fadeEnds, fitLength, normalizePeak, samplesFor, softLimit } from '../dsp/core';

/** No effect is allowed to be louder than this on average, whatever its peak: speech and effects share the speakers. */
export const MAX_EFFECT_RMS = 0.13;

/** Brings a sound effect to its exact length and loudness, with its ends eased so it never clicks. */
export function finishEffect(
  buffer: Float32Array,
  seconds: number,
  peak = 0.8,
  fadeOut = 0.04,
): Float32Array {
  const fitted = fitLength(buffer, samplesFor(seconds));
  fadeEnds(fitted, 0.002, fadeOut);
  return softLimit(capRms(normalizePeak(fitted, peak), MAX_EFFECT_RMS));
}
