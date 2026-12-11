import { describe, expect, it } from 'vitest';
import { displayQuestionSchema, teacherQuestionSchema } from './views';

const content = {
  id: 'emoji-01',
  activity: 'emoji_challenge',
  prompt: { emoji: '🎄', hintTh: 'ต้นคริสต์มาส' },
  options: [
    { key: 'A', text: 'Gift' },
    { key: 'B', text: 'Christmas tree' },
    { key: 'C', text: 'Candle' },
    { key: 'D', text: 'Stocking' },
  ],
};
const teamIds = Array.from({ length: 10 }, (_, i) => `team-${i + 1}`);

describe('displayQuestionSchema', () => {
  it('accepts a question before its reveal', () => {
    expect(
      displayQuestionSchema.safeParse({ content, answeredTeamIds: ['team-1'], reveal: null })
        .success,
    ).toBe(true);
  });

  it('refuses a question that still carries its answer key — the projector can never be sent one', () => {
    expect(
      displayQuestionSchema.safeParse({
        content: { ...content, correct: 'B' },
        answeredTeamIds: [],
        reveal: null,
      }).success,
    ).toBe(false);
  });

  it("carries the key and every team's result only inside `reveal`, for exactly ten teams", () => {
    const results = teamIds.map((teamId, i) => ({
      teamId,
      option: i % 2 === 0 ? 'B' : null,
      outcome: i % 2 === 0 ? 'correct' : 'none',
      points: i % 2 === 0 ? 10 : 0,
    }));
    const revealed = { content, answeredTeamIds: [], reveal: { correct: 'B', results } };
    expect(displayQuestionSchema.safeParse(revealed).success).toBe(true);
    expect(
      displayQuestionSchema.safeParse({
        ...revealed,
        reveal: { correct: 'B', results: results.slice(1) },
      }).success,
    ).toBe(false);
  });
});

describe('teacherQuestionSchema', () => {
  it('carries the key and one entry per team, and still refuses a key inside the content', () => {
    const answers = teamIds.map((teamId) => ({
      teamId,
      option: null,
      correct: null,
      source: null,
      reopened: false,
    }));
    expect(teacherQuestionSchema.safeParse({ content, correct: 'B', answers }).success).toBe(true);
    expect(
      teacherQuestionSchema.safeParse({
        content: { ...content, correct: 'B' },
        correct: 'B',
        answers,
      }).success,
    ).toBe(false);
    expect(
      teacherQuestionSchema.safeParse({ content, correct: 'B', answers: answers.slice(1) }).success,
    ).toBe(false);
  });
});
