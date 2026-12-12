import assert from 'node:assert/strict';
import { SOCKET_TUNING, type OptionKey } from '@reindeer/shared';
import { Api, Classroom } from '../lib/classroom';
import { TEACHER, WEB_ORIGIN } from '../lib/fixtures';
import { freePort } from '../lib/net';
import { startServer, type ServerProcess } from '../lib/proc';
import { waitFor } from '../lib/stats';
import type { Ctx } from './context';
import { awaitReconnect, deviceCounters, otherThan, settled, toOpenQuestion } from './helpers';

/**
 * Render replaces the game server on every deploy and restarts it when it crashes. This proves what a class sees
 * and what the database keeps: SIGTERM (a deploy) loses nothing and the screens come back by themselves; SIGKILL
 * (a crash, no chance to flush) may lose the last write but never counts an answer twice and never leaves the
 * lesson unplayable.
 */
export async function restarts(ctx: Ctx): Promise<void> {
  const { report } = ctx;
  const port = await freePort();
  const env = () => ctx.serverEnv({ PORT: String(port) });
  const servers: ServerProcess[] = [];
  const launch = async (): Promise<ServerProcess> => {
    const server = await startServer(env());
    servers.push(server);
    return server;
  };
  const open: { room: Classroom | null } = { room: null };
  let server = await launch();

  try {
    const api = new Api(server.url, WEB_ORIGIN);
    let questionId = '';
    let seenVersion = 0;

    await report.step(
      'a class is part-way through a question: three screens, four teams have answered',
      async () => {
        const room = await Classroom.open(api, TEACHER, {
          title: 'Restarts',
          device: { transports: [...SOCKET_TUNING.transports] },
        });
        open.room = room;
        questionId = await toOpenQuestion(room, null);
        const correct = room.teacherView.activeQuestion?.correct;
        assert.ok(correct, 'the teacher sees the key');
        for (const [teamNo, option] of [
          [1, correct],
          [2, otherThan(correct)],
          [3, correct],
          [4, otherThan(correct)],
        ] as const) {
          const result = await room.submit(teamNo, option);
          assert.equal(result.ok, true, `team ${teamNo}: ${JSON.stringify(result)}`);
        }
        seenVersion = await settled(room);
      },
    );
    const room = open.room;
    assert.ok(room, 'the classroom is open');

    await report.step(
      'SIGTERM (a deploy): exits 0 within 10 s, and the database already holds every answer',
      async () => {
        const exit = await server.stop('SIGTERM');
        assert.equal(exit.code, 0, server.tail());
        assert.ok(exit.ms < 10_000, `shutdown took ${exit.ms} ms`);
        report.measure('SIGTERM: time to exit (ms)', exit.ms);

        const [row] = await ctx.scratch.query<{ version: number }>(
          'select version from public.game_sessions where id = $1',
          [room.sessionId],
        );
        assert.equal(
          row?.version,
          seenVersion,
          'the stored version is the last one the screens showed',
        );
        const stored = await ctx.scratch.query<{
          team_no: number;
          selected_option: string;
          points_awarded: number;
        }>(
          `select t.team_no, a.selected_option, a.points_awarded
           from public.answers a join public.session_teams t on t.id = a.team_id
          where a.session_id = $1 and a.voided_at is null order by t.team_no`,
          [room.sessionId],
        );
        assert.deepEqual(
          stored.map((r) => r.team_no),
          [1, 2, 3, 4],
        );
        assert.deepEqual(
          stored.map((r) => r.points_awarded),
          [10, 0, 10, 0],
        );
        assert.ok(server.records(/shutting down/i).length > 0, 'it logged why it was stopping');
      },
    );

    await report.step(
      'the new server picks the lesson up where it stopped, and the screens reconnect by themselves',
      async () => {
        const before = deviceCounters(room);
        server = await launch();
        const ms = await awaitReconnect(room, before);
        report.measure('SIGTERM: devices back after the new server was listening (ms)', ms);
        for (const device of room.devices)
          assert.equal(device.version, seenVersion, `${device.role} version`);
        const answers = room.teacherView.activeQuestion?.answers ?? [];
        assert.deepEqual(
          answers.slice(0, 4).map((a) => a.option !== null),
          [true, true, true, true],
        );
        assert.deepEqual(
          answers.slice(4).map((a) => a.option),
          Array.from({ length: 6 }, () => null),
        );
        assert.deepEqual(
          room.teacherView.teams.slice(0, 4).map((t) => t.score),
          [10, 0, 10, 0],
        );
        assert.equal(room.teacherView.persistence, 'ok');
      },
    );

    await report.step(
      'a team that already answered is still refused after the restart, and told what it sent',
      async () => {
        const first = room.teacherView.activeQuestion?.answers[0]?.option;
        assert.ok(first, 'team 1 answered before the restart');
        const again = await room.submit(1, otherThan(first));
        assert.equal(again.ok, false);
        if (again.ok) return;
        assert.equal(again.error.code, 'DUPLICATE_ANSWER');
        assert.equal(
          again.recordedOption,
          first,
          'the phone is told the letter the server already holds',
        );
        assert.equal(room.teacherView.teams[0]?.score, 10, 'and the score did not move');
      },
    );

    await report.step(
      'the lesson carries on: the other teams answer, the next question opens, scores add up',
      async () => {
        const correct = room.teacherView.activeQuestion?.correct;
        assert.ok(correct);
        for (let teamNo = 5; teamNo <= 9; teamNo += 1) {
          const result = await room.submit(teamNo, teamNo % 2 === 0 ? correct : otherThan(correct));
          assert.equal(result.ok, true, `team ${teamNo}: ${JSON.stringify(result)}`);
        }
        questionId = await toOpenQuestion(room, questionId);
        // teams 6 and 8 were right on the first question
        assert.deepEqual(
          room.teacherView.teams.map((t) => t.score),
          [10, 0, 10, 0, 0, 10, 0, 10, 0, 0],
        );
      },
    );

    const dbVersion = async (): Promise<number | undefined> => {
      const [row] = await ctx.scratch.query<{ version: number }>(
        'select version from public.game_sessions where id = $1',
        [room.sessionId],
      );
      return row?.version;
    };

    await report.step(
      'SIGKILL (a crash) once the write queue has caught up: nothing is lost, nobody answers again',
      async () => {
        const correct = room.teacherView.activeQuestion?.correct;
        assert.ok(correct);
        const sent: Array<[number, OptionKey]> = [
          [1, correct],
          [2, otherThan(correct)],
          [3, correct],
        ];
        for (const [teamNo, option] of sent) {
          const result = await room.submit(teamNo, option);
          assert.equal(result.ok, true, `team ${teamNo}: ${JSON.stringify(result)}`);
        }
        const seen = await settled(room);
        const started = Date.now();
        await waitFor(
          async () => (await dbVersion()) === seen,
          `the database to hold version ${seen}`,
          {
            timeoutMs: 10_000,
            intervalMs: 5,
          },
        );
        report.measure('write lag: last answer acknowledged to stored (ms)', Date.now() - started);

        const before = deviceCounters(room);
        const exit = await server.stop('SIGKILL');
        assert.equal(exit.signal, 'SIGKILL');
        server = await launch();
        await awaitReconnect(room, before);
        for (const device of room.devices)
          assert.equal(device.version, seen, `${device.role} is back at the last version`);

        for (const [teamNo, option] of sent) {
          const again = await room.submit(teamNo, option);
          assert.equal(again.ok, false, `team ${teamNo} had to answer again: its answer was lost`);
          if (again.ok) continue;
          assert.equal(again.error.code, 'DUPLICATE_ANSWER');
          assert.equal(again.recordedOption, option);
        }
        assert.deepEqual(
          room.teacherView.teams.slice(0, 4).map((t) => t.score),
          [20, 0, 20, 0],
        );
      },
    );

    await report.step(
      'SIGKILL straight after a burst of work: the lesson comes back consistent and counts nobody twice',
      async () => {
        const correct = room.teacherView.activeQuestion?.correct;
        assert.ok(correct);
        for (let teamNo = 4; teamNo <= 9; teamNo += 1) {
          const result = await room.submit(teamNo, teamNo % 2 === 0 ? correct : otherThan(correct));
          assert.equal(result.ok, true, `team ${teamNo}: ${JSON.stringify(result)}`);
        }
        await room.advance();
        await room.advance();
        const seen = room.teacher.version;
        const before = deviceCounters(room);
        await server.stop('SIGKILL');

        server = await launch();
        await awaitReconnect(room, before);
        const versions = new Set(room.devices.map((d) => d.version));
        assert.equal(versions.size, 1, 'the three screens agree on one version again');
        const after = room.teacher.version;
        report.measure(
          'SIGKILL straight after a burst: versions taken back',
          Math.max(0, seen - after),
        );
        assert.ok(
          after <= seen,
          `the server came back ahead of what it had shown (${after} > ${seen})`,
        );
        assert.equal(room.teacherView.persistence, 'ok');
        assert.ok(
          room.teacherView.allowedCommands.includes('advance'),
          'the teacher can press Next step again',
        );
      },
    );

    await report.step(
      'the lesson still finishes after two restarts and a crash, and every number reconciles',
      async () => {
        for (let i = 0; i < 200 && room.teacherView.flow.phase !== 'finished'; i += 1)
          await room.advance();
        assert.equal(room.teacherView.flow.phase, 'finished');

        const finalVersion = await settled(room);
        await waitFor(
          async () => (await dbVersion()) === finalVersion,
          'the database to hold the final version',
          {
            timeoutMs: 15_000,
            intervalMs: 100,
          },
        );
        const stored = await ctx.scratch.query<{
          team_no: number;
          score: number;
          correct_count: number;
          points: string;
          right: string;
        }>(
          `select t.team_no, t.score, t.correct_count,
                coalesce(sum(a.points_awarded) filter (where a.voided_at is null), 0) as points,
                count(*) filter (where a.voided_at is null and a.is_correct) as right
           from public.session_teams t left join public.answers a on a.team_id = t.id
          where t.session_id = $1 group by t.team_no, t.score, t.correct_count order by t.team_no`,
          [room.sessionId],
        );
        assert.equal(stored.length, 10);
        for (const row of stored) {
          assert.equal(
            row.score,
            Number(row.points),
            `team ${row.team_no}: score is the sum of its live answers`,
          );
          assert.equal(
            row.correct_count,
            Number(row.right),
            `team ${row.team_no}: right-answer count`,
          );
        }
        assert.deepEqual(
          stored.map((r) => r.score),
          room.teacherView.teams.map((t) => t.score),
          'database equals screen',
        );
        assert.deepEqual(
          room.displayView.teams.map((t) => t.score),
          room.teacherView.teams.map((t) => t.score),
        );
        const [damage] = await ctx.scratch.query<{ d: string }>(
          'select coalesce(sum(boss_damage), 0) as d from public.answers where session_id = $1 and voided_at is null',
          [room.sessionId],
        );
        assert.equal(
          room.teacherView.boss.hp,
          Math.max(0, 100 - Number(damage?.d)),
          'boss HP follows the recorded damage',
        );
      },
    );
  } finally {
    open.room?.close();
    for (const s of servers) await s.stop().catch(() => undefined);
  }
}
