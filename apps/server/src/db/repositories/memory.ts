import { randomUUID } from 'node:crypto';
import type {
  AuditEventRecord,
  NewTeacher,
  PersistInput,
  SessionRecord,
  SessionRepository,
  Store,
  StoredAuditEvent,
  StoredSession,
  TeacherRecord,
  TeacherRepository,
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
}

class MemorySessionRepository implements SessionRepository {
  private readonly sessions = new Map<string, StoredSession>();
  private readonly events = new Map<string, StoredAuditEvent[]>();
  private nextEventId = 1;

  create(session: StoredSession): Promise<void> {
    if (session.teams.length !== 10) {
      return Promise.reject(new Error('a game session must have exactly 10 teams'));
    }
    if (this.sessions.has(session.session.id))
      return Promise.reject(new Error('duplicate session id'));
    this.sessions.set(session.session.id, structuredClone(session));
    return Promise.resolve();
  }

  load(sessionId: string): Promise<StoredSession | null> {
    const found = this.sessions.get(sessionId);
    return Promise.resolve(found ? structuredClone(found) : null);
  }

  listByTeacher(teacherId: string): Promise<SessionRecord[]> {
    const rows = [...this.sessions.values()]
      .map((s) => s.session)
      .filter((s) => s.teacherId === teacherId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return Promise.resolve(structuredClone(rows));
  }

  persist({ sessionId, snapshot, events }: PersistInput): Promise<'written' | 'stale'> {
    const stored = this.sessions.get(sessionId);
    if (!stored) return Promise.reject(new Error(`unknown session ${sessionId}`));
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
