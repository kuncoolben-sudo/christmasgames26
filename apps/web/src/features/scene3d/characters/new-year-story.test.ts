import type { BufferGeometry } from 'three';
import type { Block } from '../core/blocks';
import { describe, expect, it } from 'vitest';
import { BUDDY_RIG, type BuddyPiece } from './block-buddy-geometry';
import { buddyTransform } from './buddy-pose';
import { GLOOMY_RIG } from './gloomy-geometry';
import { RAINBOW_COLORS, rainbowColor } from './gloomy-pose';
import {
  buildTockArm,
  buildTockBody,
  buildTockHead,
  buildTockLeg,
  buildTockWatchArm,
  TOCK_RIG,
} from './grandpa-tock-geometry';
import { standing } from './pose';
import { HAND_REACH, tockLeftHand, tockTransform, type TockPose } from './tock-pose';
import {
  ARC,
  ARC_TOP,
  arcBlockScale,
  partyHatBlocks,
  rainbowBlocks,
} from '../story/new-year/rainbow';
import { TOWER_TOP } from '../story/new-year/town';

const triangles = (geometry: BufferGeometry | null) => (geometry?.index?.count ?? 0) / 3;
const top = (piece: BuddyPiece) =>
  Math.max(
    piece.solid.boundingBox?.max.y ?? -Infinity,
    piece.team?.boundingBox?.max.y ?? -Infinity,
  );
const tock = (overrides: Partial<TockPose> = {}): TockPose => ({
  body: standing(),
  watch: 0,
  wave: 0,
  time: 0,
  ...overrides,
});

describe('Grandpa Tock (game 2’s keeper of the clock)', () => {
  const parts = {
    body: buildTockBody(),
    head: buildTockHead(),
    arm: buildTockArm(),
    watchArm: buildTockWatchArm(),
    leg: buildTockLeg(),
  };

  it('is built on the block character’s rig: he stands on his shoes', () => {
    const soles = (parts.leg.solid.boundingBox?.min.y ?? 0) + BUDDY_RIG.hipY;
    expect(Math.abs(soles)).toBeLessThan(0.01);
  });

  it('reaches as high as his rig says — the top of his top hat — taller than a team', () => {
    expect(top(parts.head) + BUDDY_RIG.neckY).toBeCloseTo(TOCK_RIG.topY, 2);
    expect(TOCK_RIG.topY * TOCK_RIG.scale).toBeGreaterThan(BUDDY_RIG.topY);
  });

  it('wears his own colours, never a team’s, and has an outline for every piece', () => {
    for (const piece of Object.values(parts)) {
      expect(piece.team).toBeNull();
      expect(triangles(piece.outline)).toBeGreaterThan(0);
    }
  });

  it('is a small part of the triangle budget', () => {
    const all = Object.values(parts).reduce(
      (sum, piece) => sum + triangles(piece.solid) + triangles(piece.outline),
      0,
    );
    expect(all).toBeLessThan(6_000);
  });

  it('moves like a team character when he does nothing of his own', () => {
    const body = standing({ stride: 1.2, gallop: 0.6, cheer: 0.3 });
    expect(tockTransform(tock({ body }))).toEqual(buddyTransform(body));
  });

  it('holds his pocket watch up in front of him with his right arm, and looks down at it', () => {
    const move = tockTransform(tock({ watch: 1 }));
    expect(move.armRight.swing).toBeGreaterThan(1.2);
    expect(move.headTilt).toBeLessThan(buddyTransform(standing()).headTilt);
    expect(move.armLeft).toEqual(buddyTransform(standing()).armLeft);
  });

  it('waves his left arm high over his head, to and fro with time', () => {
    const a = tockTransform(tock({ wave: 1, time: 0.1 }));
    const b = tockTransform(tock({ wave: 1, time: 0.3 }));
    expect(a.armLeft.raise).toBeGreaterThan(2.2);
    expect(a.armLeft.raise).not.toBeCloseTo(b.armLeft.raise, 2);
  });

  it('gives with his left hand held out in front of him, at about the height of his chest', () => {
    const hanging = tockLeftHand(tock());
    const giving = tockLeftHand(tock({ offer: 1 }));
    // Hanging: below the shoulder, at his left side (−z).
    expect(hanging[0]).toBeCloseTo(0, 5);
    expect(hanging[1]).toBeCloseTo(BUDDY_RIG.shoulderY - HAND_REACH, 5);
    expect(hanging[2]).toBeLessThan(0);
    // Giving: well ahead of him, a little below the shoulder.
    expect(giving[0]).toBeGreaterThan(0.45);
    expect(giving[1]).toBeGreaterThan(BUDDY_RIG.shoulderY - 0.3);
    expect(giving[1]).toBeLessThan(BUDDY_RIG.shoulderY + 0.1);
  });
});

describe('Gloomy turns into a rainbow', () => {
  it('in seven bands, red at the top of his cloud and violet at the bottom', () => {
    expect(RAINBOW_COLORS).toHaveLength(7);
    expect(rainbowColor(GLOOMY_RIG.top)).toBe(RAINBOW_COLORS[0]);
    expect(rainbowColor(GLOOMY_RIG.bottom)).toBe(RAINBOW_COLORS[6]);
    // Beyond the cloud the colours do not run out.
    expect(rainbowColor(GLOOMY_RIG.top + 5)).toBe(RAINBOW_COLORS[0]);
    expect(rainbowColor(GLOOMY_RIG.bottom - 5)).toBe(RAINBOW_COLORS[6]);
    // Going down, each band comes after the one above it.
    let band = 0;
    for (let y = GLOOMY_RIG.top; y >= GLOOMY_RIG.bottom; y -= 0.05) {
      const now = RAINBOW_COLORS.indexOf(rainbowColor(y) as (typeof RAINBOW_COLORS)[number]);
      expect(now).toBeGreaterThanOrEqual(band);
      band = now;
    }
  });
});

describe('the rainbow over the square', () => {
  const blocks = rainbowBlocks();

  it('is seven bands of blocks on a half circle, red outside, standing on the ground behind the tower', () => {
    expect(blocks).toHaveLength(7 * (ARC.steps + 1));
    RAINBOW_COLORS.forEach((color, band) => {
      const mine = blocks.filter((block) => block.color === color);
      const radius = ARC.radius - ARC.band * (band + 0.5);
      for (const block of mine) {
        const r = Math.hypot(block.position[0] - ARC.centre[0], block.position[1] - ARC.centre[1]);
        expect(r).toBeCloseTo(radius, 5);
        expect(block.position[1]).toBeGreaterThanOrEqual(-1e-9);
        expect(block.position[2]).toBe(ARC.centre[2]);
      }
    });
    expect(ARC.centre[2]).toBeLessThan(TOWER_TOP[2]);
    expect(ARC_TOP[1]).toBeGreaterThan(TOWER_TOP[1]);
  });

  it('grows from its left foot over the top to its right foot, and is whole at the end', () => {
    expect(blocks.every((block) => arcBlockScale(block, 0) === 0)).toBe(true);
    expect(blocks.every((block) => arcBlockScale(block, 1) === 1)).toBe(true);
    const shown = (reveal: number) => blocks.filter((block) => arcBlockScale(block, reveal) > 0);
    const half = shown(0.5);
    expect(half.length).toBeGreaterThan(blocks.length * 0.4);
    expect(half.length).toBeLessThan(blocks.length * 0.65);
    expect(half.every((block) => block.position[0] < ARC.centre[0] + 2)).toBe(true);
    for (const block of blocks.slice(0, 20)) {
      let before = 0;
      for (let reveal = 0; reveal <= 1; reveal += 0.02) {
        const now = arcBlockScale(block, reveal);
        expect(now).toBeGreaterThanOrEqual(before);
        before = now;
      }
    }
  });
});

describe('the party hat', () => {
  it('is a stack of blocks, narrower as it goes up, standing on y = 0', () => {
    const hat = partyHatBlocks();
    const y = (block: Block) => block.position?.[1] ?? 0;
    expect(Math.min(...hat.map((block) => y(block) - block.size[1] / 2))).toBeCloseTo(0, 5);
    for (let i = 1; i < hat.length; i += 1) {
      const below = hat[i - 1];
      const above = hat[i];
      if (!below || !above) continue;
      expect(above.size[0]).toBeLessThan(below.size[0]);
      expect(y(above)).toBeGreaterThan(y(below));
      // Each block sits on the one below it.
      expect(y(above) - above.size[1] / 2).toBeCloseTo(y(below) + below.size[1] / 2, 5);
    }
  });
});
