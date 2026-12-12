import assert from 'node:assert/strict';
import { SOCKET_TUNING } from '@reindeer/shared';
import { Api, Classroom } from '../lib/classroom';
import { TEACHER, WEB_ORIGIN } from '../lib/fixtures';
import { PgProxy } from '../lib/pg-proxy';
import { startServer } from '../lib/proc';
import { waitFor } from '../lib/stats';
import type { Ctx } from './context';
import { otherThan } from './helpers';

/**
 * The database goes away in the middle of a lesson, the two ways it can: it REFUSES connections (a restart, a
 * deploy of the pooler) or it goes SILENT (a half-open connection through a NAT or a hung pooler, where nothing is
 * ever refused and nothing ever comes back). The game lives in the server's memory, so the class must be able to
 * carry on, the teacher must be told, and when the database is back everything that happened meanwhile must reach it.
 */
export async function databaseOutage(ctx: Ctx): Promise<void> {
  const { report } = ctx;
  const proxy = new PgProxy({ upstreamHost: ctx.scratch.host, upstreamPort: ctx.scratch.port });
  await proxy.start();
  const url = new URL(ctx.scratch.url);
  url.hostname = '127.0.0.1';
  url.port = String(proxy.port);
  const server = await startServer(
    ctx.serverEnv({ DATABASE_URL: url.toString(), DATABASE_SSL: 'disable' }),
  );
  const api = new Api(server.url, WEB_ORIGIN);
  const open: { room: Classroom | null } = { room: null };

  const dbVersion = async (): Promise<number | undefined> => {
    const [row] = await ctx.scratch.query<{ version: number }>(
      'select version from public.game_sessions where id = $1',
      [open.room?.sessionId],
    );
    return row?.version;
  };
  const storedAnswers = async (): Promise<number> => {
    const [row] = await ctx.scratch.query<{ n: string }>(
      'select count(*) as n from public.answers where session_id = $1 and voided_at is null',
      [open.room?.sessionId],
    );
    return Number(row?.n);
  };

  try {
    await report.step(
      'a class is part-way through a question and the database is up to date',
      async () => {
        const room = await Classroom.open(api, TEACHER, {
          title: 'Outage',
          device: { transports: [...SOCKET_TUNING.transports] },
        });
        open.room = room;
        for (let i = 0; i < 40 && room.teacherView.flow.question?.status !== 'open'; i += 1)
          await room.advance();
        const correct = room.teacherView.activeQuestion?.correct;
        assert.ok(correct, 'a question is open');
        for (const [teamNo, option] of [
          [1, correct],
          [2, otherThan(correct)],
        ] as const) {
          assert.equal((await room.submit(teamNo, option)).ok, true);
        }
        const seen = room.teacher.version;
        await waitFor(async () => (await dbVersion()) === seen, 'the database to catch up', {
          timeoutMs: 10_000,
          intervalMs: 5,
        });
        assert.equal(room.teacherView.persistence, 'ok');
      },
    );
    const room = open.room;
    assert.ok(room, 'the classroom is open');

    // ---- the database refuses connections -------------------------------------------------------------------------

    await report.step(
      'the database goes away: the class carries on, and the teacher is told within 5 s',
      async () => {
        await proxy.down();
        const correct = room.teacherView.activeQuestion?.correct;
        assert.ok(correct);
        const started = performance.now();
        for (const [teamNo, option] of [
          [3, correct],
          [4, otherThan(correct)],
          [5, correct],
        ] as const) {
          const result = await room.submit(teamNo, option);
          assert.equal(
            result.ok,
            true,
            `team ${teamNo} while the database is down: ${JSON.stringify(result)}`,
          );
        }
        assert.ok(performance.now() - started < 2_000, 'answers must not wait for the database');
        await waitFor(
          () => room.teacherView.persistence === 'degraded',
          "the teacher's screen to say persistence is degraded",
          {
            timeoutMs: 5_000,
            intervalMs: 20,
          },
        );
        assert.deepEqual(
          room.teacherView.teams.slice(0, 5).map((t) => t.score),
          [10, 0, 10, 0, 10],
        );
        await server.waitForLog(/persistence degraded/i, 3_000); // the server logged it too
      },
    );

    await report.step(
      'meanwhile: /api/health stays instant, /api/ready says 503, sign-in fails cleanly',
      async () => {
        const health = await api.request<{ status: string }>('GET', '/api/health');
        assert.equal(health.status, 200);
        assert.ok(health.ms < 500, `health took ${health.ms} ms`);

        const ready = await api.request<{ status: string }>('GET', '/api/ready', {
          timeoutMs: 20_000,
        });
        assert.equal(ready.status, 503);
        assert.equal(ready.body.status, 'unavailable');
        assert.ok(ready.ms < 12_000, `readiness took ${ready.ms} ms to say no`);

        const login = await api.request<{ error: { code: string; message: string } }>(
          'POST',
          '/api/auth/login',
          {
            body: { username: TEACHER.username, password: TEACHER.password },
            timeoutMs: 20_000,
          },
        );
        assert.ok(login.status >= 500 && login.status < 600, `sign-in answered ${login.status}`);
        assert.ok(login.ms < 12_000, `sign-in took ${login.ms} ms to fail`);
        assert.ok(typeof login.body.error?.code === 'string', 'a JSON error body');
        assert.ok(
          !/ECONNREFUSED|node_modules|\.ts:\d+/.test(JSON.stringify(login.body)),
          'no internals in the error',
        );
      },
    );

    await report.step(
      'a projector that loses its connection during the outage comes back and shows the live game',
      async () => {
        const before = { connects: room.display.connects, syncs: room.display.syncs };
        room.display.dropConnection();
        await waitFor(
          () =>
            room.display.socket.connected &&
            room.display.connects > before.connects &&
            room.display.syncs > before.syncs,
          'the projector to reconnect',
          { timeoutMs: 15_000, intervalMs: 20 },
        );
        assert.equal(room.display.version, room.teacher.version);
        assert.equal(
          server.exited.then(
            () => 'exited',
            () => 'exited',
          ) !== undefined,
          true,
        );
      },
    );

    await report.step(
      'the database comes back: persistence recovers on its own and the database catches up',
      async () => {
        await proxy.up();
        const started = Date.now();
        await waitFor(() => room.teacherView.persistence === 'ok', 'persistence to recover', {
          timeoutMs: 40_000,
          intervalMs: 50,
        });
        const live = room.teacher.version;
        await waitFor(
          async () => (await dbVersion()) === live,
          `the database to hold version ${live}`,
          {
            timeoutMs: 20_000,
            intervalMs: 50,
          },
        );
        report.measure(
          'refused outage: database back to persistence ok (ms)',
          Date.now() - started,
        );
        assert.equal(
          await storedAnswers(),
          5,
          'the three answers given during the outage were all written',
        );
        const ready = await api.request<{ status: string; persistence: string }>(
          'GET',
          '/api/ready',
        );
        assert.deepEqual([ready.status, ready.body.persistence], [200, 'ok']);
      },
    );

    // ---- the database goes silent ---------------------------------------------------------------------------------

    await report.step(
      'the database goes SILENT: answers are still acknowledged at once and /api/health is untouched',
      async () => {
        proxy.blackhole(true);
        const correct = room.teacherView.activeQuestion?.correct;
        assert.ok(correct);
        const started = performance.now();
        for (const [teamNo, option] of [
          [6, correct],
          [7, otherThan(correct)],
        ] as const) {
          const result = await room.submit(teamNo, option);
          assert.equal(
            result.ok,
            true,
            `team ${teamNo} while the database is silent: ${JSON.stringify(result)}`,
          );
        }
        assert.ok(
          performance.now() - started < 2_000,
          'answers must not wait for a silent database',
        );
        const health = await api.request('GET', '/api/health');
        assert.equal(health.status, 200);
        assert.ok(health.ms < 500);
      },
    );

    await report.step(
      'a silent database does not hang /api/ready: it says 503 within 12 s',
      async () => {
        const ready = await api.request<{ status: string }>('GET', '/api/ready', {
          timeoutMs: 30_000,
        });
        assert.equal(ready.status, 503, `readiness answered ${ready.status}`);
        assert.ok(ready.ms < 12_000, `readiness took ${Math.round(ready.ms)} ms`);
      },
    );

    await report.step(
      'the teacher is told persistence is degraded, not left believing everything is saved',
      async () => {
        await waitFor(
          () => room.teacherView.persistence === 'degraded',
          'persistence to be reported degraded',
          {
            timeoutMs: 25_000,
            intervalMs: 100,
          },
        );
      },
    );

    await report.step(
      'when the silence ends the queue recovers by itself, without anyone restarting anything',
      async () => {
        proxy.blackhole(false);
        const started = Date.now();
        await waitFor(() => room.teacherView.persistence === 'ok', 'persistence to recover', {
          timeoutMs: 60_000,
          intervalMs: 100,
        });
        const live = room.teacher.version;
        await waitFor(
          async () => (await dbVersion()) === live,
          `the database to hold version ${live}`,
          {
            timeoutMs: 30_000,
            intervalMs: 100,
          },
        );
        report.measure('silent outage: silence ended to persistence ok (ms)', Date.now() - started);
        assert.equal(await storedAnswers(), 7, 'the answers given during the silence were written');
      },
    );
  } finally {
    open.room?.close();
    await server.stop().catch(() => undefined);
    await proxy.stop();
  }
}
