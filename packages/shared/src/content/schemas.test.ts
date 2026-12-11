import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  bossFileSchema,
  emojiFileSchema,
  emojiQuestionSchema,
  pictureFileSchema,
  publicQuestionSchema,
  questionSchema,
  teamsFileSchema,
  type EmojiQuestion,
} from './schemas';

const contentPath = (rel: string) =>
  fileURLToPath(new URL(`../../../../content/${rel}`, import.meta.url));
const readJson = (rel: string): unknown => JSON.parse(readFileSync(contentPath(rel), 'utf8'));

function emojiQuestion(overrides: Partial<EmojiQuestion> = {}): EmojiQuestion {
  return {
    id: 'emoji-01',
    activity: 'emoji_challenge',
    prompt: { emoji: '🎄' },
    options: [
      { key: 'A', text: 'Gift' },
      { key: 'B', text: 'Tree' },
      { key: 'C', text: 'Bell' },
      { key: 'D', text: 'Star' },
    ],
    correct: 'B',
    ...overrides,
  };
}

describe('question schemas', () => {
  it('accepts a valid emoji question', () => {
    expect(emojiQuestionSchema.safeParse(emojiQuestion()).success).toBe(true);
  });

  it('requires options keyed A, B, C, D in order', () => {
    const q = emojiQuestion({
      options: [
        { key: 'B', text: 'Gift' },
        { key: 'A', text: 'Tree' },
        { key: 'C', text: 'Bell' },
        { key: 'D', text: 'Star' },
      ],
    });
    expect(emojiQuestionSchema.safeParse(q).success).toBe(false);
  });

  it('rejects duplicate option text (case-insensitive)', () => {
    const q = emojiQuestion({
      options: [
        { key: 'A', text: 'Gift' },
        { key: 'B', text: 'gift' },
        { key: 'C', text: 'Bell' },
        { key: 'D', text: 'Star' },
      ],
    });
    expect(emojiQuestionSchema.safeParse(q).success).toBe(false);
  });

  it('rejects a prompt without an emoji and a correct key outside A–D', () => {
    expect(
      emojiQuestionSchema.safeParse(emojiQuestion({ prompt: { emoji: 'tree' } })).success,
    ).toBe(false);
    expect(emojiQuestionSchema.safeParse({ ...emojiQuestion(), correct: 'E' }).success).toBe(false);
  });

  it('rejects fewer or more than four options', () => {
    const three = emojiQuestion({ options: emojiQuestion().options.slice(0, 3) as never });
    expect(emojiQuestionSchema.safeParse(three).success).toBe(false);
  });
});

describe('shipped sample content files', () => {
  it('emoji-challenge.json is valid (10 questions)', () => {
    const parsed = emojiFileSchema.parse(readJson('questions/emoji-challenge.json'));
    expect(parsed.questions).toHaveLength(10);
  });

  it('picture-quiz.json is valid (10 Thai questions)', () => {
    const parsed = pictureFileSchema.parse(readJson('questions/picture-quiz.json'));
    expect(parsed.questions).toHaveLength(10);
    for (const q of parsed.questions) {
      expect(q.prompt.textTh).toMatch(/[฀-๿]/); // contains Thai script
    }
  });

  it('boss-battle.json is valid (5 questions)', () => {
    expect(bossFileSchema.parse(readJson('questions/boss-battle.json')).questions).toHaveLength(5);
  });

  it('teams.json is valid (exactly 10 teams, T01..T10)', () => {
    const parsed = teamsFileSchema.parse(readJson('teams.json'));
    expect(parsed.teams.map((t) => t.cardCode)).toEqual(
      Array.from({ length: 10 }, (_, i) => `T${String(i + 1).padStart(2, '0')}`),
    );
  });
});

describe('teamsFileSchema', () => {
  const valid = readJson('teams.json') as {
    schemaVersion: number;
    teams: Record<string, unknown>[];
  };

  it('rejects the wrong number of teams', () => {
    expect(teamsFileSchema.safeParse({ ...valid, teams: valid.teams.slice(0, 9) }).success).toBe(
      false,
    );
  });

  it('rejects duplicate colours', () => {
    const teams = valid.teams.map((t, i) => (i === 1 ? { ...t, color: valid.teams[0]?.color } : t));
    expect(teamsFileSchema.safeParse({ ...valid, teams }).success).toBe(false);
  });

  it('rejects a card code that does not match the team number', () => {
    const teams = valid.teams.map((t, i) => (i === 0 ? { ...t, cardCode: 'T02' } : t));
    expect(teamsFileSchema.safeParse({ ...valid, teams }).success).toBe(false);
  });
});

describe('publicQuestionSchema — the question as clients may see it', () => {
  const sample = (rel: string): { questions: unknown[] } =>
    readJson(rel) as { questions: unknown[] };

  it('accepts every sample question once the key is removed, and refuses it with the key', () => {
    const files = ['emoji-challenge', 'picture-quiz', 'boss-battle'].map(
      (name) => sample(`questions/${name}.json`).questions,
    );
    for (const question of files.flat()) {
      expect(questionSchema.safeParse(question).success).toBe(true);
      expect(publicQuestionSchema.safeParse(question).success).toBe(false); // the key is not allowed in
      const { correct: _key, ...withoutKey } = question as Record<string, unknown>;
      expect(publicQuestionSchema.safeParse(withoutKey).success).toBe(true);
    }
  });

  it('refuses any unknown field, so nothing extra can ride along to a client', () => {
    const { correct: _key, ...withoutKey } = emojiQuestion();
    expect(publicQuestionSchema.safeParse({ ...withoutKey, explanation: 'it is B' }).success).toBe(
      false,
    );
  });
});
