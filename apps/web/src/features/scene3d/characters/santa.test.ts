import type { BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import {
  buildSantaArm,
  buildSantaHead,
  buildSantaLeg,
  buildSantaTorso,
  SANTA_RIG,
} from './santa-geometry';
import {
  SIT_DROP,
  santaPose,
  santaStrideAt,
  santaTransform,
  SANTA_STRIDE_LENGTH,
} from './santa-pose';

const triangles = (geometry: BufferGeometry) => (geometry.index?.count ?? 0) / 3;

describe('Santa, built', () => {
  const parts = {
    torso: buildSantaTorso(),
    jolly: buildSantaHead('jolly'),
    sad: buildSantaHead('sad'),
    arm: buildSantaArm(),
    leg: buildSantaLeg(),
  };

  it('is cut into pieces that each merge into one coloured geometry', () => {
    for (const geometry of Object.values(parts)) {
      expect(geometry.index).not.toBeNull();
      expect(Object.keys(geometry.attributes).sort()).toEqual(['color', 'normal', 'position']);
      expect(triangles(geometry)).toBeGreaterThan(20);
    }
  });

  it('stands on the ground: the soles are as far below the hips as the hips are high', () => {
    const sole = (parts.leg.boundingBox?.min.y ?? 0) + SANTA_RIG.hipY;
    expect(Math.abs(sole)).toBeLessThan(0.08);
  });

  it('reaches the top of his hat where the rig says', () => {
    const top = (parts.jolly.boundingBox?.max.y ?? 0) + SANTA_RIG.headY;
    expect(top).toBeCloseTo(SANTA_RIG.topY, 0);
    expect(top).toBeGreaterThan(3.4);
    expect(top).toBeLessThan(4.4);
  });

  it('is round: wider than a reindeer, with the belly in front of the shoulders', () => {
    const torso = parts.torso.boundingBox;
    expect((torso?.max.x ?? 0) - (torso?.min.x ?? 0)).toBeGreaterThan(1.9);
    expect(torso?.max.z ?? 0).toBeGreaterThan(0.9);
  });

  it('has a sad face that differs from the jolly one but is as big', () => {
    expect(parts.sad.attributes.position?.array).not.toEqual(
      parts.jolly.attributes.position?.array,
    );
    expect(
      Math.abs((parts.sad.boundingBox?.max.y ?? 0) - (parts.jolly.boundingBox?.max.y ?? 0)),
    ).toBeLessThan(0.05);
  });

  it('is cheap: one Santa, outlined, costs a small part of the 150 000-triangle budget', () => {
    const one =
      triangles(parts.torso) +
      triangles(parts.jolly) +
      2 * triangles(parts.arm) +
      2 * triangles(parts.leg);
    expect(one * 2).toBeLessThan(15_000);
  });
});

describe('Santa, posed', () => {
  it('stands still and upright by default, a little rounded by his own arms', () => {
    const t = santaTransform(santaPose());
    expect(t.hipsDrop).toBe(0);
    expect(t.bowX).toBe(0);
    expect(t.legLeftX).toBeCloseTo(0, 6);
    expect(t.armLeft[1]).toBeLessThan(0);
    expect(t.armRight[1]).toBeGreaterThan(0);
  });

  it('swings opposite legs and arms when he walks, and bobs', () => {
    const t = santaTransform(santaPose({ walk: 1, stride: Math.PI / 2 }));
    expect(t.legLeftX).toBeCloseTo(-t.legRightX, 6);
    expect(Math.abs(t.legLeftX)).toBeGreaterThan(0.5);
    expect(Math.sign(t.armLeft[0])).toBe(-Math.sign(t.legLeftX));
    expect(t.bobY).toBeGreaterThan(0.05);
  });

  it('does not swing his legs when he is only standing', () => {
    expect(santaTransform(santaPose({ walk: 0, stride: 1.3 })).legLeftX).toBeCloseTo(0, 6);
  });

  it('sits with the seat on the snow and both legs out in front', () => {
    const t = santaTransform(santaPose({ sit: 1, walk: 1, stride: 1 }));
    expect(t.hipsDrop).toBeCloseTo(-SIT_DROP, 6);
    expect(t.legLeftX).toBeCloseTo(-Math.PI / 2, 6);
    expect(t.legRightX).toBeCloseTo(-Math.PI / 2, 6);
    // A seated man does not march.
    expect(t.bobY).toBeCloseTo(0, 6);
  });

  it('bows forward and drops his head when he slumps', () => {
    const t = santaTransform(santaPose({ slump: 1 }));
    expect(t.bowX).toBeGreaterThan(0.3);
    expect(t.headTiltX).toBeGreaterThan(0.3);
  });

  it('lifts the whole figure for a hop', () => {
    expect(santaTransform(santaPose({ lift: 0.8 })).bobY).toBeCloseTo(0.8, 6);
  });

  it('adds the arm angles of the pose to the swing', () => {
    const t = santaTransform(santaPose({ armRight: [-1.5, 0.4], armLeft: [0, 2.6] }));
    expect(t.armRight[0]).toBeCloseTo(-1.5, 6);
    expect(t.armRight[1]).toBeCloseTo(0.58, 6);
    expect(t.armLeft[1]).toBeCloseTo(2.42, 6);
  });

  it('turns his stride into distance', () => {
    expect(santaStrideAt(SANTA_STRIDE_LENGTH)).toBeCloseTo(Math.PI * 2, 6);
    expect(santaStrideAt(0)).toBe(0);
  });

  it('keeps every number finite for any pose', () => {
    const t = santaTransform(
      santaPose({
        stride: 1e4,
        walk: 1,
        sit: 0.5,
        slump: 0.5,
        idle: 99,
        lift: 3,
        look: 1,
        nod: -1,
      }),
    );
    for (const value of [
      t.hipsDrop,
      t.bowX,
      t.headTiltX,
      t.headYaw,
      t.legLeftX,
      t.legRightX,
      t.bobY,
      t.breath,
    ]) {
      expect(Number.isFinite(value)).toBe(true);
    }
  });
});
