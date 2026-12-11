import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { encodeCardPayload, type ScanSubmitRequest } from '@reindeer/shared';
import type { SubmitAnswerResult } from '../../lib/realtime';
import { flow, questionFlow, scannerView } from '../../../test/fixtures';
import {
  mayAnswer,
  questionKey,
  toSubmission,
  useAnswerSubmission,
  type AnswerView,
  type ShownAnswer,
  type SubmitAnswer,
} from './use-answer-submission';

const TEAM = { teamNo: 3, name: 'Dancer', emoji: '🔔', color: '#fcbf49' };
const ok = (option: 'A' | 'B' | 'C' | 'D' = 'B'): SubmitAnswerResult => ({
  ok: true,
  team: TEAM,
  option,
});
const refusal = (
  code: 'DUPLICATE_ANSWER' | 'QUESTION_NOT_OPEN' | 'GAME_PAUSED' | 'OFFLINE' | 'TIMEOUT',
  extra: { recordedOption?: 'A' | 'B' | 'C' | 'D' } = {},
): SubmitAnswerResult => ({
  ok: false,
  error: { code, message: `server says ${code}` },
  team: TEAM,
  ...extra,
});

const open = (patch: Partial<AnswerView> = {}): AnswerView =>
  scannerView({ flow: questionFlow('open'), acceptingAnswers: true, ...patch });
const card = (teamNo = 3, option: ShownAnswer['option'] = 'B'): ShownAnswer => ({
  cardCode: `T${String(teamNo).padStart(2, '0')}`,
  teamNo,
  option,
});

/** A send function whose replies the test controls. */
function controlled() {
  const calls: ScanSubmitRequest[] = [];
  const resolvers: Array<(result: SubmitAnswerResult) => void> = [];
  const submit: SubmitAnswer = (request) => {
    calls.push(request);
    return new Promise((resolve) => resolvers.push(resolve));
  };
  return {
    submit,
    calls,
    reply: (index: number, result: SubmitAnswerResult) => resolvers[index]!(result),
  };
}

function setup(initial: AnswerView | null, submit: SubmitAnswer | undefined) {
  return renderHook(
    ({ view, send }: { view: AnswerView | null; send: SubmitAnswer | undefined }) =>
      useAnswerSubmission(send, view),
    { initialProps: { view: initial, send: submit } },
  );
}

describe('mayAnswer', () => {
  it('is true while answers are open, for a team that has not answered', () => {
    expect(mayAnswer(open(), 3)).toBe(true);
  });

  it('is false when answers are closed, the game is paused, the team has answered or is unknown', () => {
    expect(mayAnswer(open({ acceptingAnswers: false }), 3)).toBe(false);
    expect(mayAnswer(open({ flow: questionFlow('open', { paused: true }) }), 3)).toBe(false);
    expect(mayAnswer(open({ answeredTeamIds: ['team-3'] }), 3)).toBe(false);
    expect(mayAnswer(open(), 11)).toBe(false);
  });

  it('is true for a reopened team even though answers are closed — but not while paused', () => {
    const closed = { acceptingAnswers: false, reopenedTeamIds: ['team-3'] };
    expect(mayAnswer(open(closed), 3)).toBe(true);
    expect(mayAnswer(open({ ...closed, flow: questionFlow('closed', { paused: true }) }), 3)).toBe(
      false,
    );
  });
});

describe('questionKey', () => {
  it('names the question on screen, or the phase when there is none', () => {
    expect(questionKey(questionFlow('open'))).toBe('emoji_challenge:0');
    expect(questionKey(flow({ phase: 'intro' }))).toBe('intro');
  });
});

describe('toSubmission', () => {
  it('turns the server verdict into what the phone shows', () => {
    expect(toSubmission('B', ok('B'))).toEqual({ status: 'sent', option: 'B' });
    expect(toSubmission('C', refusal('DUPLICATE_ANSWER', { recordedOption: 'A' }))).toEqual({
      status: 'already',
      option: 'C',
      recorded: 'A',
    });
    expect(toSubmission('C', refusal('DUPLICATE_ANSWER'))).toMatchObject({ recorded: null });
    expect(toSubmission('B', refusal('QUESTION_NOT_OPEN'))).toMatchObject({
      status: 'refused',
      code: 'QUESTION_NOT_OPEN',
    });
    expect(toSubmission('B', refusal('GAME_PAUSED'))).toMatchObject({ status: 'refused' });
  });

  it('treats a lost connection or a timeout as "not sent" so it can be tried again', () => {
    expect(toSubmission('B', refusal('OFFLINE'))).toEqual({ status: 'failed', option: 'B' });
    expect(toSubmission('B', refusal('TIMEOUT'))).toEqual({ status: 'failed', option: 'B' });
  });
});

describe('useAnswerSubmission', () => {
  it('sends a card that becomes steady while answers are open, and shows the verdict', async () => {
    const link = controlled();
    const { result } = setup(open(), link.submit);

    act(() => result.current.onSteady(card(3, 'B'), { capturedAt: 1_000, angleDeg: 91.5 }));
    expect(link.calls).toEqual([
      {
        payload: encodeCardPayload('T03'),
        option: 'B',
        meta: { capturedAt: 1_000, angleDeg: 91.5 },
      },
    ]);
    expect(result.current.submissions.get(3)).toEqual({ status: 'sending', option: 'B' });

    await act(async () => link.reply(0, ok('B')));
    expect(result.current.submissions.get(3)).toEqual({ status: 'sent', option: 'B' });
    expect(result.current.latest).toEqual({
      teamNo: 3,
      submission: { status: 'sent', option: 'B' },
    });
  });

  it('sends nothing without a send function (the Scanner Lab) or before the first view', () => {
    const link = controlled();
    const lab = setup(open(), undefined);
    act(() => lab.result.current.onSteady(card()));
    act(() => lab.result.current.send(card()));
    expect(lab.result.current.submissions.size).toBe(0);

    const early = setup(null, link.submit);
    act(() => early.result.current.onSteady(card()));
    expect(link.calls).toEqual([]);
  });

  it.each([
    ['answers are closed', open({ acceptingAnswers: false })],
    ['the game is paused', open({ flow: questionFlow('open', { paused: true }) })],
    ['the team has already answered', open({ answeredTeamIds: ['team-3'] })],
  ])('does not send by itself when %s', (_name, view) => {
    const link = controlled();
    const { result } = setup(view, link.submit);
    act(() => result.current.onSteady(card()));
    expect(link.calls).toEqual([]);
    expect(result.current.submissions.size).toBe(0);
  });

  it('sends by itself for a reopened team although answers are closed', async () => {
    const link = controlled();
    const { result, rerender } = setup(
      open({ acceptingAnswers: false, reopenedTeamIds: ['team-3'] }),
      link.submit,
    );
    act(() => result.current.onSteady(card(3, 'C')));
    expect(link.calls).toHaveLength(1);
    await act(async () => link.reply(0, ok('C')));
    // the server has taken the team off its reopened list and ticked it
    rerender({
      view: open({ acceptingAnswers: false, answeredTeamIds: ['team-3'] }),
      send: link.submit,
    });
    expect(result.current.submissions.get(3)).toMatchObject({ status: 'sent', option: 'C' });
  });

  it('never sends the same team twice while sending, after it was accepted, or after "already answered"', async () => {
    const link = controlled();
    const { result } = setup(open(), link.submit);

    act(() => {
      result.current.onSteady(card(3, 'B'));
      result.current.onSteady(card(3, 'B')); // two events in the same instant
    });
    expect(link.calls).toHaveLength(1);

    await act(async () => link.reply(0, ok('B')));
    act(() => result.current.onSteady(card(3, 'C'))); // turned to another letter afterwards
    expect(link.calls).toHaveLength(1);

    // another team is independent, and "already answered" is final too
    act(() => result.current.onSteady(card(5, 'A')));
    expect(link.calls).toHaveLength(2);
    await act(async () => link.reply(1, refusal('DUPLICATE_ANSWER', { recordedOption: 'D' })));
    expect(result.current.submissions.get(5)).toEqual({
      status: 'already',
      option: 'A',
      recorded: 'D',
    });
    act(() => result.current.onSteady(card(5, 'A')));
    expect(link.calls).toHaveLength(2);
  });

  it('tries again on the next steady reading after a lost connection or a refusal', async () => {
    const link = controlled();
    const { result } = setup(open(), link.submit);

    act(() => result.current.onSteady(card(3, 'B')));
    await act(async () => link.reply(0, refusal('TIMEOUT')));
    expect(result.current.submissions.get(3)).toEqual({ status: 'failed', option: 'B' });

    act(() => result.current.onSteady(card(3, 'B')));
    expect(link.calls).toHaveLength(2);
    await act(async () => link.reply(1, refusal('QUESTION_NOT_OPEN')));
    expect(result.current.submissions.get(3)).toMatchObject({
      status: 'refused',
      code: 'QUESTION_NOT_OPEN',
    });

    act(() => result.current.onSteady(card(3, 'B')));
    expect(link.calls).toHaveLength(3);
    await act(async () => link.reply(2, ok('B')));
    expect(result.current.submissions.get(3)).toEqual({ status: 'sent', option: 'B' });
  });

  it('a tap sends what the card shows even when the phone thinks answers are closed — the server decides', async () => {
    const link = controlled();
    const { result } = setup(open({ acceptingAnswers: false }), link.submit);

    act(() => result.current.send(card(4, 'D')));
    expect(link.calls).toHaveLength(1);
    act(() => result.current.send(card(4, 'D'))); // a second tap while the first is on its way
    expect(link.calls).toHaveLength(1);
    await act(async () => link.reply(0, refusal('QUESTION_NOT_OPEN')));
    expect(result.current.submissions.get(4)).toMatchObject({ status: 'refused' });

    act(() => result.current.send(card(4, 'D'))); // tap again to retry
    expect(link.calls).toHaveLength(2);
  });

  it('forgets everything when the question changes, and drops a reply that arrives late', async () => {
    const link = controlled();
    const { result, rerender } = setup(open(), link.submit);
    act(() => result.current.onSteady(card(3, 'B')));
    await act(async () => link.reply(0, ok('B')));
    act(() => result.current.onSteady(card(6, 'A'))); // still on its way when the question moves on
    expect(result.current.submissions.size).toBe(2);

    const next = scannerView({
      flow: {
        ...questionFlow('open'),
        question: { activity: 'emoji_challenge', index: 1, total: 10, status: 'open' },
      },
      acceptingAnswers: true,
    });
    rerender({ view: next, send: link.submit });
    expect(result.current.submissions.size).toBe(0);
    expect(result.current.latest).toBeNull();

    await act(async () => link.reply(1, ok('A'))); // the late reply about question 1
    expect(result.current.submissions.size).toBe(0);

    // and the new question starts with a clean slate: team 3 may answer again
    act(() => result.current.onSteady(card(3, 'C')));
    expect(link.calls).toHaveLength(3);
  });

  it('takes back what it showed when the teacher reopens the team, so the new letter can be sent', async () => {
    const link = controlled();
    const { result, rerender } = setup(open(), link.submit);
    act(() => result.current.onSteady(card(3, 'A')));
    await act(async () => link.reply(0, ok('A')));
    expect(result.current.submissions.get(3)).toMatchObject({ status: 'sent' });

    rerender({ view: open({ reopenedTeamIds: ['team-3'] }), send: link.submit });
    expect(result.current.submissions.has(3)).toBe(false);

    act(() => result.current.onSteady(card(3, 'B')));
    expect(link.calls).toHaveLength(2);
    await act(async () => link.reply(1, ok('B')));
    // the server has taken the team off its reopened list by now
    rerender({ view: open(), send: link.submit });
    expect(result.current.submissions.get(3)).toEqual({ status: 'sent', option: 'B' });
  });

  it('shows the new answer as sent at once when the game announces its state before it answers (the order the server uses)', async () => {
    const link = controlled();
    const { result, rerender } = setup(open({ reopenedTeamIds: ['team-3'] }), link.submit);
    act(() => result.current.onSteady(card(3, 'B')));
    expect(result.current.submissions.get(3)).toMatchObject({ status: 'sending' });

    // The new state comes first: the team is answered and no longer reopened ...
    rerender({ view: open({ answeredTeamIds: ['team-3'] }), send: link.submit });
    expect(result.current.submissions.get(3)).toMatchObject({ status: 'sending' });
    // ... then the verdict, which must show straight away rather than be taken back as a stale answer.
    await act(async () => link.reply(0, ok('B')));
    expect(result.current.submissions.get(3)).toEqual({ status: 'sent', option: 'B' });
  });

  it('keeps using the newest view for its decisions without being rebuilt', () => {
    const link = controlled();
    const { result, rerender } = setup(open({ acceptingAnswers: false }), link.submit);
    act(() => result.current.onSteady(card(3, 'B')));
    expect(link.calls).toHaveLength(0);

    rerender({ view: open(), send: link.submit });
    act(() => result.current.onSteady(card(3, 'B')));
    expect(link.calls).toHaveLength(1);
  });

  it('works through vi.fn as well (the shape the screen uses)', async () => {
    const submit = vi.fn<SubmitAnswer>(() => Promise.resolve(ok('B')));
    const { result } = setup(open(), submit);
    await act(async () => result.current.onSteady(card(1, 'B')));
    expect(submit).toHaveBeenCalledTimes(1);
    expect(result.current.submissions.get(1)).toEqual({ status: 'sent', option: 'B' });
  });
});
