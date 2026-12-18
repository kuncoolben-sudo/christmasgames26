import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PHASES, SESSION_STATUSES } from '@reindeer/shared';
import type { Db, Queryable } from '../src/db/db';
import { assertSchemaReady, loadMigrationFiles, runMigrations } from '../src/db/migrate';
import { createPgliteDb } from './db/pglite-db';
import { createFreshDatabase, TEST_DATABASE_URL } from './db/postgres-fixture';
import { testConfig } from './helpers';

const migrationsDir = testConfig().migrationsDir;
const TABLES = [
  'teachers',
  'game_sessions',
  'session_teams',
  'session_questions',
  'answers',
  'game_events',
] as const;

/** Postgres error codes the schema is expected to raise. */
const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';
const FOREIGN_KEY_VIOLATION = '23503';
const NOT_NULL_VIOLATION = '23502';
/** `ON DELETE RESTRICT` is reported as 23001 by newer PostgreSQL versions and as 23503 by older ones. */
const RESTRICT_CODES = ['23001', '23503'];

let seq = 0;
const unique = (prefix: string): string => `${prefix}${Date.now().toString(36)}${seq++}`;

interface Ids {
  teacherId: string;
  sessionId: string;
  teamIds: string[];
  questionIds: string[];
}

interface TeamOverride {
  name?: string;
  color?: string;
  emoji?: string;
  cardCode?: string;
  teamNo?: number;
}

async function insertTeacher(q: Queryable, username = unique('tch')): Promise<string> {
  const id = randomUUID();
  await q.query(
    'insert into teachers (id, username, display_name, password_hash) values ($1, $2, $3, $4)',
    [id, username, 'Schema Teacher', 'hash'],
  );
  return id;
}

/** Inserts a session with `teams` teams and a few questions, in the caller's transaction. */
async function insertSession(
  q: Queryable,
  teacherId: string,
  options: {
    teams?: number;
    phase?: string;
    status?: string;
    override?: (teamNo: number) => TeamOverride;
  } = {},
): Promise<Ids> {
  const sessionId = randomUUID();
  await q.query(
    `insert into game_sessions (id, teacher_id, title, status, phase, content_version, engine_state)
     values ($1, $2, 'Schema test', $3, $4, 'v1', '{}'::jsonb)`,
    [sessionId, teacherId, options.status ?? 'active', options.phase ?? 'lobby'],
  );
  const teamIds: string[] = [];
  for (let teamNo = 1; teamNo <= (options.teams ?? 10); teamNo += 1) {
    const id = randomUUID();
    const o = options.override?.(teamNo) ?? {};
    await q.query(
      `insert into session_teams (id, session_id, team_no, name, color, emoji, card_code)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [
        id,
        sessionId,
        o.teamNo ?? teamNo,
        o.name ?? `Team ${teamNo}`,
        o.color ?? '#aabbcc',
        o.emoji ?? '🦌',
        o.cardCode ?? `T${String(teamNo).padStart(2, '0')}`,
      ],
    );
    teamIds.push(id);
  }
  const questionIds: string[] = [];
  for (let position = 1; position <= 2; position += 1) {
    const id = randomUUID();
    await q.query(
      `insert into session_questions (id, session_id, activity, position, question_key, payload, correct_option)
       values ($1, $2, 'emoji_challenge', $3, $4, '{"prompt":"x"}'::jsonb, 'A')`,
      [id, sessionId, position, `q-${sessionId}-${position}`],
    );
    questionIds.push(id);
  }
  return { teacherId, sessionId, teamIds, questionIds };
}

const committed = async (db: Db, fn: (tx: Queryable) => Promise<unknown>): Promise<void> => {
  await db.transaction(async (tx) => {
    await fn(tx);
  });
};

interface Backend {
  name: string;
  open(): Promise<{ db: Db; close(): Promise<void> }>;
}

const backends: Backend[] = [
  {
    name: 'PGlite',
    open: async () => {
      const db = await createPgliteDb();
      return { db, close: () => db.close() };
    },
  },
];
if (TEST_DATABASE_URL) {
  backends.push({
    name: 'native PostgreSQL',
    open: async () => {
      const fresh = await createFreshDatabase();
      return { db: fresh.db, close: () => fresh.drop() };
    },
  });
}

describe.each(backends)('schema constraints — $name', (backend) => {
  let db: Db;
  let close: () => Promise<void>;
  let teacherId: string;

  beforeAll(async () => {
    const opened = await backend.open();
    db = opened.db;
    close = opened.close;
    await runMigrations(db, await loadMigrationFiles(migrationsDir));
    teacherId = await insertTeacher(db);
  });
  afterAll(async () => {
    await close();
  });

  describe('exactly ten teams per session', () => {
    it('accepts a session with ten teams', async () => {
      await committed(db, (tx) => insertSession(tx, teacherId));
    });

    it.each([0, 1, 9, 11])('refuses a session with %i teams at commit', async (count) => {
      const attempt = committed(db, async (tx) => {
        await insertSession(tx, teacherId, { teams: count === 11 ? 10 : count });
        if (count === 11) {
          // an 11th team: team_no is limited to 1..10, so reuse 10 and expect the uniqueness/check rules to refuse
          await tx.query(
            `insert into session_teams (session_id, team_no, name, color, emoji, card_code)
             select id, 10, 'Extra', '#000000', 'x', 'T10' from game_sessions order by created_at desc limit 1`,
          );
        }
      });
      await expect(attempt).rejects.toMatchObject({
        code: count === 11 ? UNIQUE_VIOLATION : CHECK_VIOLATION,
      });
    });

    it('refuses to remove a team from an existing session', async () => {
      const ids = await db.transaction((tx) => insertSession(tx, teacherId));
      await expect(
        db.query('delete from session_teams where id = $1', [ids.teamIds[0]]),
      ).rejects.toMatchObject({
        code: CHECK_VIOLATION,
      });
      const { rows } = await db.query<{ n: string }>(
        'select count(*)::text as n from session_teams where session_id = $1',
        [ids.sessionId],
      );
      expect(rows[0]!.n).toBe('10');
    });

    it('refuses to move a team to another session', async () => {
      const a = await db.transaction((tx) => insertSession(tx, teacherId));
      const b = await db.transaction((tx) => insertSession(tx, teacherId));
      await expect(
        db.query('update session_teams set session_id = $1 where id = $2', [
          b.sessionId,
          a.teamIds[0],
        ]),
      ).rejects.toThrow();
    });

    it('allows renaming and scoring teams (updates that keep the count)', async () => {
      const ids = await db.transaction((tx) => insertSession(tx, teacherId));
      await db.query(
        'update session_teams set name = $2, score = 40, correct_count = 4 where id = $1',
        [ids.teamIds[2], 'Renamed'],
      );
    });

    it('deleting the session removes its teams without tripping the invariant', async () => {
      const ids = await db.transaction((tx) => insertSession(tx, teacherId));
      await db.query('delete from game_sessions where id = $1', [ids.sessionId]);
      const { rows } = await db.query<{ n: string }>(
        'select count(*)::text as n from session_teams where session_id = $1',
        [ids.sessionId],
      );
      expect(rows[0]!.n).toBe('0');
    });
  });

  describe('column rules', () => {
    it.each(PHASES)('accepts phase "%s"', async (phase) => {
      await committed(db, (tx) => insertSession(tx, teacherId, { phase }));
    });

    it('rejects unknown phases and statuses', async () => {
      await expect(
        committed(db, (tx) => insertSession(tx, teacherId, { phase: 'party' })),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(
        committed(db, (tx) => insertSession(tx, teacherId, { status: 'paused' })),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      for (const status of SESSION_STATUSES)
        await committed(db, (tx) => insertSession(tx, teacherId, { status }));
    });

    it.each([
      ['empty team name', { name: '' }],
      ['25-character team name', { name: 'x'.repeat(25) }],
      ['non-hex colour', { color: 'red' }],
      ['short hex colour', { color: '#abc' }],
      ['card code T00', { cardCode: 'T00' }],
      ['card code T11', { cardCode: 'T11' }],
      ['card code in lower case', { cardCode: 't01' }],
    ])('rejects %s', async (_label, override) => {
      const attempt = committed(db, (tx) =>
        insertSession(tx, teacherId, { override: (n) => (n === 1 ? override : {}) }),
      );
      await expect(attempt).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it('rejects team numbers outside 1..10 and duplicate card codes / numbers', async () => {
      await expect(
        committed(db, (tx) =>
          insertSession(tx, teacherId, { override: (n) => (n === 1 ? { teamNo: 11 } : {}) }),
        ),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(
        committed(db, (tx) =>
          insertSession(tx, teacherId, { override: (n) => (n === 2 ? { cardCode: 'T01' } : {}) }),
        ),
      ).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    });

    it('requires an engine_state and a version of at least 0', async () => {
      await expect(
        db.query(
          `insert into game_sessions (teacher_id, title, content_version, engine_state) values ($1, 't', 'v', null)`,
          [teacherId],
        ),
      ).rejects.toMatchObject({ code: NOT_NULL_VIOLATION });
      await expect(
        db.query(
          `insert into game_sessions (teacher_id, title, content_version, engine_state, version) values ($1, 't', 'v', '{}'::jsonb, -1)`,
          [teacherId],
        ),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it('limits titles to 1..60 characters', async () => {
      for (const title of ['', 'x'.repeat(61)]) {
        await expect(
          db.query(
            `insert into game_sessions (teacher_id, title, content_version, engine_state) values ($1, $2, 'v', '{}'::jsonb)`,
            [teacherId, title],
          ),
        ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      }
    });

    it('never lets the answer key into the client-visible question payload', async () => {
      const ids = await db.transaction((tx) => insertSession(tx, teacherId));
      await expect(
        db.query(
          `insert into session_questions (session_id, activity, position, question_key, payload, correct_option)
           values ($1, 'picture_quiz', 1, $2, '{"prompt":"x","correct":"A"}'::jsonb, 'A')`,
          [ids.sessionId, unique('leak')],
        ),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it('limits question positions (12 per quiz, 8 for the boss: the largest game) and answer letters to A–D', async () => {
      const ids = await db.transaction((tx) => insertSession(tx, teacherId));
      const insert = (activity: string, position: number, option = 'A') =>
        db.query(
          `insert into session_questions (session_id, activity, position, question_key, payload, correct_option)
           values ($1, $2, $3, $4, '{}'::jsonb, $5)`,
          [ids.sessionId, activity, position, unique('pos'), option],
        );
      await insert('picture_quiz', 12);
      await insert('emoji_challenge', 12);
      await insert('boss_battle', 8);
      await expect(insert('picture_quiz', 13)).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(insert('emoji_challenge', 13)).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(insert('boss_battle', 9)).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(insert('boss_battle', 0)).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(insert('picture_quiz', 3, 'E')).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(insert('karaoke', 1)).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it("stores each session's game: game 1 unless told otherwise, and only a known game", async () => {
      const ids = await db.transaction((tx) => insertSession(tx, teacherId));
      const { rows } = await db.query<{ game_id: string }>(
        'select game_id from game_sessions where id = $1',
        [ids.sessionId],
      );
      expect(rows[0]?.game_id).toBe('christmas');
      await db.query(`update game_sessions set game_id = 'new_year' where id = $1`, [
        ids.sessionId,
      ]);
      await expect(
        db.query(`update game_sessions set game_id = 'easter' where id = $1`, [ids.sessionId]),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(
        db.query(`update game_sessions set game_id = null where id = $1`, [ids.sessionId]),
      ).rejects.toMatchObject({ code: NOT_NULL_VIOLATION });
    });
  });

  describe('answers (used from Phase 3): one active answer per team per question', () => {
    const insertAnswer = (q: Queryable, ids: Ids, option = 'A', teamIndex = 0, questionIndex = 0) =>
      q.query<{ id: string }>(
        `insert into answers (session_id, question_id, team_id, selected_option, is_correct, points_awarded)
         values ($1, $2, $3, $4, true, 10) returning id`,
        [ids.sessionId, ids.questionIds[questionIndex], ids.teamIds[teamIndex], option],
      );

    it('rejects a second answer, but lets another team and another question answer', async () => {
      const ids = await db.transaction((tx) => insertSession(tx, teacherId));
      await insertAnswer(db, ids);
      await expect(insertAnswer(db, ids, 'B')).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
      await insertAnswer(db, ids, 'B', 1, 0);
      await insertAnswer(db, ids, 'C', 0, 1);
    });

    it('reopening (voiding) an answer frees the slot', async () => {
      const ids = await db.transaction((tx) => insertSession(tx, teacherId));
      const first = (await insertAnswer(db, ids)).rows[0]!;
      await db.query(
        `update answers set voided_at = now(), voided_by = $2, void_reason = 'card was misread' where id = $1`,
        [first.id, ids.teacherId],
      );
      await insertAnswer(db, ids, 'D');
      const { rows } = await db.query<{ n: string }>(
        'select count(*)::text as n from answers where question_id = $1 and team_id = $2 and voided_at is null',
        [ids.questionIds[0], ids.teamIds[0]],
      );
      expect(rows[0]!.n).toBe('1');
    });

    it('voiding metadata is only allowed on a voided answer', async () => {
      const ids = await db.transaction((tx) => insertSession(tx, teacherId));
      const first = (await insertAnswer(db, ids)).rows[0]!;
      await expect(
        db.query(`update answers set void_reason = 'oops' where id = $1`, [first.id]),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it('an answer cannot point at a team or question of another session', async () => {
      const a = await db.transaction((tx) => insertSession(tx, teacherId));
      const b = await db.transaction((tx) => insertSession(tx, teacherId));
      await expect(
        db.query(
          `insert into answers (session_id, question_id, team_id, selected_option, is_correct)
           values ($1, $2, $3, 'A', false)`,
          [a.sessionId, a.questionIds[0], b.teamIds[0]],
        ),
      ).rejects.toMatchObject({ code: FOREIGN_KEY_VIOLATION });
      await expect(
        db.query(
          `insert into answers (session_id, question_id, team_id, selected_option, is_correct)
           values ($1, $2, $3, 'A', false)`,
          [a.sessionId, b.questionIds[0], a.teamIds[0]],
        ),
      ).rejects.toMatchObject({ code: FOREIGN_KEY_VIOLATION });
    });

    it('only accepts the letters A–D and non-negative points', async () => {
      const ids = await db.transaction((tx) => insertSession(tx, teacherId));
      await expect(insertAnswer(db, ids, 'Z')).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(
        db.query(
          `insert into answers (session_id, question_id, team_id, selected_option, is_correct, points_awarded)
           values ($1, $2, $3, 'A', true, -10)`,
          [ids.sessionId, ids.questionIds[0], ids.teamIds[0]],
        ),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });
  });

  describe('cascades and the audit log', () => {
    it('deleting a session removes teams, questions, answers and events', async () => {
      const ids = await db.transaction((tx) => insertSession(tx, teacherId));
      await db.query(
        `insert into answers (session_id, question_id, team_id, selected_option, is_correct) values ($1, $2, $3, 'A', false)`,
        [ids.sessionId, ids.questionIds[0], ids.teamIds[0]],
      );
      await db.query(
        `insert into game_events (session_id, version, type, actor_role) values ($1, 0, 'x', 'system')`,
        [ids.sessionId],
      );
      await db.query('delete from game_sessions where id = $1', [ids.sessionId]);
      for (const table of ['session_teams', 'session_questions', 'answers', 'game_events']) {
        const { rows } = await db.query<{ n: string }>(
          `select count(*)::text as n from ${table} where session_id = $1`,
          [ids.sessionId],
        );
        expect(rows[0]!.n, table).toBe('0');
      }
    });

    it('a teacher with sessions cannot be deleted (history is kept)', async () => {
      const owner = await insertTeacher(db);
      await db.transaction((tx) => insertSession(tx, owner));
      const refusal = await db.query('delete from teachers where id = $1', [owner]).then(
        () => null,
        (error: { code?: string }) => error,
      );
      expect(RESTRICT_CODES).toContain(refusal?.code);
    });

    it('audit events need a valid actor role and a session', async () => {
      const ids = await db.transaction((tx) => insertSession(tx, teacherId));
      await expect(
        db.query(
          `insert into game_events (session_id, version, type, actor_role) values ($1, 0, 'x', 'hacker')`,
          [ids.sessionId],
        ),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(
        db.query(
          `insert into game_events (session_id, version, type, actor_role) values ($1, 0, 'x', 'system')`,
          [randomUUID()],
        ),
      ).rejects.toMatchObject({ code: FOREIGN_KEY_VIOLATION });
    });
  });

  describe('row level security', () => {
    it('is enabled on every table, with no policies (default deny for the Data API)', async () => {
      const { rows } = await db.query<{ relname: string; relrowsecurity: boolean }>(
        `select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relname = any($1) order by c.relname`,
        [[...TABLES]],
      );
      expect(rows.map((r) => r.relname)).toEqual([...TABLES].sort());
      for (const row of rows) expect(row.relrowsecurity, row.relname).toBe(true);
      const policies = await db.query<{ n: string }>(
        `select count(*)::text as n from pg_policies where schemaname = 'public'`,
      );
      expect(policies.rows[0]!.n).toBe('0');
    });

    it('the trigger helper functions are not executable by PUBLIC', async () => {
      const { rows } = await db.query<{ proname: string; grantees: number[] | null }>(
        `select p.proname, (select array_agg(a.grantee) from aclexplode(p.proacl) a) as grantees
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname in ('check_session_team_count','session_teams_ten_trigger','game_sessions_ten_trigger')`,
      );
      expect(rows).toHaveLength(3);
      for (const row of rows) expect(row.grantees ?? [], row.proname).not.toContain(0); // grantee 0 = PUBLIC
    });
  });
});

describe.each(backends)('Supabase API roles — $name', (backend) => {
  it('anon and authenticated end up with no privileges on any table or function', async () => {
    const opened = await backend.open();
    try {
      const { db } = opened;
      const existing = await db.query<{ rolname: string }>(
        `select rolname from pg_roles where rolname in ('anon','authenticated')`,
      );
      if (existing.rows.length < 2) {
        if (backend.name === 'PGlite') {
          await db.exec('create role anon nologin; create role authenticated nologin;');
        } else {
          console.warn(
            'skipped: create the Supabase roles to exercise this test: create role anon nologin; create role authenticated nologin;',
          );
          return;
        }
      }
      // Mimic Supabase, which grants new public-schema objects to its API roles by default.
      await db.exec(`
        alter default privileges in schema public grant all on tables to anon, authenticated;
        alter default privileges in schema public grant all on sequences to anon, authenticated;
        alter default privileges in schema public grant all on functions to anon, authenticated;
      `);
      await runMigrations(db, await loadMigrationFiles(migrationsDir));

      for (const role of ['anon', 'authenticated']) {
        for (const table of TABLES) {
          for (const privilege of [
            'select',
            'insert',
            'update',
            'delete',
            'truncate',
            'references',
            'trigger',
          ]) {
            const { rows } = await db.query<{ ok: boolean }>(
              'select has_table_privilege($1, $2, $3) as ok',
              [role, `public.${table}`, privilege],
            );
            expect(rows[0]!.ok, `${role} ${privilege} on ${table}`).toBe(false);
          }
        }
        for (const fn of [
          'check_session_team_count(uuid)',
          'session_teams_ten_trigger()',
          'game_sessions_ten_trigger()',
        ]) {
          const { rows } = await db.query<{ ok: boolean }>(
            'select has_function_privilege($1, $2, $3) as ok',
            [role, `public.${fn}`, 'execute'],
          );
          expect(rows[0]!.ok, `${role} execute ${fn}`).toBe(false);
        }
      }
    } finally {
      await opened.close();
    }
  });
});

const ALL_VERSIONS = ['20261210000000', '20261210000100', '20261214000000', '20261218000000'];

describe.each(backends)('migration runner — $name', (backend) => {
  const open = async () => backend.open();

  it('applies every file once, records them like the Supabase CLI, and is idempotent', async () => {
    const { db, close } = await open();
    try {
      const files = await loadMigrationFiles(migrationsDir);
      expect(files.map((f) => f.version)).toEqual(ALL_VERSIONS);
      await expect(assertSchemaReady(db)).rejects.toThrow(/schema is missing/);

      const first = await runMigrations(db, files);
      expect(first).toEqual({ applied: ALL_VERSIONS, alreadyApplied: [] });
      await expect(assertSchemaReady(db)).resolves.toBeUndefined();

      const second = await runMigrations(db, files);
      expect(second).toEqual({ applied: [], alreadyApplied: ALL_VERSIONS });

      const { rows } = await db.query<{ version: string; name: string }>(
        'select version, name from supabase_migrations.schema_migrations order by version',
      );
      expect(rows).toEqual([
        { version: '20261210000000', name: 'init_schema' },
        { version: '20261210000100', name: 'enable_rls' },
        { version: '20261214000000', name: 'teacher_admin' },
        { version: '20261218000000', name: 'game_packs' },
      ]);
    } finally {
      await close();
    }
  });

  it('applies only the pending migrations when some are already recorded', async () => {
    const { db, close } = await open();
    try {
      const files = await loadMigrationFiles(migrationsDir);
      await runMigrations(db, files.slice(0, 1));
      const report = await runMigrations(db, files);
      expect(report).toEqual({
        applied: ALL_VERSIONS.slice(1),
        alreadyApplied: ['20261210000000'],
      });
    } finally {
      await close();
    }
  });

  it('is all-or-nothing: a failing migration rolls back the whole run', async () => {
    const { db, close } = await open();
    try {
      const good = await loadMigrationFiles(migrationsDir);
      const broken = {
        version: '20261210000200',
        name: 'broken',
        sql: 'create table public.half_done (id int); select 1/0;',
      };
      await expect(runMigrations(db, [...good, broken])).rejects.toThrow();
      const { rows } = await db.query<{
        teachers: string | null;
        half: string | null;
        log: string | null;
      }>(
        `select to_regclass('public.teachers')::text as teachers,
                to_regclass('public.half_done')::text as half,
                to_regclass('supabase_migrations.schema_migrations')::text as log`,
      );
      expect(rows[0]).toEqual({ teachers: null, half: null, log: null });
    } finally {
      await close();
    }
  });

  it('refuses concurrent runs from corrupting each other (advisory lock): both succeed, schema applied once', async () => {
    const { db, close } = await open();
    try {
      const files = await loadMigrationFiles(migrationsDir);
      const reports = await Promise.all([runMigrations(db, files), runMigrations(db, files)]);
      const applied = reports.flatMap((r) => r.applied);
      expect(applied.sort()).toEqual(ALL_VERSIONS);
    } finally {
      await close();
    }
  });
});

describe('loadMigrationFiles', () => {
  it('sorts by version and refuses badly named or duplicated files', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'reindeer-migrations-'));
    try {
      await writeFile(path.join(dir, '20260101000200_second.sql'), 'select 2;');
      await writeFile(path.join(dir, '20260101000100_first.sql'), 'select 1;');
      await writeFile(path.join(dir, 'README.md'), 'ignored');
      expect((await loadMigrationFiles(dir)).map((f) => f.name)).toEqual(['first', 'second']);

      await writeFile(path.join(dir, 'bad-name.sql'), 'select 3;');
      await expect(loadMigrationFiles(dir)).rejects.toThrow(/must be named/);
      await rm(path.join(dir, 'bad-name.sql'));

      await writeFile(path.join(dir, '20260101000100_again.sql'), 'select 4;');
      await expect(loadMigrationFiles(dir)).rejects.toThrow(/Duplicate migration version/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
