import { describe, expect, it } from 'vitest';
import { hasAnswer, tileStatus, type TileStatus } from './tile-status';
import type { Submission } from './use-answer-submission';

const NOTHING = { submission: undefined, answered: false, reopened: false } as const;

describe('tileStatus', () => {
  it('has nothing to say before anything happened', () => {
    expect(tileStatus(NOTHING)).toEqual({ kind: 'none' });
  });

  it.each<[Submission, TileStatus]>([
    [{ status: 'sending', option: 'B' }, { kind: 'sending' }],
    [
      { status: 'sent', option: 'B' },
      { kind: 'sent', letter: 'B' },
    ],
    [
      { status: 'already', option: 'C', recorded: 'A' },
      { kind: 'already', letter: 'A' },
    ],
    [
      { status: 'already', option: 'C', recorded: null },
      { kind: 'already', letter: null },
    ],
    [
      { status: 'refused', option: 'D', code: 'QUESTION_NOT_OPEN', message: 'x' },
      { kind: 'refused' },
    ],
    [{ status: 'failed', option: 'D' }, { kind: 'failed' }],
  ])('reports what this phone sent: %j', (submission, expected) => {
    expect(tileStatus({ ...NOTHING, submission })).toEqual(expected);
  });

  it('shows a tick for a team the server says has answered, even when this phone sent nothing', () => {
    expect(tileStatus({ ...NOTHING, answered: true })).toEqual({ kind: 'answered' });
  });

  it('shows the teacher reopened the team', () => {
    expect(tileStatus({ ...NOTHING, reopened: true })).toEqual({ kind: 'reopened' });
  });

  it('puts a send in flight above everything the server said before it', () => {
    expect(
      tileStatus({
        submission: { status: 'sending', option: 'A' },
        answered: true,
        reopened: true,
      }),
    ).toEqual({ kind: 'sending' });
  });

  it('puts the phone own verdict above the server tick (it names the letter)', () => {
    expect(
      tileStatus({ submission: { status: 'sent', option: 'D' }, answered: true, reopened: false }),
    ).toEqual({ kind: 'sent', letter: 'D' });
  });

  it('shows "answered" rather than "reopened" if the server lists both (the answer wins)', () => {
    expect(tileStatus({ ...NOTHING, answered: true, reopened: true })).toEqual({
      kind: 'answered',
    });
  });
});

describe('hasAnswer', () => {
  it.each<[TileStatus, boolean]>([
    [{ kind: 'sent', letter: 'A' }, true],
    [{ kind: 'already', letter: 'B' }, true],
    [{ kind: 'already', letter: null }, true],
    [{ kind: 'answered' }, true],
    [{ kind: 'sending' }, false],
    [{ kind: 'refused' }, false],
    [{ kind: 'failed' }, false],
    [{ kind: 'reopened' }, false],
    [{ kind: 'none' }, false],
  ])('%j → %s', (status, expected) => {
    expect(hasAnswer(status)).toBe(expected);
  });
});
