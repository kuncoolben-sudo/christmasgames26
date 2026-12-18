import { describe, expect, it } from 'vitest';
import { scriptSeconds, shotStarts, type CinematicScript } from '../../../cinematics/script';
import {
  NEW_YEAR_COUNT_BEATS,
  NEW_YEAR_INTRO_SCRIPT,
  type EndingVariant,
} from '../../../cinematics/scripts';
import type { Track, Vec3 } from '../../../cinematics/track';
import { projectToPercent } from '../../core/camera-fit';
import { FROZEN_AT, MIDNIGHT } from '../../scenery/block-town';
import { planFor, type CameraState } from '../choreography/camera';
import { RISE_SECONDS } from '../props/sparks';
import type { Placement } from '../stage/placement';
import { gloomyMouth, gloomyTop } from './ny-common';
import { BEATS as ENDING_BEATS, badgedShots, NEW_YEAR_ENDINGS } from './ny-ending';
import { BEATS as INTRO_BEATS, NEW_YEAR_INTRO, SKY_BURSTS, startOf, SWALLOWED } from './ny-intro';
import { FACING_CLASS, TEAM_COUNT, WORLD_RADIUS } from './town';

/** A film as the tests see it: its script, its camera, what must be in the picture, and every actor's placement. */
interface FilmUnderTest {
  script: CinematicScript;
  camera: Track<CameraState>;
  subjects: Track<readonly Vec3[]>;
  placements: (time: number) => Record<string, Placement>;
}

const OPENING: FilmUnderTest = {
  script: NEW_YEAR_INTRO_SCRIPT,
  camera: NEW_YEAR_INTRO.camera,
  subjects: NEW_YEAR_INTRO.subjects,
  placements: (time) => {
    const result: Record<string, Placement> = {
      gloomy: NEW_YEAR_INTRO.gloomy(time).placement,
      tock: NEW_YEAR_INTRO.tock(time).placement,
    };
    NEW_YEAR_INTRO.crowd.forEach((team, i) => (result[`crowd${i}`] = team(time).placement));
    NEW_YEAR_INTRO.team.forEach((team, i) => (result[`team${i}`] = team(time).placement));
    return result;
  },
};

const ending = (variant: EndingVariant): FilmUnderTest => {
  const direction = NEW_YEAR_ENDINGS[variant];
  return {
    script: direction.script,
    camera: direction.camera,
    subjects: direction.subjects,
    placements: (time) => {
      const result: Record<string, Placement> = {
        gloomy: direction.gloomy(time).placement,
        tock: direction.tock(time).placement,
        hat: direction.hat(time),
      };
      direction.team.forEach((team, i) => (result[`team${i}`] = team(time).placement));
      direction.quietTeam.forEach((team, i) => (result[`quiet${i}`] = team(time).placement));
      return result;
    },
  };
};

const FILMS: readonly [string, FilmUnderTest][] = [
  ['the opening', OPENING],
  ['the ending (beaten)', ending('beaten')],
  ['the ending (worn out)', ending('worn-out')],
];

const STEP = 0.05;
const times = (from: number, to: number, step: number) => {
  const list: number[] = [];
  for (let t = from; t <= to + 1e-9; t += step) list.push(t);
  return list;
};
const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** The difference between two turns, the short way round. */
const turnBetween = (a: number, b: number) =>
  Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

describe.each(FILMS)('game 2, %s: it stays inside its world', (_name, film) => {
  const total = scriptSeconds(film.script);
  const starts = shotStarts(film.script);

  it('every number is finite and every visible actor is inside the world, at every moment', () => {
    for (const time of times(0, total, 0.1)) {
      for (const [name, placement] of Object.entries(film.placements(time))) {
        if (!placement.visible) continue;
        const where = `${name} at ${time.toFixed(2)} s`;
        for (const value of [
          ...placement.position,
          placement.yaw,
          placement.scale,
          placement.pitch ?? 0,
          placement.roll ?? 0,
        ]) {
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
      // The camera never goes under the square.
      expect(camera.position[1], `camera at ${time}`).toBeGreaterThan(0.5);
    }
  });

  it('nothing jumps within a shot (a cut between shots is the only place it may)', () => {
    film.script.shots.forEach((shot, index) => {
      const start = starts[index] as number;
      let before = film.placements(start + 0.001);
      for (let l = STEP; l < shot.seconds - 0.001; l += STEP) {
        const now = film.placements(start + l);
        for (const [name, placement] of Object.entries(now)) {
          const earlier = before[name];
          if (!earlier?.visible || !placement.visible) continue;
          const moved = distance(placement.position, earlier.position);
          expect(moved, `${name} in ${shot.id} at ${l.toFixed(2)} s`).toBeLessThan(16 * STEP * 1.5);
        }
        before = now;
      }
    });
  });

  it('the camera never jumps within a shot either', () => {
    film.script.shots.forEach((shot, index) => {
      const start = starts[index] as number;
      let before = film.camera(start + 0.001);
      for (let l = STEP; l < shot.seconds - 0.001; l += STEP) {
        const now = film.camera(start + l);
        const where = `camera in ${shot.id} at ${l.toFixed(2)} s`;
        expect(distance(now.position, before.position), where).toBeLessThan(3 * STEP * 6);
        expect(distance(now.target, before.target), where).toBeLessThan(20 * STEP);
        before = now;
      }
    });
  });
});

describe.each(FILMS)('game 2, %s: the action is in the picture', (_name, film) => {
  // The caption plate covers the bottom of the picture, so what matters must be above it.
  const SAFE = { left: 3, right: 97, top: 3, bottom: 76 };
  const starts = shotStarts(film.script);
  for (const [label, aspect] of [
    ['16:9', 16 / 9],
    ['4:3', 4 / 3],
  ] as const) {
    it(`every subject stays inside the safe part of a ${label} picture`, () => {
      film.script.shots.forEach((shot, index) => {
        const start = starts[index] as number;
        for (let l = 0.25; l < shot.seconds; l += 0.5) {
          const time = start + l;
          const plan = planFor(film.camera(time), aspect);
          for (const subject of film.subjects(time)) {
            const where = projectToPercent(plan, aspect, subject);
            const at = `${shot.id} at ${l.toFixed(2)} s: (${where.x.toFixed(0)}%, ${where.y.toFixed(0)}%)`;
            expect(where.x, at).toBeGreaterThan(SAFE.left);
            expect(where.x, at).toBeLessThan(SAFE.right);
            expect(where.y, at).toBeGreaterThan(SAFE.top);
            expect(where.y, at).toBeLessThan(SAFE.bottom);
          }
        }
      });
    });
  }

  it('has something to look at in every shot', () => {
    film.script.shots.forEach((shot, index) => {
      const start = starts[index] as number;
      expect(film.subjects(start + shot.still).length, shot.id).toBeGreaterThan(0);
    });
  });
});

/** The times of a cue in one shot of a film. */
const cueTimes = (script: CinematicScript, shot: string, cue: string): number[] =>
  script.shots
    .find((s) => s.id === shot)
    ?.sounds.flatMap((s) => (s.action.kind === 'cue' && s.action.id === cue ? [s.at] : [])) ?? [];

describe('game 2, the opening: the story beats happen in order', () => {
  const script = NEW_YEAR_INTRO_SCRIPT;

  it('every firework whistle sends a rocket up at that moment', () => {
    for (const shot of ['town', 'tower', 'gloomy'] as const) {
      for (const at of cueTimes(script, shot, 'sfx-firework')) {
        const launch = startOf(shot) + at;
        const near = SKY_BURSTS.some((burst) => Math.abs(burst.start - launch) < 0.15);
        expect(near, `${shot} at ${at}`).toBe(true);
      }
    }
  });

  it('Gloomy gulps on the sound, and every rocket ends in his mouth', () => {
    expect(cueTimes(script, 'swallow', 'sfx-sack')).toEqual([...INTRO_BEATS.gulps]);
    expect(SWALLOWED.length).toBeGreaterThanOrEqual(6);
    for (const flight of SWALLOWED) {
      const gulp = flight.end - startOf('swallow');
      expect(INTRO_BEATS.gulps.some((g) => Math.abs(g - gulp) < 0.3)).toBe(true);
      const gloomy = NEW_YEAR_INTRO.gloomy(flight.end);
      expect(gloomy.placement.visible).toBe(true);
      const mouth = gloomyMouth(
        { root: gloomy.placement.position, yaw: gloomy.placement.yaw },
        gloomy.pose,
      );
      expect(distance(mouth, flight.to)).toBeLessThan(0.6);
    }
  });

  it('the clock ticks towards midnight, then stops at one minute to it, dark, as the lock sounds', () => {
    expect(cueTimes(script, 'frozen', 'sfx-lock')).toEqual([INTRO_BEATS.freeze]);
    let minutes = -Infinity;
    for (const time of times(0, scriptSeconds(script), 0.1)) {
      const clock = NEW_YEAR_INTRO.clock(time);
      expect(clock.minutes, `at ${time.toFixed(1)}`).toBeGreaterThanOrEqual(minutes - 1e-9);
      expect(clock.minutes).toBeLessThanOrEqual(FROZEN_AT);
      minutes = clock.minutes;
    }
    const frozen = startOf('frozen');
    expect(NEW_YEAR_INTRO.clock(frozen + INTRO_BEATS.freeze - 0.1).lit).toBe(1);
    for (const time of times(frozen + INTRO_BEATS.freeze + 0.05, scriptSeconds(script), 0.25)) {
      const clock = NEW_YEAR_INTRO.clock(time);
      expect(clock.minutes).toBe(FROZEN_AT);
      expect(clock.lit).toBe(0);
    }
    expect(NEW_YEAR_INTRO.clock(scriptSeconds(script)).frost).toBeGreaterThan(0.9);
  });

  it('the town goes dark after the clock stops, and stays dark to the end', () => {
    const before = NEW_YEAR_INTRO.dim(startOf('tower') + 2);
    const after = NEW_YEAR_INTRO.dim(startOf('dark') + 4);
    expect(before).toBe(0);
    expect(after).toBeGreaterThan(0.6);
  });

  it('ten teams run in at the rally, line up in team order facing the class, and cheer on the start signal', () => {
    expect(cueTimes(script, 'rally', 'sfx-race-start')).toEqual([INTRO_BEATS.go]);
    expect(NEW_YEAR_INTRO.team).toHaveLength(TEAM_COUNT);
    const end = startOf('rally') + (script.shots.at(-1)?.seconds ?? 0) - 0.05;
    const xs = NEW_YEAR_INTRO.team.map((team) => {
      const now = team(end);
      expect(now.placement.visible).toBe(true);
      expect(turnBetween(now.placement.yaw, FACING_CLASS)).toBeLessThan(0.5);
      expect(now.pose.cheer).toBeGreaterThan(0.3);
      return now.placement.position[0];
    });
    for (let i = 1; i < xs.length; i += 1) expect(xs[i] ?? 0).toBeGreaterThan(xs[i - 1] ?? 0);
    // Before the rally they are the crowd in the square; the crowd is gone when they run in.
    for (const crowd of NEW_YEAR_INTRO.crowd) {
      expect(crowd(startOf('town') + 2).placement.visible).toBe(true);
      expect(crowd(end).placement.visible).toBe(false);
    }
  });
});

describe.each(['beaten', 'worn-out'] as const)(
  'game 2, the ending (%s): the story beats happen in order',
  (variant) => {
    const direction = NEW_YEAR_ENDINGS[variant];
    const script = direction.script;
    const total = scriptSeconds(script);
    const { startOf: start } = direction;

    it('the party hat appears in Grandpa Tock’s hand, lands on Gloomy’s head on the pop, and stays there', () => {
      const hat = start('hat');
      expect(direction.hat(hat - 0.1).visible).toBe(false);
      expect(direction.hat(hat + 2).visible).toBe(true);
      expect(cueTimes(script, 'hat', 'sfx-confetti')).toEqual([ENDING_BEATS.hatFlight.to]);
      // Held: near Grandpa Tock, well away from Gloomy.
      const held = direction.hat(hat + ENDING_BEATS.offer.from).position;
      const tockAt = direction.tock(hat + ENDING_BEATS.offer.from).placement.position;
      expect(distance(held, tockAt)).toBeLessThan(2.5);
      // Worn: on top of his head from the moment it lands to the end of the film, wherever he goes.
      for (const time of times(hat + ENDING_BEATS.hatFlight.to + 0.01, total, 0.25)) {
        const gloomy = direction.gloomy(time);
        const top = gloomyTop(
          { root: gloomy.placement.position, yaw: gloomy.placement.yaw },
          gloomy.pose,
          0,
        ).position;
        const worn = direction.hat(time);
        expect(worn.visible).toBe(true);
        expect(worn.position[1], `at ${time.toFixed(2)}`).toBeGreaterThan(top[1]);
        expect(distance(worn.position, top), `at ${time.toFixed(2)}`).toBeLessThan(2);
      }
    });

    it('Gloomy smiles and turns into a rainbow, and never turns grey again', () => {
      const rainbow = start('rainbow');
      expect(direction.gloomy(rainbow).pose.rainbow).toBe(0);
      expect(direction.gloomy(rainbow + ENDING_BEATS.smile + 0.1).pose.mood).toBe('happy');
      expect(cueTimes(script, 'rainbow', 'sfx-heart')).toEqual([ENDING_BEATS.smile]);
      let colours = 0;
      let arc = 0;
      for (const time of times(rainbow, total, 0.1)) {
        const now = direction.gloomy(time).pose.rainbow;
        expect(now).toBeGreaterThanOrEqual(colours - 1e-9);
        colours = now;
        const reveal = direction.rainbowReveal(time);
        expect(reveal).toBeGreaterThanOrEqual(arc - 1e-9);
        arc = reveal;
      }
      expect(colours).toBe(1);
      expect(arc).toBe(1);
      expect(direction.rainbowReveal(rainbow - 0.1)).toBe(0);
    });

    it('every firework he lets go rises from him on its whistle and bursts in the sky', () => {
      const launches = cueTimes(script, 'release', 'sfx-firework');
      expect(launches).toEqual([...ENDING_BEATS.releases]);
      for (const at of launches) {
        const launch = start('release') + at;
        expect(
          direction.releasedBursts.some((burst) => Math.abs(burst.start - launch) < 0.15),
          `release at ${at}`,
        ).toBe(true);
      }
      for (const burst of direction.releasedBursts) {
        expect(burst.y).toBeGreaterThan(8);
        expect(burst.start + RISE_SECONDS).toBeLessThan(start('clock'));
      }
    });

    it('the clock stays frozen until its shot, starts on the lock, then ticks up to midnight and stays there', () => {
      const clockShot = start('clock');
      for (const time of times(0, clockShot + ENDING_BEATS.clockStarts - 0.05, 0.25)) {
        const clock = direction.clock(time);
        expect(clock.minutes).toBe(FROZEN_AT);
        expect(clock.lit).toBe(0);
        // The frost starts to melt a moment before the hands move.
        if (time < clockShot + ENDING_BEATS.thaw.from) expect(clock.frost).toBe(1);
      }
      expect(cueTimes(script, 'clock', 'sfx-lock')).toEqual([ENDING_BEATS.clockStarts]);
      expect(cueTimes(script, 'clock', 'sfx-lights')).toEqual([ENDING_BEATS.lightsOn.from]);
      expect(direction.clock(clockShot + ENDING_BEATS.clockStarts + 0.05).lit).toBe(1);
      expect(direction.clock(clockShot + ENDING_BEATS.thaw.to + 0.05).frost).toBe(0);
      let minutes = FROZEN_AT;
      for (const time of times(clockShot, total, 0.05)) {
        const now = direction.clock(time).minutes;
        expect(now, `at ${time.toFixed(2)}`).toBeGreaterThanOrEqual(minutes - 1e-9);
        expect(now).toBeLessThanOrEqual(MIDNIGHT);
        minutes = now;
      }
      expect(direction.clock(start('new-year') + 0.1).minutes).toBe(MIDNIGHT);
      // The minute hand moves on each number of the countdown.
      for (const beat of NEW_YEAR_COUNT_BEATS) {
        const before = direction.clock(start('countdown') + beat - 0.02).minutes;
        const after = direction.clock(start('countdown') + beat + 0.3).minutes;
        expect(after - before, `beat ${beat}`).toBeGreaterThan(0.1);
      }
    });

    it('the lights come back on with the clock and stay on', () => {
      expect(direction.dim(start('rest') + 1)).toBeGreaterThan(0.3);
      for (const time of times(start('clock') + ENDING_BEATS.lightsOn.to + 0.05, total, 0.25)) {
        expect(direction.dim(time)).toBe(0);
      }
    });

    it('each team is drawn once at every moment, with its badge only where nothing stands in front of it', () => {
      const badged = new Set(badgedShots(variant));
      script.shots.forEach((shot, index) => {
        const at = (shotStarts(script)[index] as number) + shot.still;
        for (let i = 0; i < TEAM_COUNT; i += 1) {
          const withBadge = direction.team[i]?.(at).placement.visible;
          const without = direction.quietTeam[i]?.(at).placement.visible;
          expect(withBadge !== without, `team ${i} in ${shot.id}`).toBe(true);
          expect(withBadge, `team ${i} in ${shot.id}`).toBe(badged.has(shot.id));
        }
      });
    });

    it('the ten teams count down in a line in team order, facing the class, and cheer at midnight', () => {
      const count = start('countdown') + 2;
      const party = start('new-year') + 3;
      const xs = direction.team.map((team) => {
        const now = team(count);
        expect(now.placement.visible).toBe(true);
        expect(turnBetween(now.placement.yaw, FACING_CLASS)).toBeLessThan(0.5);
        expect(team(party).pose.cheer).toBe(1);
        return now.placement.position[0];
      });
      for (let i = 1; i < xs.length; i += 1) expect(xs[i] ?? 0).toBeGreaterThan(xs[i - 1] ?? 0);
      // Gloomy floats beside the tower then, never in front of the clock everyone watches.
      const gloomyAt = direction.gloomyCentreAt(count);
      expect(Math.abs(gloomyAt[0])).toBeGreaterThan(3);
    });

    it('the confetti begins with its sound at midnight', () => {
      const [pop] = cueTimes(script, 'new-year', 'sfx-confetti');
      expect(pop).toBe(ENDING_BEATS.confetti);
      expect(direction.confettiAge(start('new-year') + ENDING_BEATS.confetti - 0.05)).toBeLessThan(
        0,
      );
      expect(direction.confettiAge(start('new-year') + ENDING_BEATS.confetti + 1)).toBeGreaterThan(
        0,
      );
    });
  },
);
