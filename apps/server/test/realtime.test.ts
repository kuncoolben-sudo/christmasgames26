import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  cardCodeForTeam,
  displayViewSchema,
  encodeCardPayload,
  PHASES,
  scannerViewSchema,
  stateSyncSchema,
  teacherViewSchema,
  type TeacherView,
} from '@reindeer/shared';
import { TokenService } from '../src/auth/tokens';
import { createMemoryStore } from '../src/db/repositories/memory';
import type { Store } from '../src/db/repositories/types';
import { createServerContext, type ServerContext } from '../src/context';
import { createSilentLogger } from '../src/logging/logger';
import { closeAllSockets, connectOk, openSocket, type Probe } from './socket-helpers';
import {
  createTestContext,
  sampleContent,
  seedTeacher,
  startTestServer,
  TestClock,
  testConfig,
  TEST_SECRET,
  type TestServer,
} from './helpers';

interface World {
  t: TestServer;
  ctx: ServerContext;
  clock: TestClock;
  teacherId: string;
  otherTeacherId: string;
  sessionId: string;
  teacherToken: string;
  /** Mints a device token the way POST /api/pair/redeem would. */
  device(role: 'display' | 'scanner', epoch?: number): Promise<string>;
  teacher(): Probe;
  display(): Promise<Probe>;
  scanner(): Promise<Probe>;
}

const servers: TestServer[] = [];

async function setup(): Promise<World> {
  const clock = new TestClock();
  const ctx = await createTestContext({ clock });
  const teacher = await seedTeacher(ctx.store, 'alice');
  const other = await seedTeacher(ctx.store, 'bob');
  const t = await startTestServer({ ctx });
  servers.push(t);
  const { id: sessionId } = await ctx.sessions.create(teacher.id, 'Socket lesson');
  const teacherToken = (await ctx.tokens.signTeacher(teacher.id)).token;
  const device = async (
    role: 'display' | 'scanner',
    epoch = ctx.sessions.peek(sessionId)!.state.deviceEpoch,
  ) =>
    (
      await ctx.tokens.signDevice({
        sessionId,
        role,
        epoch,
        deviceId: `${role}-${Math.random().toString(16).slice(2)}`,
      })
    ).token;
  return {
    t,
    ctx,
    clock,
    teacherId: teacher.id,
    otherTeacherId: other.id,
    sessionId,
    teacherToken,
    device,
    teacher: () => openSocket(t.url, 'teacher', { token: teacherToken, sessionId }),
    display: async () =>
      connectOk(openSocket(t.url, 'display', { token: await device('display') })),
    scanner: async () =>
      connectOk(openSocket(t.url, 'scanner', { token: await device('scanner') })),
  };
}

afterEach(async () => {
  closeAllSockets();
  await Promise.all(servers.splice(0).map((s) => s.close()));
});

const teacherView = (p: Probe): TeacherView => p.latest.view as TeacherView;

describe('socket handshake authentication', () => {
  let w: World;
  beforeEach(async () => {
    w = await setup();
  });

  const expectRefused = async (probe: Probe, code: string) => {
    const result = await probe.connect();
    expect(result).toMatchObject({ ok: false, code });
    expect(probe.socket.connected).toBe(false);
    expect(probe.syncs).toHaveLength(0);
  };

  it('accepts the owner of the session with a valid teacher token', async () => {
    await connectOk(w.teacher());
  });

  it('refuses missing, empty, malformed and garbage credentials', async () => {
    await expectRefused(openSocket(w.t.url, 'teacher', { auth: {} }), 'UNAUTHENTICATED');
    await expectRefused(openSocket(w.t.url, 'display', { auth: { token: '' } }), 'UNAUTHENTICATED');
    await expectRefused(
      openSocket(w.t.url, 'display', { auth: { token: 12345 } }),
      'UNAUTHENTICATED',
    );
    await expectRefused(openSocket(w.t.url, 'scanner', { token: 'garbage' }), 'UNAUTHENTICATED');
    await expectRefused(
      openSocket(w.t.url, 'teacher', { token: 'a.b.c', sessionId: w.sessionId }),
      'UNAUTHENTICATED',
    );
  });

  it('refuses an expired token with TOKEN_EXPIRED (so the UI can ask the teacher to log in again)', async () => {
    const probe = w.teacher();
    w.clock.advance(13 * 3600 * 1000);
    await expectRefused(probe, 'TOKEN_EXPIRED');
  });

  it('refuses a token used on the wrong role namespace', async () => {
    await expectRefused(openSocket(w.t.url, 'display', { token: w.teacherToken }), 'FORBIDDEN');
    await expectRefused(
      openSocket(w.t.url, 'teacher', { token: await w.device('display'), sessionId: w.sessionId }),
      'FORBIDDEN',
    );
    await expectRefused(
      openSocket(w.t.url, 'scanner', { token: await w.device('display') }),
      'FORBIDDEN',
    );
    await expectRefused(
      openSocket(w.t.url, 'display', { token: await w.device('scanner') }),
      'FORBIDDEN',
    );
  });

  it('a teacher must name the session they want to control', async () => {
    await expectRefused(
      openSocket(w.t.url, 'teacher', { token: w.teacherToken }),
      'INVALID_PAYLOAD',
    );
  });

  it('missing and foreign sessions look identical (NOT_FOUND)', async () => {
    const bobToken = (await w.ctx.tokens.signTeacher(w.otherTeacherId)).token;
    const foreign = openSocket(w.t.url, 'teacher', { token: bobToken, sessionId: w.sessionId });
    const missing = openSocket(w.t.url, 'teacher', {
      token: bobToken,
      sessionId: '99999999-9999-4999-8999-999999999999',
    });
    const junk = openSocket(w.t.url, 'teacher', { token: bobToken, sessionId: 'x'.repeat(40) });
    const [a, b, c] = await Promise.all([foreign.connect(), missing.connect(), junk.connect()]);
    expect(a).toEqual(b);
    expect(b).toEqual(c);
    expect(a).toMatchObject({ ok: false, code: 'NOT_FOUND' });
  });

  it('a device token for a session that does not exist is NOT_FOUND', async () => {
    const orphan = (
      await w.ctx.tokens.signDevice({
        sessionId: '99999999-9999-4999-8999-999999999999',
        role: 'display',
        epoch: 0,
        deviceId: 'd',
      })
    ).token;
    await expectRefused(openSocket(w.t.url, 'display', { token: orphan }), 'NOT_FOUND');
  });

  it('a token from before a revocation is DEVICE_REVOKED', async () => {
    const old = await w.device('scanner');
    w.ctx.sessions.peek(w.sessionId)!.revokeDevices({ role: 'teacher', id: w.teacherId });
    await expectRefused(openSocket(w.t.url, 'scanner', { token: old }), 'DEVICE_REVOKED');
    await connectOk(openSocket(w.t.url, 'scanner', { token: await w.device('scanner') }));
  });

  it('devices cannot join a session the teacher has ended', async () => {
    const token = await w.device('display');
    const engine = w.ctx.sessions.peek(w.sessionId)!;
    engine.dispatch(
      { type: 'end_session', expectedVersion: engine.state.version },
      { role: 'teacher', id: w.teacherId },
    );
    await expectRefused(openSocket(w.t.url, 'display', { token }), 'SESSION_CLOSED');
  });

  it('a deactivated teacher can no longer connect', async () => {
    const store = w.ctx.store.teachers as unknown as { byId: Map<string, { isActive: boolean }> };
    store.byId.get(w.teacherId)!.isActive = false;
    await expectRefused(w.teacher(), 'UNAUTHENTICATED');
  });

  it('refuses browsers from origins that are not on the allow-list', async () => {
    const probe = openSocket(w.t.url, 'display', {
      token: await w.device('display'),
      headers: { Origin: 'https://evil.example' },
    });
    const result = await probe.connect();
    expect(result.ok).toBe(false);
    expect(probe.socket.connected).toBe(false);
    // …while the configured origin is fine
    await connectOk(
      openSocket(w.t.url, 'display', {
        token: await w.device('display'),
        headers: { Origin: 'http://localhost:5173' },
      }),
    );
  });

  it('closes a socket when its credential expires (no immortal sessions)', async () => {
    // real clock + a token that lives for one second
    const real = await createTestContext();
    const teacher = await seedTeacher(real.store, 'zed');
    const t = await startTestServer({ ctx: real });
    servers.push(t);
    const { id } = await real.sessions.create(teacher.id, 'Short lived');
    const short = new TokenService({
      secret: TEST_SECRET,
      issuer: 'reindeer-race',
      teacherTtlSeconds: 1,
      deviceTtlSeconds: 1,
    });
    const token = (
      await short.signDevice({ sessionId: id, role: 'display', epoch: 0, deviceId: 'd1' })
    ).token;
    const probe = await connectOk(openSocket(t.url, 'display', { token }));
    await probe.until(
      () => probe.disconnects.length > 0,
      'server to close the expired socket',
      4_000,
    );
    expect(probe.disconnects).toEqual(['io server disconnect']);
  });
});

describe('state snapshots', () => {
  let w: World;
  beforeEach(async () => {
    w = await setup();
  });

  it('sends each role its own validated view immediately after connecting', async () => {
    const teacher = await connectOk(w.teacher());
    const display = await w.display();
    const scanner = await w.scanner();
    await Promise.all(
      [teacher, display, scanner].map((p) =>
        p.until(() => p.syncs.length > 0, `${p.role} first sync`),
      ),
    );

    const envelope = (role: 'teacher' | 'display' | 'scanner') =>
      stateSyncSchema(
        role === 'teacher'
          ? teacherViewSchema
          : role === 'display'
            ? displayViewSchema
            : scannerViewSchema,
      );
    expect(() => envelope('teacher').parse(teacher.latest)).not.toThrow();
    expect(() => envelope('display').parse(display.latest)).not.toThrow();
    expect(() => envelope('scanner').parse(scanner.latest)).not.toThrow();
    expect(teacher.latest).toMatchObject({
      protocol: 1,
      version: 0,
      view: { role: 'teacher', sessionId: w.sessionId },
    });
    expect(display.latest.view.role).toBe('display');
    expect(scanner.latest.view.role).toBe('scanner');
    expect(typeof teacher.latest.serverTime).toBe('number');
  });

  it('state:request re-sends the current snapshot and acknowledges with the version', async () => {
    const teacher = await connectOk(w.teacher());
    await teacher.until(() => teacher.syncs.length === 1, 'initial sync');
    const ack = await teacher.request();
    expect(ack).toEqual({ ok: true, version: 0 });
    await teacher.until(() => teacher.syncs.length === 2, 'requested sync');
  });

  it('client:ping returns the server clock', async () => {
    const teacher = await connectOk(w.teacher());
    const time = await teacher.raw('client:ping');
    expect(time).toBe(w.clock.now().getTime());
  });

  it('keeps display and scanner views free of secrets on the wire through a whole lesson', async () => {
    const content = await sampleContent();
    const teacher = await connectOk(w.teacher());
    const display = await w.display();
    const scanner = await w.scanner();

    for (let step = 0; step < 110; step += 1) {
      // A teacher clicks "next" every few seconds, not 110 times in a burst: let the (test) clock move so the
      // per-socket rate limiter refills like it would in a real lesson.
      w.clock.advance(500);
      const ack = await teacher.command({
        type: 'advance',
        expectedVersion: teacherView(teacher).version,
      });
      expect(ack, `step ${step}: ${JSON.stringify(ack)}`).toMatchObject({ ok: true });
      await teacher.until(() => teacherView(teacher).version === step + 1, `teacher v${step + 1}`);
    }
    await Promise.all([display, scanner].map((p) => p.waitForSyncVersion(110)));

    expect(teacherView(teacher).flow).toMatchObject({ phase: 'finished', status: 'finished' });
    expect(display.latest.view.flow).toMatchObject({ phase: 'finished', status: 'finished' });

    const phasesSeen = new Set(display.syncs.map((s) => s.view.flow.phase));
    for (const phase of PHASES) expect(phasesSeen.has(phase), `display saw ${phase}`).toBe(true);

    for (const probe of [display, scanner]) {
      const wire = probe.rawSyncs.join('\n');
      expect(wire).not.toMatch(
        /correct|cardCode|passwordHash|teacherId|contentVersion|deviceEpoch/i,
      );
      for (const team of content.teams) expect(wire).not.toContain(team.cardCode);
      for (const q of content.questions) expect(wire).not.toContain(q.id);
      for (const s of probe.syncs) {
        expect(() =>
          (probe.role === 'display' ? displayViewSchema : scannerViewSchema).parse(s.view),
        ).not.toThrow();
      }
    }
    // versions only ever go up, one step at a time, for the display
    const versions = display.syncs.map((s) => s.version);
    expect(versions).toEqual([...versions].sort((a, b) => a - b));
  });
});

describe('teacher commands over the socket', () => {
  let w: World;
  beforeEach(async () => {
    w = await setup();
  });

  it('advance is acknowledged, applied once and broadcast to every role', async () => {
    const teacher = await connectOk(w.teacher());
    const display = await w.display();
    const scanner = await w.scanner();
    const ack = await teacher.command({ type: 'advance', expectedVersion: 0 });
    expect(ack).toEqual({ ok: true, version: 1 });
    await Promise.all([teacher, display, scanner].map((p) => p.waitForSyncVersion(1)));
    for (const p of [teacher, display, scanner]) expect(p.latest.view.flow.phase).toBe('intro');
    expect(teacherView(teacher).recentEvents.map((e) => e.type)).toEqual(
      expect.arrayContaining(['session_created', 'phase_changed', 'game_started']),
    );
  });

  it('two teacher devices pressing "next" at once advance the game by exactly one step', async () => {
    const a = await connectOk(w.teacher());
    const b = await connectOk(w.teacher());
    const [ra, rb] = await Promise.all([
      a.command({ type: 'advance', expectedVersion: 0 }),
      b.command({ type: 'advance', expectedVersion: 0 }),
    ]);
    const results = [ra, rb];
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([
      { ok: false, error: { code: 'STALE_STATE', message: expect.any(String) } },
    ]);
    expect(w.ctx.sessions.peek(w.sessionId)!.state.version).toBe(1);
  });

  it('a rename reaches the projector and the dashboard, and is recorded in the audit feed', async () => {
    const teacher = await connectOk(w.teacher());
    const display = await w.display();
    const teamId = teacherView(teacher).teams[3]!.id;
    expect(await teacher.command({ type: 'rename_team', teamId, name: 'Snow Owls' })).toMatchObject(
      { ok: true },
    );
    await display.until(
      () =>
        display.latest.view.role === 'display' &&
        display.latest.view.teams[3]!.name === 'Snow Owls',
      'rename on the projector',
    );
    await teacher.until(
      () => teacherView(teacher).recentEvents.some((e) => e.type === 'team_renamed'),
      'rename in the feed',
    );
  });

  it('pause blocks advance with GAME_PAUSED and tells the scanner to stop accepting answers', async () => {
    const teacher = await connectOk(w.teacher());
    const scanner = await w.scanner();
    for (let i = 0; i < 4; i += 1) {
      await teacher.command({ type: 'advance', expectedVersion: teacherView(teacher).version });
      await teacher.until(() => teacherView(teacher).version === i + 1, `v${i + 1}`);
    }
    // emoji_question / presenting → the 4th advance opens the question
    expect(teacherView(teacher).flow.question?.status).toBe('open');
    await scanner.until(
      () => scanner.latest.view.role === 'scanner' && scanner.latest.view.acceptingAnswers,
      'scanner accepting',
    );

    expect(await teacher.command({ type: 'pause' })).toMatchObject({ ok: true });
    await scanner.until(
      () => scanner.latest.view.role === 'scanner' && !scanner.latest.view.acceptingAnswers,
      'scanner stopped',
    );
    expect(
      await teacher.command({ type: 'advance', expectedVersion: teacherView(teacher).version }),
    ).toMatchObject({
      ok: false,
      error: { code: 'GAME_PAUSED' },
    });
    expect(teacherView(teacher).allowedCommands).toEqual(['resume', 'rename_team', 'end_session']);
  });

  it('rejects malformed commands with INVALID_PAYLOAD and keeps serving', async () => {
    const teacher = await connectOk(w.teacher());
    const bad: unknown[] = [
      null,
      42,
      'advance',
      [],
      {},
      { type: 'advance' }, // expectedVersion is required
      { type: 'advance', expectedVersion: -1 },
      { type: 'advance', expectedVersion: 1.5 },
      { type: 'advance', expectedVersion: '0' },
      { type: 'advance', expectedVersion: 0, extra: true },
      { type: 'teleport' },
      { type: 'rename_team', teamId: 'x' },
      { type: 'rename_team', teamId: 'x', name: '' },
      { type: 'rename_team', teamId: 'x', name: '<script>alert(1)</script>' },
      { type: 'rename_team', teamId: 'x', name: 'x'.repeat(25) },
      { type: 'rename_team', teamId: 'x', name: 'bad\u0000name' },
      { type: 'end_session' }, // expectedVersion is required
    ];
    for (const payload of bad) {
      expect(
        await teacher.command(payload as Record<string, unknown>),
        JSON.stringify(payload),
      ).toMatchObject({
        ok: false,
        error: { code: 'INVALID_PAYLOAD' },
      });
    }
    expect(w.ctx.sessions.peek(w.sessionId)!.state.version).toBe(0);
    expect(await teacher.command({ type: 'advance', expectedVersion: 0 })).toMatchObject({
      ok: true,
    });
  });

  it('survives a client that sends a command without an acknowledgement callback', async () => {
    const teacher = await connectOk(w.teacher());
    teacher.socket.emit('teacher:command', { type: 'advance', expectedVersion: 0 });
    teacher.socket.emit('teacher:command', 'garbage');
    teacher.socket.emit('state:request');
    teacher.socket.emit('client:ping');
    await teacher.until(
      () => w.ctx.sessions.peek(w.sessionId)!.state.version === 1,
      'command applied',
    );
    expect(await teacher.request()).toMatchObject({ ok: true, version: 1 });
  });

  it('end_session closes the game for everyone: devices get the final state, a notice, then are disconnected', async () => {
    const teacher = await connectOk(w.teacher());
    const display = await w.display();
    const scanner = await w.scanner();
    expect(await teacher.command({ type: 'end_session', expectedVersion: 0 })).toEqual({
      ok: true,
      version: 1,
    });

    for (const p of [display, scanner]) {
      await p.until(() => p.disconnects.length > 0, `${p.role} disconnected`);
      expect(p.revoked).toEqual([{ reason: 'session_closed' }]);
      expect(p.latest.view.flow.status).toBe('aborted');
      expect(p.disconnects).toEqual(['io server disconnect']);
    }
    // the teacher stays connected, read-only
    await teacher.until(
      () => teacherView(teacher).flow.status === 'aborted',
      'teacher sees aborted',
    );
    expect(teacher.socket.connected).toBe(true);
    expect(teacherView(teacher).allowedCommands).toEqual([]);
    expect(await teacher.command({ type: 'pause' })).toMatchObject({
      ok: false,
      error: { code: 'SESSION_CLOSED' },
    });
  });
});

describe('scan:check (Phase 2 dry run)', () => {
  let w: World;
  beforeEach(async () => {
    w = await setup();
  });

  it('tells the scanner whose card it is, using the live roster (a rename shows up at once)', async () => {
    const scanner = await w.scanner();
    const payload = encodeCardPayload('T04');
    expect(await scanner.raw('scan:check', { payload })).toEqual({
      ok: true,
      team: { teamNo: 4, name: 'Prancer', emoji: '🍪', color: '#2A9D8F' },
    });

    const teacher = await connectOk(w.teacher());
    const team4 = teacherView(teacher).teams.find((t) => t.teamNo === 4)!;
    const renamed = await teacher.command({
      type: 'rename_team',
      teamId: team4.id,
      name: 'Prancer Pals',
      expectedVersion: teacherView(teacher).version,
    });
    expect(renamed.ok).toBe(true);
    expect(await scanner.raw('scan:check', { payload })).toMatchObject({
      ok: true,
      team: { teamNo: 4, name: 'Prancer Pals' },
    });
  });

  it('is a pure dry run: it changes nothing, whatever the phase', async () => {
    const scanner = await w.scanner();
    const before = w.ctx.sessions.peek(w.sessionId)!.state;
    for (const teamNo of [1, 5, 10]) {
      const reply = await scanner.raw('scan:check', {
        payload: encodeCardPayload(cardCodeForTeam(teamNo)),
      });
      expect(reply).toMatchObject({ ok: true, team: { teamNo } });
    }
    expect(w.ctx.sessions.peek(w.sessionId)!.state).toBe(before);
  });

  it('refuses text that is not one of our cards, and malformed requests', async () => {
    const scanner = await w.scanner();
    const invalid = { ok: false, error: { code: 'INVALID_PAYLOAD' } };
    expect(await scanner.raw('scan:check', { payload: 'https://example.com/win' })).toMatchObject(
      invalid,
    );
    expect(await scanner.raw('scan:check', { payload: 'RR1-T04-A' })).toMatchObject(invalid); // bad check char
    expect(await scanner.raw('scan:check', { payload: 'RR2-T04-Q' })).toMatchObject(invalid);
    expect(await scanner.raw('scan:check', { payload: '' })).toMatchObject(invalid);
    expect(await scanner.raw('scan:check', { payload: 'x'.repeat(500) })).toMatchObject(invalid);
    expect(await scanner.raw('scan:check', { payload: 7 })).toMatchObject(invalid);
    expect(await scanner.raw('scan:check', { payload: 'RR1-T04-Q', extra: true })).toMatchObject(
      invalid,
    );
    expect(await scanner.raw('scan:check', 'RR1-T04-Q')).toMatchObject(invalid);
    expect(await scanner.raw('scan:check')).toMatchObject(invalid);
  });

  it('only a scanner may ask: the display and the teacher get FORBIDDEN', async () => {
    const display = await w.display();
    const teacher = await connectOk(w.teacher());
    const payload = encodeCardPayload('T01');
    for (const probe of [display, teacher]) {
      expect(await probe.raw('scan:check', { payload })).toMatchObject({
        ok: false,
        error: { code: 'FORBIDDEN' },
      });
    }
  });

  it('is covered by the scanner packet budget (a flood is rate limited, not served)', async () => {
    const scanner = await w.scanner(); // budget: 40-packet burst
    const payload = encodeCardPayload('T02');
    const results = await Promise.all(
      Array.from({ length: 60 }, () => scanner.raw('scan:check', { payload })),
    );
    const limited = results.filter(
      (r) => (r as { error?: { code?: string } }).error?.code === 'RATE_LIMITED',
    );
    expect(limited.length).toBeGreaterThanOrEqual(15);
    expect(scanner.socket.connected).toBe(true);
  });
});

describe('abuse protection', () => {
  let w: World;
  beforeEach(async () => {
    w = await setup();
  });

  it('a scanner cannot send teacher commands: the event is refused and the game does not move', async () => {
    const scanner = await w.scanner();
    const ack = await scanner.raw('teacher:command', { type: 'advance', expectedVersion: 0 });
    expect(ack).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
    expect(
      await scanner.raw('teacher:command', { type: 'end_session', expectedVersion: 0 }),
    ).toMatchObject({ ok: false });
    expect(w.ctx.sessions.peek(w.sessionId)!.state).toMatchObject({
      version: 0,
      phase: 'lobby',
      status: 'active',
    });
  });

  it('a teacher command without any payload is answered with INVALID_PAYLOAD, not silence', async () => {
    const teacher = await connectOk(w.teacher());
    expect(await teacher.raw('teacher:command')).toMatchObject({
      ok: false,
      error: { code: 'INVALID_PAYLOAD' },
    });
  });

  it('a display cannot send teacher commands either', async () => {
    const display = await w.display();
    expect(
      await display.raw('teacher:command', { type: 'advance', expectedVersion: 0 }),
    ).toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });
  });

  it('unknown events are refused, and a socket that keeps misbehaving is cut off', async () => {
    const scanner = await w.scanner();
    expect(await scanner.raw('admin:dropDatabase')).toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });
    for (let i = 0; i < 40 && scanner.socket.connected; i += 1)
      scanner.socket.emit('nope:' + i, () => undefined);
    await scanner.until(() => scanner.disconnects.length > 0, 'abusive socket disconnected');
  });

  it('bursts beyond the budget get RATE_LIMITED acks (the connection survives), other sockets are unaffected', async () => {
    const display = await w.display(); // budget: 10-packet burst
    const teacher = await connectOk(w.teacher());
    const results = await Promise.all(Array.from({ length: 18 }, () => display.raw('client:ping')));
    const limited = results.filter(
      (r) =>
        typeof r === 'object' &&
        r !== null &&
        (r as { error?: { code?: string } }).error?.code === 'RATE_LIMITED',
    );
    const answered = results.filter((r) => typeof r === 'number');
    expect(answered).toHaveLength(10);
    expect(limited).toHaveLength(8);
    expect(display.socket.connected).toBe(true);
    // the teacher's own budget is separate
    expect(await teacher.raw('client:ping')).toBe(w.clock.now().getTime());
    // once time passes the display is served again
    w.clock.advance(5_000);
    expect(await display.raw('client:ping')).toBe(w.clock.now().getTime());
  });

  it('a sustained flood gets the socket disconnected', async () => {
    const display = await w.display();
    for (let i = 0; i < 80 && display.socket.connected; i += 1)
      display.socket.emit('client:ping', () => undefined);
    await display.until(() => display.disconnects.length > 0, 'flooding socket disconnected');
    expect(display.disconnects).toEqual(['io server disconnect']);
  });

  it('oversized packets drop the connection instead of being buffered', async () => {
    const teacher = await connectOk(w.teacher());
    teacher.socket.emit('teacher:command', {
      type: 'rename_team',
      teamId: 'x',
      name: 'y'.repeat(200_000),
    });
    await teacher.until(() => teacher.disconnects.length > 0, 'oversized packet disconnect');
    expect(w.ctx.sessions.peek(w.sessionId)!.state.version).toBe(0);
  });
});

describe('presence and revocation', () => {
  let w: World;
  beforeEach(async () => {
    w = await setup();
  });

  it('tells the teacher who is connected, live', async () => {
    const teacher = await connectOk(w.teacher());
    await teacher.until(() => teacher.presence.length > 0, 'initial presence');
    expect(teacher.presence.at(-1)).toEqual({ teacher: 1, display: 0, scanner: 0 });

    const display = await w.display();
    const scanner = await w.scanner();
    await teacher.until(
      () => teacher.presence.at(-1)?.display === 1 && teacher.presence.at(-1)?.scanner === 1,
      'devices counted',
    );

    display.close();
    await teacher.until(() => teacher.presence.at(-1)?.display === 0, 'display gone');
    expect(teacher.presence.at(-1)).toEqual({ teacher: 1, display: 0, scanner: 1 });
    scanner.close();
    await teacher.until(() => teacher.presence.at(-1)?.scanner === 0, 'scanner gone');
  });

  it('presence is per session: another lesson’s devices are invisible', async () => {
    const teacher = await connectOk(w.teacher());
    const { id: other } = await w.ctx.sessions.create(w.teacherId, 'Other lesson');
    const token = (
      await w.ctx.tokens.signDevice({ sessionId: other, role: 'display', epoch: 0, deviceId: 'x' })
    ).token;
    await connectOk(openSocket(w.t.url, 'display', { token }));
    await new Promise((r) => setTimeout(r, 100));
    expect(teacher.presence.at(-1)).toEqual({ teacher: 1, display: 0, scanner: 0 });
  });

  it('revoke over HTTP disconnects every device with a notice, and only devices', async () => {
    const teacher = await connectOk(w.teacher());
    const display = await w.display();
    const scanner = await w.scanner();
    const oldDisplayToken = await w.device('display');

    const res = await fetch(`${w.t.url}/api/sessions/${w.sessionId}/devices/revoke`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${w.teacherToken}` },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deviceEpoch: 1 });

    for (const p of [display, scanner]) {
      await p.until(() => p.disconnects.length > 0, `${p.role} revoked`);
      expect(p.revoked).toEqual([{ reason: 'devices_revoked' }]);
      // a revoked device receives nothing after the notice (no state of the new version)
      expect(p.syncs.every((s) => s.version === 0)).toBe(true);
    }
    expect(teacher.socket.connected).toBe(true);
    await teacher.until(() => teacherView(teacher).deviceEpoch === 1, 'teacher sees the new epoch');

    // the old credential is useless now; a freshly paired device works
    const retry = await openSocket(w.t.url, 'display', { token: oldDisplayToken }).connect();
    expect(retry).toMatchObject({ ok: false, code: 'DEVICE_REVOKED' });
    await connectOk(openSocket(w.t.url, 'display', { token: await w.device('display') }));
  });

  it('devices paired through the real HTTP flow can connect', async () => {
    const issued = await fetch(`${w.t.url}/api/sessions/${w.sessionId}/pairing`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${w.teacherToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ role: 'scanner' }),
    });
    const { code } = (await issued.json()) as { code: string };
    const redeemed = await fetch(`${w.t.url}/api/pair/redeem`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    const { token, role, sessionId } = (await redeemed.json()) as {
      token: string;
      role: 'scanner';
      sessionId: string;
    };
    expect({ role, sessionId }).toEqual({ role: 'scanner', sessionId: w.sessionId });
    const teacher = await connectOk(w.teacher());
    const scanner = await connectOk(openSocket(w.t.url, role, { token }));
    await scanner.until(() => scanner.syncs.length > 0, 'scanner sync');
    await teacher.until(() => teacher.presence.at(-1)?.scanner === 1, 'scanner counted');
    await teacher.until(
      () => teacherView(teacher).recentEvents.some((e) => e.type === 'device_paired'),
      'pairing audited',
    );
  });
});

describe('reconnection and server restarts', () => {
  afterEach(() => {
    closeAllSockets();
  });

  it('a client that reconnects gets the current state again, even when it missed changes', async () => {
    const w = await setup();
    const display = await w.display();
    display.close();
    await display.until(() => display.disconnects.length > 0, 'closed');

    const teacher = await connectOk(w.teacher());
    for (let i = 0; i < 3; i += 1) {
      await teacher.command({ type: 'advance', expectedVersion: teacherView(teacher).version });
      await teacher.until(() => teacherView(teacher).version === i + 1, `v${i + 1}`);
    }
    const again = await w.display();
    await again.waitForSyncVersion(3);
    expect(again.latest.view.flow.phase).toBe('emoji_question');
  });

  it('socket.io auto-reconnect restores the stream after a dropped connection', async () => {
    const w = await setup();
    const probe = openSocket(w.t.url, 'display', {
      token: await w.device('display'),
      reconnection: true,
    });
    await connectOk(probe);
    await probe.until(() => probe.syncs.length === 1, 'first sync');

    // simulate a network drop: kill the transport underneath the client
    (probe.socket.io.engine as unknown as { close(): void }).close();
    await probe.until(() => probe.disconnects.length === 1, 'drop noticed');
    const teacher = await connectOk(w.teacher());
    await teacher.command({ type: 'advance', expectedVersion: 0 });
    await probe.until(
      () => probe.socket.connected && probe.latest.version === 1,
      'reconnected with fresh state',
      6_000,
    );
  });

  it('a restarted server restores the lesson from the database and clients carry on', async () => {
    const store: Store = createMemoryStore();
    const first = await (async () => {
      const clock = new TestClock();
      const ctx = await createServerContext({
        config: testConfig(),
        logger: createSilentLogger(),
        store,
        content: await sampleContent(),
        clock,
      });
      const teacher = await seedTeacher(store, 'alice');
      const t = await startTestServer({ ctx });
      return { ctx, t, teacher, clock };
    })();
    const { id: sessionId } = await first.ctx.sessions.create(first.teacher.id, 'Survivor');
    const teacherToken = (await first.ctx.tokens.signTeacher(first.teacher.id)).token;
    const displayToken = (
      await first.ctx.tokens.signDevice({ sessionId, role: 'display', epoch: 0, deviceId: 'd1' })
    ).token;

    const t1 = await connectOk(
      openSocket(first.t.url, 'teacher', { token: teacherToken, sessionId }),
    );
    for (let i = 0; i < 6; i += 1) {
      await t1.command({ type: 'advance', expectedVersion: teacherView(t1).version });
      await t1.until(() => teacherView(t1).version === i + 1, `v${i + 1}`);
    }
    const teamId = teacherView(t1).teams[0]!.id;
    await t1.command({ type: 'rename_team', teamId, name: 'Survivors' });
    await t1.command({ type: 'pause' });
    await t1.until(() => teacherView(t1).version === 8, 'v8');
    const before = teacherView(t1);
    closeAllSockets();
    await first.t.close(); // graceful: flushes the write-behind queue

    // a completely new process: new context, same database, same secret
    const clock2 = new TestClock('2026-12-10T09:30:00.000Z');
    const ctx2 = await createServerContext({
      config: testConfig(),
      logger: createSilentLogger(),
      store,
      content: await sampleContent(),
      clock: clock2,
    });
    const t2 = await startTestServer({ ctx: ctx2 });
    servers.push(t2);

    const teacher2 = await connectOk(
      openSocket(t2.url, 'teacher', { token: teacherToken, sessionId }),
    );
    const display2 = await connectOk(openSocket(t2.url, 'display', { token: displayToken }));
    await teacher2.until(() => teacher2.syncs.length > 0, 'restored sync');
    const after = teacherView(teacher2);
    expect(after).toMatchObject({
      version: before.version,
      flow: before.flow,
      deviceEpoch: before.deviceEpoch,
      boss: before.boss,
    });
    expect(after.teams).toEqual(before.teams);
    expect(after.teams[0]!.name).toBe('Survivors');
    expect(after.flow.paused).toBe(true);
    expect(after.recentEvents.map((e) => e.type)).toContain('team_renamed');
    await display2.until(() => display2.syncs.length > 0, 'display restored');

    // and the lesson continues exactly where it stopped
    expect(await teacher2.command({ type: 'resume' })).toMatchObject({
      ok: true,
      version: before.version + 1,
    });
    expect(
      await teacher2.command({ type: 'advance', expectedVersion: before.version + 1 }),
    ).toMatchObject({ ok: true });
  });
});

describe('persistence health', () => {
  it('shows "degraded" on the teacher dashboard while the database is failing, and recovers on its own', async () => {
    const w = await setup();
    const teacher = await connectOk(w.teacher());
    await teacher.until(() => teacher.syncs.length > 0, 'first sync');
    expect(teacherView(teacher).persistence).toBe('ok');

    const original = w.ctx.store.sessions.persist.bind(w.ctx.store.sessions);
    let failing = true;
    w.ctx.store.sessions.persist = (input) =>
      failing ? Promise.reject(new Error('database offline')) : original(input);

    await teacher.command({ type: 'advance', expectedVersion: 0 });
    await teacher.until(() => teacherView(teacher).persistence === 'degraded', 'degraded flag');
    // the game itself keeps working while the database is down
    expect(await teacher.command({ type: 'advance', expectedVersion: 1 })).toMatchObject({
      ok: true,
      version: 2,
    });

    failing = false;
    await teacher.until(() => teacherView(teacher).persistence === 'ok', 'recovery', 6_000);
    // nothing was lost: the stored snapshot caught up
    await w.ctx.sessions.flush();
    expect((await w.ctx.store.sessions.load(w.sessionId))!.session.version).toBe(2);
  });
});
