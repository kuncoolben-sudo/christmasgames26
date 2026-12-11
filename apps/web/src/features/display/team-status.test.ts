import { describe, expect, it } from 'vitest';
import { displayQuestion, revealOf } from '../../../test/fixtures';
import { chipStatus } from './team-status';

describe('chipStatus', () => {
  it('has nothing to say when no question is on the screen', () => {
    expect(chipStatus('team-1', null)).toBeNull();
  });

  it('shows a team that has answered as answered, and the others as nothing', () => {
    const question = displayQuestion({ answeredTeamNos: [2, 5] });
    expect(chipStatus('team-2', question)).toEqual({
      kind: 'answered',
      text: 'Answered',
      icon: 'check',
    });
    expect(chipStatus('team-5', question)?.kind).toBe('answered');
    expect(chipStatus('team-3', question)).toBeNull();
  });

  it('never says right or wrong before the reveal, whatever was answered', () => {
    const question = displayQuestion({ answeredTeamNos: [1, 2, 3] });
    for (const no of [1, 2, 3]) expect(chipStatus(`team-${no}`, question)?.kind).toBe('answered');
  });

  it('gives every team its result at the reveal', () => {
    const question = displayQuestion({
      reveal: revealOf('B', { 1: 'correct', 2: 'wrong' }),
    });
    expect(chipStatus('team-1', question)).toEqual({
      kind: 'correct',
      text: 'Correct +10',
      icon: 'check',
    });
    expect(chipStatus('team-2', question)).toEqual({ kind: 'wrong', text: 'Wrong', icon: 'x' });
    expect(chipStatus('team-3', question)).toEqual({
      kind: 'none',
      text: 'No answer',
      icon: 'minus',
    });
  });

  it('uses the reveal, not the answer ticks, once the question is revealed', () => {
    const question = displayQuestion({
      answeredTeamNos: [1],
      reveal: revealOf('A', { 1: 'wrong' }),
    });
    expect(chipStatus('team-1', question)?.kind).toBe('wrong');
  });

  it('says nothing for a team the reveal does not list', () => {
    expect(chipStatus('team-99', displayQuestion({ reveal: revealOf('A') }))).toBeNull();
  });
});
