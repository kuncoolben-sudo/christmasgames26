/**
 * Stroke versions of the few glyphs the synthetic ink model draws itself (the badge letters A–D and the team
 * number). Real artwork uses a real font; these only have to look like dark strokes of the right size and place when
 * a test image is rendered. Coordinates: x 0…1 (left → right), y 0…1 (top → bottom) inside the glyph's box.
 */

export type Polyline = ReadonlyArray<readonly [number, number]>;

function arc(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  fromDeg: number,
  toDeg: number,
  steps = 16,
): Polyline {
  const points: Array<readonly [number, number]> = [];
  for (let i = 0; i <= steps; i += 1) {
    const a = ((fromDeg + ((toDeg - fromDeg) * i) / steps) * Math.PI) / 180;
    points.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  return points;
}

const LETTERS: Readonly<Record<string, readonly Polyline[]>> = {
  A: [
    [
      [0, 1],
      [0.5, 0],
      [1, 1],
    ],
    [
      [0.2, 0.68],
      [0.8, 0.68],
    ],
  ],
  B: [
    [
      [0, 0],
      [0, 1],
    ],
    [[0, 0], ...arc(0.55, 0.25, 0.4, 0.25, -90, 90, 10), [0, 0.5]],
    [[0, 0.5], ...arc(0.55, 0.75, 0.45, 0.25, -90, 90, 10), [0, 1]],
  ],
  C: [arc(0.55, 0.5, 0.5, 0.5, -40, -320, 20)],
  D: [
    [
      [0, 0],
      [0, 1],
    ],
    [[0, 0], ...arc(0.5, 0.5, 0.5, 0.5, -90, 90, 16), [0, 1]],
  ],
};

// seven-segment digits: a top, b upper right, c lower right, d bottom, e lower left, f upper left, g middle
const SEGMENTS: Readonly<Record<string, Polyline>> = {
  a: [
    [0, 0],
    [1, 0],
  ],
  b: [
    [1, 0],
    [1, 0.5],
  ],
  c: [
    [1, 0.5],
    [1, 1],
  ],
  d: [
    [0, 1],
    [1, 1],
  ],
  e: [
    [0, 0.5],
    [0, 1],
  ],
  f: [
    [0, 0],
    [0, 0.5],
  ],
  g: [
    [0, 0.5],
    [1, 0.5],
  ],
};
const DIGIT_SEGMENTS: Readonly<Record<string, string>> = {
  '0': 'abcdef',
  '1': 'bc',
  '2': 'abged',
  '3': 'abgcd',
  '4': 'fgbc',
  '5': 'afgcd',
  '6': 'afgedc',
  '7': 'abc',
  '8': 'abcdefg',
  '9': 'abcdfg',
};

/** Strokes for one character, or `null` when the model has no outline for it. */
export function glyphStrokes(char: string): readonly Polyline[] | null {
  const letter = LETTERS[char];
  if (letter) return letter;
  const segments = DIGIT_SEGMENTS[char];
  if (!segments) return null;
  return [...segments].map((s) => SEGMENTS[s]).filter((p): p is Polyline => p !== undefined);
}

/** Width of a glyph box relative to its height. */
export function glyphAspect(char: string): number {
  return char === 'A' || char === 'B' || char === 'C' || char === 'D' ? 0.78 : 0.56;
}
