import { describe, expect, it } from 'vitest';
import { locate, shotStarts, type CinematicScript } from './script';
import { endingScript, INTRO_SCRIPT } from './scripts';
import { makeStillTime } from './still';
import { veilAt } from './veil';

const SCRIPTS: readonly CinematicScript[] = [
  INTRO_SCRIPT,
  endingScript('beaten'),
  endingScript('worn-out'),
];

describe('the still time of a film', () => {
  for (const script of SCRIPTS) {
    describe(`${script.id} (${script.shots.length} shots)`, () => {
      const stillTime = makeStillTime(script);
      const starts = shotStarts(script);

      it('maps every moment of a shot to that shot’s still', () => {
        script.shots.forEach((shot, index) => {
          const start = starts[index] ?? 0;
          for (const fraction of [0, 0.25, 0.5, 0.99]) {
            expect(stillTime(start + shot.seconds * fraction)).toBeCloseTo(start + shot.still, 6);
          }
        });
      });

      it('keeps every still inside its own shot', () => {
        script.shots.forEach((_shot, index) => {
          const at = stillTime((starts[index] ?? 0) + 0.01);
          expect(locate(script, at).index).toBe(index);
        });
      });

      it('shows each still with the picture clear: a still must never be a black frame', () => {
        script.shots.forEach((_shot, index) => {
          const at = stillTime((starts[index] ?? 0) + 0.01);
          expect(veilAt(script, at)).toBe(0);
        });
      });

      it('holds the last shot’s still once the film is over, and before it begins shows the first', () => {
        const last = script.shots.length - 1;
        expect(stillTime(1e6)).toBeCloseTo(
          (starts[last] ?? 0) + (script.shots[last]?.still ?? 0),
          6,
        );
        expect(stillTime(-5)).toBeCloseTo(script.shots[0]?.still ?? 0, 6);
      });
    });
  }
});
