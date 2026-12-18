import type { BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import {
  buildBuddyArm,
  buildBuddyBody,
  buildBuddyHead,
  buildBuddyLeg,
  BUDDY_RIG,
  type BuddyPiece,
} from './block-buddy-geometry';
import { buddyTransform } from './buddy-pose';
import { buildGloomyFace, cloudBlocks, GLOOMY_MOODS, GLOOMY_RIG } from './gloomy-geometry';
import {
  blockState,
  flyingBlock,
  gloomyPose,
  gloomyTransform,
  keptForHp,
  RAIN_DROPS,
  raindrop,
  removableCount,
} from './gloomy-pose';
import { standing } from './pose';

const triangles = (geometry: BufferGeometry | null) => (geometry?.index?.count ?? 0) / 3;
const top = (piece: BuddyPiece) =>
  Math.max(
    piece.solid.boundingBox?.max.y ?? -Infinity,
    piece.team?.boundingBox?.max.y ?? -Infinity,
  );

describe('the block character (game 2)', () => {
  const parts = {
    body: buildBuddyBody(),
    head: buildBuddyHead(),
    arm: buildBuddyArm(),
    leg: buildBuddyLeg(),
  };

  it('stands on its shoes: the legs, hung from the hips, end on the ground', () => {
    const soles = (parts.leg.solid.boundingBox?.min.y ?? 0) + BUDDY_RIG.hipY;
    expect(Math.abs(soles)).toBeLessThan(0.01);
  });

  it('reaches exactly as high as the rig says — the pom of the party hat — with the badge above it', () => {
    expect(top(parts.head) + BUDDY_RIG.neckY).toBeCloseTo(BUDDY_RIG.topY, 2);
    expect(BUDDY_RIG.badgeY).toBeGreaterThan(BUDDY_RIG.topY);
  });

  it('wears the team colour on its shirt, sleeves and hat, and has an outline for every piece', () => {
    expect(parts.body.team).not.toBeNull();
    expect(parts.arm.team).not.toBeNull();
    expect(parts.head.team).not.toBeNull();
    for (const piece of Object.values(parts)) expect(triangles(piece.outline)).toBeGreaterThan(0);
  });

  it('is cheap enough for ten of them, outlined, to use a small part of the 150 000-triangle budget', () => {
    const one =
      Object.values(parts).reduce(
        (sum, piece) =>
          sum + triangles(piece.solid) + triangles(piece.team) + triangles(piece.outline),
        0,
      ) +
      triangles(parts.arm.solid) +
      triangles(parts.arm.team) +
      triangles(parts.arm.outline) +
      triangles(parts.leg.solid) +
      triangles(parts.leg.outline);
    expect(one * 10).toBeLessThan(30_000);
  });

  it('runs on the reindeer’s pose numbers: legs and arms swing in opposite pairs', () => {
    const move = buddyTransform(standing({ stride: Math.PI / 2, gallop: 1 }));
    expect(move.legLeft.swing).toBeGreaterThan(0.5);
    expect(move.legRight.swing).toBeCloseTo(-move.legLeft.swing, 5);
    expect(move.armLeft.swing).toBeCloseTo(-move.legLeft.swing, 5);
    expect(move.bodyLean).toBeLessThan(0);
  });

  it('cheers with both arms up in a V, and stands still with them down', () => {
    const cheer = buddyTransform(standing({ cheer: 1 }));
    expect(cheer.armLeft.raise).toBeGreaterThan(2);
    expect(cheer.armRight.raise).toBeCloseTo(-cheer.armLeft.raise, 5);
    const still = buddyTransform(standing());
    expect(still.armLeft.raise).toBe(0);
    expect(Math.abs(still.legLeft.swing)).toBe(0);
  });
});

describe('Gloomy (game 2’s boss)', () => {
  const blocks = cloudBlocks();
  const removable = removableCount(blocks);

  it('is always the same cloud of blocks, within the size the rig gives', () => {
    expect(cloudBlocks()).toEqual(blocks);
    expect(blocks.length).toBeGreaterThan(80);
    for (const block of blocks) {
      expect(Math.abs(block.position[0])).toBeLessThan(GLOOMY_RIG.halfWidth + 0.1);
      expect(block.position[1]).toBeLessThan(GLOOMY_RIG.top + 0.1);
      expect(block.position[1]).toBeGreaterThan(GLOOMY_RIG.bottom - 0.1);
      expect(block.position[2] + block.size / 2).toBeLessThan(GLOOMY_RIG.faceZ);
    }
  });

  it('loses its outer blocks first and keeps its core (behind the face) to the end', () => {
    const firstCore = blocks.findIndex((block) => block.core);
    expect(firstCore).toBe(removable);
    expect(blocks.slice(firstCore).every((block) => block.core)).toBe(true);
    expect(removable).toBeGreaterThan(blocks.length / 2);
    const distance = (index: number) => Math.hypot(...(blocks[index]?.position ?? [0, 0, 0]));
    expect(distance(0)).toBeGreaterThan(distance(removable - 1));
  });

  it('has a face for every mood', () => {
    for (const mood of GLOOMY_MOODS) expect(triangles(buildGloomyFace(mood))).toBeGreaterThan(12);
  });

  it('shows his strength as the blocks still on him, those of the last blows flying off', () => {
    const full = gloomyPose();
    expect(blockState(0, removable, full)).toEqual({ kind: 'on' });
    const half = gloomyPose({ kept: 0.5, keptBefore: 0.6, knock: 0.4 });
    expect(blockState(0, removable, half)).toEqual({ kind: 'gone' });
    const flying = Math.floor(removable * 0.45);
    expect(blockState(flying, removable, half)).toEqual({ kind: 'flying', progress: 0.4 });
    expect(blockState(removable - 1, removable, half)).toEqual({ kind: 'on' });
    // The core never goes.
    expect(blockState(removable, removable, gloomyPose({ kept: 0 }))).toEqual({ kind: 'on' });
    expect(keptForHp(30, 100)).toBeCloseTo(0.3);
    expect(keptForHp(-5, 100)).toBe(0);
  });

  it('throws a knocked-off block out and away, shrinking to nothing', () => {
    const home = [1, 0.2, 0.3] as const;
    expect(flyingBlock(home, 0).position).toEqual([1, 0.2, 0.3]);
    const end = flyingBlock(home, 1);
    expect(end.scale).toBe(0);
    expect(end.position[0]).toBeGreaterThan(2);
  });

  it('floats while he can and sinks to the ground, tipped over, when he is beaten', () => {
    const up = gloomyTransform(gloomyPose({ time: 0 }));
    const down = gloomyTransform(gloomyPose({ time: 0, down: 1 }));
    expect(up.center[1]).toBeCloseTo(GLOOMY_RIG.floatY, 5);
    expect(down.center[1]).toBeLessThan(1);
    expect(down.tiltZ).toBeGreaterThan(0.3);
  });

  it('rains from his bottom to the ground, as hard as `rain` says', () => {
    const pose = gloomyPose({ time: 1.3, rain: 0.5 });
    const drops = Array.from({ length: RAIN_DROPS }, (_, index) =>
      raindrop(index, [0.5, -0.5], pose, GLOOMY_RIG.floatY, 1.5),
    );
    expect(drops.filter((drop) => drop !== null)).toHaveLength(Math.round(RAIN_DROPS / 2));
    for (const drop of drops) {
      if (!drop) continue;
      expect(drop[1]).toBeGreaterThanOrEqual(0);
      expect(drop[1]).toBeLessThanOrEqual(GLOOMY_RIG.floatY + GLOOMY_RIG.bottom * 0.8);
    }
    expect(raindrop(0, [0, 0], gloomyPose({ rain: 0 }), 2.6, 1.5)).toBeNull();
  });
});
