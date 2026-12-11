import type { BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import {
  buildCatapultArm,
  buildCatapultBase,
  CATAPULT_ARM,
  CATAPULT_PIVOT,
} from './catapult-geometry';
import { buildHeart } from './heart-geometry';
import { buildSack, SACK_HEIGHT, SACK_MOUTH_Y } from './sack-geometry';
import { buildSleigh, SLEIGH_CARGO, SLEIGH_SEAT } from './sleigh-geometry';
import {
  buildHouse,
  buildLampPost,
  buildSnowman,
  HOUSE,
  HOUSE_PALETTES,
  HOUSE_SPOTS,
  LAMP_SPOTS,
  panePlaces,
  SNOWMAN_SPOTS,
} from './village-geometry';

const triangles = (geometry: BufferGeometry) =>
  (geometry.index ? geometry.index.count : (geometry.attributes.position?.count ?? 0)) / 3;

function size(geometry: BufferGeometry) {
  const box = geometry.boundingBox;
  if (!box) throw new Error('no bounding box');
  return {
    min: box.min,
    max: box.max,
    width: box.max.x - box.min.x,
    height: box.max.y - box.min.y,
    depth: box.max.z - box.min.z,
  };
}

function expectColoured(geometry: BufferGeometry) {
  expect(Object.keys(geometry.attributes).sort()).toEqual(['color', 'normal', 'position']);
  expect(triangles(geometry)).toBeGreaterThan(20);
  const positions = geometry.attributes.position?.array ?? [];
  expect(positions.every(Number.isFinite)).toBe(true);
}

describe('the sleigh', () => {
  const whole = buildSleigh(false);
  const broken = buildSleigh(true);

  it('is one coloured geometry, whole or broken', () => {
    expectColoured(whole);
    expectColoured(broken);
  });

  it('rests on its runners and is a sleigh-sized thing: about 3.5 long and 2 high, longest along x', () => {
    const s = size(whole);
    expect(s.min.y).toBeGreaterThan(-0.01);
    expect(s.min.y).toBeLessThan(0.12);
    expect(s.width).toBeGreaterThan(3.3);
    expect(s.width).toBeLessThan(4.4);
    expect(s.height).toBeGreaterThan(1.6);
    expect(s.height).toBeLessThan(2.4);
    expect(s.depth).toBeLessThan(s.width);
  });

  it('has its seat and cargo inside the body', () => {
    const s = size(whole);
    for (const spot of [SLEIGH_SEAT, SLEIGH_CARGO]) {
      expect(spot.x).toBeGreaterThan(s.min.x);
      expect(spot.x).toBeLessThan(s.max.x);
      expect(spot.y).toBeGreaterThan(s.min.y);
      expect(spot.y).toBeLessThan(s.max.y);
    }
  });

  it('looks broken when it is: a different shape, a snapped runner, the back rest thrown off', () => {
    expect(broken.attributes.position?.array).not.toEqual(whole.attributes.position?.array);
    // The back rest lies beside the wreck instead of standing at the back, so the wreck is lower.
    expect(size(broken).max.y).toBeLessThan(size(whole).max.y);
    expect(size(broken).depth).toBeGreaterThan(size(whole).depth);
  });
});

describe('the sack', () => {
  const sack = buildSack();

  it('is one coloured geometry about as tall as it says, on the ground', () => {
    expectColoured(sack);
    const s = size(sack);
    expect(s.min.y).toBeGreaterThan(-0.2);
    expect(s.max.y).toBeCloseTo(SACK_HEIGHT, 0);
    expect(SACK_MOUTH_Y).toBeLessThan(s.max.y);
    expect(SACK_MOUTH_Y).toBeGreaterThan(s.max.y - 0.7);
  });

  it('is plump: wider than a person is thick', () => {
    expect(size(sack).width).toBeGreaterThan(1.9);
  });
});

describe('the village', () => {
  it('builds a house in every palette, standing on the ground with the roof on top', () => {
    for (const palette of HOUSE_PALETTES) {
      const house = buildHouse(palette);
      expectColoured(house);
      const s = size(house);
      expect(s.min.y).toBeGreaterThan(-0.2);
      expect(s.max.y).toBeGreaterThan(HOUSE.topY - 0.25);
      expect(s.max.y).toBeLessThan(HOUSE.topY + 0.6);
      expect(s.width).toBeGreaterThan(HOUSE.width);
    }
  });

  it('puts the panes on the front wall, one pair per house, inside the frame of the house', () => {
    const panes = panePlaces();
    expect(panes).toHaveLength(HOUSE_SPOTS.length * HOUSE.panes.length);
    const house = size(
      buildHouse(HOUSE_PALETTES[0] ?? { wall: '#fff', roof: '#f00', door: '#00f' }),
    );
    for (const pane of HOUSE.panes) {
      expect(Math.abs(pane.x)).toBeLessThan(house.width / 2);
      expect(pane.y).toBeLessThan(HOUSE.wallHeight);
      // A hair in front of the wall and its frame, so the glow never sinks into them.
      expect(pane.z).toBeGreaterThan(HOUSE.depth / 2);
    }
  });

  it('turns the panes with their house', () => {
    const straight = panePlaces([{ x: 10, z: -5, yaw: 0, palette: 0, scale: 1 }]);
    const turned = panePlaces([{ x: 10, z: -5, yaw: Math.PI / 2, palette: 0, scale: 1 }]);
    expect(straight[0]?.position[0]).toBeCloseTo(10 + HOUSE.panes[0]!.x, 6);
    // A quarter turn swings the front wall round to face +x.
    expect(turned[0]?.position[0]).toBeGreaterThan(10 + 1.4);
    expect(turned[0]?.yaw).toBeCloseTo(Math.PI / 2, 6);
    const spread = (list: typeof turned) =>
      Math.hypot(
        (list[1]?.position[0] ?? 0) - (list[0]?.position[0] ?? 0),
        (list[1]?.position[2] ?? 0) - (list[0]?.position[2] ?? 0),
      );
    expect(spread(turned)).toBeCloseTo(spread(straight), 6);
  });

  it('scales the panes with their house', () => {
    const big = panePlaces([{ x: 0, z: 0, yaw: 0, palette: 0, scale: 2 }]);
    const small = panePlaces([{ x: 0, z: 0, yaw: 0, palette: 0, scale: 1 }]);
    expect(big[0]?.position[1]).toBeCloseTo((small[0]?.position[1] ?? 0) * 2, 6);
  });

  it('numbers the panes by house, two each, so the lights can go on house by house', () => {
    const houses = panePlaces().map((pane) => pane.house);
    expect(houses.slice(0, 4)).toEqual([0, 0, 1, 1]);
    expect(new Set(houses).size).toBe(HOUSE_SPOTS.length);
  });

  it('keeps every house, lamp and snowman clear of the middle of the square, where the tree stands', () => {
    const near = (x: number, z: number) => Math.hypot(x - -1, z - -3) < 4;
    for (const spot of HOUSE_SPOTS) expect(near(spot.x, spot.z)).toBe(false);
    for (const [x, z] of LAMP_SPOTS) expect(near(x, z)).toBe(false);
    for (const spot of SNOWMAN_SPOTS) expect(near(spot.x, spot.z)).toBe(false);
  });

  it('builds a lamp post and a snowman that stand on the ground', () => {
    const lamp = size(buildLampPost());
    expect(lamp.min.y).toBeGreaterThan(-0.1);
    expect(lamp.max.y).toBeGreaterThan(3.3);
    const snowman = size(buildSnowman());
    expect(snowman.min.y).toBeGreaterThan(-0.1);
    expect(snowman.max.y).toBeGreaterThan(2.5);
    expectColoured(buildLampPost());
    expectColoured(buildSnowman());
  });
});

describe('the heart', () => {
  const heart = buildHeart();

  it('is about a unit across, centred, and not flat', () => {
    const s = size(heart);
    expect(s.width).toBeGreaterThan(0.9);
    expect(s.width).toBeLessThan(1.5);
    expect(s.depth).toBeGreaterThan(0.2);
    expect((s.min.x + s.max.x) / 2).toBeCloseTo(0, 1);
    expect((s.min.y + s.max.y) / 2).toBeCloseTo(0, 1);
  });

  it('points down at the bottom, the right way up for a heart', () => {
    // The two lobes are at the top: the widest part is above the middle.
    const positions = heart.attributes.position?.array ?? [];
    let widestAt = 0;
    let widest = 0;
    for (let i = 0; i < positions.length; i += 3) {
      const width = Math.abs(positions[i] ?? 0);
      if (width > widest) {
        widest = width;
        widestAt = positions[i + 1] ?? 0;
      }
    }
    expect(widestAt).toBeGreaterThan(0);
  });

  it('is made of finite numbers', () => {
    expect((heart.attributes.position?.array ?? []).every(Number.isFinite)).toBe(true);
    expect((heart.attributes.normal?.array ?? []).every(Number.isFinite)).toBe(true);
  });
});

describe('the catapult', () => {
  it('is two coloured geometries: a frame and an arm', () => {
    expectColoured(buildCatapultBase());
    expectColoured(buildCatapultArm());
  });

  it('has its pivot on top of the frame and a bucket one arm-length away at the front', () => {
    const base = size(buildCatapultBase());
    expect(CATAPULT_PIVOT.y).toBeLessThan(base.max.y + 0.3);
    expect(CATAPULT_PIVOT.y).toBeGreaterThan(base.max.y - 0.5);
    const arm = size(buildCatapultArm());
    // The arm reaches forward (−x) by its length and back a little less.
    expect(arm.min.x).toBeLessThan(-CATAPULT_ARM);
    expect(arm.max.x).toBeGreaterThan(0.3);
    expect(arm.max.x).toBeLessThan(-arm.min.x);
  });
});
