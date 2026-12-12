import assert from 'node:assert/strict';
import { SOCKET_TUNING } from '@reindeer/shared';
import { Api, Classroom, Device, playLesson } from '../lib/classroom';
import { ApiProxy, type WebSocketMode } from '../lib/api-proxy';
import { TEACHER, WEB_ORIGIN } from '../lib/fixtures';
import { startServer } from '../lib/proc';
import { roundedSummary, sleep, summarize, waitFor } from '../lib/stats';
import type { Ctx } from './context';

const CONDITIONS: Array<{ mode: WebSocketMode; title: string }> = [
  { mode: 'pass', title: 'a normal network, where WebSockets work' },
  { mode: 'refuse', title: 'a school network whose proxy refuses WebSockets (403)' },
  { mode: 'hang', title: 'a school firewall that silently drops WebSockets' },
];

/**
 * Classroom Wi-Fi often does not let WebSockets through. The web app therefore opens every connection on long-polling
 * (which is plain HTTP) and upgrades to WebSocket when the network allows it; Socket.IO does NOT fall back from a
 * WebSocket that fails to open, so the order matters (docs/REALTIME_PROTOCOL.md §6). This drives the three devices
 * through a proxy that behaves like each kind of network, with the transport policy the web app ships, and checks the
 * lesson works the same on all of them.
 */
export async function transportFallback(ctx: Ctx): Promise<void> {
  const { report } = ctx;
  const server = await startServer(ctx.serverEnv());
  const proxy = new ApiProxy({ host: '127.0.0.1', port: server.port });
  await proxy.start();
  const api = new Api(proxy.url, WEB_ORIGIN);
  const device = { transports: [...SOCKET_TUNING.transports] };

  try {
    for (const { mode, title } of CONDITIONS) {
      await report.step(
        `on ${title}: all three devices connect and a 20-step lesson comes out right`,
        async () => {
          proxy.webSocketMode = mode;
          const seen = { ...proxy.upgrades };
          const room = await Classroom.open(api, TEACHER, { title: `Transport ${mode}`, device });
          try {
            if (mode === 'pass') {
              await waitFor(
                () => room.devices.every((d) => d.transport === 'websocket'),
                'every device to upgrade to websocket',
                { timeoutMs: 8_000 },
              );
            } else {
              // Give the upgrade attempt time to be made and to fail, then confirm nobody was left without a connection.
              await waitFor(
                () =>
                  mode === 'refuse'
                    ? proxy.upgrades.refused > seen.refused
                    : proxy.upgrades.hung > seen.hung,
                'the devices to try to upgrade (otherwise this proves nothing)',
                { timeoutMs: 8_000 },
              );
              await sleep(500);
              assert.deepEqual(
                room.devices.map((d) => d.transport),
                ['polling', 'polling', 'polling'],
              );
              assert.ok(
                room.devices.every((d) => d.socket.connected),
                'every device is still connected',
              );
            }
            const outcome = await playLesson(room, { maxSteps: 20, submitGapMs: 60 });
            assert.equal(outcome.steps, 20);
            assert.ok(outcome.answers > 0, 'the 20 steps included questions');
            assert.deepEqual(
              room.teacherView.teams.map((t) => t.score),
              outcome.expectedScores,
            );
            assert.equal(room.teacherView.version, room.displayView.version);
            assert.equal(room.teacherView.version, room.scannerView.version);
            assert.equal(room.throttled, 0);
            report.measure(
              `transport ${mode}: command to projector (ms)`,
              roundedSummary(summarize(room.timings.displaySeesMs)),
            );
            report.measure(
              `transport ${mode}: answer acknowledged (ms)`,
              roundedSummary(summarize(room.timings.submitAckMs)),
            );
          } finally {
            room.close();
          }
        },
      );
    }

    await report.step(
      'the network starts blocking WebSockets mid-lesson: the screens come back on long-polling and play on',
      async () => {
        proxy.webSocketMode = 'pass';
        const room = await Classroom.open(api, TEACHER, { title: 'Transport mid-lesson', device });
        try {
          await waitFor(
            () => room.devices.every((d) => d.transport === 'websocket'),
            'every device on websocket',
            {
              timeoutMs: 8_000,
            },
          );
          await playLesson(room, { maxSteps: 6 });
          const before = room.devices.map((d) => ({ connects: d.connects, syncs: d.syncs }));
          const seenVersion = room.teacher.version;

          proxy.webSocketMode = 'refuse';
          proxy.sever(); // the existing sockets die with the old network
          await waitFor(
            () =>
              room.devices.every(
                (d, i) =>
                  d.socket.connected &&
                  d.connects > (before[i]?.connects ?? 0) &&
                  d.syncs > (before[i]?.syncs ?? 0),
              ),
            'all three devices to reconnect',
            { timeoutMs: 20_000 },
          );
          assert.deepEqual(
            room.devices.map((d) => d.transport),
            ['polling', 'polling', 'polling'],
          );
          for (const d of room.devices)
            assert.equal(d.version, seenVersion, `${d.role} is back at the last version`);
          await room.advance();
          assert.equal(room.teacher.version, seenVersion + 1);
        } finally {
          room.close();
        }
      },
    );

    // The reason the policy is what it is: a WebSocket-first client does not come back from a refused WebSocket. Kept as
    // a measurement, not an assertion: if a later Socket.IO release changes this, the number changes and the docs can be
    // revisited, without a red build.
    proxy.webSocketMode = 'refuse';
    const control = await controlRun(api, ctx);
    report.measure('control: a WebSocket-first client behind that same refusing proxy', control);
  } finally {
    await proxy.stop();
    await server.stop();
  }
}

async function controlRun(api: Api, ctx: Ctx): Promise<string> {
  const login = await api.login(TEACHER.username, TEACHER.password);
  const session = await api.createSession(login.token, 'Transport control');
  const code = await api.pairingCode(login.token, session.id, 'display');
  const grant = await api.redeem(code);
  const old = new Device(
    'display',
    api.base,
    { token: grant.token },
    { transports: ['websocket', 'polling'], origin: WEB_ORIGIN },
  );
  void ctx;
  try {
    await old.connect(6_000);
    return `connected on ${old.transport}`;
  } catch (error) {
    return `did not connect within 6 s (${error instanceof Error ? error.message : String(error)})`;
  } finally {
    old.close();
  }
}
