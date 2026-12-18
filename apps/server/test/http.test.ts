import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  apiErrorBodySchema,
  loginResponseSchema,
  PROTOCOL_VERSION,
  sessionSummarySchema,
  type ErrorCode,
} from '@reindeer/shared';
import { createApp } from '../src/app';
import type { ServerContext } from '../src/context';
import { createLogger } from '../src/logging/logger';
import { createTestContext, seedTeacher, TestClock, TEST_SECRET } from './helpers';
import { TokenService } from '../src/auth/tokens';

const PASSWORD = 'correct horse battery';
const ORIGIN = 'http://localhost:5173';

interface World {
  ctx: ServerContext;
  clock: TestClock;
  app: ReturnType<typeof createApp>;
}

async function world(rateLimits?: Parameters<typeof createApp>[1]): Promise<World> {
  const clock = new TestClock();
  const ctx = await createTestContext({ clock });
  await seedTeacher(ctx.store, 'alice', PASSWORD, 'Alice');
  await seedTeacher(ctx.store, 'bob', PASSWORD, 'Bob');
  return { ctx, clock, app: createApp(ctx, rateLimits) };
}

async function login(app: World['app'], username = 'alice', password = PASSWORD): Promise<string> {
  const res = await request(app).post('/api/auth/login').send({ username, password });
  expect(res.status).toBe(200);
  return loginResponseSchema.parse(res.body).token;
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

function expectError(res: request.Response, status: number, code: ErrorCode): void {
  expect(res.status).toBe(status);
  const parsed = apiErrorBodySchema.parse(res.body);
  expect(parsed.error.code).toBe(code);
  expect(Object.keys(res.body as object)).toEqual(['error']); // HTTP shape: no `ok` wrapper
}

describe('health', () => {
  it('GET /api/health is cheap and reports protocol and version', async () => {
    const { app } = await world();
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: 'ok',
      protocol: PROTOCOL_VERSION,
      version: expect.any(String),
    });
    expect(res.body.uptimeSec).toBeGreaterThanOrEqual(0);
  });

  it('GET /api/ready includes the store, and turns 503 when the database is unreachable', async () => {
    const { ctx, app } = await world();
    const ok = await request(app).get('/api/ready');
    expect(ok.body).toEqual({ status: 'ready', store: 'memory', persistence: 'ok' });

    ctx.store.ping = () => Promise.reject(new Error('connection refused'));
    const down = await request(app).get('/api/ready');
    expect(down.status).toBe(503);
    expect(down.body).toEqual({ status: 'unavailable', store: 'memory' });
    expect(JSON.stringify(down.body)).not.toMatch(/refused/); // internals are not echoed
  });

  it('health checks are never throttled', async () => {
    const { app } = await world({ rateLimits: { apiPerMinute: 2 } });
    for (let i = 0; i < 10; i += 1)
      expect((await request(app).get('/api/health')).status).toBe(200);
  });
});

describe('login', () => {
  it('returns a token, expiry and the teacher profile (and no password hash)', async () => {
    const { app, ctx, clock } = await world();
    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: 'alice', password: PASSWORD });
    expect(res.status).toBe(200);
    const body = loginResponseSchema.parse(res.body);
    expect(body.teacher).toMatchObject({ username: 'alice', displayName: 'Alice' });
    // The lifetime is counted on the server's own (here: injected) clock, never on the wall clock of the machine that
    // runs the test. Comparing with Date.now() made this test fail for good the moment the wall clock passed the fake
    // clock's start plus the lifetime (2026-12-10 21:00 UTC).
    expect(Date.parse(body.expiresAt)).toBe(
      clock.now().getTime() + ctx.config.jwt.teacherTtlSeconds * 1000,
    );
    expect(JSON.stringify(res.body)).not.toMatch(/scrypt|passwordHash/);
  });

  it('username matching is case-insensitive and ignores surrounding spaces', async () => {
    const { app } = await world();
    expect(await login(app, '  ALICE ')).toBeTruthy();
  });

  it('gives the same 401 for a wrong password, an unknown user and a deactivated teacher', async () => {
    const { ctx, app } = await world();
    const bob = await ctx.store.teachers.findByUsername('bob');
    // deactivate bob through the in-memory record
    const store = ctx.store.teachers as unknown as { byId: Map<string, { isActive: boolean }> };
    store.byId.get(bob!.id)!.isActive = false;

    const responses = await Promise.all([
      request(app).post('/api/auth/login').send({ username: 'alice', password: 'wrong' }),
      request(app).post('/api/auth/login').send({ username: 'nobody', password: PASSWORD }),
      request(app).post('/api/auth/login').send({ username: 'bob', password: PASSWORD }),
    ]);
    for (const res of responses) expectError(res, 401, 'UNAUTHENTICATED');
    expect(new Set(responses.map((r) => JSON.stringify(r.body))).size).toBe(1);
  });

  it('rejects malformed bodies with 400', async () => {
    const { app } = await world();
    for (const body of [
      {},
      { username: 'a' },
      { username: '', password: 'x' },
      { username: 'a', password: 'x', admin: true },
      { username: 5, password: 'x' },
      { username: 'a', password: 'x'.repeat(300) },
    ]) {
      expectError(await request(app).post('/api/auth/login').send(body), 400, 'INVALID_PAYLOAD');
    }
    expectError(
      await request(app)
        .post('/api/auth/login')
        .set('Content-Type', 'application/json')
        .send('{oops'),
      400,
      'INVALID_PAYLOAD',
    );
  });

  it('rejects oversized bodies', async () => {
    const { app } = await world();
    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: 'a', password: 'x'.repeat(20_000) });
    expectError(res, 413, 'INVALID_PAYLOAD');
  });

  it('throttles repeated failures for one account (even a correct password is then refused) but not other accounts', async () => {
    const { app } = await world({ rateLimits: { loginFailuresPerAccount: 3 } });
    for (let i = 0; i < 3; i += 1) {
      expectError(
        await request(app).post('/api/auth/login').send({ username: 'alice', password: 'wrong' }),
        401,
        'UNAUTHENTICATED',
      );
    }
    expectError(
      await request(app).post('/api/auth/login').send({ username: 'alice', password: PASSWORD }),
      429,
      'RATE_LIMITED',
    );
    expect(
      (await request(app).post('/api/auth/login').send({ username: 'bob', password: PASSWORD }))
        .status,
    ).toBe(200);
  });

  it('successful logins do not count towards the failure limit', async () => {
    const { app } = await world({ rateLimits: { loginFailuresPerAccount: 2 } });
    for (let i = 0; i < 6; i += 1) await login(app);
  });

  it('caps total login attempts per IP', async () => {
    const { app } = await world({ rateLimits: { loginPerIp: 4 } });
    for (let i = 0; i < 4; i += 1)
      await request(app).post('/api/auth/login').send({ username: 'alice', password: PASSWORD });
    expectError(
      await request(app).post('/api/auth/login').send({ username: 'alice', password: PASSWORD }),
      429,
      'RATE_LIMITED',
    );
  });
});

describe('authentication of teacher endpoints', () => {
  let w: World;
  beforeEach(async () => {
    w = await world();
  });

  it('/auth/me returns the profile for a valid token', async () => {
    const token = await login(w.app);
    const res = await request(w.app).get('/api/auth/me').set(bearer(token));
    expect(res.status).toBe(200);
    expect(res.body.teacher).toMatchObject({ username: 'alice' });
  });

  it('missing, malformed and forged credentials are 401', async () => {
    for (const headers of [
      {},
      { Authorization: 'Bearer' },
      { Authorization: 'Basic abc' },
      { Authorization: 'Bearer not-a-jwt' },
    ]) {
      expectError(await request(w.app).get('/api/sessions').set(headers), 401, 'UNAUTHENTICATED');
    }
    const forged = await new TokenService(
      {
        secret: 'x'.repeat(40),
        issuer: 'reindeer-race',
        teacherTtlSeconds: 60,
        deviceTtlSeconds: 60,
      },
      w.clock,
    ).signTeacher('anyone');
    expectError(
      await request(w.app).get('/api/sessions').set(bearer(forged.token)),
      401,
      'UNAUTHENTICATED',
    );
  });

  it('an expired token is reported as TOKEN_EXPIRED', async () => {
    const token = await login(w.app);
    w.clock.advance(13 * 3600 * 1000);
    expectError(await request(w.app).get('/api/auth/me').set(bearer(token)), 401, 'TOKEN_EXPIRED');
  });

  it('a device token cannot call teacher endpoints', async () => {
    const tokens = new TokenService(
      {
        secret: TEST_SECRET,
        issuer: 'reindeer-race',
        teacherTtlSeconds: 60,
        deviceTtlSeconds: 600,
      },
      w.clock,
    );
    const device = await tokens.signDevice({
      sessionId: 's',
      role: 'display',
      epoch: 0,
      deviceId: 'd',
    });
    expectError(
      await request(w.app).get('/api/sessions').set(bearer(device.token)),
      403,
      'FORBIDDEN',
    );
  });

  it('a valid token for a teacher that no longer exists is refused', async () => {
    const ghost = await w.ctx.tokens.signTeacher('00000000-0000-4000-8000-00000000dead');
    expectError(
      await request(w.app).get('/api/sessions').set(bearer(ghost.token)),
      401,
      'UNAUTHENTICATED',
    );
  });
});

describe('sessions', () => {
  let w: World;
  let alice: string;
  let bob: string;
  beforeEach(async () => {
    w = await world();
    alice = await login(w.app, 'alice');
    bob = await login(w.app, 'bob');
  });

  const create = async (token: string, title = 'Grade 5 — Christmas'): Promise<string> => {
    const res = await request(w.app).post('/api/sessions').set(bearer(token)).send({ title });
    expect(res.status).toBe(201);
    return sessionSummarySchema.parse(res.body.session).id;
  };

  it('creates a session in the lobby and lists it (newest first, own sessions only)', async () => {
    const first = await create(alice, 'First');
    w.clock.advance(1000);
    const second = await create(alice, 'Second');
    await create(bob, 'Bob lesson');

    const res = await request(w.app).get('/api/sessions').set(bearer(alice));
    expect(res.status).toBe(200);
    const sessions = (res.body.sessions as unknown[]).map((s) => sessionSummarySchema.parse(s));
    expect(sessions.map((s) => s.id)).toEqual([second, first]);
    expect(sessions[0]).toMatchObject({
      title: 'Second',
      status: 'active',
      phase: 'lobby',
      paused: false,
      version: 0,
    });
  });

  it('creates a game of the chosen kind: Christmas unless asked, New Year on request, nothing else', async () => {
    const post = (body: object) =>
      request(w.app).post('/api/sessions').set(bearer(alice)).send(body);
    const christmas = await post({ title: 'Default' });
    expect(christmas.status).toBe(201);
    expect(sessionSummarySchema.parse(christmas.body.session).game).toBe('christmas');
    w.clock.advance(1000); // the list is newest first
    const newYear = await post({ title: 'Countdown', game: 'new_year' });
    expect(newYear.status).toBe(201);
    expect(sessionSummarySchema.parse(newYear.body.session).game).toBe('new_year');
    expect(w.ctx.sessions.peek(newYear.body.session.id as string)?.state.game).toBe('new_year');

    for (const game of ['easter', '', 2, null]) {
      expectError(await post({ title: 'Nope', game }), 400, 'INVALID_PAYLOAD');
    }

    const listed = await request(w.app).get('/api/sessions').set(bearer(alice));
    const games = (listed.body.sessions as unknown[]).map((s) => sessionSummarySchema.parse(s));
    expect(games.map((s) => [s.title, s.game])).toEqual([
      ['Countdown', 'new_year'],
      ['Default', 'christmas'],
    ]);
  });

  it('validates titles', async () => {
    for (const body of [
      {},
      { title: '' },
      { title: '   ' },
      { title: 'x'.repeat(61) },
      { title: 'ok', owner: 'x' },
      { title: 7 },
    ]) {
      expectError(
        await request(w.app).post('/api/sessions').set(bearer(alice)).send(body),
        400,
        'INVALID_PAYLOAD',
      );
    }
    expect(
      (await request(w.app).post('/api/sessions').set(bearer(alice)).send({ title: '  trimmed  ' }))
        .body.session.title,
    ).toBe('trimmed');
  });

  it('GET /sessions/:id returns an owned session', async () => {
    const id = await create(alice);
    const res = await request(w.app).get(`/api/sessions/${id}`).set(bearer(alice));
    expect(res.status).toBe(200);
    expect(res.body.session.id).toBe(id);
  });

  const end = (id: string): void => {
    const engine = w.ctx.sessions.peek(id)!;
    const result = engine.dispatch(
      { type: 'end_session', expectedVersion: engine.state.version },
      { role: 'teacher', id: 't' },
    );
    expect(result.ok).toBe(true);
  };

  it('DELETE /sessions/:id removes an ended game for good, and only an ended one', async () => {
    const id = await create(alice, 'Old lesson');
    const other = await create(alice, 'Still playing');

    // an active game cannot be deleted: end it first
    expectError(
      await request(w.app).delete(`/api/sessions/${id}`).set(bearer(alice)),
      409,
      'INVALID_TRANSITION',
    );

    end(id);
    const res = await request(w.app).delete(`/api/sessions/${id}`).set(bearer(alice));
    expect(res.status).toBe(204);
    expect(res.text).toBe('');

    expectError(
      await request(w.app).get(`/api/sessions/${id}`).set(bearer(alice)),
      404,
      'NOT_FOUND',
    );
    expect(w.ctx.sessions.peek(id)).toBeNull();
    expect(await w.ctx.store.sessions.load(id)).toBeNull();
    const list = await request(w.app).get('/api/sessions').set(bearer(alice));
    expect((list.body.sessions as { id: string }[]).map((s) => s.id)).toEqual([other]);
    // deleting twice is a plain 404
    expectError(
      await request(w.app).delete(`/api/sessions/${id}`).set(bearer(alice)),
      404,
      'NOT_FOUND',
    );
  });

  it('DELETE /sessions/:id needs a signed-in teacher', async () => {
    const id = await create(alice);
    end(id);
    expectError(await request(w.app).delete(`/api/sessions/${id}`), 401, 'UNAUTHENTICATED');
    expect(await w.ctx.store.sessions.load(id)).not.toBeNull();
  });

  it('a browser on the web app may send DELETE (CORS preflight)', async () => {
    const res = await request(w.app)
      .options('/api/sessions/99999999-9999-4999-8999-999999999999')
      .set('Origin', ORIGIN)
      .set('Access-Control-Request-Method', 'DELETE');
    expect(res.status).toBeLessThan(300);
    expect(res.headers['access-control-allow-methods']).toContain('DELETE');
  });

  it('another teacher gets 404 — never 403 — for every session endpoint (no probing of ids)', async () => {
    const id = await create(alice);
    const missing = '99999999-9999-4999-8999-999999999999';
    const calls = (sid: string) => [
      request(w.app).get(`/api/sessions/${sid}`).set(bearer(bob)),
      request(w.app)
        .post(`/api/sessions/${sid}/pairing`)
        .set(bearer(bob))
        .send({ role: 'display' }),
      request(w.app).post(`/api/sessions/${sid}/devices/revoke`).set(bearer(bob)),
      request(w.app).delete(`/api/sessions/${sid}`).set(bearer(bob)),
    ];
    const foreign = await Promise.all(calls(id));
    const absent = await Promise.all(calls(missing));
    for (const res of [...foreign, ...absent]) expectError(res, 404, 'NOT_FOUND');
    expect(foreign.map((r) => JSON.stringify(r.body))).toEqual(
      absent.map((r) => JSON.stringify(r.body)),
    );
  });

  it('malformed ids are 404 and never reach the database', async () => {
    for (const id of ['abc', '1', "'; drop table game_sessions;--", '../../etc/passwd']) {
      expectError(
        await request(w.app)
          .get(`/api/sessions/${encodeURIComponent(id)}`)
          .set(bearer(alice)),
        404,
        'NOT_FOUND',
      );
    }
  });
});

describe('device pairing', () => {
  let w: World;
  let alice: string;
  let sessionId: string;
  beforeEach(async () => {
    w = await world();
    alice = await login(w.app, 'alice');
    sessionId = (
      await request(w.app).post('/api/sessions').set(bearer(alice)).send({ title: 'Pairing' })
    ).body.session.id as string;
  });

  const issue = async (role: string) =>
    request(w.app).post(`/api/sessions/${sessionId}/pairing`).set(bearer(alice)).send({ role });
  const redeem = async (code: string) => request(w.app).post('/api/pair/redeem').send({ code });

  it('issues a code and redeems it into a device token bound to the session, role and epoch', async () => {
    const issued = await issue('scanner');
    expect(issued.status).toBe(201);
    expect(issued.body).toMatchObject({
      role: 'scanner',
      code: expect.stringMatching(/^[A-HJ-NP-Z2-9]{6}$/),
    });
    expect(Date.parse(issued.body.expiresAt as string) - w.clock.now().getTime()).toBe(300_000);

    const res = await redeem(issued.body.code as string);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ role: 'scanner', sessionId });
    const verified = await w.ctx.tokens.verify(res.body.token as string);
    expect(verified).toMatchObject({ kind: 'device', role: 'scanner', sessionId, epoch: 0 });

    const events = w.ctx.sessions
      .peek(sessionId)!
      .recentEvents()
      .map((e) => e.type);
    expect(events).toContain('device_paired');
  });

  it('accepts lower-case input and surrounding spaces', async () => {
    const issued = await issue('display');
    const res = await redeem(`  ${(issued.body.code as string).toLowerCase()} `);
    expect(res.status).toBe(200);
  });

  it('a code works once', async () => {
    const issued = await issue('display');
    expect((await redeem(issued.body.code as string)).status).toBe(200);
    expectError(await redeem(issued.body.code as string), 400, 'PAIRING_INVALID');
  });

  it('a code expires after five minutes', async () => {
    const issued = await issue('display');
    w.clock.advance(5 * 60_000 + 1);
    expectError(await redeem(issued.body.code as string), 400, 'PAIRING_INVALID');
  });

  it('issuing a new code revokes the previous one for the same role', async () => {
    const first = await issue('display');
    const second = await issue('display');
    expectError(await redeem(first.body.code as string), 400, 'PAIRING_INVALID');
    expect((await redeem(second.body.code as string)).status).toBe(200);
  });

  it('rejects bad roles, malformed codes and wrong codes', async () => {
    expectError(await issue('teacher'), 400, 'INVALID_PAYLOAD');
    expectError(await issue(''), 400, 'INVALID_PAYLOAD');
    for (const code of ['', '12345', 'ABCDEFG', 'OOOOOO', 'ab cd!'])
      expectError(await redeem(code), 400, 'INVALID_PAYLOAD');
    expectError(await redeem('ZZZZZZ'), 400, 'PAIRING_INVALID');
    expectError(await request(w.app).post('/api/pair/redeem').send({}), 400, 'INVALID_PAYLOAD');
    expectError(
      await request(w.app).post('/api/pair/redeem').send({ code: 'ABCDEF', extra: 1 }),
      400,
      'INVALID_PAYLOAD',
    );
  });

  it('throttles wrong-code guessing per IP, but successful pairings are free', async () => {
    const limited = await world({ rateLimits: { redeemFailuresPerIp: 3 } });
    const token = await login(limited.app, 'alice');
    const id = (
      await request(limited.app).post('/api/sessions').set(bearer(token)).send({ title: 'x' })
    ).body.session.id as string;
    for (let i = 0; i < 5; i += 1) {
      const issued = await request(limited.app)
        .post(`/api/sessions/${id}/pairing`)
        .set(bearer(token))
        .send({ role: 'display' });
      expect(
        (await request(limited.app).post('/api/pair/redeem').send({ code: issued.body.code }))
          .status,
      ).toBe(200);
    }
    for (let i = 0; i < 3; i += 1)
      expectError(
        await request(limited.app).post('/api/pair/redeem').send({ code: 'ZZZZZZ' }),
        400,
        'PAIRING_INVALID',
      );
    expectError(
      await request(limited.app).post('/api/pair/redeem').send({ code: 'ZZZZZZ' }),
      429,
      'RATE_LIMITED',
    );
  });

  it('pairing needs an active session, and a closed session cannot be joined', async () => {
    const issued = await issue('display');
    const engine = w.ctx.sessions.peek(sessionId)!;
    engine.dispatch(
      { type: 'end_session', expectedVersion: engine.state.version },
      { role: 'teacher', id: 't' },
    );
    expectError(await redeem(issued.body.code as string), 409, 'SESSION_CLOSED');
    expectError(await issue('scanner'), 409, 'SESSION_CLOSED');
  });

  it('revoking devices bumps the epoch, drops pending codes and invalidates old tokens', async () => {
    const issued = await issue('scanner');
    const paired = await redeem(issued.body.code as string);
    const pending = await issue('display');

    const res = await request(w.app)
      .post(`/api/sessions/${sessionId}/devices/revoke`)
      .set(bearer(alice));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deviceEpoch: 1 });
    expectError(await redeem(pending.body.code as string), 400, 'PAIRING_INVALID');

    // the old token still verifies as a JWT, but its epoch is now below the session's (checked at socket handshake)
    const old = await w.ctx.tokens.verify(paired.body.token as string);
    expect(old).toMatchObject({ kind: 'device', epoch: 0 });
    expect(w.ctx.sessions.peek(sessionId)!.state.deviceEpoch).toBe(1);

    // a freshly paired device gets the new epoch
    const again = await redeem((await issue('scanner')).body.code as string);
    expect(await w.ctx.tokens.verify(again.body.token as string)).toMatchObject({ epoch: 1 });
  });

  it('revoking after the session ended is refused', async () => {
    const engine = w.ctx.sessions.peek(sessionId)!;
    engine.dispatch(
      { type: 'end_session', expectedVersion: engine.state.version },
      { role: 'teacher', id: 't' },
    );
    expectError(
      await request(w.app).post(`/api/sessions/${sessionId}/devices/revoke`).set(bearer(alice)),
      409,
      'SESSION_CLOSED',
    );
  });
});

describe('transport hardening', () => {
  it('sends security headers and hides the framework', async () => {
    const { app } = await world();
    const res = await request(app).get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toBeDefined();
    expect(res.headers['content-security-policy']).toBeDefined();
  });

  it('CORS allows the configured web origin only', async () => {
    const { app } = await world();
    const allowed = await request(app).get('/api/health').set('Origin', ORIGIN);
    expect(allowed.headers['access-control-allow-origin']).toBe(ORIGIN);
    const denied = await request(app).get('/api/health').set('Origin', 'https://evil.example');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
    const preflight = await request(app)
      .options('/api/auth/login')
      .set('Origin', ORIGIN)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization,content-type');
    expect(preflight.status).toBe(204);
    expect(preflight.headers['access-control-allow-headers']).toMatch(/authorization/i);
    expect(preflight.headers['access-control-allow-credentials']).toBeUndefined(); // tokens, not cookies
  });

  it('unknown routes return the standard 404 body', async () => {
    const { app } = await world();
    expectError(await request(app).get('/api/nope'), 404, 'NOT_FOUND');
    expectError(await request(app).get('/'), 404, 'NOT_FOUND');
  });

  it('applies a general per-IP request limit', async () => {
    const { app } = await world({ rateLimits: { apiPerMinute: 5 } });
    const statuses: number[] = [];
    for (let i = 0; i < 8; i += 1) statuses.push((await request(app).get('/api/sessions')).status);
    expect(statuses.slice(0, 5).every((s) => s === 401)).toBe(true);
    expect(statuses.slice(5).every((s) => s === 429)).toBe(true);
  });

  it('never logs passwords, tokens or authorization headers', async () => {
    const lines: string[] = [];
    const logger = createLogger({
      level: 'trace',
      destination: { write: (line: string) => void lines.push(line) },
    });
    const clock = new TestClock();
    const base = await createTestContext({ clock });
    const ctx: ServerContext = { ...base, logger };
    await seedTeacher(ctx.store, 'carol', 'S3cret-passw0rd!', 'Carol');
    const app = createApp(ctx);

    const res = await request(app)
      .post('/api/auth/login?password=S3cret-passw0rd!')
      .send({ username: 'carol', password: 'S3cret-passw0rd!' });
    const token = res.body.token as string;
    await request(app).get('/api/auth/me').set(bearer(token));
    await request(app).get('/api/sessions').set({ Authorization: 'Bearer garbage.token.value' });

    const log = lines.join('');
    expect(log.length).toBeGreaterThan(0);
    expect(log).not.toContain('S3cret-passw0rd!');
    expect(log).not.toContain(token);
    expect(log).not.toContain('garbage.token.value');
    expect(log.toLowerCase()).not.toContain('authorization');
    expect(log).not.toMatch(/scrypt\$/);
  });

  it('logs a request as method, path, status and time, with no response headers', async () => {
    const lines: string[] = [];
    const logger = createLogger({
      level: 'trace',
      destination: { write: (line: string) => void lines.push(line) },
    });
    const base = await createTestContext({ clock: new TestClock() });
    const app = createApp({
      ...base,
      logger,
      config: { ...base.config, webOrigins: ['https://web.example'] },
    });

    // A browser's preflight is where the response carries `Access-Control-Allow-Headers: Authorization,...`.
    await request(app)
      .options('/api/auth/login')
      .set('Origin', 'https://web.example')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization,content-type');
    await request(app).get('/api/nope');

    const records = lines.map((line) => JSON.parse(line) as Record<string, unknown>);
    const requests = records.filter((r) => r['msg'] === 'request completed');
    expect(requests).toHaveLength(2);
    for (const record of requests) {
      expect(Object.keys(record['res'] as object)).toEqual(['statusCode']);
      expect(Object.keys(record['req'] as object).sort()).toEqual(['id', 'method', 'url']);
    }
    const log = lines.join('');
    expect(log.toLowerCase()).not.toContain('authorization');
    expect(log).not.toContain('content-security-policy');
    expect(log).not.toContain('ratelimit');
    expect(Math.max(...lines.map((line) => line.length))).toBeLessThan(400);
  });
});
