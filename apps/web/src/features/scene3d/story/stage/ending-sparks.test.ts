import { describe, expect, it } from 'vitest';
import { endingDirection } from '../choreography/ending';
import { BURST_LIFE, newSpark, RISE_SECONDS, SPARKS_PER_BURST } from '../props/sparks';
import { fireworkWriter, glitterWriter } from './ending-sparks';

const direction = endingDirection('beaten');

describe('the fireworks of the ending', () => {
  const write = fireworkWriter(direction);

  it('give every burst its own colour and its own block of sparks', () => {
    direction.bursts.forEach((burst, number) => {
      const out = newSpark();
      // The rocket is spark 0 of the burst's block.
      const colour = write(number * SPARKS_PER_BURST, burst.start + RISE_SECONDS / 2, out);
      expect(colour).toBe(burst.color);
      expect(out.light).toBe(1);
    });
  });

  it('light the rocket, then the sparks, and nothing before the rocket leaves', () => {
    const [first] = direction.bursts;
    if (!first) throw new Error('the ending has no fireworks');
    const out = newSpark();
    write(0, first.start - 0.5, out);
    expect(out.light).toBe(0);
    write(3, first.start + RISE_SECONDS + 0.4, out);
    expect(out.light).toBeGreaterThan(0);
    write(3, first.start + RISE_SECONDS + BURST_LIFE + 0.5, out);
    expect(out.light).toBe(0);
  });

  it('keep an index beyond the last burst dark, in white, rather than reading nothing', () => {
    const out = newSpark();
    out.light = 1;
    const colour = write(direction.bursts.length * SPARKS_PER_BURST + 5, 30, out);
    expect(out.light).toBe(0);
    expect(colour).toBe('#ffffff');
  });
});

describe('the glitter round the heart', () => {
  const write = glitterWriter(direction);
  const { from, to } = direction.glitter.window;
  const middle = (from + to) / 2;

  it('is dark outside its window and lit inside it', () => {
    const out = newSpark();
    write(0, from - 1, out);
    expect(out.light).toBe(0);
    write(0, to + 1, out);
    expect(out.light).toBe(0);
    const lit = Array.from({ length: 70 }, (_, index) => {
      write(index, middle, out);
      return out.light;
    });
    expect(lit.filter((light) => light > 0).length).toBeGreaterThan(10);
  });

  it('stays near the heart, wherever it is at that moment', () => {
    const out = newSpark();
    const centre = direction.glitter.centre(middle);
    const spread = direction.glitter.spread(middle);
    for (let index = 0; index < 70; index += 1) {
      write(index, middle, out);
      expect(Math.hypot(out.x - centre[0], out.z - centre[2])).toBeLessThan(spread * 1.4);
      expect(Math.abs(out.y - centre[1])).toBeLessThan(spread * 1.5);
    }
  });

  it('has the same answer for the same moment however often it is asked', () => {
    const a = newSpark();
    const b = newSpark();
    write(12, middle, a);
    write(40, middle + 0.5, b);
    const again = newSpark();
    write(12, middle, again);
    expect(again).toEqual(a);
  });

  it('colours the glints in turn, in the soft pinks, yellows and whites of the heart', () => {
    const out = newSpark();
    const colours = new Set([0, 1, 2, 3, 4, 5].map((index) => write(index, middle, out)));
    expect(colours.size).toBe(3);
    for (const colour of colours) expect(colour).toMatch(/^#[0-9a-f]{6}$/);
  });
});
