/**
 * Small measurements of a finished sound. The tests and `scripts/verify-audio.ts` use them to check what a composition
 * (or a decoded file) really contains, without anyone having to listen.
 */

/** True when every sample is a real number: one assertion for a whole buffer instead of one per sample. */
export function allFinite(buffer: ArrayLike<number>): boolean {
  for (let i = 0; i < buffer.length; i += 1) {
    if (!Number.isFinite(buffer[i])) return false;
  }
  return true;
}

/** The largest jump between two neighbouring samples: a click is a jump much larger than the music around it. */
export function largestStep(buffer: ArrayLike<number>): number {
  let largest = 0;
  for (let i = 1; i < buffer.length; i += 1) {
    largest = Math.max(largest, Math.abs((buffer[i] ?? 0) - (buffer[i - 1] ?? 0)));
  }
  return largest;
}

/** The step below which 99 % of the neighbouring samples fall: the "ordinary" size of a jump in this sound. */
export function typicalStep(buffer: ArrayLike<number>): number {
  const steps = new Float32Array(Math.max(0, buffer.length - 1));
  for (let i = 1; i < buffer.length; i += 1) {
    steps[i - 1] = Math.abs((buffer[i] ?? 0) - (buffer[i - 1] ?? 0));
  }
  steps.sort();
  return steps[Math.floor(steps.length * 0.99)] ?? 0;
}

/**
 * How big the jump from the last sample of a loop back to its first is, in units of an ordinary step. Around 1 or less
 * is seamless; a click is many times that.
 */
export function seamJump(buffer: ArrayLike<number>): number {
  const jump = Math.abs((buffer[0] ?? 0) - (buffer[buffer.length - 1] ?? 0));
  const ordinary = typicalStep(buffer);
  return ordinary === 0 ? jump : jump / ordinary;
}
