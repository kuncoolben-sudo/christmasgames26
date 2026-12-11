import { describe, expect, it } from 'vitest';
import { scriptSeconds, shotStarts } from './script';
import { ENDING_SHOT_IDS, endingScript, INTRO_SCRIPT } from './scripts';
import { FADE_IN_SECONDS, FADE_OUT_SECONDS, OPENING_FADE_SECONDS, veilAt } from './veil';

describe('veilAt', () => {
  it('opens from black and is clear a moment later', () => {
    expect(veilAt(INTRO_SCRIPT, 0)).toBe(1);
    expect(veilAt(INTRO_SCRIPT, OPENING_FADE_SECONDS / 2)).toBeGreaterThan(0);
    expect(veilAt(INTRO_SCRIPT, OPENING_FADE_SECONDS / 2)).toBeLessThan(1);
    expect(veilAt(INTRO_SCRIPT, OPENING_FADE_SECONDS)).toBe(0);
    expect(veilAt(INTRO_SCRIPT, 4)).toBe(0);
  });

  it('goes dark at every cut between shots and clears again after it', () => {
    const starts = shotStarts(INTRO_SCRIPT);
    for (const start of starts.slice(1)) {
      expect(veilAt(INTRO_SCRIPT, start - FADE_OUT_SECONDS - 0.01)).toBe(0);
      expect(veilAt(INTRO_SCRIPT, start - 0.001)).toBeGreaterThan(0.99);
      expect(veilAt(INTRO_SCRIPT, start)).toBe(1);
      expect(veilAt(INTRO_SCRIPT, start + FADE_IN_SECONDS)).toBe(0);
    }
  });

  it('keeps the last picture clear for as long as the screen holds it', () => {
    const total = scriptSeconds(INTRO_SCRIPT);
    expect(veilAt(INTRO_SCRIPT, total - 0.01)).toBe(0);
    expect(veilAt(INTRO_SCRIPT, total)).toBe(0);
    expect(veilAt(INTRO_SCRIPT, total + 100)).toBe(0);
  });

  it('works the same on the ending, whichever way it is told', () => {
    for (const variant of ['beaten', 'worn-out'] as const) {
      const script = endingScript(variant);
      expect(script.shots.map((shot) => shot.id)).toEqual([...ENDING_SHOT_IDS]);
      expect(veilAt(script, 0)).toBe(1);
      expect(veilAt(script, scriptSeconds(script))).toBe(0);
    }
  });

  it('never leaves 0 … 1', () => {
    for (let time = -1; time < scriptSeconds(INTRO_SCRIPT) + 2; time += 0.05) {
      const dark = veilAt(INTRO_SCRIPT, time);
      expect(dark).toBeGreaterThanOrEqual(0);
      expect(dark).toBeLessThanOrEqual(1);
    }
  });
});
