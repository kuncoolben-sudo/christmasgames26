import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { Db } from '../../src/db/db';
import type { Store } from '../../src/db/repositories/types';
import { QuestionManager } from '../../src/game/question-manager';
import { toStoredSession } from '../../src/game/snapshot';
import { createInitialState } from '../../src/game/state';
import { createTeams } from '../../src/game/team-manager';
import { randomIds } from '../../src/util/clock';
import { sampleContent, TestClock } from '../helpers';

/**
 * What the PostgreSQL repository leaves in the `answers` table — the rows an admin or a report would read. Only
 * meaningful for the SQL implementation, so it runs on PGlite and (with TEST_DATABASE_URL) native PostgreSQL.
 */
export function describeAnswerRows(
  name: string,
  make: () => Promise<{ db: Db; store: Store; cleanup(): Promise<void> }>,
): void {
  describe(`answer rows — ${name}`, () => {
    async function withSession(
      fn: (env: {
        db: Db;
        store: Store;
        sessionId: string;
        teacherId: string;
        teamId: (teamNo: number) => string;
        stored: Awaited<ReturnType<typeof toStoredSessionFor>>;
      }) => Promise<void>,
    ): Promise<void> {
      const { db, store, cleanup } = await make();
      try {
        const teacher = await store.teachers.create({
          username: `rows${Date.now().toString(36)}`,
          displayName: 'Rows Teacher',
          passwordHash: 'scrypt$1024$8$1$c2FsdHNhbHRzYWx0$aGFzaGhhc2hoYXNoaGFzaGhhc2g=',
        });
        const stored = await toStoredSessionFor(teacher.id);
        await store.sessions.create(stored);
        await fn({
          db,
          store,
          sessionId: stored.session.id,
          teacherId: teacher.id,
          teamId: (teamNo) => stored.teams.find((t) => t.teamNo === teamNo)!.id,
          stored,
        });
      } finally {
        await cleanup();
      }
    }

    async function toStoredSessionFor(teacherId: string) {
      const content = await sampleContent();
      const state = createInitialState({
        sessionId: randomUUID(),
        teacherId,
        title: 'Answer rows',
        contentVersion: content.version,
        teams: createTeams(content.teams, randomIds),
        now: new TestClock().now(),
      });
      return toStoredSession(state, new QuestionManager(content.questions).toRecords(randomIds));
    }

    interface Row {
      selected_option: string;
      is_correct: boolean;
      points_awarded: number;
      boss_damage: number;
      source: string;
      scan_meta: unknown;
      submitted_at: Date | string;
      voided_at: Date | string | null;
      voided_by: string | null;
      void_reason: string | null;
      question: string;
    }

    const rowsOf = async (db: Db, sessionId: string, teamId: string): Promise<Row[]> =>
      (
        await db.query<Row>(
          `select a.selected_option, a.is_correct, a.points_awarded, a.boss_damage, a.source, a.scan_meta,
                  a.submitted_at, a.voided_at, a.voided_by, a.void_reason,
                  q.question_key as question
             from answers a join session_questions q on q.id = a.question_id
            where a.session_id = $1 and a.team_id = $2
            order by a.submitted_at`,
          [sessionId, teamId],
        )
      ).rows;

    it('keeps a reopened answer as history — who voided it, when and why — next to the new one', async () => {
      await withSession(async ({ db, store, sessionId, teacherId, teamId }) => {
        const first = {
          id: randomUUID(),
          teamId: teamId(1),
          activity: 'emoji_challenge' as const,
          position: 1,
          option: 'A' as const,
          isCorrect: false,
          pointsAwarded: 0,
          bossDamage: 0,
          source: 'scanner' as const,
          scanMeta: { confidence: 0.88, angleDeg: 181, frameId: 7, capturedAt: 12_345 },
          submittedAt: '2026-12-10T09:00:01.000Z',
        };
        const second = {
          ...first,
          id: randomUUID(),
          option: 'B' as const,
          isCorrect: true,
          pointsAwarded: 10,
          source: 'teacher' as const,
          scanMeta: null,
          submittedAt: '2026-12-10T09:00:30.000Z',
        };
        await store.sessions.persist({
          sessionId,
          events: [],
          answerWrites: [
            { kind: 'insert', answer: first },
            {
              kind: 'void',
              answerId: first.id,
              voidedAt: '2026-12-10T09:00:20.000Z',
              voidedBy: teacherId,
              reason: 'reopened by the teacher',
            },
            { kind: 'insert', answer: second },
          ],
        });

        const rows = await rowsOf(db, sessionId, teamId(1));
        expect(rows).toHaveLength(2);
        expect(rows[0]).toMatchObject({
          selected_option: 'A',
          is_correct: false,
          points_awarded: 0,
          source: 'scanner',
          voided_by: teacherId,
          void_reason: 'reopened by the teacher',
          scan_meta: { confidence: 0.88, angleDeg: 181, frameId: 7, capturedAt: 12_345 },
        });
        expect(new Date(rows[0]!.voided_at!).toISOString()).toBe('2026-12-10T09:00:20.000Z');
        expect(new Date(rows[0]!.submitted_at).toISOString()).toBe('2026-12-10T09:00:01.000Z');
        expect(rows[1]).toMatchObject({
          selected_option: 'B',
          is_correct: true,
          points_awarded: 10,
          source: 'teacher',
          scan_meta: null,
          voided_at: null,
          voided_by: null,
          void_reason: null,
        });
        expect(rows[1]!.question).toBe(rows[0]!.question);
      });
    });

    it('replaying a void keeps the first void’s time, actor and reason', async () => {
      await withSession(async ({ db, store, sessionId, teacherId, teamId }) => {
        const answer = {
          id: randomUUID(),
          teamId: teamId(2),
          activity: 'picture_quiz' as const,
          position: 3,
          option: 'C' as const,
          isCorrect: true,
          pointsAwarded: 10,
          bossDamage: 0,
          source: 'scanner' as const,
          scanMeta: null,
          submittedAt: '2026-12-10T09:00:01.000Z',
        };
        const voidAt = (voidedAt: string, reason: string) =>
          ({ kind: 'void', answerId: answer.id, voidedAt, voidedBy: teacherId, reason }) as const;
        await store.sessions.persist({
          sessionId,
          events: [],
          answerWrites: [{ kind: 'insert', answer }, voidAt('2026-12-10T09:00:20.000Z', 'first')],
        });
        await store.sessions.persist({
          sessionId,
          events: [],
          answerWrites: [voidAt('2026-12-10T09:05:00.000Z', 'second')],
        });
        const [row] = await rowsOf(db, sessionId, teamId(2));
        expect(row).toMatchObject({ void_reason: 'first', voided_by: teacherId });
        expect(new Date(row!.voided_at!).toISOString()).toBe('2026-12-10T09:00:20.000Z');
      });
    });

    it('a void must name a real teacher (or nobody): the column is a foreign key', async () => {
      await withSession(async ({ store, sessionId, teamId }) => {
        const answer = {
          id: randomUUID(),
          teamId: teamId(3),
          activity: 'boss_battle' as const,
          position: 1,
          option: 'A' as const,
          isCorrect: true,
          pointsAwarded: 10,
          bossDamage: 10,
          source: 'scanner' as const,
          scanMeta: null,
          submittedAt: '2026-12-10T09:00:01.000Z',
        };
        await store.sessions.persist({
          sessionId,
          events: [],
          answerWrites: [{ kind: 'insert', answer }],
        });
        await expect(
          store.sessions.persist({
            sessionId,
            events: [],
            answerWrites: [
              {
                kind: 'void',
                answerId: answer.id,
                voidedAt: '2026-12-10T09:00:20.000Z',
                voidedBy: randomUUID(),
                reason: 'x',
              },
            ],
          }),
        ).rejects.toThrow();
        // refused as a whole: the answer is still active
        expect((await store.sessions.load(sessionId))!.answers.map((a) => a.id)).toEqual([
          answer.id,
        ]);
      });
    });
  });
}
