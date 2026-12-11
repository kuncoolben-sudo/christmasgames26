import type { BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import {
  buildGrinchArm,
  buildGrinchBody,
  buildGrinchHead,
  GRINCH_MOODS,
  GRINCH_RIG,
} from './grinch-geometry';
import {
  alignY,
  buildReindeerBody,
  buildReindeerHead,
  buildReindeerLeg,
  buildReindeerSaddle,
  buildReindeerScarf,
  REINDEER_RIG,
} from './reindeer-geometry';

const triangles = (geometry: BufferGeometry) => (geometry.index?.count ?? 0) / 3;

function expectModel(geometry: BufferGeometry) {
  // Indexed, with the three attributes `mergeParts` keeps, so one draw call paints it.
  expect(geometry.index).not.toBeNull();
  expect(Object.keys(geometry.attributes).sort()).toEqual(['color', 'normal', 'position']);
  expect(geometry.boundingBox).not.toBeNull();
  expect(triangles(geometry)).toBeGreaterThan(20);
}

describe('the reindeer', () => {
  const parts = {
    body: buildReindeerBody(),
    head: buildReindeerHead(),
    leg: buildReindeerLeg(),
    saddle: buildReindeerSaddle(),
    scarf: buildReindeerScarf(),
  };

  it('is cut into pieces that each merge into one coloured geometry', () => {
    for (const geometry of Object.values(parts)) expectModel(geometry);
  });

  it('reaches exactly as high as the rig says: the antler tips, with the badge resting on them', () => {
    const tips = (parts.head.boundingBox?.max.y ?? 0) + REINDEER_RIG.neckY;
    expect(tips).toBeCloseTo(REINDEER_RIG.topY, 1);
    expect(tips).toBeGreaterThan(parts.body.boundingBox?.max.y ?? 0);
    expect(REINDEER_RIG.badgeY).toBeLessThan(REINDEER_RIG.topY);
    expect(REINDEER_RIG.badgeY).toBeGreaterThan(REINDEER_RIG.topY - 0.3);
  });

  it('stands on its four hooves: the legs end on the ground when hung from the hips', () => {
    const hoofs = (parts.leg.boundingBox?.min.y ?? 0) + REINDEER_RIG.hipY;
    expect(Math.abs(hoofs)).toBeLessThan(0.05);
  });

  it('hangs its legs from the hips', () => {
    expect(parts.leg.boundingBox?.max.y ?? 0).toBeLessThan(0.05);
  });

  it('is cheap enough for ten of them, outlined, to use less than half of the 150 000-triangle budget', () => {
    const one =
      Object.values(parts).reduce((sum, geometry) => sum + triangles(geometry), 0) +
      3 * triangles(parts.leg);
    // Every piece is drawn twice (the outline), and there are ten reindeer; the rest of the scene needs the other half.
    expect(one * 2 * 10).toBeLessThan(75_000);
  });
});

describe('alignY', () => {
  it('leaves a cylinder standing when it is to point up', () => {
    expect(alignY([0, 1, 0]).map((angle) => Math.abs(angle))).toEqual([0, 0, 0]);
  });

  it('tips a cylinder onto its side to point along x', () => {
    const [x, y, z] = alignY([1, 0, 0]);
    // Rotating +Y onto +X is a quarter turn about Z.
    expect(Math.abs(x)).toBeCloseTo(0, 5);
    expect(Math.abs(y)).toBeCloseTo(0, 5);
    expect(Math.abs(z)).toBeCloseTo(Math.PI / 2, 5);
  });
});

describe('the Grinch', () => {
  const parts = { body: buildGrinchBody(), head: buildGrinchHead(), arm: buildGrinchArm() };

  it('is cut into pieces that each merge into one coloured geometry', () => {
    for (const geometry of Object.values(parts)) expectModel(geometry);
  });

  it('is about as tall as his rig says, with the hat on top', () => {
    const top = (parts.head.boundingBox?.max.y ?? 0) + GRINCH_RIG.headY;
    expect(top).toBeGreaterThan(GRINCH_RIG.topY - 0.5);
    expect(top).toBeLessThan(GRINCH_RIG.topY + 0.5);
    expect(parts.body.boundingBox?.min.y ?? 0).toBeGreaterThan(-0.06);
  });

  it('keeps his chest where the baubles are aimed, inside his body', () => {
    const box = parts.body.boundingBox;
    expect(GRINCH_RIG.chestY).toBeGreaterThan(box?.min.y ?? 0);
    expect(GRINCH_RIG.chestY).toBeLessThan(box?.max.y ?? 0);
  });

  it('is cheap: a few thousand triangles, outline included', () => {
    const total =
      Object.values(parts).reduce((sum, geometry) => sum + triangles(geometry), 0) +
      triangles(parts.arm);
    expect(total * 2).toBeLessThan(20_000);
  });
});

describe("the Grinch's faces", () => {
  const heads = Object.fromEntries(GRINCH_MOODS.map((mood) => [mood, buildGrinchHead(mood)]));

  it('has one head per mood, each a single coloured geometry', () => {
    expect(GRINCH_MOODS).toEqual(['scheming', 'surprised', 'smile', 'beaten']);
    for (const geometry of Object.values(heads)) expectModel(geometry);
  });

  it('keeps the scowling head as the default, so the race and the battle look as they did', () => {
    const plain = buildGrinchHead();
    expect(plain.attributes.position?.array).toEqual(heads.scheming?.attributes.position?.array);
  });

  it('draws a different face for every mood, on the same head and hat', () => {
    const faces = GRINCH_MOODS.map((mood) =>
      Array.from(heads[mood]?.attributes.position?.array ?? []),
    );
    for (let a = 0; a < faces.length; a += 1) {
      for (let b = a + 1; b < faces.length; b += 1) expect(faces[a]).not.toEqual(faces[b]);
    }
    const tops = GRINCH_MOODS.map((mood) => heads[mood]?.boundingBox?.max.y ?? 0);
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(0.01);
  });
});
