import {
  ACTIVITY_BY_QUESTION_PHASE,
  isQuestionPhase,
  type ActivityId,
  type ApiError,
  type ErrorCode,
  type NextStepKey,
  type Phase,
  type TeacherCommand,
  type TeacherCommandType,
} from '@reindeer/shared';
import type { Actor, AuditEventInput, EngineState, QuestionCursor } from './state';
import { renameTeam } from './team-manager';

/**
 * The game state machine — a pure function, no I/O (docs/STATE_MACHINE.md).
 * `reduce(state, command, ctx)` either returns the next immutable state plus audit events, or an error.
 * A rejected command never changes anything; an accepted command that changes state bumps `version` by exactly 1.
 */

export type QuestionCounts = Readonly<Record<ActivityId, number>>;

export interface MachineContext {
  questionCounts: QuestionCounts;
  now: Date;
  actor: Actor;
}

export type MachineResult =
  { ok: true; state: EngineState; events: AuditEventInput[] } | { ok: false; error: ApiError };

type FlowNode =
  { kind: 'simple'; next: Phase } | { kind: 'questions'; next: Phase } | { kind: 'terminal' };

/** The whole lesson as a data table: lobby → … → finished. */
export const FLOW: Readonly<Record<Phase, FlowNode>> = {
  lobby: { kind: 'simple', next: 'intro' },
  intro: { kind: 'simple', next: 'emoji_intro' },
  emoji_intro: { kind: 'simple', next: 'emoji_question' },
  emoji_question: { kind: 'questions', next: 'emoji_race' },
  emoji_race: { kind: 'simple', next: 'picture_intro' },
  picture_intro: { kind: 'simple', next: 'picture_question' },
  picture_question: { kind: 'questions', next: 'picture_race' },
  picture_race: { kind: 'simple', next: 'boss_intro' },
  boss_intro: { kind: 'simple', next: 'boss_question' },
  boss_question: { kind: 'questions', next: 'boss_result' },
  boss_result: { kind: 'simple', next: 'ending' },
  ending: { kind: 'simple', next: 'podium' },
  podium: { kind: 'simple', next: 'finished' },
  finished: { kind: 'terminal' },
};

const reject = (code: ErrorCode, message: string): MachineResult => ({
  ok: false,
  error: { code, message },
});

function touch(state: EngineState, ctx: MachineContext, patch: Partial<EngineState>): EngineState {
  return {
    ...state,
    ...patch,
    version: state.version + 1,
    updatedAt: ctx.now.toISOString(),
  };
}

function enterPhase(
  state: EngineState,
  phase: Phase,
  ctx: MachineContext,
): { state: EngineState; events: AuditEventInput[] } {
  const events: AuditEventInput[] = [
    { type: 'phase_changed', data: { from: state.phase, to: phase } },
  ];
  const at = ctx.now.toISOString();
  const patch: Partial<EngineState> = { phase, question: null };

  if (isQuestionPhase(phase)) {
    const activity = ACTIVITY_BY_QUESTION_PHASE[phase];
    patch.question = {
      activity,
      index: 0,
      total: ctx.questionCounts[activity],
      status: 'presenting',
    };
  }
  if (state.phase === 'lobby') {
    patch.startedAt = at;
    events.push({ type: 'game_started', data: {} });
  }
  if (phase === 'finished') {
    patch.status = 'finished';
    patch.paused = false;
    patch.finishedAt = at;
    events.push({ type: 'session_finished', data: {} });
  }
  return { state: touch(state, ctx, patch), events };
}

const NEXT_QUESTION_STATUS = {
  presenting: 'open',
  open: 'closed',
  closed: 'revealed',
} as const;

function advance(state: EngineState, ctx: MachineContext): MachineResult {
  const node = FLOW[state.phase];
  if (node.kind === 'terminal') return reject('SESSION_CLOSED', 'The game has finished');

  if (node.kind === 'questions') {
    const cursor = state.question;
    if (!cursor) return reject('INVALID_TRANSITION', 'Question cursor is missing'); // invariant violation

    if (cursor.status !== 'revealed') {
      const next: QuestionCursor = { ...cursor, status: NEXT_QUESTION_STATUS[cursor.status] };
      return {
        ok: true,
        state: touch(state, ctx, { question: next }),
        events: [
          {
            type: 'question_status_changed',
            data: { activity: next.activity, index: next.index, status: next.status },
          },
        ],
      };
    }
    if (cursor.index + 1 < cursor.total) {
      const next: QuestionCursor = { ...cursor, index: cursor.index + 1, status: 'presenting' };
      return {
        ok: true,
        state: touch(state, ctx, { question: next }),
        events: [
          {
            type: 'question_status_changed',
            data: { activity: next.activity, index: next.index, status: next.status },
          },
        ],
      };
    }
  }

  const entered = enterPhase(state, node.next, ctx);
  return { ok: true, ...entered };
}

export function reduce(
  state: EngineState,
  command: TeacherCommand,
  ctx: MachineContext,
): MachineResult {
  if (state.status !== 'active') return reject('SESSION_CLOSED', 'This session has ended');

  if (command.expectedVersion !== undefined && command.expectedVersion !== state.version) {
    return reject(
      'STALE_STATE',
      `The game moved on (expected version ${command.expectedVersion}, now ${state.version})`,
    );
  }

  switch (command.type) {
    case 'advance':
      if (state.paused) return reject('GAME_PAUSED', 'The game is paused — resume first');
      return advance(state, ctx);

    case 'pause':
      if (state.phase === 'lobby')
        return reject('INVALID_TRANSITION', 'The game has not started yet');
      if (state.paused) return reject('INVALID_TRANSITION', 'The game is already paused');
      return {
        ok: true,
        state: touch(state, ctx, { paused: true }),
        events: [{ type: 'paused', data: { phase: state.phase } }],
      };

    case 'resume':
      if (!state.paused) return reject('INVALID_TRANSITION', 'The game is not paused');
      return {
        ok: true,
        state: touch(state, ctx, { paused: false }),
        events: [{ type: 'resumed', data: { phase: state.phase } }],
      };

    case 'rename_team': {
      const previous = state.teams.find((t) => t.id === command.teamId);
      if (!previous) return reject('NOT_FOUND', 'Unknown team');
      if (previous.name === command.name) return { ok: true, state, events: [] }; // no-op: no version bump
      const teams = renameTeam(state.teams, command.teamId, command.name);
      if (!teams) return reject('NOT_FOUND', 'Unknown team');
      return {
        ok: true,
        state: touch(state, ctx, { teams }),
        events: [
          {
            type: 'team_renamed',
            data: { teamNo: previous.teamNo, from: previous.name, to: command.name },
          },
        ],
      };
    }

    case 'end_session':
      return {
        ok: true,
        state: touch(state, ctx, {
          status: 'aborted',
          paused: false,
          finishedAt: ctx.now.toISOString(),
        }),
        events: [{ type: 'session_aborted', data: { phase: state.phase } }],
      };
  }
}

/** Commands the server would accept right now — shipped in the TeacherView so the UI never guesses. */
export function allowedCommands(state: EngineState): TeacherCommandType[] {
  if (state.status !== 'active') return [];
  if (state.paused) return ['resume', 'rename_team', 'end_session'];
  const commands: TeacherCommandType[] = ['advance'];
  if (state.phase !== 'lobby') commands.push('pause');
  commands.push('rename_team', 'end_session');
  return commands;
}

/** What the next `advance` will do (the web app maps the key to a localised label). */
export function nextStep(state: EngineState): NextStepKey | null {
  if (state.status !== 'active') return null;
  switch (state.phase) {
    case 'lobby':
      return 'start_game';
    case 'intro':
    case 'emoji_race':
    case 'picture_race':
    case 'boss_result':
      return 'continue';
    case 'emoji_intro':
    case 'picture_intro':
    case 'boss_intro':
      return 'begin_questions';
    case 'emoji_question':
    case 'picture_question':
    case 'boss_question': {
      const q = state.question;
      if (!q) return null;
      switch (q.status) {
        case 'presenting':
          return 'open_question';
        case 'open':
          return 'close_question';
        case 'closed':
          return 'reveal_answer';
        case 'revealed':
          if (q.index + 1 < q.total) return 'next_question';
          return state.phase === 'boss_question' ? 'show_results' : 'show_race';
      }
      return null;
    }
    case 'ending':
      return 'show_results';
    case 'podium':
      return 'finish_game';
    case 'finished':
      return null;
  }
}
