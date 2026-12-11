import { describe, expect, it } from 'vitest';
import { GRINCH_RIG } from '../../characters/grinch-geometry';
import { SANTA_RIG } from '../../characters/santa-geometry';
import { SANTA_STRIDE_LENGTH } from '../../characters/santa-pose';
import { scriptSeconds, shotStarts } from '../../../cinematics/script';
import { endingScript, type EndingShotId, type EndingVariant } from '../../../cinematics/scripts';
import type { Vec3 } from '../../../cinematics/track';
import { projectToPercent } from '../../core/camera-fit';
import { burstEndsAt, RISE_SECONDS } from '../props/sparks';
import type { Placement } from '../stage/placement';
import { planFor } from './camera';
import { endingDirection } from './ending';
import {
  GRINCH_SPOT,
  HEART_BEATS,
  HEART_GROWS,
  heartCentre,
  heartSize,
  ringSlot,
  SANTA_FROM,
  SANTA_STOP,
  santaWalkAt,
  TEAM_COUNT,
  WALK,
} from './ending-field';
import {
  AURORA,
  BURSTS,
  confettiAge,
  FILM_SECONDS,
  LIGHT_CUES,
  LIGHT_WAVES,
  PRESENT_COUNT,
  presentTimes,
  ROUND_CUES,
  rowSlot,
  SLEIGH_SPOT,
  TABLEAU,
  bedSpot,
} from './ending-village';
import { WORLD_RADIUS } from './world';

const VARIANTS: readonly EndingVariant[] = ['beaten', 'worn-out'];
const SCRIPT = endingScript('beaten');
const TOTAL = scriptSeconds(SCRIPT);
const STARTS = shotStarts(SCRIPT);
const STEP = 0.05;

const shotOf = (id: EndingShotId) => {
  const index = SCRIPT.shots.findIndex((shot) => shot.id === id);
  const shot = SCRIPT.shots[index];
  if (!shot) throw new Error(`no shot ${id}`);
  return { start: STARTS[index] as number, seconds: shot.seconds, still: shot.still };
};

/** When the script plays `cue` in a shot (seconds into the shot). */
const cuesIn = (id: EndingShotId, cue: string): number[] =>
  SCRIPT.shots
    .find((shot) => shot.id === id)
    ?.sounds.flatMap((s) => (s.action.kind === 'cue' && s.action.id === cue ? [s.at] : [])) ?? [];

/** Every actor that has a `Placement`, by name, at a moment of the film. */
function placements(variant: EndingVariant, time: number): Record<string, Placement> {
  const film = endingDirection(variant);
  const result: Record<string, Placement> = {
    santa: film.santa(time).placement,
    grinch: film.grinch(time).placement,
    sleigh: film.sleigh(time).placement,
    gift: film.gift(time),
    sack: film.sack(time).placement,
    heart: film.heart(time).placement,
  };
  film.presents.forEach((present, i) => (result[`present${i}`] = present(time)));
  film.team.forEach((deer, i) => (result[`team${i}`] = deer(time).placement));
  return result;
}

const times = (from: number, to: number, step: number) => {
  const list: number[] = [];
  for (let t = from; t <= to + 1e-9; t += step) list.push(t);
  return list;
};

const distance = (a: readonly number[], b: readonly number[]) =>
  Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0), (a[2] ?? 0) - (b[2] ?? 0));
const flat = (a: readonly number[], b: readonly number[]) =>
  Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[2] ?? 0) - (b[2] ?? 0));

describe('the ending: it stays inside its world', () => {
  for (const variant of VARIANTS) {
    it(`every number is finite and every visible actor is inside the world (${variant})`, () => {
      const film = endingDirection(variant);
      for (const time of times(0, TOTAL, 0.1)) {
        for (const [name, placement] of Object.entries(placements(variant, time))) {
          if (!placement.visible) continue;
          const where = `${name} at ${time.toFixed(2)} s`;
          for (const value of [...placement.position, placement.yaw, placement.scale]) {
            expect(Number.isFinite(value), where).toBe(true);
          }
          expect(Math.hypot(placement.position[0], placement.position[2]), where).toBeLessThan(
            WORLD_RADIUS,
          );
          expect(placement.position[1], where).toBeGreaterThan(-0.5);
          expect(placement.position[1], where).toBeLessThan(30);
          expect(placement.scale, where).toBeGreaterThan(0);
        }
        const camera = film.camera(time);
        for (const value of [...camera.position, ...camera.target, camera.hfov]) {
          expect(Number.isFinite(value), `camera at ${time}`).toBe(true);
        }
        expect(camera.hfov).toBeGreaterThan(25);
        expect(camera.hfov).toBeLessThan(90);
        expect(distance(camera.position, camera.target), `camera at ${time}`).toBeGreaterThan(2);
        // It never goes underground.
        expect(camera.position[1], `camera at ${time}`).toBeGreaterThan(0.5);
      }
    });
  }

  it('nothing jumps within a shot (a cut between shots is the only place it may)', () => {
    // The fastest things are the presents in flight and the Grinch's hops; everything else is slower.
    const limits: Record<string, number> = { present: 14, grinch: 12, santa: 12, heart: 6 };
    const limitOf = (name: string) => limits[name.replace(/\d+$/, '')] ?? 10;
    for (const variant of VARIANTS) {
      SCRIPT.shots.forEach((shot, index) => {
        const start = STARTS[index] as number;
        let before = placements(variant, start + 0.001);
        for (let l = STEP; l < shot.seconds - 0.001; l += STEP) {
          const now = placements(variant, start + l);
          for (const [name, placement] of Object.entries(now)) {
            const earlier = before[name];
            if (!earlier?.visible || !placement.visible) continue;
            const moved = distance(placement.position, earlier.position);
            expect(moved, `${name} (${variant}) in ${shot.id} at ${l.toFixed(2)} s`).toBeLessThan(
              limitOf(name) * STEP * 1.5,
            );
          }
          before = now;
        }
      });
    }
  });

  it('the camera never jumps within a shot either', () => {
    for (const variant of VARIANTS) {
      const film = endingDirection(variant);
      SCRIPT.shots.forEach((shot, index) => {
        const start = STARTS[index] as number;
        let before = film.camera(start + 0.001);
        for (let l = STEP; l < shot.seconds - 0.001; l += STEP) {
          const now = film.camera(start + l);
          expect(
            distance(now.position, before.position),
            `camera in ${shot.id} at ${l}`,
          ).toBeLessThan(0.6);
          expect(distance(now.target, before.target), `aim in ${shot.id} at ${l}`).toBeLessThan(
            0.6,
          );
          expect(Math.abs(now.hfov - before.hfov), `zoom in ${shot.id} at ${l}`).toBeLessThan(1);
          before = now;
        }
      });
    }
  });

  it('the film is as long as its script', () => {
    expect(FILM_SECONDS).toBe(TOTAL);
  });
});

describe('the ending: the two tellings', () => {
  const beaten = endingDirection('beaten');
  const wornOut = endingDirection('worn-out');

  it('the beaten Grinch lies down with stars round his head; the worn-out one stands hunched', () => {
    const first = shotOf('beaten');
    const lying = beaten.grinch(first.start + first.still).pose;
    expect(lying.down).toBe(1);
    expect(beaten.stars(first.start + first.still).level).toBe(1);
    const standing = wornOut.grinch(first.start + first.still).pose;
    expect(standing.down).toBe(0);
    expect(standing.slump).toBeGreaterThan(0.5);
    expect(wornOut.stars(first.start + first.still).level).toBe(0);
  });

  it('both are on their feet, awake and looking up by the time Santa reaches them', () => {
    const walk = shotOf('santa-walks');
    for (const film of [beaten, wornOut]) {
      const pose = film.grinch(walk.start + WALK.to).pose;
      expect(pose.down).toBeLessThan(0.05);
      expect(film.stars(walk.start + WALK.to).level).toBe(0);
    }
  });

  it('from the present on, the two tellings are the same picture', () => {
    const from = shotOf('present').start;
    for (const time of times(from, TOTAL - 0.01, 0.25)) {
      expect(wornOut.grinch(time), `grinch at ${time}`).toEqual(beaten.grinch(time));
      expect(wornOut.santa(time), `santa at ${time}`).toEqual(beaten.santa(time));
      expect(wornOut.camera(time), `camera at ${time}`).toEqual(beaten.camera(time));
      expect(wornOut.gift(time), `gift at ${time}`).toEqual(beaten.gift(time));
    }
  });

  it('the script of the worn-out telling only differs in its first shot', () => {
    const other = endingScript('worn-out');
    expect(other.shots.slice(1)).toEqual(SCRIPT.shots.slice(1));
    expect(other.shots[0]?.seconds).toBe(SCRIPT.shots[0]?.seconds);
  });
});

describe('the ending: the story beats happen in order', () => {
  const film = endingDirection('beaten');
  const walk = shotOf('santa-walks');
  const give = shotOf('present');
  const heart = shotOf('heart');
  const back = shotOf('giving-back');
  const lights = shotOf('lights');
  const final = shotOf('merry-christmas');

  it('Santa is not there until he walks in, then crosses the snow to where the Grinch is', () => {
    expect(film.santa(0.5).placement.visible).toBe(false);
    expect(film.santa(walk.start + 0.01).placement.visible).toBe(true);
    const first = film.santa(walk.start + 0.01).placement.position;
    const last = film.santa(walk.start + WALK.to + 0.01).placement.position;
    expect(flat(first, SANTA_FROM)).toBeLessThan(0.1);
    expect(flat(last, SANTA_STOP)).toBeLessThan(0.1);
    // He stops at arm's length from the Grinch, facing him.
    expect(flat(SANTA_STOP, GRINCH_SPOT)).toBeGreaterThan(1.8);
    expect(flat(SANTA_STOP, GRINCH_SPOT)).toBeLessThan(3);
  });

  it('his steps match the footsteps in the script (a step every 0.6 s, from the first to the last)', () => {
    const cues = cuesIn('santa-walks', 'sfx-footsteps');
    expect(cues).toHaveLength(2);
    expect(cues[0]).toBeCloseTo(WALK.from, 5);
    // Each cue is four steps, 0.6 s apart: the second one ends where he stops.
    expect((cues[1] ?? 0) + 2.4).toBeGreaterThan(WALK.to - 0.4);
    expect((cues[1] ?? 0) + 2.4).toBeLessThan(WALK.to + 0.4);
    // A step is half a stride: he covers that distance in 0.6 s.
    const metresPerSecond =
      santaWalkAt(WALK.from + 1.5).distance - santaWalkAt(WALK.from + 0.5).distance;
    expect(metresPerSecond / (SANTA_STRIDE_LENGTH / 2 / 0.6)).toBeGreaterThan(0.92);
    expect(metresPerSecond / (SANTA_STRIDE_LENGTH / 2 / 0.6)).toBeLessThan(1.08);
  });

  it('he does not walk through the reindeer on the way in', () => {
    for (const l of times(0, WALK.to + 0.5, 0.1)) {
      const santa = santaWalkAt(l).position;
      for (let i = 0; i < TEAM_COUNT; i += 1) {
        expect(flat(santa, ringSlot(i).position), `reindeer ${i} at ${l}`).toBeGreaterThan(2.1);
      }
    }
  });

  it('the Grinch and Santa stand clear of the ring of reindeer', () => {
    for (let i = 0; i < TEAM_COUNT; i += 1) {
      expect(flat(SANTA_STOP, ringSlot(i).position), `Santa, reindeer ${i}`).toBeGreaterThan(2.1);
      expect(flat(GRINCH_SPOT, ringSlot(i).position), `Grinch, reindeer ${i}`).toBeGreaterThan(2.1);
    }
  });

  it('the present is in Santa’s hands as he walks, passes to the Grinch and stays in his arms', () => {
    const carried = film.gift(walk.start + 2).position;
    const santa = film.santa(walk.start + 2).placement.position;
    expect(flat(carried, santa)).toBeLessThan(1.5);
    expect(carried[1]).toBeGreaterThan(1);
    const early = film.gift(give.start + 0.2).position;
    const late = film.gift(give.start + give.seconds - 0.2).position;
    const grinch = film.grinch(give.start + give.seconds - 0.2).placement.position;
    expect(flat(early, SANTA_STOP)).toBeLessThan(1.6);
    expect(flat(late, grinch)).toBeLessThan(1.3);
    expect(late[1]).toBeGreaterThan(1.2);
  });

  it('the heart appears with the first beat, beats with the sound and grows to three times its size', () => {
    expect(film.heart(heart.start + 0.3).placement.visible).toBe(false);
    expect(film.heart(heart.start + HEART_BEATS[0] + 0.3).placement.visible).toBe(true);
    // The two double-beats are the `sfx-heart` cue's.
    const cue = cuesIn('heart', 'sfx-heart')[0] ?? 0;
    expect(HEART_BEATS.map((beat) => beat - cue)).toEqual(
      [0, 0.2, 0.8, 1].map((t) => expect.closeTo(t, 5)),
    );
    const small = heartSize(HEART_GROWS.from);
    const big = heartSize(HEART_GROWS.to + 1.5);
    expect(big / small).toBeGreaterThan(2.7);
    expect(big / small).toBeLessThan(3.4);
    // It pops at each beat: larger just after one than just before.
    for (const beat of HEART_BEATS) {
      expect(heartSize(beat + 0.05)).toBeGreaterThan(heartSize(beat - 0.05));
    }
  });

  it('the heart floats in front of the Grinch’s chest, where it does not hide his face', () => {
    for (const l of times(HEART_BEATS[0] + 0.3, heart.seconds - 0.1, 0.25)) {
      const centre = heartCentre(l);
      const size = heartSize(l);
      expect(flat(centre, GRINCH_SPOT), `heart at ${l}`).toBeLessThan(2.1);
      expect(flat(centre, GRINCH_SPOT), `heart at ${l}`).toBeGreaterThan(0.6);
      // Its top stays below his chin (his head is centred at 2.75).
      expect(centre[1] + 0.62 * size, `heart at ${l}`).toBeLessThan(2.65);
      expect(centre[1] - 0.62 * size, `heart at ${l}`).toBeGreaterThan(0.5);
    }
  });

  it('twelve presents fly from the sack into the sleigh, one after another, in time with the thumps', () => {
    expect(PRESENT_COUNT).toBe(12);
    expect(ROUND_CUES).toEqual(cuesIn('giving-back', 'sfx-sack'));
    expect(ROUND_CUES).toHaveLength(PRESENT_COUNT / 3);
    let last = -1;
    for (let i = 0; i < PRESENT_COUNT; i += 1) {
      const { launch, arrive } = presentTimes(i);
      expect(arrive).toBeGreaterThan(launch);
      expect(launch).toBeGreaterThan(0);
      expect(arrive).toBeLessThan(back.seconds - 1);
      expect(arrive).toBeGreaterThan(last);
      last = arrive;
      const present = film.presents[i];
      expect(present?.(back.start + launch - 0.05).visible, `present ${i} before`).toBe(false);
      expect(present?.(back.start + (launch + arrive) / 2).visible, `present ${i} in the air`).toBe(
        true,
      );
      // Home in the heap: where the sleigh's bed says it lies, and still there at the end of the film.
      for (const at of [back.start + arrive + 1, TOTAL - 0.01]) {
        const placement = present?.(at);
        expect(placement?.visible, `present ${i} at ${at}`).toBe(true);
        expect(distance(placement?.position ?? [0, 0, 0], bedSpot(i))).toBeLessThan(0.01);
      }
    }
  });

  it('the presents land in the sleigh’s bed, each in its own place', () => {
    for (let i = 0; i < PRESENT_COUNT; i += 1) {
      const spot = bedSpot(i);
      // Over the sleigh, on its floor or on another present, never in the air or in the snow.
      expect(flat(spot, SLEIGH_SPOT), `present ${i}`).toBeLessThan(2.6);
      expect(spot[1], `present ${i}`).toBeGreaterThan(0.8);
      expect(spot[1], `present ${i}`).toBeLessThan(2.6);
      for (let j = i + 1; j < PRESENT_COUNT; j += 1) {
        expect(distance(spot, bedSpot(j)), `presents ${i} and ${j}`).toBeGreaterThan(0.25);
      }
    }
  });

  it('the sack empties as the presents leave it', () => {
    let fill = 2;
    for (const l of times(0, back.seconds - 0.01, 0.1)) {
      const now = film.sack(back.start + l).fill;
      expect(now, `sack at ${l}`).toBeLessThanOrEqual(fill + 1e-9);
      fill = now;
    }
    expect(film.sack(back.start + 0.05).fill).toBeGreaterThan(0.99);
    expect(fill).toBeLessThan(0.02);
    // It is not there before the shot, and it is gone from the stage after it.
    expect(film.sack(back.start - 1).placement.visible).toBe(false);
  });

  it('the sleigh is not there until the village, and stays', () => {
    expect(film.sleigh(heart.start + 1).placement.visible).toBe(false);
    for (const id of ['giving-back', 'lights', 'merry-christmas'] as const) {
      const shot = shotOf(id);
      expect(film.sleigh(shot.start + shot.still).placement.visible, id).toBe(true);
    }
  });

  it('the windows come on house by house, in the waves of the lights’ sound, and all stay lit', () => {
    expect(LIGHT_CUES).toEqual(cuesIn('lights', 'sfx-lights'));
    expect(LIGHT_CUES).toHaveLength(LIGHT_WAVES.length);
    // Dark until the shot of the lights (and at its very start).
    for (const time of [1, heart.start + 5, back.start + 8, lights.start + 0.05]) {
      expect(
        film.lit(time).every((value) => value < 0.05),
        `dark at ${time}`,
      ).toBe(true);
    }
    LIGHT_WAVES.forEach((houses, wave) => {
      const cue = LIGHT_CUES[wave] ?? 0;
      for (const house of houses) {
        expect(
          film.lit(lights.start + cue - 0.05)[house],
          `house ${house} before wave ${wave}`,
        ).toBeLessThan(0.05);
        expect(
          film.lit(lights.start + cue + 1)[house],
          `house ${house} in wave ${wave}`,
        ).toBeGreaterThan(0.95);
      }
    });
    // Every house is in exactly one wave.
    expect([...LIGHT_WAVES.flat()].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(film.lit(lights.start + lights.seconds - 0.1).every((value) => value > 0.99)).toBe(true);
    expect(film.lit(final.start + 1).every((value) => value === 1)).toBe(true);
  });

  it('five fireworks go up, each a rise before its boom in the sound', () => {
    const booms = cuesIn('lights', 'sfx-firework');
    expect(BURSTS).toHaveLength(booms.length);
    BURSTS.forEach((burst, index) => {
      expect(burst.start + RISE_SECONDS).toBeCloseTo(lights.start + (booms[index] ?? 0), 5);
      // Each lives inside the film.
      expect(burst.start).toBeGreaterThanOrEqual(lights.start);
      expect(burstEndsAt(burst)).toBeLessThan(TOTAL + 4);
    });
    // They go off over the village, high up and far back, never close to the camera.
    for (const burst of BURSTS) {
      expect(burst.y).toBeGreaterThan(10);
      expect(burst.z).toBeLessThan(-10);
    }
  });

  it('the northern lights fade in during the lights and stay on', () => {
    expect(film.aurora(1)).toBe(0);
    expect(film.aurora(back.start + 5)).toBe(0);
    expect(film.aurora(lights.start + 0.2)).toBeLessThan(0.05);
    expect(film.aurora(lights.start + 5)).toBe(1);
    expect(film.aurora(final.start + 3)).toBe(1);
    expect(AURORA.lights?.(2)).toBeGreaterThan(0);
  });

  it('the confetti starts with the confetti sound of the last shot', () => {
    const first = cuesIn('merry-christmas', 'sfx-confetti')[0] ?? 0;
    expect(confettiAge(final.start + first - 0.05)).toBeLessThan(0);
    expect(confettiAge(final.start + first + 1)).toBeCloseTo(1, 5);
    expect(confettiAge(1)).toBeLessThan(0);
  });

  it('all ten reindeer are there in every shot, in team order, and never inside each other', () => {
    expect(film.team).toHaveLength(TEAM_COUNT);
    for (const shot of SCRIPT.shots) {
      const start = shotOf(shot.id).start;
      for (const l of [0.1, shot.still, shot.seconds - 0.1]) {
        const spots = film.team.map((deer) => deer(start + l).placement);
        spots.forEach((placement, i) =>
          expect(placement.visible, `team ${i} in ${shot.id}`).toBe(true),
        );
        for (let i = 0; i < TEAM_COUNT; i += 1) {
          for (let j = i + 1; j < TEAM_COUNT; j += 1) {
            expect(
              flat(spots[i]?.position ?? [0, 0, 0], spots[j]?.position ?? [0, 0, 0]),
              `teams ${i} and ${j} in ${shot.id} at ${l}`,
            ).toBeGreaterThan(1.1);
          }
        }
      }
    }
  });

  it('in the last picture team 1 is on the left and team 10 on the right, with Santa and the Grinch between', () => {
    const xs = Array.from({ length: TEAM_COUNT }, (_, i) => rowSlot(i).position[0]);
    for (let i = 1; i < xs.length; i += 1) expect(xs[i] ?? 0).toBeGreaterThan(xs[i - 1] ?? 0);
    const middle = xs.slice(4, 6);
    expect(TABLEAU.santa[0]).toBeGreaterThan(middle[0] ?? 0);
    expect(TABLEAU.grinch[0]).toBeLessThan(middle[1] ?? 0);
    expect(TABLEAU.santa[0]).toBeLessThan(TABLEAU.grinch[0]);
    // Nobody stands inside Santa or the Grinch.
    for (let i = 0; i < TEAM_COUNT; i += 1) {
      expect(flat(rowSlot(i).position, TABLEAU.santa), `team ${i}, Santa`).toBeGreaterThan(1.3);
      expect(flat(rowSlot(i).position, TABLEAU.grinch), `team ${i}, Grinch`).toBeGreaterThan(1.3);
    }
  });

  it('every still (reduced motion) shows its shot’s main moment', () => {
    // Santa has arrived and the Grinch is up.
    const arrived = film.santa(walk.start + walk.still).placement.position;
    expect(flat(arrived, SANTA_STOP)).toBeLessThan(0.1);
    expect(film.grinch(walk.start + walk.still).pose.down).toBeLessThan(0.05);
    // The present is between them.
    const gift = film.gift(give.start + give.still).position;
    expect(flat(gift, SANTA_STOP)).toBeGreaterThan(0.3);
    expect(flat(gift, GRINCH_SPOT)).toBeGreaterThan(0.3);
    // The heart has grown.
    expect(heartSize(heart.still)).toBeGreaterThan(0.8 * heartSize(HEART_GROWS.to));
    // Some of the presents are home, some are not yet.
    const home = film.presents.filter((present) => present(back.start + back.still).visible).length;
    expect(home).toBeGreaterThan(3);
    expect(home).toBeLessThan(PRESENT_COUNT + 1);
    // The windows are lit and the sky is on.
    expect(film.lit(lights.start + lights.still).every((value) => value > 0.99)).toBe(true);
    expect(film.aurora(lights.start + lights.still)).toBe(1);
    // The last picture has Santa and the Grinch in the row.
    expect(film.santa(final.start + final.still).placement.visible).toBe(true);
    expect(film.grinch(final.start + final.still).placement.visible).toBe(true);
  });

  it('Santa and the Grinch are as tall as their models say', () => {
    // The framing below leans on these heights; if the models change, so must the shots.
    expect(SANTA_RIG.topY).toBeCloseTo(3.9, 1);
    expect(GRINCH_RIG.topY).toBeCloseTo(4.2, 1);
  });
});

describe('the ending: the action is in the picture', () => {
  // The caption plate covers the bottom of the picture, so what matters must be above it.
  const ASPECTS = [16 / 9, 4 / 3] as const;
  const SAFE = { left: 3, right: 97, top: 3, bottom: 76 };

  for (const variant of VARIANTS) {
    for (const aspect of ASPECTS) {
      it(`every subject stays inside the safe part of a ${aspect > 1.5 ? '16:9' : '4:3'} picture (${variant})`, () => {
        const film = endingDirection(variant);
        SCRIPT.shots.forEach((shot, index) => {
          const start = STARTS[index] as number;
          for (let l = 0.25; l < shot.seconds; l += 0.5) {
            const time = start + l;
            const plan = planFor(film.camera(time), aspect);
            for (const subject of film.subjects(time)) {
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
  }
});
