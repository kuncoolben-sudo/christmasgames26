/* eslint-disable no-console */
/**
 * Smoke test of a DEPLOYED game: the web app on Vercel and the game server on Render, from wherever this runs.
 *
 *   SMOKE_TEACHER_USERNAME=… SMOKE_TEACHER_PASSWORD=… \
 *     npm run smoke:remote -- --api https://reindeer-race-api.onrender.com --web https://reindeer-race.vercel.app
 *
 *   --no-login      only the checks that need no account (health, headers, CORS, the web page)
 *
 * The password is read from the environment, never from the command line, and is never printed. A run with an account
 * signs in, creates ONE session titled "[smoke test] …", plays the first questions with a scripted teacher, projector
 * and phone, and ends the session; it stays in that teacher's list as a finished session. Run it with the account of
 * the person who will teach, so that what it proves (this password works, from the web origin) is what matters.
 *
 * It proves that the pieces are connected the way docs/DEPLOYMENT.md says: the page was built for this server, the
 * server allows the page's origin, the database behind it is PostgreSQL, WebSockets pass the host's proxy (and the
 * fallback works without them), and a lesson plays and is saved. It cannot show that a classroom's Wi-Fi, a
 * projector's browser or a phone's camera work: those are tried by hand (docs/DEPLOYMENT.md §9).
 */
import path from 'node:path';
import { SOCKET_TUNING } from '@reindeer/shared';
import { Api, Classroom, Device } from './lib/classroom';
import {
  checkDeepLinks,
  checkPageHeaders,
  checkPageTargetsApi,
  checkServer,
  checkWebAssets,
  fetchText,
  waitUntilAwake,
} from './lib/remote-checks';
import { ROOT } from './lib/proc';
import { Report } from './lib/report';
import { otherThan, settled, toOpenQuestion } from './scenarios/helpers';
import { roundedSummary, summarize, waitFor } from './lib/stats';
import assert from 'node:assert/strict';

export interface RemoteOptions {
  api: string;
  web: string;
  credentials: { username: string; password: string } | null;
}

const origin = (url: string): string => new URL(url).origin;

export async function runRemoteSmoke(report: Report, options: RemoteOptions): Promise<void> {
  const api = origin(options.api);
  const web = origin(options.web);
  const secure = api.startsWith('https://') && web.startsWith('https://');
  const client = new Api(api, web);
  const state: { html: string; room: Classroom | null } = { html: '', room: null };

  report.section(`The game server (${api})`);
  await report.step(
    'the server answers (a sleeping free-plan service takes up to a minute)',
    async () => {
      report.measure(
        'seconds to the first answer',
        await waitUntilAwake(api, {
          onWait: (seconds, reason) => console.log(`  … still waiting (${seconds} s): ${reason}`),
        }),
      );
    },
  );
  await report.step('health, readiness, protocol version, headers and CORS', async () => {
    const info = await checkServer(client, web, secure);
    report.measure('server version', info.version);
    report.measure('server uptime (s)', info.uptimeSec);
  });

  report.section(`The web app (${web})`);
  await report.step('the page loads with the security headers of docs/SECURITY.md', async () => {
    const page = await fetchText(`${web}/`);
    assert.equal(page.status, 200, `${web}/ answered ${page.status}`);
    assert.match(page.headers.get('content-type') ?? '', /text\/html/);
    checkPageHeaders(page.headers, secure);
    state.html = page.text;
  });
  await report.step(
    'the page was built for THIS game server (its connect-src names it, and nothing else)',
    async () => {
      checkPageTargetsApi(state.html, api);
    },
  );
  await report.step(
    'deep links (/teacher, /display, /scanner, /lab) give the app, not a 404',
    async () => {
      await checkDeepLinks(web, ['/teacher', '/display', '/scanner', '/lab']);
    },
  );
  await report.step(
    "scripts are cached for ever, and the QR reader's .wasm is served as application/wasm",
    async () => {
      const result = await checkWebAssets(web, state.html);
      report.measure('scripts read while looking for the .wasm', result.scripts);
      report.measure('.wasm size (bytes)', result.wasmBytes);
    },
  );

  if (!options.credentials) {
    console.log('\n  (no account given: sign-in, sockets and the lesson were not tried)');
    return;
  }
  const { username, password } = options.credentials;

  report.section('Signing in and playing');
  await report.step('a wrong password is refused with a plain 401', async () => {
    const response = await client.request<{ error?: { code?: string } }>(
      'POST',
      '/api/auth/login',
      {
        body: { username, password: `${password}-wrong` },
      },
    );
    assert.equal(response.status, 401, `answered ${response.status}`);
    assert.equal(response.body.error?.code, 'UNAUTHENTICATED');
  });

  const transports = [...SOCKET_TUNING.transports];
  await report.step(
    'sign in from the web origin, create a session, pair the projector and the phone, connect all three',
    async () => {
      state.room = await Classroom.open(
        client,
        { username, password },
        {
          title: `[smoke test] ${new Date().toISOString()}`,
          device: { transports, connectTimeoutMs: 25_000 },
        },
      );
      assert.equal(state.room.teacherView.flow.phase, 'lobby');
      assert.equal(state.room.teacherView.teams.length, 10);
      assert.equal(state.room.teacherView.persistence, 'ok');
    },
  );
  const room = state.room;
  assert.ok(room, 'the classroom is open');

  try {
    await report.step(
      'every device ends up on a WebSocket (the host passes the upgrade)',
      async () => {
        await waitFor(
          () => room.devices.every((d) => d.transport === 'websocket'),
          `all three on websocket (now: ${room.devices.map((d) => d.transport).join(', ')})`,
          {
            timeoutMs: 15_000,
          },
        );
      },
    );

    await report.step(
      'the lesson plays: the first questions are answered by three teams, and the three screens agree',
      async () => {
        await toOpenQuestion(room, null);
        const question = room.teacherView.activeQuestion;
        assert.ok(question, 'a question is open');
        const wrong = otherThan(question.correct);
        assert.equal((await room.submit(1, question.correct)).ok, true);
        assert.equal((await room.submit(2, wrong)).ok, true);
        assert.equal((await room.submit(3, question.correct)).ok, true);
        const duplicate = await room.submit(1, wrong);
        assert.equal(duplicate.ok, false);
        if (!duplicate.ok) assert.equal(duplicate.error.code, 'DUPLICATE_ANSWER');
        await room.advance(); // closes the question
        await room.advance(); // reveals it
        assert.deepEqual(
          room.teacherView.teams.slice(0, 3).map((t) => t.score),
          [10, 0, 10],
        );
        await settled(room);
        assert.deepEqual(
          room.displayView.teams.slice(0, 3).map((t) => t.score),
          [10, 0, 10],
        );
        report.measure(
          '"Next step" → projector, from here (ms)',
          roundedSummary(summarize(room.timings.displaySeesMs)),
        );
        report.measure(
          'answer acknowledged, from here (ms)',
          roundedSummary(summarize(room.timings.submitAckMs)),
        );
      },
    );

    await report.step(
      'a projector that can only use long-polling (a school firewall) follows the same lesson',
      async () => {
        const code = await client.pairingCode(room.teacherToken, room.sessionId, 'display');
        const grant = await client.redeem(code);
        const polling = new Device(
          'display',
          client.base,
          { token: grant.token },
          { transports: ['polling'], origin: web, connectTimeoutMs: 25_000 },
        );
        try {
          await polling.connect(25_000);
          assert.equal(polling.version, room.teacher.version);
          await room.advance();
          await polling.waitForVersion(room.teacher.version, 15_000);
          assert.equal(polling.transport, 'polling');
        } finally {
          polling.close();
        }
      },
    );

    await report.step(
      'the lesson is saved: the teacher is told persistence is ok, and ends the session',
      async () => {
        assert.equal(room.teacherView.persistence, 'ok');
        const ack = await room.command({
          type: 'end_session',
          expectedVersion: room.teacher.version,
        });
        assert.equal(ack.ok, true, JSON.stringify(ack));
        await waitFor(() => room.teacherView.flow.status !== 'active', 'the session to be closed', {
          timeoutMs: 10_000,
        });
        const list = await client.request<{ sessions: Array<{ id: string; status: string }> }>(
          'GET',
          '/api/sessions',
          { token: room.teacherToken },
        );
        assert.equal(list.status, 200);
        assert.equal(list.body.sessions.find((s) => s.id === room.sessionId)?.status, 'aborted');
      },
    );
  } finally {
    room.close();
  }
}

// ---- command line -------------------------------------------------------------------------------------------------

function argument(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(`--${name}`);
  return index < 0 ? undefined : argv[index + 1];
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  const api = argument(argv, 'api');
  const web = argument(argv, 'web');
  if (!api || !web) {
    console.error(
      'usage: npm run smoke:remote -- --api <game server URL> --web <web app URL> [--no-login]',
    );
    return 2;
  }
  for (const [name, value] of [
    ['--api', api],
    ['--web', web],
  ] as const) {
    try {
      new URL(value);
    } catch {
      console.error(`${name} "${value}" is not a URL`);
      return 2;
    }
  }
  const username = process.env['SMOKE_TEACHER_USERNAME'];
  const password = process.env['SMOKE_TEACHER_PASSWORD'];
  const withLogin = !argv.includes('--no-login');
  if (withLogin && (!username || !password)) {
    console.error(
      'Set SMOKE_TEACHER_USERNAME and SMOKE_TEACHER_PASSWORD in the environment (never on the command line), or pass --no-login.',
    );
    return 2;
  }
  const report = new Report('Smoke test of the deployed game');
  await report.scenario(`${new URL(web).host} + ${new URL(api).host}`, () =>
    runRemoteSmoke(report, {
      api,
      web,
      credentials: withLogin && username && password ? { username, password } : null,
    }),
  );
  return report.finish(path.join(ROOT, 'ops', 'artifacts', 'smoke-remote.json'));
}

if (process.argv[1]?.endsWith('smoke-remote.ts')) {
  main().then(
    (code) => process.exit(code),
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(2);
    },
  );
}
