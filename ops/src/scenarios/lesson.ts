import assert from 'node:assert/strict';
import { SOCKET_TUNING } from '@reindeer/shared';
import { Api, Classroom, playLesson, type LessonOutcome } from '../lib/classroom';
import { TEACHER, WEB_ORIGIN } from '../lib/fixtures';
import { startServer } from '../lib/proc';
import { roundedSummary, summarize, waitFor } from '../lib/stats';
import type { Ctx } from './context';

interface SessionRow {
  status: string;
  phase: string;
  version: number;
}

/**
 * A whole lesson, the way a class plays it: the teacher presses "Next step" 110 times, the phone sends ten teams'
 * answers on every question, the projector watches. It runs on the BUILT server with a real PostgreSQL behind it and
 * with the transport policy the web app ships (long-polling first, then WebSocket), and the result is checked three
 * ways: what the three screens show, what the database holds, and what the script itself worked out the answers
 * must come to.
 */
export async function wholeLesson(ctx: Ctx): Promise<void> {
  const { report } = ctx;
  const server = await startServer(ctx.serverEnv());
  const api = new Api(server.url, WEB_ORIGIN);
  const open: { room: Classroom | null } = { room: null };
  let outcome: LessonOutcome | null = null;

  try {
    await report.step(
      'the teacher, the projector and the phone connect with the shipped transport policy',
      async () => {
        const room = await Classroom.open(api, TEACHER, {
          title: 'Whole lesson',
          device: { transports: [...SOCKET_TUNING.transports] },
        });
        open.room = room;
        assert.equal(room.teacherView.flow.phase, 'lobby');
        assert.equal(room.teacherView.persistence, 'ok');
        assert.equal(room.teacherView.teams.length, 10);
      },
    );
    const classroom = open.room;
    assert.ok(classroom, 'the classroom is open');

    await report.step(
      'every device upgrades from long-polling to WebSocket on its own',
      async () => {
        await waitFor(
          () => classroom.devices.every((d) => d.transport === 'websocket'),
          `all three devices on websocket (now: ${classroom.devices.map((d) => d.transport).join(', ')})`,
          { timeoutMs: 8_000 },
        );
      },
    );

    await report.step(
      'plays all 110 steps to the end, ten teams answering on every question',
      async () => {
        outcome = await playLesson(classroom, { submitGapMs: 60 });
        assert.equal(outcome.steps, 110, `the lesson took ${outcome.steps} steps`);
        assert.equal(classroom.teacherView.flow.phase, 'finished');
        assert.equal(classroom.teacherView.flow.status, 'finished');
        assert.ok(outcome.answers >= 25 * 9 - 25, `only ${outcome.answers} answers were sent`);
      },
    );
    assert.ok(outcome, 'the lesson ran');
    const played: LessonOutcome = outcome;

    await report.step(
      'scores and boss HP on all three screens equal what the script worked out',
      async () => {
        const expected = played.expectedScores;
        const teacher = classroom.teacherView;
        const display = classroom.displayView;
        assert.deepEqual(
          teacher.teams.map((t) => t.score),
          expected,
          'teacher scores',
        );
        assert.deepEqual(
          display.teams.map((t) => t.score),
          expected,
          'projector scores',
        );
        assert.equal(teacher.boss.hp, played.expectedBossHp, 'boss HP (teacher)');
        assert.equal(display.boss.hp, played.expectedBossHp, 'boss HP (projector)');
        assert.equal(teacher.teams[9]?.score, 0, 'team 10 never answered and so scored nothing');
        assert.equal(teacher.version, display.version);
        assert.equal(teacher.version, classroom.scannerView.version);
      },
    );

    await report.step(
      'the database catches up: session, scores, answers and boss damage all reconcile',
      async () => {
        const finalVersion = classroom.teacherView.version;
        await waitFor(
          async () => {
            const [row] = await ctx.scratch.query<SessionRow>(
              'select status, phase, version from public.game_sessions where id = $1',
              [classroom.sessionId],
            );
            return row?.version === finalVersion;
          },
          `the write queue to store version ${finalVersion}`,
          { timeoutMs: 15_000, intervalMs: 100 },
        );
        const [row] = await ctx.scratch.query<SessionRow>(
          'select status, phase, version from public.game_sessions where id = $1',
          [classroom.sessionId],
        );
        assert.deepEqual(row, { status: 'finished', phase: 'finished', version: finalVersion });

        const scores = await ctx.scratch.query<{ team_no: number; score: number }>(
          'select team_no, score from public.session_teams where session_id = $1 order by team_no',
          [classroom.sessionId],
        );
        assert.deepEqual(
          scores.map((r) => r.score),
          played.expectedScores,
          'stored scores',
        );

        const [totals] = await ctx.scratch.query<{
          n: string;
          right: string;
          points: string;
          damage: string;
        }>(
          `select count(*) as n,
                count(*) filter (where is_correct) as right,
                coalesce(sum(points_awarded), 0) as points,
                coalesce(sum(boss_damage), 0) as damage
           from public.answers where session_id = $1 and voided_at is null`,
          [classroom.sessionId],
        );
        assert.equal(Number(totals?.n), played.answers, 'stored answers');
        const expectedPoints = played.expectedScores.reduce((a, b) => a + b, 0);
        assert.equal(
          Number(totals?.points),
          expectedPoints,
          'points on the answers add up to the scores',
        );
        assert.equal(Number(totals?.right) * 10, expectedPoints, 'every right answer is worth 10');
        // The rows record the raw 10 per right boss answer; only the boss's HP stops at 0 (the boss can fall early and
        // all five questions still count, see docs/GDD.md).
        assert.equal(
          Number(totals?.damage),
          played.bossHits * 10,
          'boss damage recorded on the answers',
        );
        assert.equal(
          Math.max(0, 100 - Number(totals?.damage)),
          played.expectedBossHp,
          'and the HP those imply',
        );

        const [events] = await ctx.scratch.query<{ n: string; last: number }>(
          'select count(*) as n, max(version) as last from public.game_events where session_id = $1',
          [classroom.sessionId],
        );
        assert.ok(Number(events?.n) > 110, `only ${events?.n} audit events`);
        assert.equal(events?.last, finalVersion, 'the audit trail reaches the final version');
      },
    );

    await report.step('a finished lesson refuses further commands and answers', async () => {
      const ack = await classroom.command({
        type: 'advance',
        expectedVersion: classroom.teacher.version,
      });
      assert.equal(ack.ok, false, 'advance after the end must be refused');
      const result = await classroom.submit(1, 'A');
      assert.equal(result.ok, false, 'an answer after the end must be refused');
    });

    await report.step(
      'the server stayed healthy: no error in its log, write queue not degraded',
      async () => {
        const errors = server.lines.filter(
          (l) => ((l.json?.['level'] as number | undefined) ?? 0) >= 50,
        );
        assert.deepEqual(
          errors.map((l) => l.raw.slice(0, 200)),
          [],
        );
        assert.equal(classroom.teacherView.persistence, 'ok');
        assert.equal(
          classroom.throttled,
          0,
          'a teacher pressing at human speed is never told to slow down',
        );
        assert.ok(
          server.records(/stale/i).length === 0,
          'a stale snapshot was reported while only one server was running',
        );
      },
    );

    report.measure(
      'lesson: command to teacher screen (ms)',
      roundedSummary(summarize(classroom.timings.teacherSeesMs)),
    );
    report.measure(
      'lesson: command to projector (ms)',
      roundedSummary(summarize(classroom.timings.displaySeesMs)),
    );
    report.measure(
      'lesson: command to phone (ms)',
      roundedSummary(summarize(classroom.timings.scannerSeesMs)),
    );
    report.measure(
      'lesson: answer acknowledged (ms)',
      roundedSummary(summarize(classroom.timings.submitAckMs)),
    );
    report.measure('lesson: bytes the projector received', classroom.display.bytes);
  } finally {
    open.room?.close();
    await server.stop();
  }
}
