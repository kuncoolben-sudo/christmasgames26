import { locate, type CinematicScript } from './script';

/** How the picture dips to dark between two shots, and how the film opens from black. */
export const FADE_OUT_SECONDS = 0.35;
export const FADE_IN_SECONDS = 0.5;
export const OPENING_FADE_SECONDS = 0.9;

const smooth = (u: number) => u * u * (3 - 2 * u);

/**
 * How dark the picture is at a moment of the film, 0 (clear) … 1 (black): the film opens from black, every cut between two
 * shots passes through black (a hard cut would show the actors jumping to their next places), and the last shot stays clear
 * — it is the picture the screen holds until the teacher moves on.
 */
export function veilAt(script: CinematicScript, time: number): number {
  const { index, local } = locate(script, time);
  const shot = script.shots[index];
  if (!shot) return 0;
  const fadeIn = index === 0 ? OPENING_FADE_SECONDS : FADE_IN_SECONDS;
  let dark = Math.max(0, 1 - local / fadeIn);
  if (index < script.shots.length - 1) {
    dark = Math.max(dark, 1 - (shot.seconds - local) / FADE_OUT_SECONDS);
  }
  return smooth(Math.min(1, Math.max(0, dark)));
}
