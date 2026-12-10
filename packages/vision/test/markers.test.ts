import { describe, expect, it } from 'vitest';
import { OPTION_KEYS } from '@reindeer/shared';
import { markerSites } from '@reindeer/cards/layout';
import { checkMarkers, markerHypothesisScores, toGray } from '../src';
import {
  cardItem,
  misassembledCardRaster,
  renderScene,
  spinForOption,
  type Occluder,
} from '../src/testing';
import { camera720, team } from './helpers';

function frameOf(
  options: {
    modulePx?: number;
    spin?: number;
    turns?: number;
    degradation?: Parameters<typeof renderScene>[0]['degradation'];
    occluders?: Occluder[];
    centerPx?: { x: number; y: number };
  } = {},
) {
  const spec = team(4);
  const placed = cardItem(
    camera720,
    spec,
    { moduleSizePx: options.modulePx ?? 6, spinDeg: options.spin ?? 0, centerPx: options.centerPx },
    options.turns ? { raster: misassembledCardRaster(spec, options.turns) } : {},
  );
  const { frame } = renderScene({
    camera: camera720,
    items: [placed.item],
    degradation: {
      noise: 3,
      blurPx: 0.6,
      seed: 5,
      occluders: options.occluders,
      ...options.degradation,
    },
  });
  const t = placed.truth.quad;
  const corners = [t.tl, t.tr, t.br, t.bl];
  // A decoder reports corners in the SYMBOL's own order. For a symbol pasted on turned `turns` quarter turns
  // clockwise, its own top-left sits `turns` corners further round.
  const at = (i: number) => corners[(i + (options.turns ?? 0)) % 4]!;
  const quad = { tl: at(0), tr: at(1), br: at(2), bl: at(3) };
  return { gray: toGray(frame), quad };
}

function check(options: Parameters<typeof frameOf>[0] = {}) {
  const { gray, quad } = frameOf(options);
  return checkMarkers(gray, quad);
}

describe('marker cross-check', () => {
  it.each(OPTION_KEYS)('confirms a correctly assembled card turned to %s', (option) => {
    const r = check({ spin: spinForOption(option) });
    expect(r.status).toBe('confirmed');
    expect(r.score).toBeGreaterThanOrEqual(0.95);
    expect(r.sampled).toBeGreaterThanOrEqual(14);
  });

  it.each([1, 2, 3])(
    'contradicts a card whose QR sticker is turned %i quarter turn(s)',
    (turns) => {
      for (const spin of [0, 90]) expect(check({ spin, turns }).status).toBe('contradicted');
    },
  );

  it('scores the right turn high and every wrong turn low', () => {
    const good = frameOf();
    const scores = markerHypothesisScores(good.gray, good.quad);
    expect(scores?.hypotheses[0]?.score).toBeGreaterThanOrEqual(0.95);
    for (const k of [1, 2, 3]) {
      // The wrong turns put the expected dots on blank paper, so they can only agree on the hollow ones.
      expect(scores?.hypotheses[k]?.score, `turn ${k}`).toBeLessThanOrEqual(0.6);
    }
    for (const turns of [1, 2, 3]) {
      const bad = frameOf({ turns });
      const s = markerHypothesisScores(bad.gray, bad.quad);
      // The decoder's corner order is `turns` corners round from the artwork's; shifting it back by the rest of the
      // way round (4 − turns) recovers the artwork's own frame.
      expect(
        s?.hypotheses[(4 - turns) % 4]?.score,
        `sticker turned ${turns}`,
      ).toBeGreaterThanOrEqual(0.95);
      expect(s?.hypotheses[0]?.score, `sticker turned ${turns}`).toBeLessThanOrEqual(0.6);
    }
  });

  it('measures the black and white of the card to calibrate against', () => {
    const { gray, quad } = frameOf();
    const s = markerHypothesisScores(gray, quad);
    expect(s?.black).toBeLessThan(60);
    expect(s?.white).toBeGreaterThan(200);
  });

  it('cannot judge the dots when the card is too far away, and says unverified instead of guessing', () => {
    expect(check({ modulePx: 1.6 }).status).toBe('unverified');
  });

  it('says unverified, not contradicted, when the dots are covered', () => {
    // A dark sleeve over the whole top edge, where edge A's dots are.
    const over: Occluder = {
      shape: 'rect',
      center: { x: 640, y: 360 - 12.5 * 6 },
      halfWidthPx: 16 * 6,
      halfHeightPx: 3 * 6,
      angleDeg: 0,
      level: 30,
    };
    const r = check({ occluders: [over] });
    expect(r.status).not.toBe('contradicted');
  });

  it('says unverified when the picture has no contrast to judge by', () => {
    expect(check({ degradation: { gain: 0.05 } }).status).toBe('unverified');
  });

  it('still judges a card whose outer dots fall outside the frame', () => {
    const r = check({ centerPx: { x: 640, y: 150 } });
    expect(r.status).not.toBe('contradicted');
    expect(r.sampled).toBeLessThan(16);
  });
});

describe('the dot pattern itself', () => {
  it('has the printed layout: 1, 2, 3 and 4 filled dots on A, B, C and D', () => {
    const filledOn = (option: string): number =>
      markerSites().filter((s) => s.option === option && s.filled).length;
    expect(OPTION_KEYS.map(filledOn)).toEqual([1, 2, 3, 4]);
    expect(markerSites()).toHaveLength(16);
  });
});
