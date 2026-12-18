import { describe, expect, it } from 'vitest';
import { t } from '../../i18n';
import { textFor } from '../../i18n/game-text';
import { describeEvent as describeIn } from './events';

/** Game 1's words, as most of these cases are written in. */
const describeEvent = (event: Parameters<typeof describeIn>[0]) => describeIn(event, t);

describe('describeEvent', () => {
  it.each([
    ['session_created', 'Game created'],
    ['game_started', 'Game started'],
    ['paused', 'Game paused'],
    ['resumed', 'Game resumed'],
  ])('%s → "%s"', (type, text) => {
    expect(describeEvent({ type, data: {} })).toBe(text);
  });

  it('describes a phase change with readable phase names', () => {
    const text = describeEvent({
      type: 'phase_changed',
      data: { from: 'emoji_intro', to: 'emoji_question' },
    });
    expect(text).toBe(
      'Moved on: Christmas Emoji Challenge · Intro → Christmas Emoji Challenge · Questions',
    );
  });

  it("names the activities in the game's own words", () => {
    expect(
      describeIn(
        { type: 'phase_changed', data: { from: 'boss_intro', to: 'boss_question' } },
        textFor('new_year'),
      ),
    ).toBe('Moved on: Battle of the Countdown · Intro → Battle of the Countdown · Questions');
  });

  it('shows 1-based question numbers and translated statuses', () => {
    expect(
      describeEvent({
        type: 'question_status_changed',
        data: { activity: 'emoji_challenge', index: 0, status: 'open' },
      }),
    ).toBe('Question 1: Answer now!');
  });

  it('says who answered what, whether it was right, and how it got there', () => {
    expect(
      describeEvent({
        type: 'answer_accepted',
        data: {
          teamNo: 3,
          activity: 'emoji_challenge',
          index: 0,
          option: 'B',
          correct: true,
          source: 'scanner',
        },
      }),
    ).toBe('Question 1: team 3 answered B (correct, scanned)');
    expect(
      describeEvent({
        type: 'answer_accepted',
        data: {
          teamNo: 7,
          activity: 'boss_battle',
          index: 4,
          option: 'D',
          correct: false,
          source: 'teacher',
          afterReopen: true,
        },
      }),
    ).toBe('Question 5: team 7 answered D (wrong, entered by the teacher)');
  });

  it('says when an answer was taken back', () => {
    expect(
      describeEvent({
        type: 'answer_reopened',
        data: { teamNo: 3, activity: 'emoji_challenge', index: 1, option: 'C', correct: false },
      }),
    ).toBe('Question 2: team 3 may answer again (answer C removed)');
  });

  it('describes renames and paired devices', () => {
    expect(
      describeEvent({ type: 'team_renamed', data: { teamNo: 3, from: 'Dancer', to: 'Stars' } }),
    ).toContain('Stars');
    expect(describeEvent({ type: 'device_paired', data: { role: 'display' } })).toMatch(
      /main screen/i,
    );
  });

  it('survives loose or missing data instead of throwing', () => {
    expect(() => describeEvent({ type: 'phase_changed', data: {} })).not.toThrow();
    expect(() =>
      describeEvent({ type: 'question_status_changed', data: { index: 'x' } }),
    ).not.toThrow();
    expect(() => describeEvent({ type: 'device_paired', data: { role: null } })).not.toThrow();
    expect(() => describeEvent({ type: 'answer_accepted', data: {} })).not.toThrow();
    expect(() =>
      describeEvent({ type: 'answer_accepted', data: { teamNo: 'x', option: 7, source: null } }),
    ).not.toThrow();
    expect(() => describeEvent({ type: 'answer_reopened', data: { index: null } })).not.toThrow();
  });

  it('names an unknown event type instead of hiding it', () => {
    expect(describeEvent({ type: 'something_new', data: {} })).toContain('something_new');
  });
});
