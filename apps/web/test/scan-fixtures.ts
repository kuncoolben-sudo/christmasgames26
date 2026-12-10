import { ANGLE_BY_OPTION, encodeCardPayload, type OptionKey } from '@reindeer/shared';
import type { CardDetection, FrameAnalysis, Quad, TrackedCard } from '@reindeer/vision';

/** A square of `size` pixels with its top-left corner at (x, y). */
export function squareQuad(x: number, y: number, size = 84): Quad {
  return {
    tl: { x, y },
    tr: { x: x + size, y },
    br: { x: x + size, y: y + size },
    bl: { x, y: y + size },
  };
}

/** What the vision engine reports for one card: `option` null means "between two letters". */
export function detection(
  cardCode: string,
  option: OptionKey | null,
  overrides: Partial<CardDetection> = {},
): CardDetection {
  const teamNo = Number(cardCode.slice(1));
  const angleDeg = option ? ANGLE_BY_OPTION[option] : 45;
  const quad = squareQuad(100 + teamNo * 10, 100);
  return {
    payload: encodeCardPayload(cardCode),
    cardCode,
    teamNo,
    quad,
    center: { x: quad.tl.x + 42, y: quad.tl.y + 42 },
    angleDeg,
    reading: option
      ? { status: 'ok', option, angleDeg, deviationDeg: 0 }
      : { status: 'ambiguous', nearest: 'A', angleDeg, deviationDeg: 45 },
    option,
    moduleSizePx: 6,
    skew: 0.1,
    marker: { status: 'confirmed', score: 1, sampled: 16 },
    decoder: 'zxing',
    ...overrides,
  };
}

export function analysis(
  detections: CardDetection[] = [],
  overrides: Partial<FrameAnalysis> = {},
): FrameAnalysis {
  return {
    width: 1280,
    height: 720,
    detections,
    rejected: [],
    timings: { decodeMs: 10, totalMs: 14 },
    decoder: detections.length > 0 ? 'zxing' : null,
    enhancement: null,
    ...overrides,
  };
}

/** A tracked card as the tracker reports it, for component tests that do not run the tracker. */
export function trackedCard(
  cardCode: string,
  state: TrackedCard['state'],
  option: OptionKey | null,
  overrides: Partial<TrackedCard> = {},
): TrackedCard {
  const teamNo = Number(cardCode.slice(1));
  const quad = squareQuad(100 + teamNo * 10, 100);
  return {
    cardCode,
    teamNo,
    state,
    option: state === 'steady' ? option : null,
    latest: option,
    quad,
    center: { x: quad.tl.x + 42, y: quad.tl.y + 42 },
    moduleSizePx: 6,
    visible: true,
    firstSeenMs: 0,
    lastSeenMs: 0,
    hints: [],
    ...overrides,
  };
}
