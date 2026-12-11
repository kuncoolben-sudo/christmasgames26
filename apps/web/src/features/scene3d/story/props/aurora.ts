/**
 * The northern lights as plain maths: a few translucent ribbons that sway across the night sky. Every vertex is a pure
 * function of time, so the ribbons are tested without a GPU and a still picture can show any moment.
 */
export interface Ribbon {
  /** Where the middle of the ribbon's lower edge hangs. */
  y: number;
  z: number;
  width: number;
  height: number;
  /** Where it is in its sway (radians). */
  phase: number;
  /** Colour of the lower edge, and of the upper one (CSS hex). */
  low: string;
  high: string;
}

export const RIBBONS: readonly Ribbon[] = [
  { y: 15, z: -34, width: 70, height: 13, phase: 0, low: '#4dffb0', high: '#7a5cff' },
  { y: 17, z: -40, width: 80, height: 12, phase: 2.1, low: '#38e8ff', high: '#b24cff' },
  { y: 14, z: -28, width: 56, height: 10, phase: 4.2, low: '#7dff9a', high: '#44a8ff' },
];

/** How many pieces a ribbon is cut into, along and across. */
export const RIBBON_COLUMNS = 48;
export const RIBBON_ROWS = 6;

export interface RibbonPoint {
  x: number;
  y: number;
  z: number;
}

/** A point of a ribbon: `u` goes 0 … 1 along it, `v` goes 0 … 1 up it. */
export function ribbonPoint(
  ribbon: Ribbon,
  u: number,
  v: number,
  time: number,
  out: RibbonPoint,
): RibbonPoint {
  const sway = Math.sin(u * 6.2 + time * 0.55 + ribbon.phase);
  const slow = Math.sin(u * 3.1 - time * 0.3 + ribbon.phase * 1.7);
  out.x = (u - 0.5) * ribbon.width + slow * 1.5;
  // The upper edge waves more than the lower one: curtains, not a flat band.
  out.y = ribbon.y + v * ribbon.height + sway * (0.4 + v * 1.8);
  out.z = ribbon.z + slow * 2.4;
  return out;
}

/** How bright a part of the ribbon is (0 … 1): brightest low down, fading to nothing at the top and at both ends. */
export function ribbonLight(u: number, v: number, time: number): number {
  const ends = Math.sin(Math.PI * Math.min(1, Math.max(0, u))) ** 0.7;
  const height = (1 - v) ** 0.9;
  const shimmer = 0.82 + 0.18 * Math.sin(u * 17 + time * 1.3 + v * 3);
  return ends * height * shimmer;
}

/** Linear mix of two CSS hex colours into `[r, g, b]` (0 … 1). */
export function mixHex(a: string, b: string, u: number): [number, number, number] {
  const parse = (hex: string): [number, number, number] => {
    const value = Number.parseInt(hex.replace('#', ''), 16);
    return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
  };
  const from = parse(a);
  const to = parse(b);
  return [
    from[0] + (to[0] - from[0]) * u,
    from[1] + (to[1] - from[1]) * u,
    from[2] + (to[2] - from[2]) * u,
  ];
}
