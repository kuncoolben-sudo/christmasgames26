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
  DEFAULT_GAME_ID,
  GAME_IDS,
  GAME_QUESTION_COUNTS,
  isGameId,
  raceUnitsPerCorrect,
  totalQuestions,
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

  it('has two games, game 1 the default: Christmas 10 / 10 / 5, New Year 12 / 12 / 8', () => {
    expect(GAME_IDS).toEqual(['christmas', 'new_year']);
    expect(DEFAULT_GAME_ID).toBe('christmas');
    expect(GAME_QUESTION_COUNTS.christmas).toEqual(QUESTIONS_PER_ACTIVITY);
    expect(GAME_QUESTION_COUNTS.new_year).toEqual({
      emoji_challenge: 12,
      picture_quiz: 12,
      boss_battle: 8,
    });
    expect(totalQuestions('christmas')).toBe(TOTAL_QUESTIONS);
    expect(totalQuestions('new_year')).toBe(32);
    expect(isGameId('new_year')).toBe(true);
    for (const other of ['easter', '', 'CHRISTMAS', null, 2]) expect(isGameId(other)).toBe(false);
  });

  it('lets a perfect team of either game finish the same 100-unit race exactly', () => {
    expect(raceUnitsPerCorrect('christmas')).toBe(RACE_UNITS_PER_CORRECT);
    expect(raceUnitsPerCorrect('new_year')).toBe(3.125);
    for (const game of GAME_IDS) {
      expect(raceUnitsPerCorrect(game) * totalQuestions(game)).toBe(RACE_TRACK_LENGTH);
    }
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
