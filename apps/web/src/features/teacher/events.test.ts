import { describe, expect, it } from 'vitest';
import { describeEvent } from './events';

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

  it('shows 1-based question numbers and translated statuses', () => {
    expect(
      describeEvent({
        type: 'question_status_changed',
        data: { activity: 'emoji_challenge', index: 0, status: 'open' },
      }),
    ).toBe('Question 1: Answer now!');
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
  });

  it('names an unknown event type instead of hiding it', () => {
    expect(describeEvent({ type: 'something_new', data: {} })).toContain('something_new');
  });
});
