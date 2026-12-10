import {
  BOSS_MAX_HP,
  type ActivityId,
  type Phase,
  type QuestionStatus,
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

export interface EngineState {
  sessionId: string;
  teacherId: string;
  title: string;
  contentVersion: string;
  /** Increases by exactly 1 for every accepted command that changes state. */
  version: number;
  status: SessionStatus;
  phase: Phase;
  paused: boolean;
  question: QuestionCursor | null;
  boss: BossState;
  teams: TeamState[];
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
    contentVersion: input.contentVersion,
    version: 0,
    status: 'active',
    phase: 'lobby',
    paused: false,
    question: null,
    boss: { hp: BOSS_MAX_HP, maxHp: BOSS_MAX_HP },
    teams: input.teams,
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
