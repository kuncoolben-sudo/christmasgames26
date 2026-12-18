import {
  isGameId,
  type ActivityId,
  type AnswerSource,
  type GameId,
  type OptionKey,
  type Phase,
  type ScanMeta,
  type SessionStatus,
} from '@reindeer/shared';
import type { Db, Queryable } from '../db';
import {
  PersistRefused,
  type ActorRole,
  type AnswerRecord,
  type AnswerWrite,
  type AuditEventRecord,
  type EventData,
  type NewTeacher,
  type PersistInput,
  type QuestionRecord,
  type SessionRecord,
  type SessionRepository,
  type Store,
  type StoredAuditEvent,
  type StoredSession,
  type TeacherRecord,
  type TeacherRepository,
  type TeamRecord,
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
  is_admin: boolean;
  created_at: Timestamp;
  last_login_at: Timestamp | null;
}

const teacherFromRow = (r: TeacherRow): TeacherRecord => ({
  id: r.id,
  username: r.username,
  displayName: r.display_name,
  passwordHash: r.password_hash,
  isActive: r.is_active,
  isAdmin: r.is_admin,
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
      `insert into teachers (username, display_name, password_hash, is_admin)
       values ($1, $2, $3, $4) returning *`,
      [input.username, input.displayName, input.passwordHash, input.isAdmin ?? false],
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

  async list(): Promise<TeacherRecord[]> {
    const { rows } = await this.db.query<TeacherRow>(
      'select * from teachers order by created_at, id',
    );
    return rows.map(teacherFromRow);
  }

  async setPasswordHash(id: string, passwordHash: string): Promise<boolean> {
    const { rows } = await this.db.query<{ id: string }>(
      'update teachers set password_hash = $2 where id = $1 returning id',
      [id, passwordHash],
    );
    return rows.length === 1;
  }

  async setActive(id: string, active: boolean): Promise<TeacherRecord | null> {
    const { rows } = await this.db.query<TeacherRow>(
      'update teachers set is_active = $2 where id = $1 returning *',
      [id, active],
    );
    return rows[0] ? teacherFromRow(rows[0]) : null;
  }
}

interface SessionRow {
  id: string;
  teacher_id: string;
  title: string;
  game_id: string;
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

interface AnswerRow {
  id: string;
  team_id: string;
  activity: ActivityId;
  position: number;
  selected_option: OptionKey;
  is_correct: boolean;
  points_awarded: number;
  boss_damage: number;
  source: AnswerSource;
  scan_meta: ScanMeta | null;
  submitted_at: Timestamp;
}

const answerFromRow = (r: AnswerRow): AnswerRecord => ({
  id: r.id,
  teamId: r.team_id,
  activity: r.activity,
  position: r.position,
  option: r.selected_option,
  isCorrect: r.is_correct,
  pointsAwarded: r.points_awarded,
  bossDamage: r.boss_damage,
  source: r.source,
  scanMeta: r.scan_meta,
  submittedAt: iso(r.submitted_at),
});

interface EventRow {
  id: string | number;
  version: number;
  type: string;
  actor_role: ActorRole;
  actor_id: string | null;
  payload: EventData;
  created_at: Timestamp;
}

/** The column has a check constraint; a value outside it means the schema and the code disagree. */
function gameFromRow(r: SessionRow): GameId {
  if (!isGameId(r.game_id)) throw new Error(`session ${r.id} has an unknown game "${r.game_id}"`);
  return r.game_id;
}

const sessionFromRow = (r: SessionRow): SessionRecord => ({
  id: r.id,
  teacherId: r.teacher_id,
  title: r.title,
  game: gameFromRow(r),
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

/**
 * Applies the answer changes of one persisted batch. Every statement is idempotent, because a batch whose commit
 * was acknowledged too late is sent again:
 *  - an insert names the question by (activity, position) and is skipped when the answer id exists already;
 *  - a void only touches an answer that is still active.
 * A change that cannot be applied at all (the question or the answer does not exist) is a bug upstream and fails
 * the whole transaction loudly instead of being swallowed.
 */
async function applyAnswerWrites(
  tx: Queryable,
  sessionId: string,
  writes: readonly AnswerWrite[],
): Promise<void> {
  for (const write of writes) {
    if (write.kind === 'insert') {
      const a = write.answer;
      const inserted = await tx.query(
        `insert into answers
           (id, session_id, question_id, team_id, selected_option, is_correct, points_awarded,
            boss_damage, source, scan_meta, submitted_at)
         select $1, $2, q.id, $3, $4, $5, $6, $7, $8, $9::jsonb, $10
           from session_questions q
          where q.session_id = $2 and q.activity = $11 and q.position = $12
         on conflict (id) do nothing`,
        [
          a.id,
          sessionId,
          a.teamId,
          a.option,
          a.isCorrect,
          a.pointsAwarded,
          a.bossDamage,
          a.source,
          a.scanMeta === null ? null : JSON.stringify(a.scanMeta),
          a.submittedAt,
          a.activity,
          a.position,
        ],
      );
      if (inserted.rowCount === 0) {
        // Either the answer is already stored (a retried batch — fine) or the question does not exist (a bug).
        const known = await tx.query('select 1 from answers where id = $1', [a.id]);
        if (known.rowCount === 0) {
          throw new PersistRefused(
            `answer ${a.id}: no question ${a.activity} #${a.position} in this session`,
          );
        }
      }
    } else {
      const voided = await tx.query(
        `update answers set voided_at = $3, voided_by = $4, void_reason = $5
          where id = $1 and session_id = $2 and voided_at is null`,
        [write.answerId, sessionId, write.voidedAt, write.voidedBy, write.reason],
      );
      if (voided.rowCount === 0) {
        const known = await tx.query('select 1 from answers where id = $1 and session_id = $2', [
          write.answerId,
          sessionId,
        ]);
        if (known.rowCount === 0)
          throw new PersistRefused(`cannot void unknown answer ${write.answerId}`);
      }
    }
  }
}

class PostgresSessionRepository implements SessionRepository {
  constructor(private readonly db: Db) {}

  async create({ session, teams, questions, answers }: StoredSession): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.query(
        `insert into game_sessions
           (id, teacher_id, title, status, phase, paused, version, device_epoch, content_version,
            engine_state, created_at, updated_at, started_at, finished_at, game_id)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13, $14, $15)`,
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
          session.game,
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
      // A brand-new session has no answers; importing one that has (a restore from a backup) goes the same way.
      await applyAnswerWrites(
        tx,
        session.id,
        answers.map((answer) => ({ kind: 'insert' as const, answer })),
      );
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
    const answers = await this.db.query<AnswerRow>(
      `select a.id, a.team_id, q.activity, q.position, a.selected_option, a.is_correct,
              a.points_awarded, a.boss_damage, a.source, a.scan_meta, a.submitted_at
         from answers a
         join session_questions q on q.session_id = a.session_id and q.id = a.question_id
        where a.session_id = $1 and a.voided_at is null
        order by a.submitted_at, a.id`,
      [sessionId],
    );
    return {
      session: sessionFromRow(row),
      answers: answers.rows.map(answerFromRow),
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

  async deleteClosed(sessionId: string, teacherId: string): Promise<boolean> {
    // Teams, questions, answers and events go with it (`on delete cascade`, supabase/migrations).
    const { rows } = await this.db.query<{ id: string }>(
      `delete from game_sessions
        where id = $1 and teacher_id = $2 and status in ('finished', 'aborted')
        returning id`,
      [sessionId, teacherId],
    );
    return rows.length === 1;
  }

  async persist({
    sessionId,
    snapshot,
    events,
    answerWrites,
  }: PersistInput): Promise<'written' | 'stale'> {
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
      await applyAnswerWrites(tx, sessionId, answerWrites ?? []);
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
