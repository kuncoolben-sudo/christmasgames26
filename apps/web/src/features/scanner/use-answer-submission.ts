import { useCallback, useEffect, useRef, useState } from 'react';
import {
  encodeCardPayload,
  type OptionKey,
  type ScanMeta,
  type ScanSubmitRequest,
  type ScannerView,
} from '@reindeer/shared';
import type { SubmitAnswerResult } from '../../lib/realtime';

/**
 * Phase 3: sends the letter a team's card shows to the game server (`scan:submit`) and keeps what the phone knows
 * about each team's answer on this question.
 *
 * The phone never decides anything: it reads a letter and reports it. The server decides whether it counts (the
 * question must be open, the team must not have answered yet), judges it against its own key and scores it. This hook
 * only avoids pointless messages and shows the verdict.
 *
 * Rules, in one place:
 *  - A card that BECOMES steady while answers are open (or the team was reopened) is sent by itself. A card that was
 *    already held still when the question opened is not — its letter may be left over from the last question. The
 *    teacher taps its tile to send it.
 *  - Nothing is sent twice for a team: while a send is in flight, or after the server accepted it or said "already
 *    answered", automatic sending stops. After a refusal or a lost connection the next steady reading tries again.
 *  - The first answer counts. A card turned to another letter afterwards is answered with "already answered (B)".
 *  - Everything is forgotten when the question changes, and a late reply that belongs to an earlier question is
 *    dropped.
 *  - A reopen takes back what this phone showed for the team (its old answer no longer exists on the server). The
 *    server announces its new state before it answers the send, so the verdict for the new answer never meets a view
 *    that still lists the team as reopened.
 */

export type SubmitAnswer = (request: ScanSubmitRequest) => Promise<SubmitAnswerResult>;

/** A card that is holding still on a letter. */
export interface ShownAnswer {
  cardCode: string;
  teamNo: number;
  option: OptionKey;
}

/** What happened to the answer a card showed, from the phone's point of view. */
export type Submission =
  | { status: 'sending'; option: OptionKey }
  | { status: 'sent'; option: OptionKey }
  | { status: 'already'; option: OptionKey; recorded: OptionKey | null }
  | { status: 'refused'; option: OptionKey; code: string; message: string }
  | { status: 'failed'; option: OptionKey };

/** The part of the scanner view the answer flow needs. */
export type AnswerView = Pick<
  ScannerView,
  'flow' | 'teams' | 'acceptingAnswers' | 'answeredTeamIds' | 'reopenedTeamIds'
>;

export interface AnswerSubmission {
  /** By team number. Only teams with something to show are in it. */
  submissions: ReadonlyMap<number, Submission>;
  /** The most recent change, for the "what just happened" line. */
  latest: { teamNo: number; submission: Submission } | null;
  /** A card has just become steady on a letter: sends it when that is allowed. */
  onSteady(card: ShownAnswer, meta?: ScanMeta): void;
  /** Sends what a card shows now (a tap on its tile), whatever the phone believes about the state of the game. */
  send(card: ShownAnswer, meta?: ScanMeta): void;
}

const EMPTY: ReadonlyMap<number, Submission> = new Map();

/** Identifies the question on screen: everything the phone remembers belongs to one of these. */
export function questionKey(flow: AnswerView['flow']): string {
  return flow.question ? `${flow.question.activity}:${flow.question.index}` : flow.phase;
}

/** May the server take an answer from this team right now, as far as the phone can tell? */
export function mayAnswer(view: AnswerView, teamNo: number): boolean {
  const team = view.teams.find((t) => t.teamNo === teamNo);
  if (!team || view.flow.paused) return false;
  if (view.answeredTeamIds.includes(team.id)) return false;
  return view.acceptingAnswers || view.reopenedTeamIds.includes(team.id);
}

/** A reopened team's earlier answer no longer exists, so what the phone remembers about it must not show. */
function stillTrue(view: AnswerView | null, teamNo: number, submission: Submission): boolean {
  if (submission.status !== 'sent' && submission.status !== 'already') return true;
  const team = view?.teams.find((t) => t.teamNo === teamNo);
  return !(team && view?.reopenedTeamIds.includes(team.id));
}

export function toSubmission(option: OptionKey, result: SubmitAnswerResult): Submission {
  if (result.ok) return { status: 'sent', option: result.option };
  const { code, message } = result.error;
  if (code === 'DUPLICATE_ANSWER') {
    return { status: 'already', option, recorded: result.recordedOption ?? null };
  }
  if (code === 'OFFLINE' || code === 'TIMEOUT' || code === 'BAD_RESPONSE') {
    return { status: 'failed', option };
  }
  return { status: 'refused', option, code, message };
}

interface Store {
  key: string;
  map: ReadonlyMap<number, Submission>;
  latest: AnswerSubmission['latest'];
}

export function useAnswerSubmission(
  submit: SubmitAnswer | undefined,
  view: AnswerView | null,
): AnswerSubmission {
  const key = view ? questionKey(view.flow) : '';
  const [store, setStore] = useState<Store>({ key, map: EMPTY, latest: null });
  // What was decided so far, readable at once (state only updates on the next render): two events in the same
  // instant must not send twice.
  const mirror = useRef<Store>(store);
  const props = useRef({ submit, view, key });
  useEffect(() => {
    props.current = { submit, view, key };
  });

  const write = useCallback((teamNo: number, submission: Submission, forKey: string) => {
    const base = mirror.current.key === forKey ? mirror.current.map : EMPTY;
    const next: Store = {
      key: forKey,
      map: new Map(base).set(teamNo, submission),
      latest: { teamNo, submission },
    };
    mirror.current = next;
    setStore(next);
  }, []);

  const send = useCallback(
    (card: ShownAnswer, meta?: ScanMeta) => {
      const { submit: transmit, key: forKey } = props.current;
      if (!transmit) return;
      const known = mirror.current.key === forKey ? mirror.current.map.get(card.teamNo) : undefined;
      if (known?.status === 'sending') return;
      write(card.teamNo, { status: 'sending', option: card.option }, forKey);
      void transmit({
        payload: encodeCardPayload(card.cardCode),
        option: card.option,
        ...(meta ? { meta } : {}),
      }).then((result) => {
        // The question moved on while the answer was on its way: the reply is about something that is over.
        if (props.current.key !== forKey) return;
        write(card.teamNo, toSubmission(card.option, result), forKey);
      });
    },
    [write],
  );

  const onSteady = useCallback(
    (card: ShownAnswer, meta?: ScanMeta) => {
      const { submit: transmit, view: current, key: forKey } = props.current;
      if (!transmit || !current || !mayAnswer(current, card.teamNo)) return;
      const known = mirror.current.key === forKey ? mirror.current.map.get(card.teamNo) : undefined;
      if (
        known &&
        stillTrue(current, card.teamNo, known) &&
        (known.status === 'sending' || known.status === 'sent' || known.status === 'already')
      ) {
        return;
      }
      send(card, meta);
    },
    [send],
  );

  // Derived while rendering: a different question means an empty slate, a reopen takes back what was sent.
  const sameQuestion = store.key === key;
  const visible = new Map<number, Submission>();
  for (const [teamNo, submission] of sameQuestion ? store.map : EMPTY) {
    if (stillTrue(view, teamNo, submission)) visible.set(teamNo, submission);
  }
  return {
    submissions: visible.size === 0 ? EMPTY : visible,
    latest: sameQuestion ? store.latest : null,
    onSteady,
    send,
  };
}
