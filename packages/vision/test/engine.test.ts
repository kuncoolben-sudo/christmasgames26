import { describe, expect, it } from 'vitest';
import { OPTION_KEYS, encodeCardPayload, type OptionKey } from '@reindeer/shared';
import {
  createEngine,
  createOpenCvEnhancer,
  type Enhancer,
  type ImageDataLike,
  type QrDecoder,
  type Quad,
  type RawSymbol,
} from '../src';
import {
  cardItem,
  createNodeZxingDecoder,
  loadNodeOpenCv,
  misassembledCardRaster,
  posterRaster,
  renderScene,
  spinForOption,
  type SceneItem,
} from '../src/testing';
import { camera720, cameraPortrait, roster, shoot, sharedEngine, team } from './helpers';

const MILD = { noise: 2, blurPx: 0.5 };

describe('reading the letter', () => {
  it.each(OPTION_KEYS)('reads a card turned to %s and measures where it is', async (option) => {
    const { result, analysis, placed } = await shoot(
      team(7),
      { moduleSizePx: 6, spinDeg: spinForOption(option) },
      MILD,
    );
    expect(result.outcome).toBe('correct');
    const d = analysis.detections[0];
    expect(d?.cardCode).toBe('T07');
    expect(d?.teamNo).toBe(7);
    expect(d?.option).toBe(option);
    expect(d?.moduleSizePx).toBeCloseTo(6, 0);
    expect(d?.marker.status).toBe('confirmed');
    expect(
      Math.hypot(
        (d?.center.x ?? 0) - placed.truth.center.x,
        (d?.center.y ?? 0) - placed.truth.center.y,
      ),
    ).toBeLessThan(1);
    expect(result.angleErrorDeg).toBeDefined();
    expect(Math.abs(result.angleErrorDeg ?? 99)).toBeLessThan(1.5);
    expect(analysis.decoder).toBe('zxing');
    expect(analysis.timings.decodeMs).toBeGreaterThan(0);
  });

  it('reads every team card, each at a different letter', async () => {
    for (const [i, spec] of roster.entries()) {
      const option = OPTION_KEYS[i % 4] as OptionKey;
      const { result, analysis } = await shoot(
        spec,
        { moduleSizePx: 5, spinDeg: spinForOption(option) },
        MILD,
      );
      expect(result.outcome, `${spec.cardCode} ${option}`).toBe('correct');
      expect(analysis.detections[0]?.cardCode).toBe(spec.cardCode);
    }
  });

  it('works in portrait, the way a phone is usually held', async () => {
    for (const option of OPTION_KEYS) {
      const { result } = await shoot(
        team(3),
        { moduleSizePx: 5, spinDeg: spinForOption(option) },
        MILD,
        { camera: cameraPortrait },
      );
      expect(result.outcome, option).toBe('correct');
    }
  });

  it('refuses to name a letter for a card held between two letters', async () => {
    for (const spin of [45, 135, -45, -135, 36, 54, -126]) {
      const { analysis } = await shoot(team(2), { moduleSizePx: 6, spinDeg: spin }, MILD);
      const d = analysis.detections[0];
      expect(d, `spin ${spin}`).toBeDefined();
      expect(d?.option, `spin ${spin}`).toBeNull();
      expect(d?.reading.status).toBe('ambiguous');
    }
  });

  it('accepts a card up to the promised 25 degrees off a letter and refuses past it', async () => {
    for (const option of OPTION_KEYS) {
      const base = spinForOption(option);
      for (const off of [-22, 22]) {
        const { analysis } = await shoot(team(5), { moduleSizePx: 6, spinDeg: base + off }, MILD);
        expect(analysis.detections[0]?.option, `${option} ${off > 0 ? '+' : ''}${off}`).toBe(
          option,
        );
      }
      for (const off of [-30, 30]) {
        const { analysis } = await shoot(team(5), { moduleSizePx: 6, spinDeg: base + off }, MILD);
        expect(analysis.detections[0]?.option, `${option} ${off > 0 ? '+' : ''}${off}`).toBeNull();
      }
    }
  });
});

describe('what is not one of our cards', () => {
  const posterItem = (text: string): SceneItem => {
    const raster = posterRaster(text);
    return {
      raster,
      pose: {
        distanceMm: camera720.focalPx,
        spinDeg: 0,
        yawDeg: 0,
        pitchDeg: 0,
        rollDeg: 0,
        centerPx: { x: 640, y: 360 },
      },
      pivotMm: { x: raster.widthMm / 2, y: raster.heightMm / 2 },
    };
  };
  const readPoster = async (text: string) =>
    sharedEngine().analyze(
      renderScene({
        camera: camera720,
        items: [posterItem(text)],
        degradation: { noise: 2, seed: 9 },
      }).frame,
    );

  it('ignores an unrelated QR code, such as a poster or a menu', async () => {
    const a = await readPoster('https://example.org/lunch-menu');
    expect(a.detections).toEqual([]);
    expect(a.rejected.map((r) => r.reason)).toEqual(['not-a-card']);
  });

  it('ignores a code that looks like a card but fails its check character', async () => {
    const good = encodeCardPayload('T07'); // RR1-T07-?
    const forged = `${good.slice(0, -1)}${good.endsWith('Z') ? 'Y' : 'Z'}`;
    const a = await readPoster(forged);
    expect(a.detections).toEqual([]);
    expect(a.rejected[0]?.reason).toBe('not-a-card');
  });

  it('ignores a card from a different format version', async () => {
    const a = await readPoster('RR2-T07-Q');
    expect(a.detections).toEqual([]);
  });

  it('rejects a mirror image instead of reading it', async () => {
    const { frame } = await shoot(team(4), { moduleSizePx: 6, spinDeg: 90 }, MILD);
    const flipped = new Uint8ClampedArray(frame.data.length);
    for (let y = 0; y < frame.height; y += 1) {
      for (let x = 0; x < frame.width; x += 1) {
        const from = (y * frame.width + x) * 4;
        const to = (y * frame.width + (frame.width - 1 - x)) * 4;
        for (let k = 0; k < 4; k += 1) flipped[to + k] = frame.data[from + k] ?? 0;
      }
    }
    const a = await sharedEngine().analyze({
      data: flipped,
      width: frame.width,
      height: frame.height,
    });
    expect(a.detections).toEqual([]);
    expect(a.rejected.map((r) => r.reason)).toEqual(['mirrored']);
  });

  it('throws out a card whose QR sticker does not match its letters and dots', async () => {
    for (const turns of [1, 2, 3]) {
      const spec = team(6);
      const { analysis } = await shoot(spec, { moduleSizePx: 6, spinDeg: 0 }, MILD, {
        item: { raster: misassembledCardRaster(spec, turns) },
      });
      expect(analysis.detections, `turned ${turns}`).toEqual([]);
      expect(
        analysis.rejected.map((r) => r.reason),
        `turned ${turns}`,
      ).toEqual(['marker-mismatch']);
      expect(analysis.rejected[0]?.cardCode).toBe('T06');
    }
  });
});

describe('several cards at once', () => {
  it('reads all ten cards in one frame', async () => {
    const camera = camera720;
    const placed = roster.map((spec, i) => {
      const col = i % 5;
      const row = Math.floor(i / 5);
      return cardItem(camera, spec, {
        moduleSizePx: 4.5,
        spinDeg: spinForOption(OPTION_KEYS[(i * 3 + row) % 4] as OptionKey),
        centerPx: { x: 150 + col * 245, y: 190 + row * 330 },
      });
    });
    const { frame } = renderScene({
      camera,
      items: placed.map((p) => p.item),
      degradation: { ...MILD, seed: 21 },
    });
    const a = await sharedEngine().analyze(frame);
    expect(a.detections.map((d) => d.cardCode).sort()).toEqual(
      roster.map((t) => t.cardCode).sort(),
    );
    for (const p of placed) {
      const d = a.detections.find((x) => x.cardCode === p.truth.cardCode);
      expect(d?.option, p.truth.cardCode).toBe(p.truth.option);
    }
  });

  it('keeps one detection when the same symbol is seen twice at the same letter, and none when they disagree', async () => {
    const spec = team(9);
    const at = (x: number, spin: number) =>
      cardItem(camera720, spec, { moduleSizePx: 4.5, spinDeg: spin, centerPx: { x, y: 360 } });
    const same = renderScene({
      camera: camera720,
      items: [at(300, 0).item, at(950, 0).item],
      degradation: { ...MILD, seed: 2 },
    });
    const a = await sharedEngine().analyze(same.frame);
    expect(a.detections).toHaveLength(1);
    expect(a.detections[0]?.option).toBe('A');
    expect(a.rejected.map((r) => r.reason)).toEqual(['duplicate']);

    const differ = renderScene({
      camera: camera720,
      items: [at(300, 0).item, at(950, 180).item],
      degradation: { ...MILD, seed: 2 },
    });
    const b = await sharedEngine().analyze(differ.frame);
    expect(b.detections).toEqual([]);
    expect(b.rejected.map((r) => r.reason)).toEqual(['duplicate', 'duplicate']);
  });
});

describe('when a decoder cannot run', () => {
  const quad: Quad = {
    tl: { x: 100, y: 100 },
    tr: { x: 226, y: 100 },
    br: { x: 226, y: 226 },
    bl: { x: 100, y: 226 },
  };
  const frame: ImageDataLike = { data: new Uint8ClampedArray(64 * 64 * 4), width: 64, height: 64 };
  const symbol = (text: string): RawSymbol => ({ text, quad, decoder: 'jsqr', mirrored: false });

  it('switches to the fallback decoder when the primary throws, and stops asking the broken one after three failures', async () => {
    let primaryCalls = 0;
    const primary: QrDecoder = {
      name: 'zxing',
      decode: () => {
        primaryCalls += 1;
        return Promise.reject(new Error('wasm failed to start'));
      },
    };
    const fallback: QrDecoder = {
      name: 'jsqr',
      decode: () => Promise.resolve([symbol(encodeCardPayload('T03'))]),
    };
    const engine = createEngine({ primary, fallback, markers: false });
    for (let i = 0; i < 6; i += 1) {
      const a = await engine.analyze(frame);
      expect(a.detections[0]?.cardCode).toBe('T03');
      expect(a.decoder).toBe('jsqr');
    }
    expect(primaryCalls).toBe(3);
  });

  it('reports the failure when there is nothing to fall back to', async () => {
    const primary: QrDecoder = { name: 'zxing', decode: () => Promise.reject(new Error('boom')) };
    await expect(createEngine({ primary }).analyze(frame)).rejects.toThrow('boom');
  });

  it('puts positions found on an enlarged copy back into the coordinates of the original frame', async () => {
    const enlarged: ImageDataLike = {
      data: new Uint8ClampedArray(128 * 128 * 4),
      width: 128,
      height: 128,
    };
    const primary: QrDecoder = {
      name: 'zxing',
      decode: (f) => Promise.resolve(f.width === 128 ? [symbol(encodeCardPayload('T05'))] : []),
    };
    const enhancer: Enhancer = {
      name: 'fake',
      async *variants() {
        yield { frame: enlarged, scale: 2, label: 'up2' };
      },
    };
    const engine = createEngine({ primary, enhancer, markers: false });

    const plain = await engine.analyze(frame);
    expect(plain.detections).toEqual([]);
    const rescued = await engine.analyze(frame, { enhance: true });
    expect(rescued.enhancement).toBe('fake:up2');
    const d = rescued.detections[0];
    expect(d?.quad.tl).toEqual({ x: 50, y: 50 });
    expect(d?.quad.br).toEqual({ x: 113, y: 113 });
    expect(d?.moduleSizePx).toBeCloseTo(3, 6);
    expect(d?.center.x).toBeCloseTo(81.5, 6);
  });
});

describe('a rescue stage that fails', () => {
  const emptyFrame: ImageDataLike = {
    data: new Uint8ClampedArray(64 * 64 * 4),
    width: 64,
    height: 64,
  };
  const nothing: QrDecoder = { name: 'zxing', decode: () => Promise.resolve([]) };

  it('never fails the frame, reports each failure, and is left alone after three in a row', async () => {
    let asked = 0;
    const errors: unknown[] = [];
    const broken: Enhancer = {
      name: 'broken',
      // eslint-disable-next-line require-yield
      async *variants() {
        asked += 1;
        throw new Error('OpenCV could not start');
      },
    };
    const engine = createEngine({
      primary: nothing,
      enhancer: broken,
      onEnhancerError: (e) => errors.push(e),
    });

    for (let i = 0; i < 6; i += 1) {
      const analysis = await engine.analyze(emptyFrame, { enhance: true });
      expect(analysis.detections).toEqual([]);
      expect(analysis.enhancement).toBeNull();
    }
    expect(asked).toBe(3);
    expect(errors).toHaveLength(3);
  });

  it('forgives a failure that does not repeat', async () => {
    let asked = 0;
    const flaky: Enhancer = {
      name: 'flaky',
      // eslint-disable-next-line require-yield
      async *variants() {
        asked += 1;
        if (asked % 3 !== 0) throw new Error('sometimes');
      },
    };
    const engine = createEngine({ primary: nothing, enhancer: flaky });
    for (let i = 0; i < 12; i += 1) await engine.analyze(emptyFrame, { enhance: true });
    // every third call succeeds, which resets the count, so it is never switched off
    expect(asked).toBe(12);
  });
});

describe('the OpenCV rescue stage (real OpenCV.js)', () => {
  it('reads a small, blurred symbol that the plain decoder misses, without ever naming a wrong letter', async () => {
    const engine = createEngine({
      primary: createNodeZxingDecoder(),
      enhancer: createOpenCvEnhancer({ loadOpenCv: loadNodeOpenCv }),
    });
    let rescued = 0;
    let plainFound = 0;
    for (const [i, option] of OPTION_KEYS.entries()) {
      const spec = roster[i] ?? team(1);
      const placed = cardItem(camera720, spec, { moduleSizePx: 3, spinDeg: spinForOption(option) });
      const { frame } = renderScene({
        camera: camera720,
        items: [placed.item],
        degradation: { noise: 8, blurPx: 1.0, gain: 0.6, seed: 30 + i },
      });
      const plain = await engine.analyze(frame);
      const boosted = await engine.analyze(frame, { enhance: true });
      if (plain.detections.length > 0) plainFound += 1;
      const d = boosted.detections[0];
      if (d) {
        rescued += 1;
        expect(d.option, `${spec.cardCode} ${option}`).toBe(option);
        expect(plain.enhancement).toBeNull();
        expect(boosted.enhancement === null || boosted.enhancement.startsWith('opencv:')).toBe(
          true,
        );
      }
    }
    expect(rescued).toBeGreaterThan(plainFound);
    expect(rescued).toBeGreaterThanOrEqual(3);
    engine.dispose();
  });
});
