import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  cardCodeForTeam,
  displayViewSchema,
  encodeCardPayload,
  PHASES,
  PROTOCOL_VERSION,
  scannerViewSchema,
  stateSyncSchema,
  teacherViewSchema,
  type DisplayView,
  type ScannerView,
  type TeacherView,
} from '@reindeer/shared';
import { TokenService } from '../src/auth/tokens';
import { createMemoryStore } from '../src/db/repositories/memory';
import type { SessionRepository, Store } from '../src/db/repositories/types';
import { createServerContext, type ServerContext } from '../src/context';
import { createLogger, createSilentLogger, type Logger } from '../src/logging/logger';
import { closeAllSockets, connectOk, openSocket, type Probe } from './socket-helpers';
import {
  createTestContext,
  sampleContent,
  sampleLibrary,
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

async function setup(options: { logger?: Logger } = {}): Promise<World> {
  const clock = new TestClock();
  const base = await createTestContext({ clock });
  // The gateway logs through `ctx.logger`; tests that read the log swap in a recording one.
  const ctx: ServerContext = options.logger ? { ...base, logger: options.logger } : base;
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
      protocol: PROTOCOL_VERSION,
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
      expect(wire).not.toMatch(/cardCode|passwordHash|teacherId|contentVersion|deviceEpoch/i);
      for (const team of content.teams) expect(wire).not.toContain(team.cardCode);
      for (const s of probe.syncs) {
        expect(() =>
          (probe.role === 'display' ? displayViewSchema : scannerViewSchema).parse(s.view),
        ).not.toThrow();
      }
    }

    // The scanner phone never receives a question, an answer key or a result — only who has answered.
    const scannerWire = scanner.rawSyncs.join('\n');
    expect(scannerWire).not.toMatch(/correct|prompt|options/i);
    for (const q of content.questions) expect(scannerWire).not.toContain(q.id);

    // The projector gets the question WITHOUT its key; the key (and any result) appears only at the reveal.
    expect(display.syncs.length).toBe(display.rawSyncs.length);
    let revealsSeen = 0;
    display.syncs.forEach((sync, i) => {
      const raw = display.rawSyncs[i]!;
      const view = displayViewSchema.parse(sync.view);
      if (view.flow.question?.status === 'revealed') {
        revealsSeen += 1;
        expect(view.activeQuestion?.reveal, `reveal at v${sync.version}`).not.toBeNull();
      } else {
        expect(raw, `no key before the reveal (v${sync.version})`).not.toMatch(
          /correct|reveal":\{/i,
        );
        expect(view.activeQuestion?.reveal ?? null).toBeNull();
      }
    });
    expect(revealsSeen).toBe(25); // one reveal per question, each seen by the projector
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

  it('works over long-polling alone, for a network that does not let WebSockets through', async () => {
    // The web app starts on long-polling and upgrades; behind a school proxy the upgrade never happens, and the
    // lesson must go on exactly the same (Phase 6: this was the fallback the docs promised and nothing tested).
    const teacher = await connectOk(
      openSocket(w.t.url, 'teacher', {
        token: w.teacherToken,
        sessionId: w.sessionId,
        transports: ['polling'],
      }),
    );
    const display = await connectOk(
      openSocket(w.t.url, 'display', { token: await w.device('display'), transports: ['polling'] }),
    );
    const scanner = await connectOk(
      openSocket(w.t.url, 'scanner', { token: await w.device('scanner'), transports: ['polling'] }),
    );
    for (const p of [teacher, display, scanner]) {
      expect(p.socket.io.engine.transport.name, `${p.role} transport`).toBe('polling');
    }
    expect(await teacher.command({ type: 'advance', expectedVersion: 0 })).toEqual({
      ok: true,
      version: 1,
    });
    await Promise.all([teacher, display, scanner].map((p) => p.waitForSyncVersion(1)));
    for (const p of [teacher, display, scanner]) expect(p.latest.view.flow.phase).toBe('intro');
    expect(await scanner.raw('scan:check', { payload: 'not a card' })).toMatchObject({ ok: false });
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

  it('deleting an ended game cuts off every screen still on it, and nothing can join it again', async () => {
    const teacher = await connectOk(w.teacher());
    const display = await w.display();
    const deviceToken = await w.device('display');
    expect(await teacher.command({ type: 'end_session', expectedVersion: 0 })).toMatchObject({
      ok: true,
    });
    await display.until(() => display.disconnects.length > 0, 'display disconnected at the end');

    await w.ctx.sessions.deleteClosed(w.sessionId, w.teacherId);
    await teacher.until(() => teacher.disconnects.length > 0, 'teacher disconnected');
    expect(teacher.disconnects).toEqual(['io server disconnect']);

    // a teacher tab or a projector that tries to come back is told the game does not exist
    expect(await w.teacher().connect()).toMatchObject({ ok: false, code: 'NOT_FOUND' });
    const again = await openSocket(w.t.url, 'display', { token: deviceToken }).connect();
    expect(again).toMatchObject({ ok: false });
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

describe('scan:submit (Phase 3 answers)', () => {
  let w: World;
  beforeEach(async () => {
    w = await setup();
  });

  const card = (teamNo: number): string => encodeCardPayload(cardCodeForTeam(teamNo));
  const serverVersion = (): number => w.ctx.sessions.peek(w.sessionId)!.state.version;

  /** Presses "next" `steps` times, waiting for the dashboard to see each step. */
  async function advance(teacher: Probe, steps: number): Promise<void> {
    for (let i = 0; i < steps; i += 1) {
      const version = teacherView(teacher).version;
      expect(await teacher.command({ type: 'advance', expectedVersion: version })).toMatchObject({
        ok: true,
      });
      await teacher.until(() => teacherView(teacher).version === version + 1, `v${version + 1}`);
    }
  }

  /** Four steps from the lobby: intro, the activity card, the question on screen, then answers open. */
  async function openFirstQuestion(): Promise<{ teacher: Probe; display: Probe; scanner: Probe }> {
    const teacher = await connectOk(w.teacher());
    const display = await w.display();
    const scanner = await w.scanner();
    await advance(teacher, 4);
    expect(teacherView(teacher).flow.question).toMatchObject({ status: 'open', index: 0 });
    await scanner.until(
      () => scanner.latest.view.role === 'scanner' && scanner.latest.view.acceptingAnswers,
      'scanner accepting',
    );
    return { teacher, display, scanner };
  }

  const scannerView = (p: Probe): ScannerView => p.latest.view as ScannerView;
  const displayView = (p: Probe): DisplayView => p.latest.view as DisplayView;

  it('judges a scanned answer on the server and shows each role only what it may see', async () => {
    const { teacher, display, scanner } = await openFirstQuestion();
    const teams = teacherView(teacher).teams;

    // Question 1 is keyed "B". Team 3 is right; team 5 is wrong. The phone sends only a card and a letter.
    expect(
      await scanner.raw('scan:submit', {
        payload: card(3),
        option: 'B',
        meta: { confidence: 0.93, angleDeg: 92, frameId: 41, capturedAt: 1_000 },
      }),
    ).toMatchObject({ ok: true, team: { teamNo: 3 }, option: 'B' });
    expect(await scanner.raw('scan:submit', { payload: card(5), option: 'C' })).toMatchObject({
      ok: true,
      team: { teamNo: 5 },
      option: 'C',
    });

    // The teacher knows everything at once.
    await teacher.until(
      () => teacherView(teacher).activeQuestion?.answers.filter((a) => a.option).length === 2,
      'teacher sees both answers',
    );
    const q = teacherView(teacher).activeQuestion!;
    expect(q.correct).toBe('B');
    expect(q.answers[2]).toMatchObject({
      teamId: teams[2]!.id,
      option: 'B',
      correct: true,
      source: 'scanner',
    });
    expect(q.answers[4]).toMatchObject({
      teamId: teams[4]!.id,
      option: 'C',
      correct: false,
      source: 'scanner',
    });
    expect(teacherView(teacher).teams[2]).toMatchObject({ score: 10, correctCount: 1 });
    expect(teacherView(teacher).teams[4]).toMatchObject({ score: 0, correctCount: 0 });
    expect(teacherView(teacher).recentEvents.map((e) => e.type)).toContain('answer_accepted');

    // The projector gets a tick per team and nothing else: no letter, no result, no score yet.
    await display.until(
      () => displayView(display).activeQuestion?.answeredTeamIds.length === 2,
      'projector ticks',
    );
    expect(displayView(display).activeQuestion).toMatchObject({ reveal: null });
    expect(displayView(display).activeQuestion!.answeredTeamIds.sort()).toEqual(
      [teams[2]!.id, teams[4]!.id].sort(),
    );
    expect(displayView(display).teams[2]!.score).toBe(0);
    expect(display.rawSyncs.at(-1)).not.toMatch(/correct|reveal":\{/i);

    // The phone only learns who has answered.
    await scanner.until(() => scannerView(scanner).answeredTeamIds.length === 2, 'scanner ticks');
    expect(scanner.rawSyncs.at(-1)).not.toMatch(/correct|prompt|options/i);

    // Close, then reveal: now the projector gets the key, each team's result and the new scores.
    await advance(teacher, 2);
    await display.until(
      () => (displayView(display).activeQuestion?.reveal ?? null) !== null,
      'projector reveal',
    );
    const reveal = displayView(display).activeQuestion!.reveal!;
    expect(reveal.correct).toBe('B');
    expect(reveal.results.find((r) => r.teamId === teams[2]!.id)).toMatchObject({
      option: 'B',
      outcome: 'correct',
      points: 10,
    });
    expect(reveal.results.find((r) => r.teamId === teams[4]!.id)).toMatchObject({
      option: 'C',
      outcome: 'wrong',
      points: 0,
    });
    expect(reveal.results.filter((r) => r.outcome === 'none')).toHaveLength(8);
    expect(displayView(display).teams[2]!.score).toBe(10);
    expect(displayView(display).teams[4]!.score).toBe(0);
  });

  it('takes one answer per team: a second try — another letter, even after closing — is DUPLICATE_ANSWER', async () => {
    const { teacher, scanner } = await openFirstQuestion();
    expect(await scanner.raw('scan:submit', { payload: card(2), option: 'A' })).toMatchObject({
      ok: true,
      option: 'A',
    });
    const versionAfterFirst = serverVersion();

    const duplicate = {
      ok: false,
      error: { code: 'DUPLICATE_ANSWER' },
      team: { teamNo: 2 },
      recordedOption: 'A',
    };
    expect(await scanner.raw('scan:submit', { payload: card(2), option: 'A' })).toMatchObject(
      duplicate,
    );
    expect(await scanner.raw('scan:submit', { payload: card(2), option: 'B' })).toMatchObject(
      duplicate,
    );
    expect(serverVersion()).toBe(versionAfterFirst);

    await advance(teacher, 1); // the teacher closes the question
    expect(teacherView(teacher).flow.question?.status).toBe('closed');
    // still "already answered" — not "closed" — so the phone can show what was recorded
    expect(await scanner.raw('scan:submit', { payload: card(2), option: 'B' })).toMatchObject(
      duplicate,
    );
    // a team that never answered is simply too late
    expect(await scanner.raw('scan:submit', { payload: card(7), option: 'B' })).toEqual({
      ok: false,
      error: { code: 'QUESTION_NOT_OPEN', message: expect.any(String) },
      team: expect.objectContaining({ teamNo: 7 }),
    });
    expect(teacherView(teacher).activeQuestion!.answers.filter((a) => a.option)).toHaveLength(1);
  });

  it('refuses answers before the question opens, while the game is paused and for cards that are not ours', async () => {
    const teacher = await connectOk(w.teacher());
    const scanner = await w.scanner();
    const notOpen = { ok: false, error: { code: 'QUESTION_NOT_OPEN' }, team: { teamNo: 1 } };

    expect(await scanner.raw('scan:submit', { payload: card(1), option: 'B' })).toMatchObject(
      notOpen,
    ); // lobby
    await advance(teacher, 3); // the question is on screen but answers are not open yet
    expect(teacherView(teacher).flow.question?.status).toBe('presenting');
    expect(await scanner.raw('scan:submit', { payload: card(1), option: 'B' })).toMatchObject(
      notOpen,
    );

    await advance(teacher, 1);
    expect(await teacher.command({ type: 'pause' })).toMatchObject({ ok: true });
    expect(await scanner.raw('scan:submit', { payload: card(1), option: 'B' })).toMatchObject({
      ok: false,
      error: { code: 'GAME_PAUSED' },
    });
    expect(await teacher.command({ type: 'resume' })).toMatchObject({ ok: true });

    const frozen = serverVersion();
    for (const payload of ['https://example.com/win', 'RR1-T01-A', 'RR2-T01-Q', '']) {
      expect(await scanner.raw('scan:submit', { payload, option: 'B' })).toMatchObject({
        ok: false,
        error: { code: 'INVALID_PAYLOAD' },
      });
    }
    expect(serverVersion()).toBe(frozen);
    // and after all that, the real card is accepted
    expect(await scanner.raw('scan:submit', { payload: card(1), option: 'B' })).toMatchObject({
      ok: true,
    });
  });

  it('refuses malformed submissions with INVALID_PAYLOAD and changes nothing', async () => {
    const { scanner } = await openFirstQuestion();
    const frozen = serverVersion();
    const invalid = { ok: false, error: { code: 'INVALID_PAYLOAD' } };
    const attempts: unknown[] = [
      { payload: card(1), option: 'E' },
      { payload: card(1), option: 'b' },
      { payload: card(1), option: 7 },
      { payload: card(1) },
      { option: 'B' },
      { payload: card(1), option: 'B', teamId: 'a-team-id' }, // a phone can never choose the team
      { payload: card(1), option: 'B', correct: true },
      { payload: card(1), option: 'B', meta: { confidence: 7 } },
      { payload: card(1), option: 'B', meta: { frameId: -1 } },
      { payload: card(1), option: 'B', meta: { extra: true } },
      { payload: 'x'.repeat(500), option: 'B' },
      card(1),
      null,
    ];
    for (const attempt of attempts) {
      expect(await scanner.raw('scan:submit', attempt), JSON.stringify(attempt)).toMatchObject(
        invalid,
      );
    }
    expect(await scanner.raw('scan:submit')).toMatchObject(invalid);
    expect(serverVersion()).toBe(frozen);
    expect(scanner.socket.connected).toBe(true);
  });

  it('only a scanner may submit: the display and the teacher get FORBIDDEN and nothing is recorded', async () => {
    const { teacher, display } = await openFirstQuestion();
    const frozen = serverVersion();
    for (const probe of [display, teacher]) {
      expect(await probe.raw('scan:submit', { payload: card(1), option: 'B' })).toMatchObject({
        ok: false,
        error: { code: 'FORBIDDEN' },
      });
    }
    expect(serverVersion()).toBe(frozen);
  });

  it('a flood of identical submissions is rate limited and still leaves exactly one answer', async () => {
    const { scanner } = await openFirstQuestion(); // budget: 40-packet burst
    const results = (await Promise.all(
      Array.from({ length: 60 }, () =>
        scanner.raw('scan:submit', { payload: card(1), option: 'B' }),
      ),
    )) as Array<{ ok: boolean; error?: { code: string } }>;
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const codes = results.filter((r) => !r.ok).map((r) => r.error?.code);
    expect(codes).toContain('RATE_LIMITED');
    expect(codes.every((c) => c === 'DUPLICATE_ANSWER' || c === 'RATE_LIMITED')).toBe(true);
    expect(w.ctx.sessions.peek(w.sessionId)!.state.answers.filter((a) => a.teamId).length).toBe(1);
    expect(scanner.socket.connected).toBe(true);
  });

  it('lets the teacher reopen an answer: that card may answer once more, even after the question closed', async () => {
    const { teacher, display, scanner } = await openFirstQuestion();
    const team4 = teacherView(teacher).teams[3]!;
    expect(await scanner.raw('scan:submit', { payload: card(4), option: 'C' })).toMatchObject({
      ok: true,
    });
    await advance(teacher, 1); // closed
    expect(await scanner.raw('scan:submit', { payload: card(4), option: 'B' })).toMatchObject({
      ok: false,
      error: { code: 'DUPLICATE_ANSWER' },
      recordedOption: 'C',
    });

    expect(await teacher.command({ type: 'reopen_answer', teamId: team4.id })).toMatchObject({
      ok: true,
    });
    await scanner.until(
      () => scannerView(scanner).reopenedTeamIds.includes(team4.id),
      'scanner told about the reopen',
    );
    expect(scannerView(scanner)).toMatchObject({ acceptingAnswers: false, answeredTeamIds: [] });
    await teacher.until(
      () => teacherView(teacher).activeQuestion?.answers[3]?.reopened === true,
      'teacher sees the reopened team',
    );
    expect(teacherView(teacher).activeQuestion!.answers[3]).toMatchObject({
      option: null,
      reopened: true,
    });
    // the old answer no longer counts anywhere
    await display.until(
      () => displayView(display).activeQuestion?.answeredTeamIds.length === 0,
      'projector tick removed',
    );

    // one more go — right this time
    expect(await scanner.raw('scan:submit', { payload: card(4), option: 'B' })).toMatchObject({
      ok: true,
      option: 'B',
    });
    expect(await scanner.raw('scan:submit', { payload: card(4), option: 'A' })).toMatchObject({
      ok: false,
      error: { code: 'DUPLICATE_ANSWER' },
      recordedOption: 'B',
    });
    // another team that never answered is still too late
    expect(await scanner.raw('scan:submit', { payload: card(8), option: 'B' })).toMatchObject({
      ok: false,
      error: { code: 'QUESTION_NOT_OPEN' },
    });
    await teacher.until(
      () => teacherView(teacher).teams[3]!.score === 10,
      'the second answer scored',
    );
    const events = teacherView(teacher).recentEvents.map((e) => e.type);
    expect(events).toEqual(expect.arrayContaining(['answer_accepted', 'answer_reopened']));
  });

  it('lets the teacher record an answer by hand, and that card then counts as answered', async () => {
    const { teacher, scanner } = await openFirstQuestion();
    const team6 = teacherView(teacher).teams[5]!;
    expect(
      await teacher.command({ type: 'manual_answer', teamId: team6.id, option: 'B' }),
    ).toMatchObject({ ok: true });
    await teacher.until(
      () => teacherView(teacher).activeQuestion?.answers[5]?.option === 'B',
      'teacher sees the hand-written answer',
    );
    expect(teacherView(teacher).activeQuestion!.answers[5]).toMatchObject({
      correct: true,
      source: 'teacher',
    });
    expect(await scanner.raw('scan:submit', { payload: card(6), option: 'A' })).toMatchObject({
      ok: false,
      error: { code: 'DUPLICATE_ANSWER' },
      recordedOption: 'B',
    });
    // the same pipeline refuses a second hand-written answer, and unknown teams
    expect(
      await teacher.command({ type: 'manual_answer', teamId: team6.id, option: 'C' }),
    ).toMatchObject({ ok: false, error: { code: 'DUPLICATE_ANSWER' } });
    expect(
      await teacher.command({ type: 'manual_answer', teamId: 'no-such-team', option: 'C' }),
    ).toMatchObject({ ok: false, error: { code: 'UNKNOWN_TEAM' } });
  });

  it('a scanner cannot reopen or hand-write answers, and a display cannot either', async () => {
    const { teacher, display, scanner } = await openFirstQuestion();
    const teamId = teacherView(teacher).teams[0]!.id;
    await scanner.raw('scan:submit', { payload: card(1), option: 'B' });
    const frozen = serverVersion();
    for (const probe of [scanner, display]) {
      for (const command of [
        { type: 'manual_answer', teamId: teacherView(teacher).teams[1]!.id, option: 'B' },
        { type: 'reopen_answer', teamId },
      ]) {
        expect(await probe.raw('teacher:command', command)).toMatchObject({
          ok: false,
          error: { code: 'FORBIDDEN' },
        });
      }
    }
    expect(serverVersion()).toBe(frozen);
  });

  it('reports INTERNAL for an unexpected failure and never writes a card payload to the log', async () => {
    closeAllSockets();
    await Promise.all(servers.splice(0).map((s) => s.close()));
    const lines: string[] = [];
    const logger = createLogger({
      level: 'trace',
      destination: { write: (line: string) => void lines.push(line) },
    });
    w = await setup({ logger });
    const { scanner } = await openFirstQuestion();

    // ordinary traffic: accepted, duplicate, refused, malformed, dry run
    await scanner.raw('scan:submit', { payload: card(1), option: 'B' });
    await scanner.raw('scan:submit', { payload: card(1), option: 'C' });
    await scanner.raw('scan:submit', { payload: 'RR1-T02-A', option: 'B' });
    await scanner.raw('scan:submit', { payload: card(2), option: 'Z' });
    await scanner.raw('scan:check', { payload: card(3) });

    // and a crash inside the handler: logged (so it can be found) but without the card text
    const engine = w.ctx.sessions.peek(w.sessionId)!;
    engine.submitAnswer = () => {
      throw new Error('boom');
    };
    expect(await scanner.raw('scan:submit', { payload: card(4), option: 'B' })).toMatchObject({
      ok: false,
      error: { code: 'INTERNAL' },
    });

    const log = lines.join('');
    expect(log).toContain('scan:submit failed'); // so the assertions below are not vacuous
    for (let teamNo = 1; teamNo <= 10; teamNo += 1) {
      expect(log).not.toContain(card(teamNo));
      expect(log).not.toContain(cardCodeForTeam(teamNo));
    }
    expect(log).not.toContain('RR1-T02-A');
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

  it('counts the connected devices of a session for the server (an idle session is only freed when there are none)', async () => {
    const realtime = w.t.server.realtime;
    expect(realtime.devicesConnected(w.sessionId)).toBe(0);
    const teacher = await connectOk(w.teacher());
    expect(realtime.devicesConnected(w.sessionId)).toBe(1);
    const display = await w.display();
    const scanner = await w.scanner();
    expect(realtime.devicesConnected(w.sessionId)).toBe(3);
    display.close();
    await teacher.until(
      () => realtime.devicesConnected(w.sessionId) === 2,
      'the projector to leave',
    );
    scanner.close();
    teacher.close();
    await teacher.until(() => realtime.devicesConnected(w.sessionId) === 0, 'everybody to leave');
    expect(realtime.devicesConnected('00000000-0000-4000-8000-000000000000')).toBe(0);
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
        content: await sampleLibrary(),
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
      content: await sampleLibrary(),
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

  it('writes the lesson to the database BEFORE it disconnects a single device (a rolling deploy hands the class over to an instance that reads it)', async () => {
    const memory: Store = createMemoryStore();
    let persisted = 0;
    // a database that takes its time, so the write-behind queue is still busy when the shutdown starts
    const sessions: SessionRepository = {
      create: (stored) => memory.sessions.create(stored),
      load: (id) => memory.sessions.load(id),
      listByTeacher: (teacherId) => memory.sessions.listByTeacher(teacherId),
      recentEvents: (id, limit) => memory.sessions.recentEvents(id, limit),
      deleteClosed: (id, teacherId) => memory.sessions.deleteClosed(id, teacherId),
      persist: async (input) => {
        await new Promise((resolve) => setTimeout(resolve, 200));
        const outcome = await memory.sessions.persist(input);
        persisted += 1;
        return outcome;
      },
    };
    const store: Store = { ...memory, sessions };
    const ctx = await createServerContext({
      config: testConfig(),
      logger: createSilentLogger(),
      store,
      content: await sampleLibrary(),
    });
    const teacher = await seedTeacher(store, 'alice');
    const t = await startTestServer({ ctx });
    const { id: sessionId } = await ctx.sessions.create(teacher.id, 'Hand-over');
    await ctx.sessions.flush();
    persisted = 0;
    const teacherToken = (await ctx.tokens.signTeacher(teacher.id)).token;

    const t1 = await connectOk(openSocket(t.url, 'teacher', { token: teacherToken, sessionId }));
    let writtenWhenCutOff = -1;
    t1.socket.on('disconnect', () => {
      writtenWhenCutOff = persisted;
    });
    expect(await t1.command({ type: 'advance', expectedVersion: 0 })).toMatchObject({ ok: true });
    // the answer to the teacher is instant; the (slow) database has not finished writing the change yet
    expect(persisted).toBe(0);

    const flushed = await t.server.close();

    expect(flushed).toBe(true);
    await t1.until(() => t1.disconnects.length > 0, 'the device sees the cut-off');
    // by the time the first device was cut off, the change was already in the database...
    expect(writtenWhenCutOff).toBe(1);
    // ...so an instance that starts reading now sees the state the class was looking at
    expect((await store.sessions.load(sessionId))!.session.version).toBe(1);
  });

  it('still shuts down on time when the database cannot be reached: the devices are cut off and the failure is reported', async () => {
    const memory: Store = createMemoryStore();
    const sessions: SessionRepository = {
      create: (stored) => memory.sessions.create(stored),
      load: (id) => memory.sessions.load(id),
      listByTeacher: (teacherId) => memory.sessions.listByTeacher(teacherId),
      recentEvents: (id, limit) => memory.sessions.recentEvents(id, limit),
      deleteClosed: (id, teacherId) => memory.sessions.deleteClosed(id, teacherId),
      persist: (input) => memory.sessions.persist(input),
    };
    const store: Store = { ...memory, sessions };
    const ctx = await createServerContext({
      config: testConfig(),
      logger: createSilentLogger(),
      store,
      content: await sampleLibrary(),
    });
    const teacher = await seedTeacher(store, 'alice');
    const t = await startTestServer({ ctx });
    const { id: sessionId } = await ctx.sessions.create(teacher.id, 'No database');
    await ctx.sessions.flush();
    const teacherToken = (await ctx.tokens.signTeacher(teacher.id)).token;
    const t1 = await connectOk(openSocket(t.url, 'teacher', { token: teacherToken, sessionId }));

    sessions.persist = () => Promise.reject(new Error('Connection terminated unexpectedly'));
    expect(await t1.command({ type: 'advance', expectedVersion: 0 })).toMatchObject({ ok: true });

    const started = Date.now();
    const flushed = await t.server.close();
    const took = Date.now() - started;

    expect(flushed).toBe(false);
    await t1.until(() => t1.disconnects.length > 0, 'the device sees the cut-off');
    // 3 s to try the hand-over flush + 1 s for the second: far inside the 10 s the process is given
    expect(took).toBeGreaterThanOrEqual(3_000);
    expect(took).toBeLessThan(6_500);
  }, 12_000);

  it('a restarted server remembers who answered, the scores and an answer the teacher reopened', async () => {
    const store: Store = createMemoryStore();
    const boot = async (clock: TestClock) => {
      const ctx = await createServerContext({
        config: testConfig(),
        logger: createSilentLogger(),
        store,
        content: await sampleLibrary(),
        clock,
      });
      return { ctx, t: await startTestServer({ ctx }) };
    };
    const first = await boot(new TestClock());
    const alice = await seedTeacher(store, 'alice');
    const { id: sessionId } = await first.ctx.sessions.create(alice.id, 'Answers survive');
    const teacherToken = (await first.ctx.tokens.signTeacher(alice.id)).token;
    const scannerToken = (
      await first.ctx.tokens.signDevice({ sessionId, role: 'scanner', epoch: 0, deviceId: 's1' })
    ).token;

    const t1 = await connectOk(
      openSocket(first.t.url, 'teacher', { token: teacherToken, sessionId }),
    );
    const s1 = await connectOk(openSocket(first.t.url, 'scanner', { token: scannerToken }));
    for (let i = 0; i < 4; i += 1) {
      await t1.command({ type: 'advance', expectedVersion: teacherView(t1).version });
      await t1.until(() => teacherView(t1).version === i + 1, `v${i + 1}`);
    }
    const card = (teamNo: number): string => encodeCardPayload(cardCodeForTeam(teamNo));
    expect(await s1.raw('scan:submit', { payload: card(1), option: 'B' })).toMatchObject({
      ok: true,
    }); // right
    expect(await s1.raw('scan:submit', { payload: card(2), option: 'A' })).toMatchObject({
      ok: true,
    }); // wrong
    expect(await s1.raw('scan:submit', { payload: card(3), option: 'B' })).toMatchObject({
      ok: true,
    }); // right, about to be reopened
    const team3 = teacherView(t1).teams[2]!;
    expect(await t1.command({ type: 'reopen_answer', teamId: team3.id })).toMatchObject({
      ok: true,
    });
    await t1.until(
      () => teacherView(t1).activeQuestion?.answers[2]?.reopened === true,
      'reopen applied',
    );
    const before = teacherView(t1);
    closeAllSockets();
    await first.t.close(); // graceful: flushes the write-behind queue

    const second = await boot(new TestClock('2026-12-10T09:30:00.000Z'));
    servers.push(second.t);
    const t2 = await connectOk(
      openSocket(second.t.url, 'teacher', { token: teacherToken, sessionId }),
    );
    const s2 = await connectOk(openSocket(second.t.url, 'scanner', { token: scannerToken }));
    await t2.until(() => t2.syncs.length > 0, 'restored sync');
    await s2.until(() => s2.syncs.length > 0, 'scanner restored');

    const after = teacherView(t2);
    expect(after.activeQuestion).toEqual(before.activeQuestion);
    expect(after.teams).toEqual(before.teams);
    expect(after.teams[0]).toMatchObject({ score: 10, correctCount: 1 });
    expect(after.teams[1]).toMatchObject({ score: 0, correctCount: 0 });
    expect(after.teams[2]).toMatchObject({ score: 0, correctCount: 0 }); // reopened: its answer is void
    expect((s2.latest.view as ScannerView).answeredTeamIds).toEqual([
      after.teams[0]!.id,
      after.teams[1]!.id,
    ]); // always in team-number order
    expect((s2.latest.view as ScannerView).reopenedTeamIds).toEqual([team3.id]);

    // the one-answer rule and the reopen both survived: team 1 is a duplicate, team 3 may answer once more
    expect(await s2.raw('scan:submit', { payload: card(1), option: 'C' })).toMatchObject({
      ok: false,
      error: { code: 'DUPLICATE_ANSWER' },
      recordedOption: 'B',
    });
    expect(await s2.raw('scan:submit', { payload: card(3), option: 'B' })).toMatchObject({
      ok: true,
    });
    await t2.until(() => teacherView(t2).teams[2]!.score === 10, 'team 3 scored after the restart');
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

describe('scan:command (the next step and the end of the game, from the phone)', () => {
  let w: World;
  beforeEach(async () => {
    w = await setup();
  });

  const phoneView = (p: Probe): ScannerView => p.latest.view as ScannerView;
  const serverState = () => w.ctx.sessions.peek(w.sessionId)!.state;

  it('tells the phone what Next step does and which of the two commands it may send', async () => {
    const scanner = await w.scanner();
    expect(phoneView(scanner)).toMatchObject({
      nextStep: 'start_game',
      controls: ['advance', 'end_session'],
    });
  });

  it('moves the game on like the dashboard does, guarded by the version the phone saw', async () => {
    const teacher = await connectOk(w.teacher());
    const scanner = await w.scanner();
    expect(
      await scanner.raw('scan:command', { type: 'advance', expectedVersion: 0 }),
    ).toMatchObject({ ok: true, version: 1 });
    await teacher.until(() => teacherView(teacher).version === 1, 'teacher sees v1');
    expect(serverState().phase).not.toBe('lobby');
    // The phone and the dashboard pressing at once: the second press is stale and changes nothing.
    expect(
      await scanner.raw('scan:command', { type: 'advance', expectedVersion: 0 }),
    ).toMatchObject({ ok: false, error: { code: 'STALE_STATE' } });
    expect(serverState().version).toBe(1);
    // The audit trail says the phone did it.
    await teacher.until(
      () => teacherView(teacher).recentEvents.some((e) => e.actorRole === 'scanner'),
      'event recorded with the scanner as actor',
    );
  });

  it('ends the game for everyone, the phone included: it is told the game is closed', async () => {
    const teacher = await connectOk(w.teacher());
    const scanner = await w.scanner();
    // Ending a game disconnects every device at once, the phone that asked too, so its acknowledgement is not
    // waited for: the closing notice is the answer it gets.
    scanner.socket.emit(
      'scan:command',
      { type: 'end_session', expectedVersion: 0 },
      () => undefined,
    );
    await scanner.until(() => scanner.revoked.length > 0, 'phone told the game is closed');
    expect(scanner.revoked).toEqual([{ reason: 'session_closed' }]);
    expect(serverState().status).toBe('aborted');
    await teacher.until(
      () => teacherView(teacher).flow.status === 'aborted',
      'teacher sees the end',
    );
  });

  it('accepts nothing else: other commands and broken payloads are INVALID_PAYLOAD', async () => {
    const scanner = await w.scanner();
    const teamId = serverState().teams[0]!.id;
    for (const attempt of [
      { type: 'pause' },
      { type: 'resume' },
      { type: 'replay_story' },
      { type: 'rename_team', teamId, name: 'Hacked' },
      { type: 'reopen_answer', teamId },
      { type: 'manual_answer', teamId, option: 'A' },
      { type: 'advance' },
      { type: 'advance', expectedVersion: 0, extra: true },
      'advance',
    ]) {
      expect(await scanner.raw('scan:command', attempt), JSON.stringify(attempt)).toMatchObject({
        ok: false,
        error: { code: 'INVALID_PAYLOAD' },
      });
    }
    expect(serverState()).toMatchObject({ version: 0, phase: 'lobby', status: 'active' });
  });

  it('only the scanner namespace has it: the teacher and the display get FORBIDDEN', async () => {
    const teacher = await connectOk(w.teacher());
    const display = await w.display();
    for (const probe of [teacher, display]) {
      expect(
        await probe.raw('scan:command', { type: 'advance', expectedVersion: 0 }),
      ).toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
    }
    expect(serverState().version).toBe(0);
  });
});
