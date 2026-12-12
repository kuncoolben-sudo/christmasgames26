import assert from 'node:assert/strict';
import {
  SOCKET_TUNING,
  cardCodeForTeam,
  encodeCardPayload,
  type OptionKey,
  type ScanSubmitResult,
} from '@reindeer/shared';
import { ApiProxy } from '../lib/api-proxy';
import { Api, Classroom, Device } from '../lib/classroom';
import { TEACHER, WEB_ORIGIN } from '../lib/fixtures';
import { freePort } from '../lib/net';
import { PgProxy } from '../lib/pg-proxy';
import { startServer, type ServerProcess } from '../lib/proc';
import { waitFor } from '../lib/stats';
import type { Ctx } from './context';
import { awaitReconnect, deviceCounters, otherThan, settled, toOpenQuestion } from './helpers';

/**
 * A rolling deploy on Render is not "stop, then start": the new instance is started and made healthy, the router
 * moves NEW connections to it, and only then is the old one sent SIGTERM. For a while two instances run on one
 * database. This proves the two things that matter to a class:
 *
 *  1. the normal hand-over: the old instance writes everything it has BEFORE it lets a device go, so the devices
 *     that reconnect to the new instance find the lesson exactly where the old one left it, even when the database
 *     is slow;
 *  2. the abnormal overlap: a device that reached the new instance early made it load an older copy of the lesson,
 *     so the two instances now disagree. That is not repairable here (docs/DEPLOYMENT.md §6 says why and how to
 *     avoid it), but it must stay bounded: the database keeps one answer per team and question, the second
 *     instance's persistence does not get stuck "degraded" for ever, and it can still be stopped cleanly.
 */

const databaseUrlVia = (ctx: Ctx, port: number): string => {
  const url = new URL(ctx.scratch.url);
  url.hostname = '127.0.0.1';
  url.port = String(port);
  return url.toString();
};

const submitVia = (scanner: Device, teamNo: number, option: OptionKey): Promise<ScanSubmitResult> =>
  scanner.ack<ScanSubmitResult>('scan:submit', {
    payload: encodeCardPayload(cardCodeForTeam(teamNo)),
    option,
  });

export async function deployOverlap(ctx: Ctx): Promise<void> {
  const { report } = ctx;
  const servers: ServerProcess[] = [];
  const devices: Device[] = [];
  const rooms: Classroom[] = [];
  const databaseLine = new PgProxy({
    upstreamHost: ctx.scratch.host,
    upstreamPort: ctx.scratch.port,
  });
  const front = new ApiProxy({ host: '127.0.0.1', port: 1 });
  const launch = async (
    database: 'slow' | 'direct',
  ): Promise<{ server: ServerProcess; port: number }> => {
    const port = await freePort();
    const env =
      database === 'slow'
        ? ctx.serverEnv({
            PORT: String(port),
            DATABASE_URL: databaseUrlVia(ctx, databaseLine.port),
            DATABASE_SSL: 'disable',
          })
        : ctx.serverEnv({ PORT: String(port) });
    const server = await startServer(env);
    servers.push(server);
    return { server, port };
  };

  try {
    await databaseLine.start();
    await front.start();

    // ---- 1. the normal hand-over -----------------------------------------------------------------------------------

    // Instance A is the one the class is using; its database line is slow (every packet is held back a moment), so
    // its write-behind queue is still busy when the deploy comes.
    const a = await launch('slow');
    front.retarget({ host: '127.0.0.1', port: a.port });
    const api = new Api(front.url, WEB_ORIGIN);
    const open: { room: Classroom | null } = { room: null };

    await report.step(
      'a class is part-way through a question on instance A, and the database is up to date',
      async () => {
        const room = await Classroom.open(api, TEACHER, {
          title: 'Overlap',
          device: { transports: [...SOCKET_TUNING.transports] },
        });
        open.room = room;
        rooms.push(room);
        await toOpenQuestion(room, null);
        const correct = room.teacherView.activeQuestion?.correct;
        assert.ok(correct, 'a question is open');
        assert.equal((await submit(room, 1, correct)).ok, true);
        await waitForDatabase(ctx, room, room.teacher.version);
      },
    );
    const room = open.room;
    assert.ok(room, 'the classroom is open');

    const b = await launch('direct');
    await report.step(
      'instance B starts and is healthy; the router sends new connections to it',
      async () => {
        const response = await fetch(`http://127.0.0.1:${b.port}/api/ready`);
        assert.equal(response.status, 200, 'B is ready before the router switches');
        front.retarget({ host: '127.0.0.1', port: b.port });
      },
    );

    let seen = 0;
    await report.step(
      'the last answers of the lesson are accepted by A and the very next thing is SIGTERM',
      async () => {
        databaseLinePace(databaseLine, 30);
        const correct = room.teacherView.activeQuestion?.correct;
        assert.ok(correct);
        for (const [teamNo, option] of [
          [2, otherThan(correct)],
          [3, correct],
          [4, correct],
        ] as const) {
          const result = await submit(room, teamNo, option);
          assert.equal(result.ok, true, `team ${teamNo}: ${JSON.stringify(result)}`);
        }
        seen = await settled(room);
        const stored = await storedVersion(ctx, room);
        assert.ok(
          (stored ?? -1) < seen,
          `the slow database must still be behind (stored v${String(stored)}, shown v${seen}), or this proves nothing`,
        );
        report.measure(
          'overlap: versions the database was behind when SIGTERM was sent',
          seen - (stored ?? 0),
        );
      },
    );

    const before = deviceCounters(room);
    await report.step(
      'A (SIGTERM) writes to the database first and lets the devices go afterwards, within 10 s',
      async () => {
        const exit = await a.server.stop('SIGTERM');
        assert.equal(exit.code, 0, a.server.tail());
        assert.ok(exit.ms < 10_000, `shutdown took ${exit.ms} ms`);
        report.measure('overlap: A, SIGTERM to exit with a slow database (ms)', exit.ms);
        assert.equal(
          a.server.records(/could not be written/i).length,
          0,
          'A reported unwritten changes',
        );
        databaseLinePace(databaseLine, 0);
        assert.equal(
          await storedVersion(ctx, room),
          seen,
          'the database holds the last version the class saw',
        );
      },
    );

    await report.step(
      'the devices reconnect to B and find the lesson exactly where A left it',
      async () => {
        const ms = await awaitReconnect(room, before);
        report.measure('overlap: devices back on B after A was stopped (ms)', ms);
        for (const device of room.devices)
          assert.equal(device.version, seen, `${device.role} is at the version A showed last`);
        const answers = room.teacherView.activeQuestion?.answers ?? [];
        assert.deepEqual(
          answers.slice(0, 4).map((x) => x.option !== null),
          [true, true, true, true],
          'every answer A accepted is still there',
        );
        assert.equal(room.teacherView.persistence, 'ok');
        const again = await submit(
          room,
          3,
          otherThan(room.teacherView.activeQuestion?.correct ?? 'A'),
        );
        assert.equal(again.ok, false);
        if (!again.ok)
          assert.equal(
            again.error.code,
            'DUPLICATE_ANSWER',
            'a team that answered on A cannot answer again on B',
          );
        assert.equal(b.server.records(/persisting session failed/i).length, 0);
      },
    );

    await report.step('the lesson carries on on B and what B accepts is written', async () => {
      const correct = room.teacherView.activeQuestion?.correct;
      assert.ok(correct);
      for (let teamNo = 5; teamNo <= 8; teamNo += 1)
        assert.equal((await submit(room, teamNo, correct)).ok, true);
      await toOpenQuestion(
        room,
        `${room.teacherView.flow.question?.activity ?? ''}:${String(room.teacherView.flow.question?.index ?? '')}`,
      );
      const version = await settled(room);
      await waitForDatabase(ctx, room, version);
      assert.equal(room.teacherView.persistence, 'ok');
    });

    // ---- 2. the abnormal overlap -----------------------------------------------------------------------------------

    await report.step(
      'a second instance C comes up while B still serves the class, and one device reconnects to C',
      async () => {
        const c = await launch('direct');
        const login = room.teacherToken;
        const scannerCode = await api.pairingCode(login, room.sessionId, 'scanner');
        const grant = await api.redeem(scannerCode);
        const options = { transports: [...SOCKET_TUNING.transports], origin: WEB_ORIGIN };
        const teacherOnC = new Device(
          'teacher',
          `http://127.0.0.1:${c.port}`,
          { token: login, sessionId: room.sessionId },
          options,
        );
        const scannerOnC = new Device(
          'scanner',
          `http://127.0.0.1:${c.port}`,
          { token: grant.token },
          options,
        );
        devices.push(teacherOnC, scannerOnC);
        await Promise.all([teacherOnC.connect(), scannerOnC.connect()]);
        assert.equal(
          teacherOnC.version,
          room.teacher.version,
          'C loaded the lesson as B has it right now',
        );
        overlapState.c = c.server;
        overlapState.teacherOnC = teacherOnC;
        overlapState.scannerOnC = scannerOnC;
      },
    );
    const { c: serverC, teacherOnC, scannerOnC } = overlapState;
    assert.ok(serverC && teacherOnC && scannerOnC);

    await report.step(
      'team 9 answers on B; then the same team answers the same question on C, which has not heard of it',
      async () => {
        const correct = room.teacherView.activeQuestion?.correct;
        assert.ok(correct);
        assert.equal((await submit(room, 9, correct)).ok, true, 'B accepts team 9');
        await waitFor(
          async () => (await liveAnswers(ctx, room, 9)) === 1,
          'the answer of team 9 to be stored',
          {
            timeoutMs: 10_000,
            intervalMs: 20,
          },
        );
        const second = await submitVia(scannerOnC, 9, otherThan(correct));
        assert.equal(
          second.ok,
          true,
          'C does not know better: it accepts the answer as the first from team 9',
        );
      },
    );

    await report.step(
      'the database keeps ONE answer for team 9; C logs the refusal and its persistence does not get stuck',
      async () => {
        await waitFor(
          () => serverC.records(/dropped an answer change/i).length > 0,
          'C to meet the unique index and drop the change',
          { timeoutMs: 15_000, intervalMs: 50 },
        );
        assert.equal(
          await liveAnswers(ctx, room, 9),
          1,
          'one live answer for team 9 in the database',
        );
        const [row] = await ctx.scratch.query<{ selected_option: string }>(
          `select a.selected_option from public.answers a join public.session_teams t on t.id = a.team_id
          where a.session_id = $1 and t.team_no = 9 and a.voided_at is null`,
          [room.sessionId],
        );
        assert.equal(
          row?.selected_option,
          room.teacherView.activeQuestion?.correct,
          'the stored answer is the one B accepted first',
        );

        const dropped = serverC.records(/dropped an answer change/i)[0];
        assert.equal(dropped?.['level'], 50, 'logged as an error: an operator must look at it');
        assert.ok(
          !JSON.stringify(dropped).includes('selected'),
          'the log names ids, never the option',
        );

        // the queue is not wedged: C goes on writing what its own devices do
        const advance = await teacherOnC.ack<{ ok: boolean }>('teacher:command', { type: 'pause' });
        assert.equal(advance.ok, true);
        await waitFor(
          async () => {
            const events = await ctx.scratch.query<{ type: string }>(
              "select type from public.game_events where session_id = $1 and type = 'paused'",
              [room.sessionId],
            );
            return events.length > 0;
          },
          "C's next change to reach the database",
          { timeoutMs: 10_000, intervalMs: 50 },
        );
        assert.equal(
          teacherOnC.view?.role === 'teacher' ? teacherOnC.view.persistence : null,
          'ok',
          "C's teacher is not told 'saving problem'",
        );
        assert.equal(
          serverC.records(/persisting session failed/i).length,
          0,
          'C never retried a batch for ever',
        );
        assert.equal(serverC.records(/persistence degraded/i).length, 0);
        assert.equal(room.teacherView.persistence, 'ok');
      },
    );

    await report.step(
      'C can be stopped cleanly (nothing is left unwritten) and the class is untouched',
      async () => {
        const exit = await serverC.stop('SIGTERM');
        assert.equal(exit.code, 0, serverC.tail());
        assert.ok(exit.ms < 5_000, `C took ${exit.ms} ms to stop`);
        report.measure('overlap: C, SIGTERM to exit after meeting a refused write (ms)', exit.ms);
        assert.equal(await liveAnswers(ctx, room, 9), 1);
      },
    );
  } finally {
    for (const device of devices) device.close();
    for (const classroom of rooms) classroom.close();
    for (const server of servers) await server.stop().catch(() => undefined);
    await front.stop().catch(() => undefined);
    await databaseLine.down().catch(() => undefined);
  }
}

/** Shared between the steps of part 2 (they run in sequence; this only avoids a pile of `let`s). */
const overlapState: {
  c: ServerProcess | null;
  teacherOnC: Device | null;
  scannerOnC: Device | null;
} = {
  c: null,
  teacherOnC: null,
  scannerOnC: null,
};

const submit = (room: Classroom, teamNo: number, option: OptionKey): Promise<ScanSubmitResult> =>
  room.submit(teamNo, option);

/** Every packet to and from the database is held back this long (a database far away, or a pooler that is busy). */
function databaseLinePace(line: PgProxy, ms: number): void {
  line.latencyMs = ms;
}

async function storedVersion(ctx: Ctx, room: Classroom): Promise<number | undefined> {
  const [row] = await ctx.scratch.query<{ version: number }>(
    'select version from public.game_sessions where id = $1',
    [room.sessionId],
  );
  return row?.version;
}

async function waitForDatabase(ctx: Ctx, room: Classroom, version: number): Promise<void> {
  await waitFor(
    async () => (await storedVersion(ctx, room)) === version,
    `the database to hold version ${version}`,
    {
      timeoutMs: 10_000,
      intervalMs: 10,
    },
  );
}

async function liveAnswers(ctx: Ctx, room: Classroom, teamNo: number): Promise<number> {
  const [row] = await ctx.scratch.query<{ n: string }>(
    `select count(*) as n from public.answers a join public.session_teams t on t.id = a.team_id
      where a.session_id = $1 and t.team_no = $2 and a.voided_at is null`,
    [room.sessionId, teamNo],
  );
  return Number(row?.n);
}
