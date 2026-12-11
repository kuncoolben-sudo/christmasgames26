import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { INK, WHITE, contrastRatio, readableTextColor } from '../src/lib/color';
import { CHIP_STATUS_TEXT, CHIP_STICKER } from '../src/features/display/team-status';
import { LETTER_BADGE, TILE_FRAME } from '../src/features/display/question/tile-style';
import { MEDAL_STYLE } from '../src/features/scene3d/race/medals';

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

/** Reads the colours a Tailwind class string asks for (`bg-holly-100 border-holly-700 text-holly-800`). */
function colorsOf(classes: string): { text: string; background: string; border: string | null } {
  const pick = (prefix: string): string | null =>
    new RegExp(`(?:^| )${prefix}-([a-z0-9-]+)(?= |$)`).exec(classes)?.[1] ?? null;
  const text = pick('text');
  const background = pick('bg');
  if (!text || !background) throw new Error(`No text/background colour pair in "${classes}"`);
  return { text, background, border: pick('border') };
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

// ---- Phase 3: the quiz screens ---------------------------------------------------------------------------------------
// These pairs are read from the very class strings the components use, so the test cannot drift from the screens.

describe('the question on the projector', () => {
  it.each(Object.entries(LETTER_BADGE))('letter badge %s is readable', (_letter, classes) => {
    const { text, background } = colorsOf(classes);
    expect(ratio(text, background)).toBeGreaterThanOrEqual(4.5);
  });

  it('the four letter badges are four different colours (the tiles can be told apart)', () => {
    const backgrounds = Object.values(LETTER_BADGE).map((classes) => colorsOf(classes).background);
    expect(new Set(backgrounds).size).toBe(4);
  });

  it.each(Object.entries(TILE_FRAME))(
    'answer tile "%s" keeps its text readable',
    (_state, classes) => {
      const { text, background } = colorsOf(classes);
      expect(ratio(text, background)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it('the answer tiles stand out from the night background', () => {
    // The open tile and the right answer are white / pale green panels on the night blue.
    for (const state of ['open', 'correct'] as const) {
      const { background } = colorsOf(TILE_FRAME[state]);
      expect(ratio(background, 'night-900')).toBeGreaterThanOrEqual(3);
    }
  });

  it.each(Object.entries(CHIP_STICKER))(
    'team chip sticker "%s" is a readable shape',
    (_kind, classes) => {
      const { text, background } = colorsOf(classes);
      // The tick / cross / dash is a graphic, but "none" and the others also have a border: keep the strictest bar.
      expect(ratio(text, background)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(Object.entries(CHIP_STATUS_TEXT))(
    'the sentence under a team name ("%s") is readable on the white chip',
    (_kind, classes) => {
      const text = /text-([a-z0-9-]+)/.exec(classes)?.[1] ?? '';
      expect(ratio(text, 'white')).toBeGreaterThanOrEqual(4.5);
    },
  );
});

describe("the teacher's question panel", () => {
  // AnswerRow / QuestionSummary / QuestionPanel: every status word sits on snow or white, the key on pale green.
  it.each([
    ['holly-800', 'snow'], // Correct
    ['holly-800', 'white'],
    ['cherry-800', 'snow'], // Wrong
    ['cherry-800', 'white'],
    ['gold-700', 'snow'], // May answer again
    ['gold-700', 'white'],
    ['ink-soft', 'snow'], // No answer yet, captions
    ['ink-soft', 'white'],
    ['holly-800', 'holly-100'], // the right option in the summary
    ['ink', 'snow'],
  ])('%s on %s', (foreground, background) => {
    expect(ratio(foreground, background)).toBeGreaterThanOrEqual(4.5);
  });
});

// ---- Phase 4: the race screen and the podium -------------------------------------------------------------------------

describe('the race screen', () => {
  it.each(Object.entries(MEDAL_STYLE))(
    'medal %s: its number is readable on its colour',
    (_place, classes) => {
      const { text, background } = colorsOf(classes);
      expect(ratio(text, background)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(Object.entries(MEDAL_STYLE))(
    'medal %s stands out from the white name plate',
    (_place, classes) => {
      const { background, border } = colorsOf(classes);
      expect(border).not.toBeNull();
      expect(ratio(border ?? 'ink', 'white')).toBeGreaterThanOrEqual(3);
      expect(ratio(background, 'white')).toBeGreaterThanOrEqual(1.4);
    },
  );

  it('the three medals are three different colours', () => {
    const backgrounds = Object.values(MEDAL_STYLE).map((classes) => colorsOf(classes).background);
    expect(new Set(backgrounds).size).toBe(3);
  });

  it.each([
    ['ink', 'white'], // team name and score on the plate
    ['ink', 'gold-400'], // the outcome line
    ['white', 'cherry-700'], // the award line
  ])('caption text %s on %s', (foreground, background) => {
    expect(ratio(foreground, background)).toBeGreaterThanOrEqual(4.5);
  });
});
