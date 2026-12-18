import { createHash } from 'node:crypto';
import { access, cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GAME_QUESTION_COUNTS, TEAM_COUNT } from '@reindeer/shared';
import { ContentError, loadContent } from '../src/content/loader';
import { QuestionManager } from '../src/game/question-manager';
import { randomIds } from '../src/util/clock';
import { testConfig } from './helpers';

const realDir = testConfig().contentDir;
const publicImages = path.resolve(realDir, '..', 'apps', 'web', 'public', 'images');
const CARD_CODES = Array.from({ length: 10 }, (_, i) => `T${String(i + 1).padStart(2, '0')}`);

describe('content loader — the real files in /content', () => {
  it('game 1: 10 teams and 25 questions (10 emoji, 10 picture, 5 boss) in play order', async () => {
    const { christmas: content } = await loadContent(realDir);
    expect(content.game).toBe('christmas');
    expect(content.teams).toHaveLength(TEAM_COUNT);
    expect(content.teams.map((t) => t.cardCode)).toEqual(CARD_CODES);
    expect(content.questions).toHaveLength(25);
    const count = (a: string) => content.questions.filter((q) => q.activity === a).length;
    expect(count('emoji_challenge')).toBe(GAME_QUESTION_COUNTS.christmas.emoji_challenge);
    expect(count('picture_quiz')).toBe(GAME_QUESTION_COUNTS.christmas.picture_quiz);
    expect(count('boss_battle')).toBe(GAME_QUESTION_COUNTS.christmas.boss_battle);
    expect(content.version).toMatch(/^[0-9a-f]{12}$/);
    expect(content.status).toBe('sample'); // placeholder content until the teacher approves it
  });

  it("game 1's content version is computed as before game 2 existed (its stored sessions keep theirs)", async () => {
    const { christmas: content } = await loadContent(realDir);
    const teams = JSON.parse(await readFile(path.join(realDir, 'teams.json'), 'utf8')) as {
      teams: unknown;
    };
    const expected = createHash('sha256')
      .update(JSON.stringify({ teams: teams.teams, questions: content.questions }))
      .digest('hex')
      .slice(0, 12);
    expect(content.version).toBe(expected);
  });

  it('game 2: the same ten cards, and 32 questions (12 emoji, 12 picture, 8 boss) in play order', async () => {
    const library = await loadContent(realDir);
    const content = library.new_year;
    expect(content.game).toBe('new_year');
    expect(content.teams.map((t) => t.cardCode)).toEqual(CARD_CODES);
    expect(content.questions.map((q) => q.activity)).toEqual([
      ...Array<string>(12).fill('emoji_challenge'),
      ...Array<string>(12).fill('picture_quiz'),
      ...Array<string>(8).fill('boss_battle'),
    ]);
    expect(content.questions.at(-1)?.id).toBe('boss-08');
    expect(content.version).toMatch(/^[0-9a-f]{12}$/);
    expect(content.version).not.toBe(library.christmas.version);
    expect(content.status).toBe('sample');
  });

  it('every picture of both picture quizzes exists in the web app', async () => {
    const library = await loadContent(realDir);
    const images = Object.values(library).flatMap((content) =>
      content.questions.flatMap((q) =>
        q.activity === 'picture_quiz' ? q.options.map((o) => o.image) : [],
      ),
    );
    expect(images).toHaveLength(4 * (10 + 12));
    for (const image of images) {
      await expect(access(path.join(publicImages, image))).resolves.toBeUndefined();
    }
  });

  it('QuestionManager keeps the answer key out of everything it publishes', async () => {
    const { christmas: content } = await loadContent(realDir);
    const manager = new QuestionManager(content.questions);
    for (const record of manager.toRecords(randomIds)) {
      expect(JSON.stringify(record.payload)).not.toMatch(/"correct"/);
      expect(['A', 'B', 'C', 'D']).toContain(record.correctOption);
    }
    const first = content.questions[0]!;
    expect(QuestionManager.toPublic(first)).not.toHaveProperty('correct');
    // and it can be rebuilt from the stored rows
    const rebuilt = QuestionManager.fromRecords(manager.toRecords(randomIds), 'christmas');
    expect(rebuilt.counts()).toEqual(manager.counts());
    expect(rebuilt.get('boss_battle', 4)?.correct).toBe(manager.get('boss_battle', 4)?.correct);
  });

  it("QuestionManager holds each game to that game's counts", async () => {
    const library = await loadContent(realDir);
    const newYear = new QuestionManager(library.new_year.questions, 'new_year');
    expect(newYear.counts()).toEqual(GAME_QUESTION_COUNTS.new_year);
    const rebuilt = QuestionManager.fromRecords(newYear.toRecords(randomIds), 'new_year');
    expect(rebuilt.get('boss_battle', 7)?.correct).toBe(newYear.get('boss_battle', 7)?.correct);
    // A game's questions are refused under the other game.
    expect(() => new QuestionManager(library.new_year.questions, 'christmas')).toThrow(
      /needs exactly/,
    );
    expect(() => new QuestionManager(library.christmas.questions, 'new_year')).toThrow(
      /needs exactly/,
    );
  });

  it('QuestionManager refuses an incomplete question set', async () => {
    const { christmas: content } = await loadContent(realDir);
    expect(() => new QuestionManager(content.questions.slice(0, 24))).toThrow(/needs exactly/);
  });
});

describe('content loader — invalid content is a start-up error', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'reindeer-content-'));
    await cp(realDir, dir, { recursive: true });
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('a missing file', async () => {
    await rm(path.join(dir, 'teams.json'));
    await expect(loadContent(dir)).rejects.toThrow(ContentError);
    await expect(loadContent(dir)).rejects.toThrow(/teams\.json/);
  });

  it('broken JSON', async () => {
    await writeFile(path.join(dir, 'questions/boss-battle.json'), '{ not json');
    await expect(loadContent(dir)).rejects.toThrow(/not valid JSON/);
  });

  it('a question set of the wrong size', async () => {
    const file = path.join(dir, 'questions/emoji-challenge.json');
    const json = JSON.parse(await readFile(file, 'utf8')) as { questions: unknown[] };
    json.questions.pop();
    await writeFile(file, JSON.stringify(json));
    await expect(loadContent(dir)).rejects.toThrow(/emoji-challenge\.json is invalid/);
  });

  it('a question whose correct answer is not one of the four options', async () => {
    const file = path.join(dir, 'questions/boss-battle.json');
    const json = JSON.parse(await readFile(file, 'utf8')) as {
      questions: Array<{ correct: string }>;
    };
    json.questions[0]!.correct = 'E';
    await writeFile(file, JSON.stringify(json));
    await expect(loadContent(dir)).rejects.toThrow(ContentError);
  });

  it('a content change produces a different version hash, for that game only', async () => {
    const before = await loadContent(dir);
    const file = path.join(dir, 'teams.json');
    const json = JSON.parse(await readFile(file, 'utf8')) as { teams: Array<{ name: string }> };
    json.teams[0]!.name = 'Renamed Team';
    await writeFile(file, JSON.stringify(json));
    const after = await loadContent(dir);
    expect(after.christmas.version).not.toBe(before.christmas.version);
    expect(after.new_year.version).toBe(before.new_year.version);
  });

  it("an invalid file of game 2 stops the server too (the error names game 2's file)", async () => {
    const file = path.join(dir, 'new-year/questions/boss-battle.json');
    const json = JSON.parse(await readFile(file, 'utf8')) as { questions: unknown[] };
    json.questions.pop(); // 7 boss questions: game 2 needs 8
    await writeFile(file, JSON.stringify(json));
    await expect(loadContent(dir)).rejects.toThrow(
      /new-year\/questions\/boss-battle\.json is invalid/,
    );
  });
});
