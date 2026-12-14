import { randomUUID } from 'node:crypto';
import {
  PersistRefused,
  type AnswerRecord,
  type AnswerWrite,
  type AuditEventRecord,
  type NewTeacher,
  type PersistInput,
  type SessionRecord,
  type SessionRepository,
  type Store,
  type StoredAuditEvent,
  type StoredSession,
  type TeacherRecord,
  type TeacherRepository,
} from './types';
import { systemClock, type Clock } from '../../util/clock';

/**
 * In-memory store for development and tests. NOT durable: production refuses to boot with it unless
 * ALLOW_MEMORY_STORE=true (see config/env.ts). It mirrors the PostgreSQL semantics that matter to the game layer
 * (atomic create, version-guarded snapshot writes, append-only events).
 */

class MemoryTeacherRepository implements TeacherRepository {
  private readonly byId = new Map<string, TeacherRecord>();

  constructor(private readonly clock: Clock) {}

  findByUsername(username: string): Promise<TeacherRecord | null> {
    for (const t of this.byId.values())
      if (t.username === username) return Promise.resolve({ ...t });
    return Promise.resolve(null);
  }

  findById(id: string): Promise<TeacherRecord | null> {
    const t = this.byId.get(id);
    return Promise.resolve(t ? { ...t } : null);
  }

  create(input: NewTeacher): Promise<TeacherRecord> {
    if (!/^[a-z0-9._-]{3,40}$/.test(input.username)) {
      return Promise.reject(new Error('teachers_username_format violated'));
    }
    for (const t of this.byId.values()) {
      if (t.username === input.username) return Promise.reject(new Error('duplicate username'));
    }
    const record: TeacherRecord = {
      id: randomUUID(),
      username: input.username,
      displayName: input.displayName,
      passwordHash: input.passwordHash,
      isActive: true,
      isAdmin: input.isAdmin ?? false,
      createdAt: this.clock.now().toISOString(),
      lastLoginAt: null,
    };
    this.byId.set(record.id, record);
    return Promise.resolve({ ...record });
  }

  touchLogin(id: string, at: Date): Promise<void> {
    const t = this.byId.get(id);
    if (t) t.lastLoginAt = at.toISOString();
    return Promise.resolve();
  }

  count(): Promise<number> {
    return Promise.resolve(this.byId.size);
  }

  list(): Promise<TeacherRecord[]> {
    // Insertion order is creation order.
    return Promise.resolve([...this.byId.values()].map((t) => ({ ...t })));
  }

  setPasswordHash(id: string, passwordHash: string): Promise<boolean> {
    const t = this.byId.get(id);
    if (t) t.passwordHash = passwordHash;
    return Promise.resolve(t !== undefined);
  }

  setActive(id: string, active: boolean): Promise<TeacherRecord | null> {
    const t = this.byId.get(id);
    if (!t) return Promise.resolve(null);
    t.isActive = active;
    return Promise.resolve({ ...t });
  }
}

interface MemoryAnswer {
  record: AnswerRecord;
  voided: { at: string; by: string | null; reason: string } | null;
}

class MemorySessionRepository implements SessionRepository {
  private readonly sessions = new Map<string, StoredSession>();
  private readonly events = new Map<string, StoredAuditEvent[]>();
  /** Every answer ever written (voided ones included, like the table); `load` returns the active ones. */
  private readonly answers = new Map<string, MemoryAnswer[]>();
  private nextEventId = 1;

  create(session: StoredSession): Promise<void> {
    if (session.teams.length !== 10) {
      return Promise.reject(new Error('a game session must have exactly 10 teams'));
    }
    if (this.sessions.has(session.session.id))
      return Promise.reject(new Error('duplicate session id'));
    const rows: MemoryAnswer[] = [];
    try {
      applyAnswerWrites(
        rows,
        session.answers.map((answer) => ({ kind: 'insert' as const, answer })),
        session,
      );
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
    this.sessions.set(session.session.id, structuredClone({ ...session, answers: [] }));
    this.answers.set(session.session.id, rows);
    return Promise.resolve();
  }

  load(sessionId: string): Promise<StoredSession | null> {
    const found = this.sessions.get(sessionId);
    if (!found) return Promise.resolve(null);
    const active = (this.answers.get(sessionId) ?? [])
      .filter((row) => row.voided === null)
      .map((row) => row.record)
      .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt) || a.id.localeCompare(b.id));
    return Promise.resolve(structuredClone({ ...found, answers: active }));
  }

  listByTeacher(teacherId: string): Promise<SessionRecord[]> {
    const rows = [...this.sessions.values()]
      .map((s) => s.session)
      .filter((s) => s.teacherId === teacherId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return Promise.resolve(structuredClone(rows));
  }

  deleteClosed(sessionId: string, teacherId: string): Promise<boolean> {
    const found = this.sessions.get(sessionId)?.session;
    if (!found || found.teacherId !== teacherId || found.status === 'active') {
      return Promise.resolve(false);
    }
    this.sessions.delete(sessionId);
    this.answers.delete(sessionId);
    this.events.delete(sessionId);
    return Promise.resolve(true);
  }

  persist({
    sessionId,
    snapshot,
    events,
    answerWrites,
  }: PersistInput): Promise<'written' | 'stale'> {
    const stored = this.sessions.get(sessionId);
    if (!stored) return Promise.reject(new Error(`unknown session ${sessionId}`));
    // Like a transaction: if an answer write is refused nothing of this batch is applied.
    const rows = structuredClone(this.answers.get(sessionId) ?? []);
    try {
      applyAnswerWrites(rows, answerWrites ?? [], stored);
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
    this.answers.set(sessionId, rows);
    let outcome: 'written' | 'stale' = 'written';
    if (snapshot) {
      if (snapshot.version < stored.session.version) {
        outcome = 'stale';
      } else {
        const s = stored.session;
        s.status = snapshot.status;
        s.phase = snapshot.phase;
        s.paused = snapshot.paused;
        s.version = snapshot.version;
        s.deviceEpoch = snapshot.deviceEpoch;
        s.engineState = structuredClone(snapshot.engineState);
        s.updatedAt = snapshot.updatedAt;
        s.startedAt = snapshot.startedAt;
        s.finishedAt = snapshot.finishedAt;
        for (const t of snapshot.teams) {
          const team = stored.teams.find((x) => x.id === t.id);
          if (team) {
            team.name = t.name;
            team.score = t.score;
            team.correctCount = t.correctCount;
          }
        }
      }
    }
    const log = this.events.get(sessionId) ?? [];
    for (const e of events) log.push({ ...structuredClone(e), id: this.nextEventId++ });
    this.events.set(sessionId, log);
    return Promise.resolve(outcome);
  }

  recentEvents(sessionId: string, limit: number): Promise<StoredAuditEvent[]> {
    const log = this.events.get(sessionId) ?? [];
    return Promise.resolve(structuredClone(log.slice(-limit)));
  }
}

/**
 * The same rules the tables enforce: an answer belongs to a team and a question of ITS session (the foreign keys),
 * there is one ACTIVE answer per team and question (a second is refused), an insert of a known id and a void of an
 * already-voided answer are no-ops (so a retried batch is harmless), and a void of an answer that was never written
 * is an error.
 */
function applyAnswerWrites(
  rows: MemoryAnswer[],
  writes: readonly AnswerWrite[],
  session: Pick<StoredSession, 'teams' | 'questions'>,
): void {
  for (const write of writes) {
    if (write.kind === 'insert') {
      const a = write.answer;
      if (rows.some((row) => row.record.id === a.id)) continue;
      if (!session.teams.some((team) => team.id === a.teamId)) {
        throw new PersistRefused(`answer ${a.id}: team ${a.teamId} is not in this session`);
      }
      if (!session.questions.some((q) => q.activity === a.activity && q.position === a.position)) {
        throw new PersistRefused(
          `answer ${a.id}: no question ${a.activity} #${a.position} in this session`,
        );
      }
      const clash = rows.some(
        (row) =>
          row.voided === null &&
          row.record.teamId === a.teamId &&
          row.record.activity === a.activity &&
          row.record.position === a.position,
      );
      if (clash) {
        throw new PersistRefused('answers_one_active_per_team_question violated');
      }
      rows.push({ record: structuredClone(a), voided: null });
    } else {
      const row = rows.find((candidate) => candidate.record.id === write.answerId);
      if (!row) throw new PersistRefused(`cannot void unknown answer ${write.answerId}`);
      row.voided ??= { at: write.voidedAt, by: write.voidedBy, reason: write.reason };
    }
  }
}

export function createMemoryStore(clock: Clock = systemClock): Store {
  return {
    kind: 'memory',
    teachers: new MemoryTeacherRepository(clock),
    sessions: new MemorySessionRepository(),
    ping: () => Promise.resolve(),
    close: () => Promise.resolve(),
  };
}

export type { AuditEventRecord };
