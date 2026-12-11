import { describe, expect, it } from 'vitest';
import { describeSubmission } from './submission-text';
import type { Submission } from './use-answer-submission';

const TEAM = { teamNo: 7, name: 'Cupid' };

describe('describeSubmission', () => {
  it('says nothing while a send is on its way', () => {
    expect(describeSubmission(TEAM, { status: 'sending', option: 'C' })).toBeNull();
  });

  it('names the team and the letter that was recorded', () => {
    expect(describeSubmission(TEAM, { status: 'sent', option: 'C' })).toBe(
      'Team 7 Cupid: answer C sent.',
    );
  });

  it('says which letter the server already holds, and that the first answer counts', () => {
    expect(describeSubmission(TEAM, { status: 'already', option: 'D', recorded: 'A' })).toBe(
      'Team 7 Cupid has already answered (A). The first answer counts.',
    );
  });

  it('still says a team answered when the server did not tell which letter', () => {
    expect(describeSubmission(TEAM, { status: 'already', option: 'D', recorded: null })).toBe(
      'Team 7 Cupid has already answered. The first answer counts.',
    );
  });

  it('gives the reason in words when the server refused', () => {
    const refused: Submission = {
      status: 'refused',
      option: 'B',
      code: 'QUESTION_NOT_OPEN',
      message: 'Answers are not open',
    };
    expect(describeSubmission(TEAM, refused)).toBe(
      'Team 7 Cupid: Answers are not open for this question.',
    );
  });

  it('says the answer was not sent, and what to do, when the send was lost', () => {
    expect(describeSubmission(TEAM, { status: 'failed', option: 'B' })).toBe(
      'Team 7 Cupid: the answer was not sent. Tap the team to send it again.',
    );
  });
});
