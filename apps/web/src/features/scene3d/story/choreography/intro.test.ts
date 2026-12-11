import { describe, expect, it } from 'vitest';
import { scriptSeconds, shotStarts } from '../../../cinematics/script';
import { INTRO_SCRIPT, type IntroShotId } from '../../../cinematics/scripts';
import type { Vec3 } from '../../../cinematics/track';
import { projectToPercent } from '../../core/camera-fit';
import type { Placement } from '../stage/placement';
import { planFor, verticalFov } from './camera';
import { INTRO } from './intro';
import { PRESENT_COUNT, presentTimes, ROUND_STARTS, RUN_AT, SACK_TRACK } from './intro-grinch';
import { GO_AT, RALLY_TRACKS, TEAM_COUNT } from './intro-rally';
import { CRASH_AT, HIT_AT, SANTA_SPOT, THROW_AT } from './intro-sleigh';
import { WORLD_RADIUS } from './world';

const TOTAL = scriptSeconds(INTRO_SCRIPT);
const STARTS = shotStarts(INTRO_SCRIPT);
const STEP = 0.05;

const shotOf = (id: IntroShotId) => {
  const index = INTRO_SCRIPT.shots.findIndex((shot) => shot.id === id);
  const shot = INTRO_SCRIPT.shots[index];
  if (!shot) throw new Error(`no shot ${id}`);
  return { start: STARTS[index] as number, seconds: shot.seconds, still: shot.still };
};

/** Every actor that has a `Placement`, by name, at a moment of the film. */
function placements(time: number): Record<string, Placement> {
  const result: Record<string, Placement> = {
    sleigh: INTRO.sleigh(time).placement,
    santa: INTRO.santa(time).placement,
    grinch: INTRO.grinch(time).placement,
    catapult: INTRO.catapult(time).placement,
    snowball: INTRO.snowball(time),
    pile: INTRO.pile(time),
    sack: INTRO.sack(time).placement,
  };
  INTRO.flyers.forEach((flyer, i) => (result[`flyer${i}`] = flyer(time).placement));
  INTRO.presents.forEach((present, i) => (result[`present${i}`] = present(time)));
  INTRO.team.forEach((deer, i) => (result[`team${i}`] = deer(time).placement));
  return result;
}

const times = (from: number, to: number, step: number) => {
  const list: number[] = [];
  for (let t = from; t <= to + 1e-9; t += step) list.push(t);
  return list;
};

describe('the opening: it stays inside its world', () => {
  it('every number is finite and every visible actor is inside the world, at every moment', () => {
    for (const time of times(0, TOTAL, 0.1)) {
      for (const [name, placement] of Object.entries(placements(time))) {
        if (!placement.visible) continue;
        const where = `${name} at ${time.toFixed(2)} s`;
        for (const value of [...placement.position, placement.yaw, placement.scale]) {
          expect(Number.isFinite(value), where).toBe(true);
        }
        expect(Math.hypot(placement.position[0], placement.position[2]), where).toBeLessThan(
          WORLD_RADIUS,
        );
        expect(placement.position[1], where).toBeGreaterThan(-0.5);
        expect(placement.position[1], where).toBeLessThan(45);
        expect(placement.scale, where).toBeGreaterThan(0);
      }
      const camera = INTRO.camera(time);
      for (const value of [...camera.position, ...camera.target, camera.hfov]) {
        expect(Number.isFinite(value), `camera at ${time}`).toBe(true);
      }
      expect(camera.hfov).toBeGreaterThan(25);
      expect(camera.hfov).toBeLessThan(90);
      const apart = Math.hypot(
        camera.position[0] - camera.target[0],
        camera.position[1] - camera.target[1],
        camera.position[2] - camera.target[2],
      );
      expect(apart, `camera at ${time}`).toBeGreaterThan(2);
    }
  });

  it('nothing jumps within a shot (a cut between shots is the only place it may)', () => {
    // The fastest things in the story: the snowball and the falling sleigh. Everything else is slower.
    const limits: Record<string, number> = {
      snowball: 45,
      sleigh: 30,
      santa: 30,
      flyer0: 28,
      flyer1: 28,
      flyer2: 28,
      flyer3: 28,
    };
    INTRO_SCRIPT.shots.forEach((shot, index) => {
      const start = STARTS[index] as number;
      let before = placements(start + 0.001);
      for (let l = STEP; l < shot.seconds - 0.001; l += STEP) {
        const now = placements(start + l);
        for (const [name, placement] of Object.entries(now)) {
          const earlier = before[name];
          if (!earlier?.visible || !placement.visible) continue;
          const moved = Math.hypot(
            placement.position[0] - earlier.position[0],
            placement.position[1] - earlier.position[1],
            placement.position[2] - earlier.position[2],
          );
          const allowed = (limits[name] ?? 16) * STEP * 1.5;
          expect(moved, `${name} in ${shot.id} at ${l.toFixed(2)} s`).toBeLessThan(allowed);
        }
        before = now;
      }
    });
  });

  it('the camera never jumps within a shot either', () => {
    INTRO_SCRIPT.shots.forEach((shot, index) => {
      const start = STARTS[index] as number;
      let before = INTRO.camera(start + 0.001);
      for (let l = STEP; l < shot.seconds - 0.001; l += STEP) {
        const now = INTRO.camera(start + l);
        const moved = Math.hypot(
          now.position[0] - before.position[0],
          now.position[1] - before.position[1],
          now.position[2] - before.position[2],
        );
        const looked = Math.hypot(
          now.target[0] - before.target[0],
          now.target[1] - before.target[1],
          now.target[2] - before.target[2],
        );
        expect(moved, `camera in ${shot.id} at ${l.toFixed(2)} s`).toBeLessThan(3 * STEP * 6);
        // The aim may whip quickly after a fast thing (the snowball), but never teleport.
        expect(looked, `aim in ${shot.id} at ${l.toFixed(2)} s`).toBeLessThan(40 * STEP);
        before = now;
      }
    });
  });
});

describe('the opening: the story beats happen in order', () => {
  const trap = shotOf('trap');
  const sack = shotOf('sack');

  it('Santa flies in the sleigh, which stays whole until the snowball hits', () => {
    for (const id of ['sleigh', 'watcher'] as const) {
      const shot = shotOf(id);
      const state = INTRO.sleigh(shot.start + shot.still);
      expect(state.placement.visible, id).toBe(true);
      expect(state.broken, id).toBe(false);
      expect(INTRO.santa(shot.start + shot.still).placement.visible, id).toBe(true);
    }
    expect(INTRO.sleigh(trap.start + HIT_AT - 0.1).broken).toBe(false);
    expect(INTRO.sleigh(trap.start + HIT_AT + 0.6).broken).toBe(true);
    expect(INTRO.sleigh(trap.start + CRASH_AT + 1).placement.position[1]).toBeLessThan(0.3);
  });

  it('the four reindeer pull the sleigh and bolt when it is hit', () => {
    for (const flyer of INTRO.flyers) {
      expect(flyer(trap.start + HIT_AT - 0.1).placement.visible).toBe(true);
      expect(flyer(trap.start + CRASH_AT + 1).placement.visible).toBe(false);
    }
  });

  it('the sound times in the script match the beats of the picture', () => {
    const sounds = (id: IntroShotId) =>
      INTRO_SCRIPT.shots
        .find((shot) => shot.id === id)
        ?.sounds.flatMap((s) => (s.action.kind === 'cue' ? [{ at: s.at, id: s.action.id }] : [])) ??
      [];
    const at = (id: IntroShotId, cue: string) =>
      sounds(id)
        .filter((s) => s.id === cue)
        .map((s) => s.at);
    expect(at('trap', 'sfx-throw')).toEqual([THROW_AT]);
    expect(at('trap', 'sfx-hit')).toEqual([HIT_AT]);
    expect(at('trap', 'sfx-crash')).toEqual([CRASH_AT]);
    expect(at('sack', 'sfx-sack')).toEqual([...ROUND_STARTS]);
    expect(at('sack', 'sfx-footsteps')).toEqual([RUN_AT]);
    expect(at('rally', 'sfx-race-start')).toEqual([GO_AT]);
  });

  it('the Grinch watches from his ledge, hauls the lever, loots the wreck and escapes with the sack', () => {
    const watcher = shotOf('watcher');
    expect(INTRO.grinch(watcher.start + 3).placement.visible).toBe(true);
    expect(INTRO.catapult(trap.start + 1).placement.visible).toBe(true);
    expect(INTRO.catapult(trap.start + 0.5).arm).toBeGreaterThan(
      INTRO.catapult(trap.start + 1.6).arm,
    );
    expect(INTRO.grinch(sack.start + 3).placement.visible).toBe(true);
    // He ends up far from where he looted.
    const looting = INTRO.grinch(sack.start + 4).placement.position;
    const away = INTRO.grinch(sack.start + sack.seconds - 0.05).placement.position;
    expect(Math.hypot(away[0] - looting[0], away[2] - looting[2])).toBeGreaterThan(6);
  });

  it('nine presents leave the pile one after another and all reach the sack before he runs', () => {
    expect(PRESENT_COUNT).toBe(9);
    let last = -1;
    for (let i = 0; i < PRESENT_COUNT; i += 1) {
      const { launch, arrive } = presentTimes(i);
      expect(arrive).toBeGreaterThan(launch);
      expect(arrive).toBeLessThan(RUN_AT - 0.4);
      expect(arrive).toBeGreaterThan(last);
      last = arrive;
      // In the air between launch and arrival, and gone (inside the sack) after it.
      const mid = sack.start + (launch + arrive) / 2;
      expect(INTRO.presents[i]?.(mid).visible, `present ${i}`).toBe(true);
      expect(INTRO.presents[i]?.(sack.start + arrive + 0.05).visible, `present ${i}`).toBe(false);
    }
  });

  it('the sack fills as the presents arrive, never emptying, and the pile shrinks to nothing', () => {
    let fill = -1;
    let pile = 2;
    for (const l of times(0.1, 5.5, 0.1)) {
      const sackNow = SACK_TRACK(sack.start + l).fill;
      const pileNow = INTRO.pile(sack.start + l);
      const size = pileNow.visible ? pileNow.scale : 0;
      expect(sackNow, `sack at ${l}`).toBeGreaterThanOrEqual(fill - 1e-9);
      expect(size, `pile at ${l}`).toBeLessThanOrEqual(pile + 1e-9);
      fill = sackNow;
      pile = size;
    }
    expect(fill).toBeGreaterThan(0.99);
    expect(pile).toBe(0);
  });

  it('Santa lands near the wreck and sits dazed until the end of the sad shot', () => {
    const sad = shotOf('sad-santa');
    const santa = INTRO.santa(sad.start + sad.still);
    expect(santa.pose.sit).toBe(1);
    expect(santa.pose.mood).toBe('sad');
    expect(
      Math.hypot(
        santa.placement.position[0] - SANTA_SPOT[0],
        santa.placement.position[2] - SANTA_SPOT[2],
      ),
    ).toBeLessThan(0.01);
  });

  it('ten reindeer gallop in, line up facing the camera in team order and are all there at the end', () => {
    expect(RALLY_TRACKS).toHaveLength(TEAM_COUNT);
    const rally = shotOf('rally');
    const xs: number[] = [];
    const zs: number[] = [];
    for (const deer of RALLY_TRACKS) {
      const early = deer(rally.start + 0.1).placement.position[0];
      const late = deer(rally.start + rally.seconds - 0.1);
      expect(late.placement.visible).toBe(true);
      // They run in from the west…
      expect(late.placement.position[0]).toBeGreaterThan(early + 15);
      // …and stand looking at the camera (towards +z), fanned out a little.
      expect(Math.abs(late.placement.yaw + Math.PI / 2)).toBeLessThan(0.45);
      xs.push(late.placement.position[0]);
      zs.push(late.placement.position[2]);
    }
    // Team 1 is on the left, team 10 on the right, evenly spaced, in a shallow arc a few units deep.
    for (let i = 1; i < xs.length; i += 1) {
      expect((xs[i] ?? 0) - (xs[i - 1] ?? 0)).toBeGreaterThan(1.5);
    }
    expect(Math.max(...zs) - Math.min(...zs)).toBeLessThan(2.5);
  });
});

describe('the opening: the action is in the picture', () => {
  // The caption plate covers the bottom of the picture, so what matters must be above it.
  const ASPECTS = [16 / 9, 4 / 3] as const;
  const SAFE = { left: 3, right: 97, top: 3, bottom: 76 };

  for (const aspect of ASPECTS) {
    it(`every subject stays inside the safe part of a ${aspect > 1.5 ? '16:9' : '4:3'} picture`, () => {
      INTRO_SCRIPT.shots.forEach((shot, index) => {
        const start = STARTS[index] as number;
        for (let l = 0.25; l < shot.seconds; l += 0.5) {
          const time = start + l;
          const plan = planFor(INTRO.camera(time), aspect);
          for (const subject of INTRO.subjects(time)) {
            const where = projectToPercent(plan, aspect, subject as Vec3);
            const label = `${shot.id} at ${l.toFixed(2)} s: (${where.x.toFixed(0)}%, ${where.y.toFixed(0)}%)`;
            expect(where.x, label).toBeGreaterThan(SAFE.left);
            expect(where.x, label).toBeLessThan(SAFE.right);
            expect(where.y, label).toBeGreaterThan(SAFE.top);
            expect(where.y, label).toBeLessThan(SAFE.bottom);
          }
        }
      });
    });
  }

  it('a narrower picture sees more up and down for the same width (the field of view follows the shape)', () => {
    expect(verticalFov(60, 4 / 3)).toBeGreaterThan(verticalFov(60, 16 / 9));
  });
});
