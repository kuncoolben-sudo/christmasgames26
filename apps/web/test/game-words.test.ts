import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GAME_SPECIFIC_KEYS } from '../src/i18n/game-text';

/**
 * The app plays two games (docs/GDD.md, docs/GDD_NEW_YEAR.md). A message that names a game's story — its title, its boss,
 * its activities — must be looked up in the words of the game being played (`useGameText()`, `textFor(view.game)`): the
 * plain `t()` gives game 1's words, so a forgotten one would put the Grinch on the screen of the New Year game. This test
 * reads the source and refuses such a call.
 */

/** The app's source folder. (Vite would rewrite a `new URL('…', import.meta.url)` written out in full into a web address.) */
const here = import.meta.url;
const SRC = fileURLToPath(new URL('../src/', here));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'i18n' ? [] : sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

/** A key written with `${…}` in it matches every key that fills those parts in. */
function keyPattern(template: string): RegExp {
  const parts = template
    .split(/\$\{[^}]*\}/)
    .map((part) => part.replace(/[.*+?^$()|[\]\\]/g, '\\$&'));
  return new RegExp(`^${parts.join('.+')}$`);
}

const files = sourceFiles(SRC).map((path) => ({
  name: relative(SRC, path),
  code: readFileSync(path, 'utf8'),
}));
const gameKeys = [...GAME_SPECIFIC_KEYS];

describe("game words are looked up in the game's own words", () => {
  it('finds the source to check', () => {
    expect(files.length).toBeGreaterThan(100);
    expect(gameKeys).toContain('app.title');
  });

  it('never looks a game-specific message up with the plain t()', () => {
    const wrong: string[] = [];
    for (const { name, code } of files) {
      for (const match of code.matchAll(/\bt\(\s*(['`])((?:(?!\1).)+)\1/g)) {
        const key = match[2] ?? '';
        const pattern = match[1] === '`' ? keyPattern(key) : null;
        const hits = pattern
          ? gameKeys.filter((each) => pattern.test(each))
          : gameKeys.filter((each) => each === key);
        if (hits.length > 0)
          wrong.push(`${name}: t(${match[1]}${key}${match[1]}) → ${hits.join(', ')}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('names a game-specific message only where the words of a game are at hand', () => {
    const wrong: string[] = [];
    for (const { name, code } of files) {
      const named = gameKeys.filter((key) => code.includes(`'${key}'`));
      const hasGameWords = /\btextFor\(|\buseGameText\(|\bTranslate\b/.test(code);
      if (named.length > 0 && !hasGameWords) wrong.push(`${name}: ${named.join(', ')}`);
    }
    expect(wrong).toEqual([]);
  });
});
