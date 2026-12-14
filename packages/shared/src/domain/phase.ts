import type { ActivityId } from '../constants';

/** Position in the lesson flow. See docs/STATE_MACHINE.md. */
export const PHASES = [
  'lobby',
  'intro',
  'emoji_intro',
  'emoji_question',
  'emoji_race',
  'picture_intro',
  'picture_question',
  'picture_race',
  'boss_intro',
  'boss_question',
  'boss_result',
  'ending',
  'podium',
  'finished',
] as const;
export type Phase = (typeof PHASES)[number];

export const QUESTION_PHASES = ['emoji_question', 'picture_question', 'boss_question'] as const;
export type QuestionPhase = (typeof QUESTION_PHASES)[number];

export const ACTIVITY_BY_QUESTION_PHASE = {
  emoji_question: 'emoji_challenge',
  picture_question: 'picture_quiz',
  boss_question: 'boss_battle',
} as const satisfies Record<QuestionPhase, ActivityId>;

export function isQuestionPhase(phase: Phase): phase is QuestionPhase {
  return (QUESTION_PHASES as readonly string[]).includes(phase);
}

/** Lifecycle of one question inside a `*_question` phase. */
export const QUESTION_STATUSES = ['presenting', 'open', 'closed', 'revealed'] as const;
export type QuestionStatus = (typeof QUESTION_STATUSES)[number];

/** Lifecycle of the whole session. */
export const SESSION_STATUSES = ['active', 'finished', 'aborted'] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

/** Which teacher command types exist. */
export const TEACHER_COMMAND_TYPES = [
  'advance',
  'pause',
  'resume',
  'rename_team',
  'reopen_answer',
  'manual_answer',
  'replay_story',
  'end_session',
] as const;
export type TeacherCommandType = (typeof TEACHER_COMMAND_TYPES)[number];

/**
 * The teacher commands the paired scanner phone may also send (`scan:command`): the next step and the end of the game,
 * so the teacher can run a lesson from the phone in their hand. Every other command stays on the dashboard.
 */
export const SCANNER_COMMAND_TYPES = ['advance', 'end_session'] as const;
export type ScannerCommandType = (typeof SCANNER_COMMAND_TYPES)[number];

/**
 * What the next `advance` will do. The server chooses the key, the web app chooses the (localised) label.
 */
export const NEXT_STEP_KEYS = [
  'start_game',
  'continue',
  'begin_questions',
  'open_question',
  'close_question',
  'reveal_answer',
  'next_question',
  'show_race',
  'show_results',
  'finish_game',
] as const;
export type NextStepKey = (typeof NEXT_STEP_KEYS)[number];
