import type { ApiError, ErrorCode } from '@reindeer/shared';
import type { ActivityId, OptionKey } from '@reindeer/shared';
import type { Actor, AnswerState, AuditEventInput, EngineState } from './state';

/**
 * The vocabulary every transition of the state machine shares: what a transition needs to know, what it returns,
 * and the two helpers that build a result. Kept apart from `machine.ts` so the answer rules (`answer-manager.ts`)
 * can return the same results without importing the machine back.
 */

export type QuestionCounts = Readonly<Record<ActivityId, number>>;

export interface MachineContext {
  questionCounts: QuestionCounts;
  now: Date;
  actor: Actor;
  /** The server's own answer key: is `option` the right answer to question `index` of `activity`? */
  isCorrect: (activity: ActivityId, index: number, option: OptionKey) => boolean;
  /** Mints the id of a new answer (injected so tests are deterministic). */
  newId: () => string;
}

/**
 * What an accepted command did to the answers, in the order it happened. The engine turns these into database
 * writes (`answers` rows) in the same transaction as the new snapshot.
 */
export type AnswerChange =
  { kind: 'insert'; answer: AnswerState } | { kind: 'void'; answer: AnswerState; reason: string };

export type MachineResult =
  | {
      ok: true;
      state: EngineState;
      events: AuditEventInput[];
      /** Absent when the command did not touch any answer. */
      answerChanges?: AnswerChange[];
    }
  | { ok: false; error: ApiError };

export const reject = (code: ErrorCode, message: string): MachineResult => ({
  ok: false,
  error: { code, message },
});

/** The next state: patched, one version later, stamped with the time of the change. */
export function touch(
  state: EngineState,
  ctx: Pick<MachineContext, 'now'>,
  patch: Partial<EngineState>,
): EngineState {
  return {
    ...state,
    ...patch,
    version: state.version + 1,
    updatedAt: ctx.now.toISOString(),
  };
}
