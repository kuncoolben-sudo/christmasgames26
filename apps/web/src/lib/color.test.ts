import { describe, expect, it } from 'vitest';
import { INK, WHITE, contrastRatio, parseHex, readableTextColor, relativeLuminance } from './color';

describe('color', () => {
  it('parses six-digit hex colours and rejects everything else', () => {
    expect(parseHex('#e63946')).toEqual([230, 57, 70]);
    expect(parseHex(' #FFFFFF ')).toEqual([255, 255, 255]);
    expect(parseHex('#fff')).toBeNull();
    expect(parseHex('red')).toBeNull();
  });

  it('computes WCAG luminance and contrast', () => {
    expect(relativeLuminance('#000000')).toBe(0);
    expect(relativeLuminance('#ffffff')).toBeCloseTo(1, 5);
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 1);
    expect(contrastRatio('#777777', '#777777')).toBe(1);
    expect(contrastRatio(INK, WHITE)).toBeCloseTo(contrastRatio(WHITE, INK), 10);
  });

  it('picks whichever of ink and white reads better on a team colour', () => {
    expect(readableTextColor('#fcbf49')).toBe(INK); // light gold
    expect(readableTextColor('#4361ee')).toBe(WHITE); // strong blue
    expect(readableTextColor('#e63946')).toBe(WHITE); // red: white wins narrowly (4.2 vs 3.8)
  });

  it('never picks the worse of the two', () => {
    const colors = [
      '#e63946',
      '#f77f00',
      '#fcbf49',
      '#2a9d8f',
      '#52b788',
      '#4cc9f0',
      '#4361ee',
      '#9b5de5',
      '#f72585',
      '#a68a7e',
    ];
    for (const color of colors) {
      const chosen = contrastRatio(color, readableTextColor(color));
      expect(chosen).toBeGreaterThanOrEqual(
        Math.max(contrastRatio(color, INK), contrastRatio(color, WHITE)),
      );
    }
  });
});
