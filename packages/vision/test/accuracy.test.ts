import { describe, expect, it } from 'vitest';
import { OPTION_KEYS, readOrientation, type OptionKey } from '@reindeer/shared';
import { createEngine, createJsqrDecoder } from '../src';
import {
  createRng,
  spinForOption,
  tally,
  type Degradation,
  type Evaluation,
  type Rng,
} from '../src/testing';
import { camera720, cameraPortrait, roster, shoot, team } from './helpers';

/**
 * The accuracy claims of docs/PHASE2_REPORT.md, as tests. Frames are rendered from a seed, so the sample is the same
 * on every run; the sweeps in `npm run bench -w @reindeer/vision` show the same conditions with many more frames.
 *
 * The one rule that is absolute: a card must never be read as the wrong letter. Everything else is a rate.
 */

function pick<T>(rng: Rng, items: readonly T[]): T {
  return items[Math.floor(rng.next() * items.length)] as T;
}

describe('inside the working range', () => {
  it('reads every frame correctly: 4–10 px/module, tilt to 40°, mild noise and blur, a card held up to 12° off', async () => {
    const rng = createRng(2024);
    const results: { evaluation: Evaluation; decodeMs: number }[] = [];
    for (let i = 0; i < 30; i += 1) {
      const spec = pick(rng, roster);
      const option = pick(rng, OPTION_KEYS) as OptionKey;
      const shot = await shoot(
        spec,
        {
          moduleSizePx: rng.range(4, 10),
          spinDeg: spinForOption(option) + rng.range(-12, 12),
          yawDeg: rng.range(-40, 40),
          pitchDeg: rng.range(-20, 20),
          cameraRollDeg: rng.range(-6, 6),
          centerPx: { x: rng.range(250, 1030), y: rng.range(150, 570) },
        },
        {
          noise: rng.range(0, 8),
          blurPx: rng.range(0.3, 1.0),
          gain: rng.range(0.6, 1),
          seed: 100 + i,
        },
      );
      results.push({ evaluation: shot.result, decodeMs: shot.analysis.timings.decodeMs });
    }
    const t = tally(results);
    expect(t.wrong).toBe(0);
    expect(t.correct).toBe(t.frames);
    expect(t.maxCornerErrorPx).toBeLessThan(2.5);
    expect(t.maxAngleErrorDeg).toBeLessThan(2.5);
    expect(t.meanDecodeMs).toBeLessThan(60);
  });

  it('keeps the letter when the lighting is bad: a shadow across the card, a bright patch, low contrast', async () => {
    const cases: Degradation[] = [
      {
        noise: 3,
        blurPx: 0.6,
        shadow: { point: { x: 620, y: 360 }, angleDeg: 20, softnessPx: 20, factor: 0.35 },
        seed: 1,
      },
      {
        noise: 3,
        blurPx: 0.6,
        glare: { center: { x: 660, y: 330 }, radiusPx: 40, strength: 150 },
        seed: 2,
      },
      { noise: 4, blurPx: 0.6, gain: 0.25, bias: 25, seed: 3 },
    ];
    for (const [i, degradation] of cases.entries()) {
      for (const option of OPTION_KEYS) {
        const { result } = await shoot(
          team(1 + i),
          { moduleSizePx: 6, spinDeg: spinForOption(option) },
          degradation,
        );
        expect(result.outcome, `case ${i} ${option}`).toBe('correct');
      }
    }
  });

  it('reads a card whose four sheets are joined with a visible gap', async () => {
    for (const gap of [1, 3]) {
      for (const option of OPTION_KEYS) {
        const { result } = await shoot(
          team(8),
          { moduleSizePx: 6, spinDeg: spinForOption(option) },
          { noise: 3, blurPx: 0.6 },
          { item: { seamGapMm: gap } },
        );
        expect(result.outcome, `${gap} mm ${option}`).toBe('correct');
      }
    }
  });

  it('is exact about where the symbol is: corners within a pixel, size within 3 %', async () => {
    for (const modulePx of [4, 8, 14]) {
      const { analysis, placed } = await shoot(
        team(2),
        { moduleSizePx: modulePx, spinDeg: 90 },
        { noise: 2, blurPx: 0.5 },
      );
      const d = analysis.detections[0];
      expect(d, `${modulePx} px/module`).toBeDefined();
      expect(Math.abs((d?.moduleSizePx ?? 0) / modulePx - 1)).toBeLessThan(0.03);
      for (const corner of ['tl', 'tr', 'br', 'bl'] as const) {
        const got = d?.quad[corner];
        const want = placed.truth.quad[corner];
        expect(
          Math.hypot((got?.x ?? 0) - want.x, (got?.y ?? 0) - want.y),
          `${modulePx} px ${corner}`,
        ).toBeLessThan(1.1);
      }
    }
  });
});

describe('outside it, the scanner may miss a card but must not misread one', () => {
  it('never names a wrong letter across 60 frames of heavy blur, noise, tilt, smear, shadow, tiny symbols and fingers', async () => {
    const rng = createRng(77);
    let wrong = 0;
    let found = 0;
    for (let i = 0; i < 60; i += 1) {
      const option = pick(rng, OPTION_KEYS) as OptionKey;
      const modulePx = rng.range(2, 9);
      const placement = {
        moduleSizePx: modulePx,
        // held within ±18° of a letter, which is a hold a person would call unambiguous
        spinDeg: spinForOption(option) + rng.range(-18, 18),
        yawDeg: rng.range(-65, 65),
        pitchDeg: rng.range(-30, 30),
        cameraRollDeg: rng.range(-8, 8),
        centerPx: { x: rng.range(200, 1080), y: rng.range(120, 600) },
      };
      const degradation: Degradation = {
        noise: rng.range(0, 24),
        blurPx: rng.range(0, 2.2),
        gain: rng.range(0.25, 1),
        motion:
          rng.next() < 0.3
            ? { lengthPx: rng.range(2, 12), angleDeg: rng.range(0, 180) }
            : undefined,
        shadow:
          rng.next() < 0.3
            ? {
                point: { x: 640, y: 360 },
                angleDeg: rng.range(0, 180),
                softnessPx: 15,
                factor: 0.3,
              }
            : undefined,
        occluders:
          rng.next() < 0.3
            ? [
                {
                  shape: 'ellipse',
                  center: {
                    x: placement.centerPx.x + rng.range(-60, 60),
                    y: placement.centerPx.y + rng.range(-60, 60),
                  },
                  halfWidthPx: rng.range(10, 30),
                  halfHeightPx: rng.range(10, 40),
                  angleDeg: rng.range(0, 180),
                  level: rng.range(30, 190),
                },
              ]
            : undefined,
        seed: 500 + i,
      };
      const { result } = await shoot(pick(rng, roster), placement, degradation);
      if (result.outcome === 'wrong') wrong += 1;
      if (result.detection) found += 1;
    }
    expect(wrong).toBe(0);
    // the sample is not all misses: the test is only meaningful if many frames were actually read
    expect(found).toBeGreaterThan(15);
  });

  it('answers exactly as the contract says for every spin from -60° to +60° around each letter', async () => {
    // The contract (@reindeer/shared readOrientation) applied to the TRUE spin. Within 1.5° of the 25° limit the
    // measurement error (under 1°) could legitimately tip either way, so those few spins are not asserted.
    let named = 0;
    let refused = 0;
    for (const base of OPTION_KEYS.map(spinForOption)) {
      for (let off = -60; off <= 60; off += 5) {
        const spin = base + off;
        const truth = readOrientation(spin);
        if (Math.abs(truth.deviationDeg - 25) < 1.5) continue;
        const { analysis } = await shoot(
          team(10),
          { moduleSizePx: 6, spinDeg: spin },
          { noise: 2, blurPx: 0.5 },
        );
        const d = analysis.detections[0];
        expect(d, `spin ${spin}`).toBeDefined();
        expect(d?.option, `spin ${spin}`).toBe(truth.status === 'ok' ? truth.option : null);
        if (d?.option) named += 1;
        else refused += 1;
      }
    }
    // Per letter: 9 spins within 23.5° (named) and 14 outside the 25° limit (refused); the two at ±25° are skipped.
    expect(named).toBe(4 * 9);
    expect(refused).toBe(4 * 14);
  });
});

describe('the pure-JavaScript fallback decoder', () => {
  it('reads cards at moderate range, with the same orientation logic', async () => {
    const engine = createEngine({ primary: createJsqrDecoder() });
    let correct = 0;
    for (const [i, option] of OPTION_KEYS.entries()) {
      for (const camera of [camera720, cameraPortrait]) {
        const { result, analysis } = await shoot(
          team(1 + i),
          { moduleSizePx: 5, spinDeg: spinForOption(option) },
          { noise: 6, blurPx: 0.8, seed: 40 + i },
          { camera, engine },
        );
        expect(result.outcome === 'correct' || result.outcome === 'missed', `${option}`).toBe(true);
        if (result.outcome === 'correct') {
          correct += 1;
          expect(analysis.decoder).toBe('jsqr');
        }
      }
    }
    expect(correct).toBe(8);
    engine.dispose();
  });
});
