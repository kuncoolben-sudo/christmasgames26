import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { INK, WHITE, contrastRatio, readableTextColor } from '../src/lib/color';

/**
 * The design system promises readable text from the back of a classroom. This test turns that promise into a check:
 * it parses the real tokens out of `src/index.css` and verifies every foreground/background pair the UI uses.
 *
 *   text pairs                 ≥ 4.5 : 1   (WCAG AA)
 *   graphical objects/borders  ≥ 3   : 1   (WCAG 1.4.11)
 */

function readRepoFile(relative: string): string {
  return readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');
}

const css = readRepoFile('../src/index.css');
const tokens = new Map<string, string>();
for (const match of css.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
  tokens.set(match[1] ?? '', (match[2] ?? '').toLowerCase());
}

function color(name: string): string {
  const value = tokens.get(name);
  if (!value) throw new Error(`Unknown colour token --color-${name}`);
  return value;
}

function ratio(foreground: string, background: string): number {
  return contrastRatio(color(foreground), color(background));
}

describe('design tokens', () => {
  it('parses the palette', () => {
    expect(tokens.size).toBeGreaterThanOrEqual(25);
  });

  it('keeps the TypeScript constants in sync with the CSS tokens', () => {
    expect(color('ink')).toBe(INK);
    expect(color('white')).toBe(WHITE);
  });
});

describe('text on light surfaces reaches 4.5:1', () => {
  const surfaces = ['snow', 'white', 'frost', 'mist'];
  it.each(surfaces)('ink and ink-soft on %s', (surface) => {
    expect(ratio('ink', surface)).toBeGreaterThanOrEqual(4.5);
    expect(ratio('ink-soft', surface)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('buttons', () => {
  it.each([
    ['white', 'holly-600'], // primary
    ['white', 'cherry-700'], // danger
    ['white', 'cherry-600'],
    ['ink', 'gold-400'], // accent
    ['ink', 'white'], // secondary
    ['ink-soft', 'mist'], // disabled
    ['ink-soft', 'frost'], // disabled secondary
  ])('%s on %s', (foreground, background) => {
    expect(ratio(foreground, background)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('badges and notices', () => {
  it.each([
    ['holly-800', 'holly-100'],
    ['gold-700', 'gold-100'],
    ['cherry-800', 'cherry-100'],
    ['ice-700', 'ice-100'],
    ['ink', 'frost'],
  ])('%s on %s (text)', (foreground, background) => {
    expect(ratio(foreground, background)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ['holly-700', 'holly-100'],
    ['gold-700', 'gold-100'],
    ['cherry-700', 'cherry-100'],
    ['ice-700', 'ice-100'],
  ])('%s border on %s (graphic)', (foreground, background) => {
    expect(ratio(foreground, background)).toBeGreaterThanOrEqual(3);
  });
});

describe('the projector (night surfaces)', () => {
  const nights = ['night-950', 'night-900', 'night-800'];
  it.each(nights)('white, gold and ice text on %s', (night) => {
    expect(ratio('white', night)).toBeGreaterThanOrEqual(4.5);
    expect(ratio('gold-400', night)).toBeGreaterThanOrEqual(4.5);
    expect(ratio('ice-400', night)).toBeGreaterThanOrEqual(4.5);
  });

  it('gold focus ring is visible on the night background', () => {
    expect(ratio('gold-400', 'night-900')).toBeGreaterThanOrEqual(3);
  });
});

describe('controls and focus', () => {
  it.each(['white', 'snow', 'frost'])('input borders (edge) are visible on %s', (surface) => {
    expect(ratio('edge', surface)).toBeGreaterThanOrEqual(3);
  });

  it('the ink focus ring is visible on every light surface', () => {
    for (const surface of ['snow', 'white', 'frost', 'mist']) {
      expect(ratio('ink', surface)).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('team colours (content/teams.json)', () => {
  const content = JSON.parse(readRepoFile('../../../content/teams.json')) as {
    teams: { teamNo: number; color: string }[];
  };

  it('has all ten teams', () => {
    expect(content.teams).toHaveLength(10);
  });

  it.each(content.teams.map((team) => [team.teamNo, team.color] as const))(
    'team %i (%s) stands out on the projector and carries readable large text',
    (_teamNo, teamColor) => {
      // The chip border sits against the night background; the emoji badge is large text on the team colour.
      expect(contrastRatio(teamColor, color('night-900'))).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(teamColor, readableTextColor(teamColor))).toBeGreaterThanOrEqual(3);
    },
  );
});
