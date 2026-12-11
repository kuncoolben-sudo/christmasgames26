/** Pixel sizes of one lane plate, all derived from the height the plate gets on the screen. */
export interface PlateMetrics {
  height: number;
  badge: number;
  name: number;
  score: number;
  medal: number;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/**
 * The name plates are HTML over the 3D canvas, so their text sizes follow the room the camera gives them: the lanes are
 * closer together on a short screen than on a tall one, and the plates (and their lettering) shrink with them but
 * never below a size that can still be read from the back of a classroom.
 */
export function plateMetrics(plateHeight: number): PlateMetrics {
  const height = Math.max(0, plateHeight);
  return {
    height,
    badge: Math.round(clamp(height * 0.7, 20, 72)),
    name: Math.round(clamp(height * 0.4, 14, 44)),
    score: Math.round(clamp(height * 0.5, 16, 56)),
    medal: Math.round(clamp(height * 0.5, 20, 44)),
  };
}

/** The smallest team-name lettering a plate uses, however long the name is. */
const MIN_NAME_PX = 14;

/**
 * The lettering for a team name on a plate. A short name keeps the full size; a longer one gets smaller letters so it
 * fits beside the badge and the score on one or two lines (the plate wraps a name onto a second line before it cuts
 * anything off). Counts what a person reads — code points, so a Thai name or an emoji is not counted twice.
 */
export function nameFontSize(name: string, base: number): number {
  const length = Array.from(name.trim()).length;
  const share = length <= 7 ? 1 : length <= 12 ? 0.78 : 0.62;
  return Math.max(MIN_NAME_PX, Math.round(base * share));
}

/** Share of the pitch between two lanes that a plate fills (the rest is the gap between plates). */
export const PLATE_FILL = 0.9;
