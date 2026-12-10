import { normalizeAngleDeg } from '@reindeer/shared';
import { distance } from '../geometry';
import type { CardDetection, FrameAnalysis, Quad, RejectionReason } from '../types';
import type { CardTruth } from './cards';

/**
 * How one card in one frame came out. `wrong` is the one that must never happen: a confident letter that is not the
 * one the card is turned to.
 */
export type Outcome =
  | 'correct' // the right letter
  | 'wrong' // a letter, but the wrong one
  | 'ambiguous' // found, but refused to name a letter (the card is between letters)
  | 'rejected' // found, and deliberately thrown out (tilt, marker mismatch, …)
  | 'missed'; // not found at all

export interface Evaluation {
  outcome: Outcome;
  detection?: CardDetection;
  /** Why the card was thrown out, when `outcome` is `rejected`. */
  reason?: RejectionReason;
  /** Mean distance between the reported and the true corners of the symbol, in pixels. */
  cornerErrorPx?: number;
  /** Reported minus the angle a perfect measurement of the image would give, degrees in (-180, 180]. */
  angleErrorDeg?: number;
}

function meanCornerError(a: Quad, b: Quad): number {
  return (
    (distance(a.tl, b.tl) + distance(a.tr, b.tr) + distance(a.br, b.br) + distance(a.bl, b.bl)) / 4
  );
}

export function evaluate(truth: CardTruth, analysis: FrameAnalysis): Evaluation {
  const detection = analysis.detections.find((d) => d.cardCode === truth.cardCode);
  if (!detection) {
    const thrown = analysis.rejected.find((r) => r.cardCode === truth.cardCode);
    return thrown ? { outcome: 'rejected', reason: thrown.reason } : { outcome: 'missed' };
  }
  const base = {
    detection,
    cornerErrorPx: meanCornerError(detection.quad, truth.quad),
    angleErrorDeg: normalizeAngleDeg(detection.angleDeg - truth.imageAngleDeg),
  };
  if (detection.option === null) return { outcome: 'ambiguous', ...base };
  // A card between letters has no right answer, so any letter named for it counts against the scanner.
  return { outcome: detection.option === truth.option ? 'correct' : 'wrong', ...base };
}

export interface Tally {
  frames: number;
  correct: number;
  wrong: number;
  ambiguous: number;
  rejected: number;
  missed: number;
  /** Of the cards found: how the printed-dot cross-check judged them. `vetoed` = thrown out by it. */
  markerConfirmed: number;
  markerUnverified: number;
  markerVetoed: number;
  /** Worst corner error seen (pixels) and worst angle error (degrees, absolute), over the found cards. */
  maxCornerErrorPx: number;
  maxAngleErrorDeg: number;
  /** Mean decode time per frame (milliseconds), when the analyses carried timings. */
  meanDecodeMs: number;
}

export function tally(results: readonly { evaluation: Evaluation; decodeMs?: number }[]): Tally {
  const t: Tally = {
    frames: results.length,
    correct: 0,
    wrong: 0,
    ambiguous: 0,
    rejected: 0,
    missed: 0,
    markerConfirmed: 0,
    markerUnverified: 0,
    markerVetoed: 0,
    maxCornerErrorPx: 0,
    maxAngleErrorDeg: 0,
    meanDecodeMs: 0,
  };
  let ms = 0;
  for (const r of results) {
    t[r.evaluation.outcome] += 1;
    const status = r.evaluation.detection?.marker.status;
    if (status === 'confirmed') t.markerConfirmed += 1;
    else if (status === 'unverified') t.markerUnverified += 1;
    if (r.evaluation.reason === 'marker-mismatch') t.markerVetoed += 1;
    t.maxCornerErrorPx = Math.max(t.maxCornerErrorPx, r.evaluation.cornerErrorPx ?? 0);
    t.maxAngleErrorDeg = Math.max(t.maxAngleErrorDeg, Math.abs(r.evaluation.angleErrorDeg ?? 0));
    ms += r.decodeMs ?? 0;
  }
  t.meanDecodeMs = results.length === 0 ? 0 : ms / results.length;
  return t;
}
