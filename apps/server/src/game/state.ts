import {
  BOSS_MAX_HP,
  DEFAULT_GAME_ID,
  type ActivityId,
  type AnswerSource,
  type GameId,
  type OptionKey,
  type Phase,
  type QuestionStatus,
  type ScanMeta,
  type SessionStatus,
} from '@reindeer/shared';
import type { ActorRole, EventData } from '../db/repositories/types';

/** Authoritative in-memory state of one live session. Immutable: the machine returns new objects. */

export interface TeamState {
  id: string;
  teamNo: number;
  name: string;
  color: string;
  emoji: string;
  cardCode: string;
  score: number;
  correctCount: number;
}

export interface QuestionCursor {
  activity: ActivityId;
  /** 0-based. */
  index: number;
  total: number;
  status: QuestionStatus;
}

export interface BossState {
  hp: number;
  maxHp: number;
}

/**
 * One team's answer to one question. Only ACTIVE answers live here: a reopened (voided) answer is removed from the
 * state and survives only in the database (`answers.voided_at`) and the audit log.
 *
 * Everything the game derives from answers — team scores, correct counts, boss HP, what the display may show — is
 * computed from this list (`score-manager.ts`), never kept as a second, drifting counter.
 */
export interface AnswerState {
  id: string;
  teamId: string;
  activity: ActivityId;
  /** 0-based, like `QuestionCursor.index`. */
  index: number;
  option: OptionKey;
  /** Judged by the server against its own key at the moment the answer was accepted. */
  isCorrect: boolean;
  points: number;
  /** Damage this answer deals to the shared boss (only correct `boss_battle` answers deal any). */
  bossDamage: number;
  source: AnswerSource;
  submittedAt: string;
  /** What the phone's reader knew (scanner answers only). */
  meta: ScanMeta | null;
}

export interface EngineState {
  sessionId: string;
  teacherId: string;
  title: string;
  /** Which game the session plays (docs/GDD.md, docs/GDD_NEW_YEAR.md); fixed when the session is created. */
  game: GameId;
  contentVersion: string;
  /** Increases by exactly 1 for every accepted command that changes state. */
  version: number;
  status: SessionStatus;
  phase: Phase;
  paused: boolean;
  question: QuestionCursor | null;
  boss: BossState;
  teams: TeamState[];
  /** Active answers of the whole session, oldest first (at most 32 questions × 10 teams). */
  answers: AnswerState[];
  /**
   * Teams whose answer to the CURRENT question the teacher reopened: each may submit once more, even after the
   * question closed. Cleared whenever the question changes.
   */
  reopened: string[];
  /**
   * How many times the teacher replayed the opening or ending film. Shipped in the flow view so the projector starts the
   * film over; deliberately not persisted (a restarted server begins again at 0, and the film simply plays once more).
   */
  storyReplays: number;
  deviceEpoch: number;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface NewSessionInput {
  sessionId: string;
  teacherId: string;
  title: string;
  /** Game 1 (`christmas`) when not given. */
  game?: GameId;
  contentVersion: string;
  teams: TeamState[];
  now: Date;
}

/** What a freshly created session looks like: in the lobby, version 0, full boss HP, all scores at 0. */
export function createInitialState(input: NewSessionInput): EngineState {
  const at = input.now.toISOString();
  return {
    sessionId: input.sessionId,
    teacherId: input.teacherId,
    title: input.title,
    game: input.game ?? DEFAULT_GAME_ID,
    contentVersion: input.contentVersion,
    version: 0,
    status: 'active',
    phase: 'lobby',
    paused: false,
    question: null,
    boss: { hp: BOSS_MAX_HP, maxHp: BOSS_MAX_HP },
    teams: input.teams,
    answers: [],
    reopened: [],
    storyReplays: 0,
    deviceEpoch: 0,
    createdAt: at,
    updatedAt: at,
    startedAt: null,
    finishedAt: null,
  };
}

/** Who caused a state change (recorded in the audit log). */
export interface Actor {
  role: ActorRole;
  id: string | null;
}

export const SYSTEM_ACTOR: Actor = { role: 'system', id: null };

/** What the machine reports; the engine adds actor, version and timestamp. */
export interface AuditEventInput {
  type: string;
  data: EventData;
}
