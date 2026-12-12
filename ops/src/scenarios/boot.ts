import assert from 'node:assert/strict';
import { Api } from '../lib/classroom';
import { TEACHER, WEB_ORIGIN } from '../lib/fixtures';
import { startServer } from '../lib/proc';
import { assertNoSecrets } from '../lib/secrets';
import type { Ctx } from './context';

const EVIL_ORIGIN = 'https://evil.example';

/**
 * The built server, in production mode, against a migrated PostgreSQL: is it up, is it ready, does it answer the
 * browser's CORS questions the way the Vercel site needs (and nobody else), does it keep rate limits per real client
 * address behind Render's proxy, and does it keep its secrets out of its logs?
 */
export async function bootAndSecurity(ctx: Ctx): Promise<void> {
  const { report } = ctx;
  const server = await startServer(ctx.serverEnv());
  const api = new Api(server.url, WEB_ORIGIN);
  let teacherToken = '';

  try {
    await report.step('starts, says where it listens, and reports the content status', async () => {
      const [listening] = server.records('Christmas Reindeer Race server listening');
      assert.ok(listening, 'the start-up record');
      assert.equal(listening['env'], 'production');
      assert.equal(listening['store'], 'postgres');
      assert.ok(
        server.records(/quiz content is marked "sample"/).length > 0,
        'the sample-content warning',
      );
      assert.ok(
        server.records('bootstrap teacher account created').length === 1,
        'the bootstrap teacher is created once',
      );
    });

    await report.step('/api/health answers fast and says nothing about the database', async () => {
      const res = await api.request<{ status: string; protocol: number; version: string }>(
        'GET',
        '/api/health',
      );
      assert.equal(res.status, 200);
      assert.equal(res.body.status, 'ok');
      assert.equal(typeof res.body.protocol, 'number');
      assert.ok(res.ms < 500, `${res.ms} ms`);
    });

    await report.step('/api/ready sees PostgreSQL and a healthy write queue', async () => {
      const res = await api.request<{ status: string; store: string; persistence: string }>(
        'GET',
        '/api/ready',
      );
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, { status: 'ready', store: 'postgres', persistence: 'ok' });
    });

    await report.step('sends the security headers and hides what it is made of', async () => {
      const res = await api.request('GET', '/api/health');
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.ok(res.headers.get('strict-transport-security'), 'HSTS');
      assert.equal(res.headers.get('x-powered-by'), null, 'x-powered-by must be off');
      assert.ok(
        res.headers.get('x-frame-options') || res.headers.get('content-security-policy'),
        'framing protection',
      );
    });

    await report.step(
      'unknown paths, bad JSON and oversized bodies get a JSON error, never a stack trace',
      async () => {
        const missing = await api.request<{ error: { code: string } }>('GET', '/api/nope');
        assert.equal(missing.status, 404);
        assert.equal(missing.body.error.code, 'NOT_FOUND');

        const bad = await fetch(`${server.url}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: WEB_ORIGIN },
          body: '{"username": ',
        });
        assert.equal(bad.status, 400);
        const badBody = (await bad.json()) as { error: { code: string } };
        assert.equal(badBody.error.code, 'INVALID_PAYLOAD');

        const big = await api.request<{ error: { code: string } }>('POST', '/api/auth/login', {
          body: { username: 'x'.repeat(30_000), password: 'y' },
        });
        assert.equal(big.status, 413);
        assert.equal(big.body.error.code, 'INVALID_PAYLOAD');
        for (const text of [
          JSON.stringify(missing.body),
          JSON.stringify(badBody),
          JSON.stringify(big.body),
        ]) {
          assert.ok(
            !/node_modules|\bat \w+ \(|\.ts:\d+/.test(text),
            `a stack trace leaked: ${text}`,
          );
        }
      },
    );

    await report.step(
      'CORS: the Vercel origin is allowed, nobody else is (REST and preflight)',
      async () => {
        const allowed = await api.request('GET', '/api/health', { origin: WEB_ORIGIN });
        assert.equal(allowed.headers.get('access-control-allow-origin'), WEB_ORIGIN);
        const evil = await api.request('GET', '/api/health', { origin: EVIL_ORIGIN });
        assert.equal(evil.headers.get('access-control-allow-origin'), null);
        const none = await api.request('GET', '/api/health', { origin: null });
        assert.equal(none.status, 200, 'a request with no Origin (a health check, curl) is fine');

        const preflight = {
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'authorization,content-type',
        };
        const ok = await api.request('OPTIONS', '/api/auth/login', {
          origin: WEB_ORIGIN,
          headers: preflight,
        });
        assert.ok(ok.status === 204 || ok.status === 200, `preflight ${ok.status}`);
        assert.equal(ok.headers.get('access-control-allow-origin'), WEB_ORIGIN);
        assert.match(ok.headers.get('access-control-allow-headers') ?? '', /authorization/i);
        const refused = await api.request('OPTIONS', '/api/auth/login', {
          origin: EVIL_ORIGIN,
          headers: preflight,
        });
        assert.equal(refused.headers.get('access-control-allow-origin'), null);
      },
    );

    await report.step(
      'CORS: Socket.IO polling and its preflight obey the same allow-list',
      async () => {
        const handshake = '/socket.io/?EIO=4&transport=polling';
        const allowed = await api.request('GET', handshake, { origin: WEB_ORIGIN });
        assert.equal(allowed.status, 200);
        assert.equal(allowed.headers.get('access-control-allow-origin'), WEB_ORIGIN);
        const refused = await api.request('GET', handshake, { origin: EVIL_ORIGIN });
        assert.equal(
          refused.status,
          403,
          'a browser page from another site cannot open a game socket',
        );
        const preflight = await api.request('OPTIONS', handshake, {
          origin: EVIL_ORIGIN,
          headers: { 'Access-Control-Request-Method': 'GET' },
        });
        assert.equal(preflight.headers.get('access-control-allow-origin'), null);
      },
    );

    await report.step(
      'signing in: a wrong password and an unknown teacher look the same',
      async () => {
        const wrong = await api.request<{ error: { code: string; message: string } }>(
          'POST',
          '/api/auth/login',
          {
            body: { username: TEACHER.username, password: 'not the password' },
          },
        );
        const unknown = await api.request<{ error: { code: string; message: string } }>(
          'POST',
          '/api/auth/login',
          {
            body: { username: 'nobody.at.all', password: 'not the password' },
          },
        );
        assert.equal(wrong.status, 401);
        assert.equal(unknown.status, 401);
        assert.deepEqual(wrong.body, unknown.body);
        assert.ok(
          Math.abs(wrong.ms - unknown.ms) < 250,
          `timing differs: ${wrong.ms} vs ${unknown.ms} ms`,
        );
      },
    );

    await report.step(
      'the bootstrap teacher signs in and the token opens /api/auth/me',
      async () => {
        const login = await api.login(TEACHER.username, TEACHER.password);
        teacherToken = login.token;
        assert.equal(login.teacher.username, TEACHER.username);
        const me = await api.request<{ teacher: { username: string } }>('GET', '/api/auth/me', {
          token: teacherToken,
        });
        assert.equal(me.status, 200);
        assert.equal(me.body.teacher.username, TEACHER.username);
        assert.equal((await api.request('GET', '/api/auth/me')).status, 401);
        assert.equal(
          (await api.request('GET', '/api/auth/me', { token: 'garbage.token.value' })).status,
          401,
        );
      },
    );

    await report.step(
      "behind Render's proxy, rate limits follow the client address from X-Forwarded-For",
      async () => {
        const guess = (ip: string) =>
          api.request<{ error: { code: string } }>('POST', '/api/auth/login', {
            headers: { 'X-Forwarded-For': ip },
            body: { username: 'brute.force.target', password: 'guess' },
          });
        const first = await guess('198.51.100.7');
        assert.equal(first.status, 401);
        let limited = 0;
        for (let attempt = 0; attempt < 14; attempt += 1) {
          if ((await guess('198.51.100.7')).status === 429) limited += 1;
        }
        assert.ok(limited > 0, 'the guesser from 198.51.100.7 must be rate limited');
        const other = await guess('198.51.100.8');
        assert.equal(other.status, 401, 'another address is not punished for it');
        const real = await api.login(TEACHER.username, TEACHER.password);
        assert.ok(real.token, 'the real teacher is unaffected');
      },
    );

    await report.step(
      'the logs hold no secret: not the JWT secret, database password, password, hash or token',
      async () => {
        assertNoSecrets('the server log', server.text(), { ...ctx.secrets, teacherToken });
        assert.ok(!/bearer\s+\S/i.test(server.text()), 'a bearer token reached the log');
        assert.ok(
          !/"authorization"\s*:/i.test(server.text()),
          'an Authorization header reached the log',
        );
      },
    );

    await report.step(
      'a request line is {method, path, status, time}: no headers, bodies or query strings',
      async () => {
        const requests = server.records('request completed');
        assert.ok(requests.length >= 10, `only ${requests.length} request lines`);
        for (const record of requests) {
          assert.deepEqual(Object.keys(record['req'] as object).sort(), ['id', 'method', 'url']);
          assert.deepEqual(Object.keys(record['res'] as object), ['statusCode']);
        }
        const longest = Math.max(
          ...server.lines
            .filter((l) => l.json?.['msg'] === 'request completed')
            .map((l) => l.raw.length),
        );
        assert.ok(
          longest < 400,
          `a request line is ${longest} bytes; response headers are leaking back in`,
        );
        assert.ok(
          !server.text().includes('/api/health'),
          'the health probe is not logged (it runs every few seconds)',
        );
      },
    );
  } finally {
    await server.stop();
  }

  await report.step(
    'SIGTERM ends the process cleanly and promptly (Render sends it on every deploy)',
    async () => {
      const again = await startServer(ctx.serverEnv());
      const exit = await again.stop('SIGTERM');
      assert.equal(exit.code, 0, again.tail());
      assert.ok(exit.ms < 5_000, `stopped in ${exit.ms} ms`);
      assert.ok(again.records('shutting down').length === 1, 'it logged the shutdown');
    },
  );
}
