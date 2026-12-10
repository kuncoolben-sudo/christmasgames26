import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { QUESTIONS_PER_ACTIVITY, TEAM_COUNT } from '@reindeer/shared';
import { ContentError, loadContent } from '../src/content/loader';
import { QuestionManager } from '../src/game/question-manager';
import { randomIds } from '../src/util/clock';
import { testConfig } from './helpers';

const realDir = testConfig().contentDir;

describe('content loader — the real files in /content', () => {
  it('loads 10 teams and 25 questions (10 emoji, 10 picture, 5 boss) in play order', async () => {
    const content = await loadContent(realDir);
    expect(content.teams).toHaveLength(TEAM_COUNT);
    expect(content.teams.map((t) => t.cardCode)).toEqual(
      Array.from({ length: 10 }, (_, i) => `T${String(i + 1).padStart(2, '0')}`),
    );
    expect(content.questions).toHaveLength(25);
    const count = (a: string) => content.questions.filter((q) => q.activity === a).length;
    expect(count('emoji_challenge')).toBe(QUESTIONS_PER_ACTIVITY.emoji_challenge);
    expect(count('picture_quiz')).toBe(QUESTIONS_PER_ACTIVITY.picture_quiz);
    expect(count('boss_battle')).toBe(QUESTIONS_PER_ACTIVITY.boss_battle);
    expect(content.version).toMatch(/^[0-9a-f]{12}$/);
    expect(content.status).toBe('sample'); // placeholder content until the teacher approves it
  });

  it('QuestionManager keeps the answer key out of everything it publishes', async () => {
    const content = await loadContent(realDir);
    const manager = new QuestionManager(content.questions);
    for (const record of manager.toRecords(randomIds)) {
      expect(JSON.stringify(record.payload)).not.toMatch(/"correct"/);
      expect(['A', 'B', 'C', 'D']).toContain(record.correctOption);
    }
    const first = content.questions[0]!;
    expect(QuestionManager.toPublic(first)).not.toHaveProperty('correct');
    // and it can be rebuilt from the stored rows
    const rebuilt = QuestionManager.fromRecords(manager.toRecords(randomIds));
    expect(rebuilt.counts()).toEqual(manager.counts());
    expect(rebuilt.get('boss_battle', 4)?.correct).toBe(manager.get('boss_battle', 4)?.correct);
  });

  it('QuestionManager refuses an incomplete question set', async () => {
    const content = await loadContent(realDir);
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

  it('a content change produces a different version hash', async () => {
    const before = await loadContent(dir);
    const file = path.join(dir, 'teams.json');
    const json = JSON.parse(await readFile(file, 'utf8')) as { teams: Array<{ name: string }> };
    json.teams[0]!.name = 'Renamed Team';
    await writeFile(file, JSON.stringify(json));
    const after = await loadContent(dir);
    expect(after.version).not.toBe(before.version);
  });
});
