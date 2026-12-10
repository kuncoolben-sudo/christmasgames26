import { describe, expect, it } from 'vitest';
import { ANGLE_BY_OPTION, OPTION_KEYS, normalizeAngleDeg, readOrientation } from '@reindeer/shared';
import { MODULE_MM, QR_MODULES, SYMBOL_CENTER_MM, moduleToMm } from '@reindeer/cards/layout';
import { estimatePose } from '../src/pose';
import type { Point, Quad } from '../src/types';
import { phoneCamera, planeToImage, projectQuad } from '../src/testing';

/** A square symbol of `side` pixels centred at `c`, turned `deg` degrees clockwise (screen coordinates). */
function squareQuad(c: Point, side: number, deg: number): Quad {
  const a = (deg * Math.PI) / 180;
  const at = (x: number, y: number): Point => ({
    x: c.x + x * Math.cos(a) - y * Math.sin(a),
    y: c.y + x * Math.sin(a) + y * Math.cos(a),
  });
  const h = side / 2;
  return { tl: at(-h, -h), tr: at(h, -h), br: at(h, h), bl: at(-h, h) };
}

function poseOf(spinDeg: number, yawDeg: number, pitchDeg: number, centerPx: Point) {
  const camera = phoneCamera(1280, 720);
  const corner = (mx: number, my: number): Point => moduleToMm({ x: mx, y: my });
  const h = planeToImage(
    camera,
    {
      distanceMm: (MODULE_MM * camera.focalPx) / 6,
      spinDeg,
      yawDeg,
      pitchDeg,
      rollDeg: 0,
      centerPx,
    },
    { x: SYMBOL_CENTER_MM.x, y: SYMBOL_CENTER_MM.y },
  );
  return estimatePose(
    projectQuad(h, [
      corner(0, 0),
      corner(QR_MODULES, 0),
      corner(QR_MODULES, QR_MODULES),
      corner(0, QR_MODULES),
    ]),
  );
}

describe('estimatePose', () => {
  it('reads the angle, module size and centre of a symbol seen square-on', () => {
    const pose = estimatePose(squareQuad({ x: 300, y: 200 }, 126, 0));
    expect(pose?.angleDeg).toBeCloseTo(0, 6);
    expect(pose?.moduleSizePx).toBeCloseTo(6, 6);
    expect(pose?.skew).toBeCloseTo(0, 6);
    expect(pose?.center.x).toBeCloseTo(300, 6);
    expect(pose?.center.y).toBeCloseTo(200, 6);
  });

  it.each(OPTION_KEYS)('reports %s at its canonical angle', (option) => {
    const pose = estimatePose(squareQuad({ x: 300, y: 200 }, 105, ANGLE_BY_OPTION[option]));
    expect(normalizeAngleDeg((pose?.angleDeg ?? 999) - ANGLE_BY_OPTION[option])).toBeCloseTo(0, 6);
    expect(pose?.moduleSizePx).toBeCloseTo(5, 6);
  });

  it('follows any roll, not only quarter turns', () => {
    for (const deg of [-170, -135, -60, -17, 3, 44, 91, 133, 179]) {
      const pose = estimatePose(squareQuad({ x: 0, y: 0 }, 84, deg));
      expect(normalizeAngleDeg((pose?.angleDeg ?? 999) - deg)).toBeCloseTo(0, 6);
    }
  });

  it('rejects a mirror image and a degenerate quad', () => {
    const q = squareQuad({ x: 100, y: 100 }, 100, 0);
    expect(estimatePose({ tl: q.tr, tr: q.tl, br: q.bl, bl: q.br })).toBeNull();
    expect(estimatePose({ tl: q.tl, tr: q.tl, br: q.tl, bl: q.tl })).toBeNull();
  });

  it('keeps the angle of a card tilted about one axis, centred in the frame, to under a degree', () => {
    for (const [yaw, pitch] of [
      [30, 0],
      [60, 0],
      [-45, 0],
      [0, 30],
      [0, -45],
    ] as const) {
      for (const option of OPTION_KEYS) {
        const pose = poseOf(ANGLE_BY_OPTION[option], yaw, pitch, { x: 640, y: 360 });
        expect(
          Math.abs(normalizeAngleDeg((pose?.angleDeg ?? 999) - ANGLE_BY_OPTION[option])),
          `yaw ${yaw} pitch ${pitch} ${option}`,
        ).toBeLessThan(1);
        expect(pose?.moduleSizePx).toBeGreaterThan(2.5);
        expect(pose?.skew).toBeGreaterThan(0.05);
      }
    }
  });

  it('bounds the error for a card tilted two ways or held off to one side, and still names the right letter', () => {
    // Measured worst cases (docs/CARDS.md, "How tilt affects the reading"): a card leaned back AND turned shows
    // slanted edges, so its apparent angle drifts. The drift is far smaller than the 25° the scanner tolerates, and
    // nowhere near the 65° it would take to read the neighbouring letter.
    for (const [yaw, pitch, offset, bound] of [
      [40, 25, 0, 11],
      [60, -30, 0, 20],
      [60, 0, 300, 5.5],
      [0, 45, 300, 9],
      [45, 30, 300, 6.5],
    ] as const) {
      for (const option of OPTION_KEYS) {
        const pose = poseOf(ANGLE_BY_OPTION[option], yaw, pitch, {
          x: 640 + offset,
          y: 360 + offset / 2,
        });
        const where = `yaw ${yaw} pitch ${pitch} offset ${offset} ${option}`;
        expect(
          Math.abs(normalizeAngleDeg((pose?.angleDeg ?? 999) - ANGLE_BY_OPTION[option])),
          where,
        ).toBeLessThan(bound);
        const reading = readOrientation(pose?.angleDeg ?? 999);
        expect(reading.status === 'ok' ? reading.option : null, where).toBe(option);
      }
    }
  });

  it('reports a phone roll one-for-one (the scanner does not compensate for it)', () => {
    const camera = phoneCamera(1280, 720);
    const pivot = { x: SYMBOL_CENTER_MM.x, y: SYMBOL_CENTER_MM.y };
    const corner = (mx: number, my: number): Point => moduleToMm({ x: mx, y: my });
    const corners = [
      corner(0, 0),
      corner(QR_MODULES, 0),
      corner(QR_MODULES, QR_MODULES),
      corner(0, QR_MODULES),
    ] as const;
    for (const roll of [-20, -8, 8, 20]) {
      const h = planeToImage(
        camera,
        {
          distanceMm: (MODULE_MM * camera.focalPx) / 6,
          spinDeg: 0,
          yawDeg: 0,
          pitchDeg: 0,
          rollDeg: roll,
          centerPx: { x: 640, y: 360 },
        },
        pivot,
      );
      expect(estimatePose(projectQuad(h, corners))?.angleDeg).toBeCloseTo(roll, 6);
    }
  });
});
