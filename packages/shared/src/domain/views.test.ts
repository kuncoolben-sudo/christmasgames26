import { describe, expect, it } from 'vitest';
import { displayQuestionSchema, raceViewSchema, teacherQuestionSchema } from './views';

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

describe('raceViewSchema', () => {
  const standings = teamIds.map((teamId, i) => ({ teamId, from: 0, to: 4 * (i % 3), rank: 1 }));
  const race = { legs: 1, runningLeg: 1, standings, awards: [] };

  it('accepts a race with one standing per team', () => {
    expect(raceViewSchema.safeParse(race).success).toBe(true);
    expect(raceViewSchema.safeParse({ ...race, legs: 0, runningLeg: null }).success).toBe(true);
  });

  it('needs exactly ten standings, so a team can never be missing from the track', () => {
    expect(raceViewSchema.safeParse({ ...race, standings: standings.slice(1) }).success).toBe(
      false,
    );
    expect(
      raceViewSchema.safeParse({ ...race, standings: [...standings, standings[0]] }).success,
    ).toBe(false);
  });

  it('keeps every position on the 100-unit track and every rank among the ten teams', () => {
    const withStanding = (change: object) => ({
      ...race,
      standings: [{ ...standings[0], ...change }, ...standings.slice(1)],
    });
    expect(raceViewSchema.safeParse(withStanding({ to: 100 })).success).toBe(true);
    expect(raceViewSchema.safeParse(withStanding({ to: 101 })).success).toBe(false);
    expect(raceViewSchema.safeParse(withStanding({ from: -1 })).success).toBe(false);
    expect(raceViewSchema.safeParse(withStanding({ to: 3.5 })).success).toBe(false);
    expect(raceViewSchema.safeParse(withStanding({ rank: 0 })).success).toBe(false);
    expect(raceViewSchema.safeParse(withStanding({ rank: 11 })).success).toBe(false);
  });

  it('allows at most one award per leg, each naming at least one team', () => {
    const award = { activity: 'emoji_challenge', teamIds: ['team-2'], rightAnswers: 7 };
    expect(raceViewSchema.safeParse({ ...race, awards: [award] }).success).toBe(true);
    expect(raceViewSchema.safeParse({ ...race, awards: [{ ...award, teamIds: [] }] }).success).toBe(
      false,
    );
    expect(
      raceViewSchema.safeParse({ ...race, awards: [{ ...award, rightAnswers: 0 }] }).success,
    ).toBe(false);
    expect(
      raceViewSchema.safeParse({ ...race, awards: [award, award, award, award] }).success,
    ).toBe(false);
  });

  it('refuses a leg number outside the three activities', () => {
    expect(raceViewSchema.safeParse({ ...race, legs: 4 }).success).toBe(false);
    expect(raceViewSchema.safeParse({ ...race, runningLeg: 0 }).success).toBe(false);
    expect(raceViewSchema.safeParse({ ...race, runningLeg: 4 }).success).toBe(false);
  });
});
