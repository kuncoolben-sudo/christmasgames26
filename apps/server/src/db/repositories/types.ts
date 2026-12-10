import type { ActivityId, OptionKey, Phase, SessionStatus } from '@reindeer/shared';

/**
 * Persistence ports used by the game layer. Two implementations exist:
 * PostgreSQL (`postgres.ts`, production) and in-memory (`memory.ts`, development/tests).
 * The game layer cannot tell them apart.
 */

export interface TeacherRecord {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface NewTeacher {
  username: string;
  displayName: string;
  passwordHash: string;
}

export interface TeacherRepository {
  findByUsername(username: string): Promise<TeacherRecord | null>;
  findById(id: string): Promise<TeacherRecord | null>;
  create(input: NewTeacher): Promise<TeacherRecord>;
  touchLogin(id: string, at: Date): Promise<void>;
  count(): Promise<number>;
}

export interface SessionRecord {
  id: string;
  teacherId: string;
  title: string;
  status: SessionStatus;
  phase: Phase;
  paused: boolean;
  version: number;
  deviceEpoch: number;
  contentVersion: string;
  /** JSON flow snapshot (validated by the game layer on load). */
  engineState: unknown;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface TeamRecord {
  id: string;
  teamNo: number;
  name: string;
  color: string;
  emoji: string;
  cardCode: string;
  score: number;
  correctCount: number;
}

export interface QuestionRecord {
  id: string;
  activity: ActivityId;
  position: number;
  questionKey: string;
  /** Client-visible question content — never contains the answer key. */
  payload: unknown;
  correctOption: OptionKey;
}

export interface StoredSession {
  session: SessionRecord;
  teams: TeamRecord[];
  questions: QuestionRecord[];
}

export type ActorRole = 'teacher' | 'scanner' | 'display' | 'system';
export type EventData = Record<string, string | number | boolean | null>;

export interface AuditEventRecord {
  type: string;
  actorRole: ActorRole;
  actorId: string | null;
  version: number;
  data: EventData;
  at: string;
}

export interface StoredAuditEvent extends AuditEventRecord {
  id: number;
}

export interface SessionSnapshot {
  sessionId: string;
  status: SessionStatus;
  phase: Phase;
  paused: boolean;
  version: number;
  deviceEpoch: number;
  engineState: unknown;
  updatedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  teams: { id: string; name: string; score: number; correctCount: number }[];
}

export interface PersistInput {
  sessionId: string;
  /** Omitted when only audit events changed. */
  snapshot?: SessionSnapshot | undefined;
  events: AuditEventRecord[];
}

export interface SessionRepository {
  /** Atomically inserts the session, its 10 teams and its question snapshot. */
  create(session: StoredSession): Promise<void>;
  load(sessionId: string): Promise<StoredSession | null>;
  listByTeacher(teacherId: string): Promise<SessionRecord[]>;
  /**
   * Writes the snapshot and appends the events in ONE transaction. A snapshot older than what is stored
   * (lower `version`) is skipped and reported as `stale`; events are appended regardless.
   */
  persist(input: PersistInput): Promise<'written' | 'stale'>;
  recentEvents(sessionId: string, limit: number): Promise<StoredAuditEvent[]>;
}

export interface Store {
  kind: 'postgres' | 'memory';
  teachers: TeacherRepository;
  sessions: SessionRepository;
  /** Throws when the backing store is unreachable. */
  ping(): Promise<void>;
  close(): Promise<void>;
}
