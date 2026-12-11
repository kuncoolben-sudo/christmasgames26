import { describe, expect, it } from 'vitest';
import {
  ACTIVITY_IDS,
  BOSS_DAMAGE_PER_CORRECT,
  BOSS_MAX_HP,
  OPTION_KEYS,
  PAIRING_CODE_ALPHABET,
  POINTS_PER_CORRECT,
  PROTOCOL_VERSION,
  QUESTIONS_PER_ACTIVITY,
  RACE_LEGS,
  RACE_LEG_COUNT,
  RACE_TRACK_LENGTH,
  RACE_UNITS_PER_CORRECT,
  TEAM_COUNT,
  TOTAL_QUESTIONS,
} from './constants';
import { PHASES, QUESTION_PHASES, ACTIVITY_BY_QUESTION_PHASE } from './domain/phase';

describe('frozen project constants', () => {
  it('match the confirmed rules', () => {
    expect(TEAM_COUNT).toBe(10);
    expect(OPTION_KEYS).toEqual(['A', 'B', 'C', 'D']);
    expect(POINTS_PER_CORRECT).toBe(10);
    expect(BOSS_MAX_HP).toBe(100);
    expect(BOSS_DAMAGE_PER_CORRECT).toBe(10);
    expect(QUESTIONS_PER_ACTIVITY).toEqual({
      emoji_challenge: 10,
      picture_quiz: 10,
      boss_battle: 5,
    });
  });

  it('is on wire protocol 3 (Phase 4: the display view carries the race)', () => {
    expect(PROTOCOL_VERSION).toBe(3);
  });

  it('lets a team that answers all 25 questions correctly finish the 100-unit race exactly', () => {
    expect(RACE_TRACK_LENGTH).toBe(100);
    expect(RACE_UNITS_PER_CORRECT).toBe(4);
    expect(RACE_UNITS_PER_CORRECT * TOTAL_QUESTIONS).toBe(RACE_TRACK_LENGTH);
  });

  it('runs one race leg per activity, in the order they are played', () => {
    expect(RACE_LEGS).toEqual(['emoji_challenge', 'picture_quiz', 'boss_battle']);
    expect(RACE_LEG_COUNT).toBe(3);
  });

  it('keeps TOTAL_QUESTIONS consistent with the per-activity counts', () => {
    const sum = ACTIVITY_IDS.reduce((acc, id) => acc + QUESTIONS_PER_ACTIVITY[id], 0);
    expect(TOTAL_QUESTIONS).toBe(sum);
  });

  it('uses an unambiguous 32-symbol pairing alphabet', () => {
    expect(PAIRING_CODE_ALPHABET).toHaveLength(32);
    expect(new Set(PAIRING_CODE_ALPHABET).size).toBe(32);
    for (const ambiguous of ['0', 'O', '1', 'I']) {
      expect(PAIRING_CODE_ALPHABET).not.toContain(ambiguous);
    }
  });
});

describe('phase model', () => {
  it('has 14 unique phases starting at lobby and ending at finished', () => {
    expect(new Set(PHASES).size).toBe(PHASES.length);
    expect(PHASES).toHaveLength(14);
    expect(PHASES[0]).toBe('lobby');
    expect(PHASES.at(-1)).toBe('finished');
  });

  it('maps every question phase to a distinct activity', () => {
    const activities = QUESTION_PHASES.map((p) => ACTIVITY_BY_QUESTION_PHASE[p]);
    expect(new Set(activities).size).toBe(QUESTION_PHASES.length);
    expect(activities.sort()).toEqual([...ACTIVITY_IDS].sort());
  });
});
