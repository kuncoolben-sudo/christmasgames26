import type { ActivityId, OptionKey, Phase, SessionStatus } from '@reindeer/shared';
import type { Db, Queryable } from '../db';
import type {
  ActorRole,
  AuditEventRecord,
  EventData,
  NewTeacher,
  PersistInput,
  QuestionRecord,
  SessionRecord,
  SessionRepository,
  Store,
  StoredAuditEvent,
  StoredSession,
  TeacherRecord,
  TeacherRepository,
  TeamRecord,
} from './types';

type Timestamp = Date | string;
const iso = (value: Timestamp): string => new Date(value).toISOString();
const isoOrNull = (value: Timestamp | null): string | null => (value === null ? null : iso(value));

interface TeacherRow {
  id: string;
  username: string;
  display_name: string;
  password_hash: string;
  is_active: boolean;
  created_at: Timestamp;
  last_login_at: Timestamp | null;
}

const teacherFromRow = (r: TeacherRow): TeacherRecord => ({
  id: r.id,
  username: r.username,
  displayName: r.display_name,
  passwordHash: r.password_hash,
  isActive: r.is_active,
  createdAt: iso(r.created_at),
  lastLoginAt: isoOrNull(r.last_login_at),
});

class PostgresTeacherRepository implements TeacherRepository {
  constructor(private readonly db: Db) {}

  async findByUsername(username: string): Promise<TeacherRecord | null> {
    const { rows } = await this.db.query<TeacherRow>('select * from teachers where username = $1', [
      username,
    ]);
    return rows[0] ? teacherFromRow(rows[0]) : null;
  }

  async findById(id: string): Promise<TeacherRecord | null> {
    const { rows } = await this.db.query<TeacherRow>('select * from teachers where id = $1', [id]);
    return rows[0] ? teacherFromRow(rows[0]) : null;
  }

  async create(input: NewTeacher): Promise<TeacherRecord> {
    const { rows } = await this.db.query<TeacherRow>(
      `insert into teachers (username, display_name, password_hash)
       values ($1, $2, $3) returning *`,
      [input.username, input.displayName, input.passwordHash],
    );
    return teacherFromRow(rows[0] as TeacherRow);
  }

  async touchLogin(id: string, at: Date): Promise<void> {
    await this.db.query('update teachers set last_login_at = $2 where id = $1', [
      id,
      at.toISOString(),
    ]);
  }

  async count(): Promise<number> {
    const { rows } = await this.db.query<{ n: string }>('select count(*)::text as n from teachers');
    return Number(rows[0]?.n ?? 0);
  }
}

interface SessionRow {
  id: string;
  teacher_id: string;
  title: string;
  status: SessionStatus;
  phase: Phase;
  paused: boolean;
  version: number;
  device_epoch: number;
  content_version: string;
  engine_state: unknown;
  created_at: Timestamp;
  updated_at: Timestamp;
  started_at: Timestamp | null;
  finished_at: Timestamp | null;
}

interface TeamRow {
  id: string;
  team_no: number;
  name: string;
  color: string;
  emoji: string;
  card_code: string;
  score: number;
  correct_count: number;
}

interface QuestionRow {
  id: string;
  activity: ActivityId;
  position: number;
  question_key: string;
  payload: unknown;
  correct_option: OptionKey;
}

interface EventRow {
  id: string | number;
  version: number;
  type: string;
  actor_role: ActorRole;
  actor_id: string | null;
  payload: EventData;
  created_at: Timestamp;
}

const sessionFromRow = (r: SessionRow): SessionRecord => ({
  id: r.id,
  teacherId: r.teacher_id,
  title: r.title,
  status: r.status,
  phase: r.phase,
  paused: r.paused,
  version: r.version,
  deviceEpoch: r.device_epoch,
  contentVersion: r.content_version,
  engineState: r.engine_state,
  createdAt: iso(r.created_at),
  updatedAt: iso(r.updated_at),
  startedAt: isoOrNull(r.started_at),
  finishedAt: isoOrNull(r.finished_at),
});

const ACTIVITY_ORDER =
  "case activity when 'emoji_challenge' then 1 when 'picture_quiz' then 2 else 3 end";

async function insertEvents(
  tx: Queryable,
  sessionId: string,
  events: readonly AuditEventRecord[],
): Promise<void> {
  for (const e of events) {
    await tx.query(
      `insert into game_events (session_id, version, type, actor_role, actor_id, payload, created_at)
       values ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
      [sessionId, e.version, e.type, e.actorRole, e.actorId, JSON.stringify(e.data), e.at],
    );
  }
}

class PostgresSessionRepository implements SessionRepository {
  constructor(private readonly db: Db) {}

  async create({ session, teams, questions }: StoredSession): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.query(
        `insert into game_sessions
           (id, teacher_id, title, status, phase, paused, version, device_epoch, content_version,
            engine_state, created_at, updated_at, started_at, finished_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13, $14)`,
        [
          session.id,
          session.teacherId,
          session.title,
          session.status,
          session.phase,
          session.paused,
          session.version,
          session.deviceEpoch,
          session.contentVersion,
          JSON.stringify(session.engineState),
          session.createdAt,
          session.updatedAt,
          session.startedAt,
          session.finishedAt,
        ],
      );
      for (const t of teams) {
        await tx.query(
          `insert into session_teams
             (id, session_id, team_no, name, color, emoji, card_code, score, correct_count)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            t.id,
            session.id,
            t.teamNo,
            t.name,
            t.color,
            t.emoji,
            t.cardCode,
            t.score,
            t.correctCount,
          ],
        );
      }
      for (const q of questions) {
        await tx.query(
          `insert into session_questions
             (id, session_id, activity, position, question_key, payload, correct_option)
           values ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
          [
            q.id,
            session.id,
            q.activity,
            q.position,
            q.questionKey,
            JSON.stringify(q.payload),
            q.correctOption,
          ],
        );
      }
    });
  }

  async load(sessionId: string): Promise<StoredSession | null> {
    const sessions = await this.db.query<SessionRow>('select * from game_sessions where id = $1', [
      sessionId,
    ]);
    const row = sessions.rows[0];
    if (!row) return null;
    const teams = await this.db.query<TeamRow>(
      `select id, team_no, name, color, emoji, card_code, score, correct_count
         from session_teams where session_id = $1 order by team_no`,
      [sessionId],
    );
    const questions = await this.db.query<QuestionRow>(
      `select id, activity, position, question_key, payload, correct_option
         from session_questions where session_id = $1 order by ${ACTIVITY_ORDER}, position`,
      [sessionId],
    );
    return {
      session: sessionFromRow(row),
      teams: teams.rows.map((t): TeamRecord => ({
        id: t.id,
        teamNo: t.team_no,
        name: t.name,
        color: t.color,
        emoji: t.emoji,
        cardCode: t.card_code,
        score: t.score,
        correctCount: t.correct_count,
      })),
      questions: questions.rows.map((q): QuestionRecord => ({
        id: q.id,
        activity: q.activity,
        position: q.position,
        questionKey: q.question_key,
        payload: q.payload,
        correctOption: q.correct_option,
      })),
    };
  }

  async listByTeacher(teacherId: string): Promise<SessionRecord[]> {
    const { rows } = await this.db.query<SessionRow>(
      'select * from game_sessions where teacher_id = $1 order by created_at desc limit 200',
      [teacherId],
    );
    return rows.map(sessionFromRow);
  }

  async persist({ sessionId, snapshot, events }: PersistInput): Promise<'written' | 'stale'> {
    return this.db.transaction(async (tx) => {
      let outcome: 'written' | 'stale' = 'written';
      if (snapshot) {
        // The version guard stops an older snapshot (e.g. a late retry) from overwriting newer data.
        const updated = await tx.query(
          `update game_sessions
              set status = $2, phase = $3, paused = $4, version = $5, device_epoch = $6,
                  engine_state = $7::jsonb, updated_at = $8, started_at = $9, finished_at = $10
            where id = $1 and version <= $5`,
          [
            sessionId,
            snapshot.status,
            snapshot.phase,
            snapshot.paused,
            snapshot.version,
            snapshot.deviceEpoch,
            JSON.stringify(snapshot.engineState),
            snapshot.updatedAt,
            snapshot.startedAt,
            snapshot.finishedAt,
          ],
        );
        if (updated.rowCount === 0) {
          // Either a newer snapshot is already stored (fine) or the session does not exist (a bug upstream).
          const exists = await tx.query('select 1 from game_sessions where id = $1', [sessionId]);
          if (exists.rowCount === 0) throw new Error(`unknown session ${sessionId}`);
          outcome = 'stale';
        } else {
          for (const t of snapshot.teams) {
            await tx.query(
              `update session_teams set name = $3, score = $4, correct_count = $5
                where session_id = $1 and id = $2`,
              [sessionId, t.id, t.name, t.score, t.correctCount],
            );
          }
        }
      }
      await insertEvents(tx, sessionId, events);
      return outcome;
    });
  }

  async recentEvents(sessionId: string, limit: number): Promise<StoredAuditEvent[]> {
    const { rows } = await this.db.query<EventRow>(
      `select id, version, type, actor_role, actor_id, payload, created_at
         from game_events where session_id = $1 order by id desc limit $2`,
      [sessionId, limit],
    );
    return rows
      .map((r) => ({
        id: Number(r.id),
        version: r.version,
        type: r.type,
        actorRole: r.actor_role,
        actorId: r.actor_id,
        data: r.payload,
        at: iso(r.created_at),
      }))
      .reverse();
  }
}

export function createPostgresStore(db: Db): Store {
  return {
    kind: 'postgres',
    teachers: new PostgresTeacherRepository(db),
    sessions: new PostgresSessionRepository(db),
    ping: async () => {
      await db.query('select 1');
    },
    close: () => db.close(),
  };
}
