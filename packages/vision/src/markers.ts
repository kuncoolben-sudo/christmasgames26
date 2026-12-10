import { QR_MODULES, markerSites, referenceSites } from '@reindeer/cards/layout';
import { applyHomography, jacobianAt, symbolHomography, type Mat3 } from './geometry';
import { insideImage, meanOverDisc, median, type GrayImage } from './luma';
import type { MarkerCheck, Point, Quad } from './types';

/**
 * The independent cross-check on the orientation the QR decoder reports (docs/CARDS.md).
 *
 * Every card carries sixteen small squares, four along each edge: A has one filled, B two, C three, D four. Their
 * positions are fixed relative to the QR symbol, so once we know where the symbol is we know where each square
 * should be and whether it should be dark or light. We try all four ways the symbol could be turned. If the way the
 * decoder reported fits the squares, the reading is `confirmed`; if a *different* turn fits them clearly better, the
 * card does not match its own QR code (a misprinted or mis-assembled card) and the reading is `contradicted`;
 * if too few squares are visible to tell — far away, covered by a thumb, glare — it is `unverified`.
 *
 * This is deliberately one-directional: it can veto a reading, never create one. The letter always comes from the QR
 * symbol's geometry.
 */

export interface MarkerConfig {
  /** Smallest white-minus-black difference (grey levels) at which the dots can be judged at all. */
  minContrast: number;
  /** A dot within this share of the contrast, either side of the black/white midpoint, is "cannot tell". */
  undecidedBand: number;
  /** The fewest judged dots for any verdict other than `unverified`. */
  minSampled: number;
  /** Agreement needed to call the claimed orientation confirmed. */
  confirmScore: number;
  /** Agreement an alternative orientation needs, and how far above the claimed one it must be, to contradict it. */
  contradictScore: number;
  contradictMargin: number;
  /** Dots whose sampling disc would be smaller than this many pixels across are not judged. */
  minDiscRadiusPx: number;
}

export const DEFAULT_MARKER_CONFIG: MarkerConfig = {
  minContrast: 45,
  undecidedBand: 0.18,
  minSampled: 8,
  confirmScore: 0.85,
  contradictScore: 0.85,
  contradictMargin: 0.3,
  minDiscRadiusPx: 1.1,
};

interface Hypothesis {
  agree: number;
  disagree: number;
}

const unverified = (sampled = 0, score = 0): MarkerCheck => ({
  status: 'unverified',
  score,
  sampled,
});

/** The decoder's corner order, shifted by `k` quarter turns. */
function rotatedQuad(quad: Quad, k: number): Quad {
  const corners = [quad.tl, quad.tr, quad.br, quad.bl];
  const at = (i: number): Point => corners[(i + k) % 4] as Point;
  return { tl: at(0), tr: at(1), br: at(2), bl: at(3) };
}

function scoreHypothesis(
  gray: GrayImage,
  homography: Mat3,
  threshold: number,
  band: number,
  config: MarkerConfig,
): Hypothesis {
  const result: Hypothesis = { agree: 0, disagree: 0 };
  for (const site of markerSites()) {
    const at = applyHomography(homography, site.at);
    const jac = jacobianAt(homography, site.at);
    const radiusPx = site.radius * Math.sqrt(Math.abs(jac.a * jac.d - jac.b * jac.c));
    if (!(radiusPx >= config.minDiscRadiusPx)) continue;
    if (!insideImage(gray, at, radiusPx + 2)) continue;
    const level = meanOverDisc(gray, at, radiusPx);
    if (Math.abs(level - threshold) <= band) continue; // cannot tell
    const dark = level < threshold;
    if (dark === site.filled) result.agree += 1;
    else result.disagree += 1;
  }
  return result;
}

export interface MarkerScores {
  /** Black and white reference levels measured on the card, and the contrast between them. */
  black: number;
  white: number;
  /** How well the dots fit each way the symbol could be turned: index k = the decoder's corner order shifted k turns. */
  hypotheses: { score: number; sampled: number }[];
}

/**
 * How well the sixteen printed dots fit each of the four ways the symbol could be turned. `null` when the picture
 * cannot be judged at all (the references are off-frame, or there is no contrast). Exposed for diagnostics and tests;
 * `checkMarkers` turns it into a verdict.
 */
export function markerHypothesisScores(
  gray: GrayImage,
  quad: Quad,
  config: MarkerConfig = DEFAULT_MARKER_CONFIG,
): MarkerScores | null {
  const claimed = symbolHomography(quad, QR_MODULES);
  if (!claimed) return null;

  // Black and white reference levels. The three finder patterns sit in three of the symbol's four corners, so the
  // three darkest of the four corner centres are black whichever way the symbol is turned.
  const refs = referenceSites();
  const corners = [
    { x: 3.5, y: 3.5 },
    { x: QR_MODULES - 3.5, y: 3.5 },
    { x: 3.5, y: QR_MODULES - 3.5 },
    { x: QR_MODULES - 3.5, y: QR_MODULES - 3.5 },
  ];
  const probe = (m: Point): number | null => {
    const at = applyHomography(claimed, m);
    const jac = jacobianAt(claimed, m);
    const r = Math.sqrt(Math.abs(jac.a * jac.d - jac.b * jac.c)) * 0.7;
    return insideImage(gray, at, r + 2) ? meanOverDisc(gray, at, r) : null;
  };
  const cornerLevels = corners.map(probe).filter((v): v is number => v !== null);
  const whiteLevels = refs.white.map(probe).filter((v): v is number => v !== null);
  if (cornerLevels.length < 4 || whiteLevels.length < 3) return null;
  const black = median([...cornerLevels].sort((a, b) => a - b).slice(0, 3));
  const white = median(whiteLevels);
  const contrast = white - black;
  if (!(contrast >= config.minContrast)) return null;

  const threshold = (black + white) / 2;
  const band = config.undecidedBand * contrast;
  const hypotheses: { score: number; sampled: number }[] = [];
  for (let k = 0; k < 4; k += 1) {
    const h = k === 0 ? claimed : symbolHomography(rotatedQuad(quad, k), QR_MODULES);
    if (!h) {
      hypotheses.push({ score: 0, sampled: 0 });
      continue;
    }
    const { agree, disagree } = scoreHypothesis(gray, h, threshold, band, config);
    const sampled = agree + disagree;
    hypotheses.push({ score: sampled === 0 ? 0 : agree / sampled, sampled });
  }
  return { black, white, hypotheses };
}

export function checkMarkers(
  gray: GrayImage,
  quad: Quad,
  config: MarkerConfig = DEFAULT_MARKER_CONFIG,
): MarkerCheck {
  const scores = markerHypothesisScores(gray, quad, config);
  if (!scores) return unverified();

  const own = scores.hypotheses[0] as { score: number; sampled: number };
  if (own.sampled < config.minSampled) return unverified(own.sampled, own.score);

  let best = { score: 0, sampled: 0 };
  for (let k = 1; k < 4; k += 1) {
    const candidate = scores.hypotheses[k] as { score: number; sampled: number };
    if (candidate.sampled >= config.minSampled && candidate.score > best.score) best = candidate;
  }

  if (best.score >= config.contradictScore && best.score - own.score >= config.contradictMargin) {
    return { status: 'contradicted', score: own.score, sampled: own.sampled };
  }
  if (own.score >= config.confirmScore) {
    return { status: 'confirmed', score: own.score, sampled: own.sampled };
  }
  return unverified(own.sampled, own.score);
}
