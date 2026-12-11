import { standing, type ReindeerPose } from '../characters/pose';

/**
 * How a reindeer cheers on the podium, as a pure function of time: a bouncing rhythm each its own (the phase depends on
 * who it is), the winners higher and faster than the rest.
 */
export function cheerPose(index: number, time: number, winner: boolean): ReindeerPose {
  const beat = Math.sin(time * (winner ? 5.4 : 4.4) + index * 1.3);
  const hop = Math.max(0, beat);
  return standing({
    idle: time * 1.7 + index * 0.9,
    cheer: 0.3 + hop * (winner ? 0.65 : 0.5),
    lift: hop * (winner ? 0.32 : 0.22),
    head: 0.55,
  });
}

/** Reduced motion: one still, happy pose with the front legs up. */
export function proudPose(): ReindeerPose {
  return standing({ cheer: 0.7, head: 0.6 });
}
