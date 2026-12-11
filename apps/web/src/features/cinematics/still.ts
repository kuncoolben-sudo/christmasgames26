import { locate, shotStarts, type CinematicScript } from './script';

/**
 * The film's time when nothing moves: the moment of each shot that stands for it (`Shot.still`). Reduced motion shows the
 * film as a series of stills, one per shot, so this maps any real moment of the film to the still of the shot it falls in.
 * Built once per script: it is asked for on every frame the stage draws.
 */
export function makeStillTime(script: CinematicScript): (seconds: number) => number {
  const starts = shotStarts(script);
  return (seconds) => {
    const at = locate(script, seconds);
    const shot = script.shots[at.index];
    const start = starts[at.index];
    if (!shot || start === undefined) return 0;
    return start + Math.min(shot.still, shot.seconds);
  };
}
