import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  apiErrorBodySchema,
  loginResponseSchema,
  teacherAccountSchema,
  type ErrorCode,
} from '@reindeer/shared';
import { createApp } from '../src/app';
import { ensureBootstrapTeacher } from '../src/auth/bootstrap';
import { hashPassword } from '../src/auth/password';
import { createMemoryStore } from '../src/db/repositories/memory';
import { createSilentLogger } from '../src/logging/logger';
import { createTestContext, FAST_SCRYPT, seedTeacher, TestClock, testConfig } from './helpers';

const PASSWORD = 'correct horse battery';

async function world() {
  const ctx = await createTestContext({ clock: new TestClock() });
  const admin = await seedTeacher(ctx.store, 'head', PASSWORD, 'Head Teacher', true);
  const plain = await seedTeacher(ctx.store, 'alice', PASSWORD, 'Alice');
  const app = createApp(ctx);
  return { ctx, app, admin, plain };
}

type App = Awaited<ReturnType<typeof world>>['app'];

async function login(app: App, username: string, password = PASSWORD) {
  const res = await request(app).post('/api/auth/login').send({ username, password });
  return { res, token: res.status === 200 ? loginResponseSchema.parse(res.body).token : '' };
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

function expectError(res: request.Response, status: number, code: ErrorCode): void {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  expect(apiErrorBodySchema.parse(res.body).error.code).toBe(code);
}

describe('teacher accounts on the web', () => {
  it('tells the web app who is an admin, at sign-in and on /auth/me', async () => {
    const { app } = await world();
    const head = await login(app, 'head');
    expect(loginResponseSchema.parse(head.res.body).teacher.isAdmin).toBe(true);
    const alice = await login(app, 'alice');
    expect(loginResponseSchema.parse(alice.res.body).teacher.isAdmin).toBe(false);
    const me = await request(app).get('/api/auth/me').set(bearer(alice.token));
    expect(me.body).toMatchObject({ teacher: { username: 'alice', isAdmin: false } });
  });

  it('lists every account, oldest first, without any password hash', async () => {
    const { app } = await world();
    const { token } = await login(app, 'head');
    const res = await request(app).get('/api/teachers').set(bearer(token));
    expect(res.status).toBe(200);
    const teachers = teacherAccountSchema.array().parse(res.body.teachers);
    expect(teachers.map((t) => [t.username, t.isAdmin, t.isActive])).toEqual([
      ['head', true, true],
      ['alice', false, true],
    ]);
    expect(JSON.stringify(res.body)).not.toMatch(/scrypt|passwordHash/);
  });

  it('creates an account the new teacher can sign in with, lower-casing the username', async () => {
    const { app } = await world();
    const { token } = await login(app, 'head');
    const res = await request(app)
      .post('/api/teachers')
      .set(bearer(token))
      .send({ username: '  Somsri.K ', displayName: 'Kru Somsri', password: 'snowflake-42' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(teacherAccountSchema.parse(res.body.teacher)).toMatchObject({
      username: 'somsri.k',
      displayName: 'Kru Somsri',
      isAdmin: false,
      isActive: true,
      lastLoginAt: null,
    });
    const signIn = await login(app, 'somsri.k', 'snowflake-42');
    expect(signIn.res.status).toBe(200);
  });

  it('refuses a username that is taken, a bad username and a short password', async () => {
    const { app } = await world();
    const { token } = await login(app, 'head');
    const create = (body: object) =>
      request(app).post('/api/teachers').set(bearer(token)).send(body);
    expectError(
      await create({ username: 'ALICE', displayName: 'Another Alice', password: 'long enough' }),
      409,
      'USERNAME_TAKEN',
    );
    expectError(
      await create({ username: 'a b', displayName: 'Spaces', password: 'long enough' }),
      400,
      'INVALID_PAYLOAD',
    );
    expectError(
      await create({ username: 'shorty', displayName: 'Short', password: '1234567' }),
      400,
      'INVALID_PAYLOAD',
    );
  });

  it('sets a new password: the old one stops working and the new one works', async () => {
    const { app, plain } = await world();
    const { token } = await login(app, 'head');
    const res = await request(app)
      .post(`/api/teachers/${plain.id}/password`)
      .set(bearer(token))
      .send({ password: 'brand new secret' });
    expect(res.status).toBe(204);
    expect((await login(app, 'alice')).res.status).toBe(401);
    expect((await login(app, 'alice', 'brand new secret')).res.status).toBe(200);
  });

  it('turns an account off at once (even a sign-in in use) and back on', async () => {
    const { app, plain } = await world();
    const head = await login(app, 'head');
    const alice = await login(app, 'alice');

    const off = await request(app)
      .post(`/api/teachers/${plain.id}/active`)
      .set(bearer(head.token))
      .send({ active: false });
    expect(off.status).toBe(200);
    expect(off.body.teacher).toMatchObject({ username: 'alice', isActive: false });
    expectError(
      await request(app).get('/api/sessions').set(bearer(alice.token)),
      401,
      'UNAUTHENTICATED',
    );
    expect((await login(app, 'alice')).res.status).toBe(401);

    await request(app)
      .post(`/api/teachers/${plain.id}/active`)
      .set(bearer(head.token))
      .send({ active: true });
    expect((await login(app, 'alice')).res.status).toBe(200);
  });

  it('never lets the admin turn off their own account', async () => {
    const { app, admin } = await world();
    const { token } = await login(app, 'head');
    expectError(
      await request(app)
        .post(`/api/teachers/${admin.id}/active`)
        .set(bearer(token))
        .send({ active: false }),
      409,
      'INVALID_TRANSITION',
    );
    expect((await login(app, 'head')).res.status).toBe(200);
  });

  it('answers 404 for an unknown or malformed account id', async () => {
    const { app } = await world();
    const { token } = await login(app, 'head');
    const unknown = '00000000-0000-4000-8000-000000000000';
    expectError(
      await request(app)
        .post(`/api/teachers/${unknown}/password`)
        .set(bearer(token))
        .send({ password: 'long enough' }),
      404,
      'NOT_FOUND',
    );
    expectError(
      await request(app)
        .post('/api/teachers/nope/active')
        .set(bearer(token))
        .send({ active: true }),
      404,
      'NOT_FOUND',
    );
  });

  it('is closed to teachers who are not admins, and to anyone signed out', async () => {
    const { app, admin } = await world();
    const { token } = await login(app, 'alice');
    expectError(await request(app).get('/api/teachers').set(bearer(token)), 403, 'FORBIDDEN');
    expectError(
      await request(app)
        .post('/api/teachers')
        .set(bearer(token))
        .send({ username: 'sneaky', displayName: 'Sneaky', password: 'long enough' }),
      403,
      'FORBIDDEN',
    );
    expectError(
      await request(app)
        .post(`/api/teachers/${admin.id}/password`)
        .set(bearer(token))
        .send({ password: 'take over!' }),
      403,
      'FORBIDDEN',
    );
    expectError(
      await request(app)
        .post(`/api/teachers/${admin.id}/active`)
        .set(bearer(token))
        .send({ active: false }),
      403,
      'FORBIDDEN',
    );
    expectError(await request(app).get('/api/teachers'), 401, 'UNAUTHENTICATED');
  });
});

describe('the first account, from BOOTSTRAP_TEACHER_*', () => {
  it('is created as an admin, once, and never overwritten', async () => {
    const store = createMemoryStore();
    const config = testConfig({
      BOOTSTRAP_TEACHER_USERNAME: 'Head',
      BOOTSTRAP_TEACHER_PASSWORD_HASH: await hashPassword('first password', FAST_SCRYPT),
    });
    await ensureBootstrapTeacher({ config, store, logger: createSilentLogger() });
    await ensureBootstrapTeacher({ config, store, logger: createSilentLogger() });
    const teachers = await store.teachers.list();
    expect(teachers.map((t) => [t.username, t.isAdmin])).toEqual([['head', true]]);
  });
});
