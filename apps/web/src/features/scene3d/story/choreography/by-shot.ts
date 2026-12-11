import { scriptSeconds, shotStarts, type CinematicScript } from '../../../cinematics/script';
import type { Track } from '../../../cinematics/track';

/**
 * A film is told actor by actor, shot by shot: for each actor a small function of the time INSIDE a shot. This stitches them
 * into one function of the film's time. Where an actor has no function for a shot it takes the `fallback` — usually "not
 * there" — and a film that has played to its end holds its last frame.
 */
export function byShot<Id extends string, T>(
  script: CinematicScript<Id>,
  fallback: T,
  segments: Partial<Record<Id, (local: number) => T>>,
): Track<T> {
  const starts = shotStarts(script);
  const total = scriptSeconds(script);
  const last = script.shots.length - 1;
  return (time) => {
    const clamped = Math.min(Math.max(time, 0), total);
    let index = 0;
    while (index < last && clamped >= (starts[index + 1] as number)) index += 1;
    const shot = script.shots[index];
    if (!shot) return fallback;
    const segment = segments[shot.id];
    return segment ? segment(clamped - (starts[index] as number)) : fallback;
  };
}

/** The same function for every shot of the film (the sky, the village) with the shot-local time dropped. */
export function always<T>(value: T): Track<T> {
  return () => value;
}
