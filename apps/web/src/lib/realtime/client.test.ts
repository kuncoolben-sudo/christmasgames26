import { FATAL_CONNECT_ERRORS, PROTOCOL_VERSION, type DisplayView } from '@reindeer/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createFakeSocketFactory,
  handshakeError,
  type FakeSocket,
  type FakeSocketFactory,
} from '../../../test/fake-socket';
import { displayView, scannerView, syncPayload, teacherView } from '../../../test/fixtures';
import {
  createDisplayClient,
  createScannerClient,
  createTeacherClient,
  type RealtimeClient,
} from './client';

const BASE_URL = 'https://game.example';

interface Harness {
  client: RealtimeClient<DisplayView>;
  sockets: FakeSocketFactory;
  clock: { now: number };
  /** Moves the injected clock *and* the fake timers forward together. */
  advance: (ms: number) => void;
  setToken: (token: string | null) => void;
  readonly socket: FakeSocket;
}

function harness(options: { token?: string | null; random?: number } = {}): Harness {
  const sockets = createFakeSocketFactory();
  const clock = { now: 1_000_000 };
  let token = options.token === undefined ? 'device-token' : options.token;
  const client = createDisplayClient({
    baseUrl: BASE_URL,
    getToken: () => token,
    createSocket: sockets.factory,
    now: () => clock.now,
    random: () => options.random ?? 0.5,
  });
  return {
    client,
    sockets,
    clock,
    advance: (ms) => {
      clock.now += ms;
      vi.advanceTimersByTime(ms);
    },
    setToken: (next) => {
      token = next;
    },
    get socket() {
      return sockets.latest;
    },
  };
}

/** Started and connected, with no snapshot received yet. */
function connect(h: Harness): void {
  h.client.start();
  h.socket.accept();
}

function setVisibility(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(document, 'visibilityState');
});

describe('starting and stopping', () => {
  it('opens the role namespace with a lazily evaluated token', async () => {
    const h = harness();
    h.client.start();

    expect(h.sockets.all).toHaveLength(1);
    expect(h.socket.url).toBe(`${BASE_URL}/display`);
    expect(h.socket.options.path).toBe('/socket.io');
    // Long-polling first, then the upgrade: a network that refuses WebSocket must still get a connection
    // (Socket.IO does not fall back from a first transport that fails; see SOCKET_TUNING.transports).
    expect(h.socket.options.transports).toEqual(['polling', 'websocket']);
    expect(h.client.getSnapshot().status).toBe('connecting');

    const auth = h.socket.options.auth;
    if (typeof auth !== 'function') throw new Error('auth must be a callback');
    h.setToken('refreshed-token');
    const sent = await new Promise<unknown>((resolve) => auth((data) => resolve(data)));
    expect(sent).toEqual({ token: 'refreshed-token' });
  });

  it('is idempotent while running', () => {
    const h = harness();
    h.client.start();
    h.client.start();
    expect(h.sockets.all).toHaveLength(1);
  });

  it('fails right away without a token instead of opening a socket', () => {
    const h = harness({ token: null });
    h.client.start();

    expect(h.sockets.all).toHaveLength(0);
    expect(h.client.getSnapshot()).toMatchObject({
      status: 'stopped',
      failure: { code: 'UNAUTHENTICATED' },
    });
  });

  it('stop() closes the socket, detaches every listener and keeps the last view readable', () => {
    const h = harness();
    connect(h);
    h.socket.push('state:sync', syncPayload(displayView({ version: 3 })));
    const first = h.socket;

    h.client.stop();

    expect(first.disconnectCalls).toBe(1);
    expect(first.listenerCount('state:sync')).toBe(0);
    expect(h.client.getSnapshot()).toMatchObject({ status: 'idle', rttMs: null });
    expect(h.client.getSnapshot().view?.version).toBe(3);

    window.dispatchEvent(new Event('offline'));
    expect(h.client.getSnapshot().networkOnline).toBe(true);
  });

  it('can be started again after stop() with a fresh socket', () => {
    const h = harness();
    connect(h);
    h.client.stop();
    h.client.start();

    expect(h.sockets.all).toHaveLength(2);
    expect(h.client.getSnapshot().status).toBe('connecting');
  });

  it('reports the browser network state at start', () => {
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    const h = harness();
    h.client.start();
    expect(h.client.getSnapshot().networkOnline).toBe(false);
  });
});

describe('the external store contract', () => {
  it('notifies subscribers only when something changed', () => {
    const h = harness();
    const listener = vi.fn();
    const unsubscribe = h.client.subscribe(listener);

    h.client.start();
    const calls = listener.mock.calls.length;
    expect(calls).toBeGreaterThan(0);

    h.client.stop();
    const afterStop = listener.mock.calls.length;
    h.client.stop(); // nothing to change the second time
    expect(listener.mock.calls.length).toBe(afterStop);

    unsubscribe();
    h.client.start();
    expect(listener.mock.calls.length).toBe(afterStop);
  });

  it('returns the same snapshot object until something changes', () => {
    const h = harness();
    connect(h);
    const before = h.client.getSnapshot();
    h.client.reconnectNow(); // pings and asks for a snapshot, changes no state
    expect(h.client.getSnapshot()).toBe(before);
  });
});

describe('connecting', () => {
  it('becomes connected, pings straight away and measures the round trip', () => {
    const h = harness();
    connect(h);

    expect(h.client.getSnapshot()).toMatchObject({ status: 'connected', attempt: 0 });
    const ping = h.socket.lastEmit('client:ping');
    expect(ping.timeoutMs).toBe(3_000);

    h.clock.now += 42;
    h.socket.answer('client:ping', 1_700_000_000_000);
    expect(h.client.getSnapshot().rttMs).toBe(42);
  });

  it('forgets the round trip when a ping is not answered in time', () => {
    const h = harness();
    connect(h);
    h.socket.answer('client:ping', 0);
    h.socket.timeOut('client:ping');
    expect(h.client.getSnapshot().rttMs).toBeNull();
  });

  it('keeps pinging every five seconds and stops when the connection drops', () => {
    const h = harness();
    connect(h);
    h.advance(5_000);
    expect(h.socket.emitsOf('client:ping')).toHaveLength(2);

    h.socket.drop('transport close');
    h.advance(30_000);
    expect(h.socket.emitsOf('client:ping')).toHaveLength(2);
  });

  it('does not ping from a hidden tab', () => {
    const h = harness();
    connect(h);
    setVisibility('hidden');
    h.advance(5_000);
    expect(h.socket.emitsOf('client:ping')).toHaveLength(1);
  });
});

describe('state snapshots', () => {
  it('accepts the first snapshot and derives the clock offset from the server time', () => {
    const h = harness();
    connect(h);
    h.socket.push('state:sync', syncPayload(displayView({ version: 5 }), 1_000_500));

    const snapshot = h.client.getSnapshot();
    expect(snapshot.view?.version).toBe(5);
    expect(snapshot.lastSyncAt).toBe(1_000_000);
    expect(snapshot.clockOffsetMs).toBe(500);
  });

  it('ignores a snapshot older than the one on screen', () => {
    const h = harness();
    connect(h);
    h.socket.push('state:sync', syncPayload(displayView({ version: 7, title: 'New' })));
    h.socket.push('state:sync', syncPayload(displayView({ version: 6, title: 'Stale' })));
    expect(h.client.getSnapshot().view).toMatchObject({ version: 7, title: 'New' });
  });

  it('accepts a snapshot with the same version (an idempotent re-send)', () => {
    const h = harness();
    connect(h);
    h.socket.push('state:sync', syncPayload(displayView({ version: 7, title: 'A' })));
    h.socket.push('state:sync', syncPayload(displayView({ version: 7, title: 'B' })));
    expect(h.client.getSnapshot().view?.title).toBe('B');
  });

  it('accepts the first snapshot after a reconnect even if its version is lower (server restarted)', () => {
    const h = harness();
    connect(h);
    h.socket.push('state:sync', syncPayload(displayView({ version: 9 })));

    h.socket.drop('transport close');
    expect(h.client.getSnapshot()).toMatchObject({ status: 'reconnecting', rttMs: null });
    expect(h.client.getSnapshot().view?.version).toBe(9); // the projector never goes blank

    h.socket.accept();
    h.socket.push('state:sync', syncPayload(displayView({ version: 4 })));
    expect(h.client.getSnapshot().view?.version).toBe(4);

    h.socket.push('state:sync', syncPayload(displayView({ version: 3 })));
    expect(h.client.getSnapshot().view?.version).toBe(4); // …and the rule applies again afterwards
  });

  it('ignores a snapshot that violates the view schema and asks for a fresh one', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const h = harness();
    connect(h);
    h.socket.push('state:sync', syncPayload(displayView({ version: 2 })));
    const broken = { ...displayView({ version: 3 }), teams: [] };
    h.socket.push('state:sync', syncPayload(broken));

    expect(h.client.getSnapshot().view?.version).toBe(2);
    expect(consoleError).toHaveBeenCalled();
    expect(h.socket.emitsOf('state:request')).toHaveLength(1);
  });

  it('ignores a malformed envelope and asks for a fresh snapshot', () => {
    const h = harness();
    connect(h);
    h.socket.push('state:sync', 'not an envelope');
    expect(h.client.getSnapshot().view).toBeNull();
    expect(h.socket.emitsOf('state:request')).toHaveLength(1);
  });

  it('asks for a resync at most once per second', () => {
    const h = harness();
    connect(h);
    h.socket.push('state:sync', 'garbage');
    h.socket.push('state:sync', 'garbage');
    expect(h.socket.emitsOf('state:request')).toHaveLength(1);

    h.advance(1_000);
    h.socket.push('state:sync', 'garbage');
    expect(h.socket.emitsOf('state:request')).toHaveLength(2);
  });

  it('stops with a clear failure when the server speaks another protocol version', () => {
    const h = harness();
    connect(h);
    const first = h.socket;
    first.push('state:sync', { ...syncPayload(displayView()), protocol: PROTOCOL_VERSION + 1 });

    expect(h.client.getSnapshot()).toMatchObject({
      status: 'stopped',
      failure: { code: 'PROTOCOL_MISMATCH' },
    });
    expect(first.disconnectCalls).toBe(1);
  });

  it('asks for a snapshot when none arrives after connecting (watchdog) and then stops asking', () => {
    const h = harness();
    connect(h);

    h.advance(3_999);
    expect(h.socket.emitsOf('state:request')).toHaveLength(0);
    h.advance(1);
    expect(h.socket.emitsOf('state:request')).toHaveLength(1);

    h.advance(4_000); // still nothing: it asks again
    expect(h.socket.emitsOf('state:request')).toHaveLength(2);

    h.socket.push('state:sync', syncPayload(displayView()));
    h.advance(20_000);
    expect(h.socket.emitsOf('state:request')).toHaveLength(2);
  });

  it('stores live presence counts and ignores malformed ones', () => {
    const h = harness();
    connect(h);
    h.socket.push('presence:update', { display: 1, scanner: 1, teacher: 2 });
    expect(h.client.getSnapshot().presence).toEqual({ display: 1, scanner: 1, teacher: 2 });

    h.socket.push('presence:update', { display: 'many' });
    expect(h.client.getSnapshot().presence).toEqual({ display: 1, scanner: 1, teacher: 2 });
  });
});

describe('handshake rejections', () => {
  it.each(FATAL_CONNECT_ERRORS)('%s ends the connection without retrying', (code) => {
    const h = harness();
    h.client.start();
    const socket = h.socket;
    socket.reject(handshakeError(code, 'Please sign in again'));

    expect(h.client.getSnapshot()).toMatchObject({
      status: 'stopped',
      failure: { code, message: 'Please sign in again' },
    });
    expect(socket.disconnectCalls).toBe(1);
    expect(socket.listenerCount('connect')).toBe(0);

    h.advance(60_000);
    expect(socket.connectCalls).toBe(0);
  });

  it('reads the code from the error message when the server attached no data', () => {
    const h = harness();
    h.client.start();
    h.socket.reject(new Error('TOKEN_EXPIRED'));
    expect(h.client.getSnapshot().failure?.code).toBe('TOKEN_EXPIRED');
  });

  it('retries a transient rejection by itself with exponential back-off', () => {
    const h = harness();
    h.client.start();
    const socket = h.socket;

    // 0.5 is the middle of the jitter range, so the delay equals the nominal back-off.
    for (const [index, delay] of [500, 1_000, 2_000, 4_000, 5_000, 5_000].entries()) {
      socket.reject(handshakeError('INTERNAL'));
      expect(h.client.getSnapshot()).toMatchObject({ status: 'connecting', attempt: index + 1 });

      h.advance(delay - 1);
      expect(socket.connectCalls).toBe(index);
      h.advance(1);
      expect(socket.connectCalls).toBe(index + 1);
    }
  });

  it('spreads retries with jitter of ±50 %', () => {
    for (const [random, expected] of [
      [0, 250],
      [1, 750],
    ] as const) {
      const h = harness({ random });
      h.client.start();
      h.socket.reject(handshakeError('RATE_LIMITED'));
      h.advance(expected - 1);
      expect(h.socket.connectCalls).toBe(0);
      h.advance(1);
      expect(h.socket.connectCalls).toBe(1);
    }
  });

  it('leaves transport-level retries to Socket.IO while it is still active', () => {
    const h = harness();
    h.client.start();
    h.socket.reject(new Error('xhr poll error'), { active: true });

    expect(h.client.getSnapshot()).toMatchObject({ status: 'connecting', attempt: 1 });
    h.advance(60_000);
    expect(h.socket.connectCalls).toBe(0);
  });

  it('reports "reconnecting" instead of "connecting" once it has connected before', () => {
    const h = harness();
    connect(h);
    h.socket.drop('transport close');
    h.socket.reject(new Error('xhr poll error'), { active: true });
    expect(h.client.getSnapshot().status).toBe('reconnecting');
  });

  it('a successful connection resets the failure count and cancels a pending retry', () => {
    const h = harness();
    h.client.start();
    h.socket.reject(handshakeError('INTERNAL'));
    h.socket.reject(handshakeError('INTERNAL'));
    expect(h.client.getSnapshot().attempt).toBe(2);

    h.socket.accept();
    expect(h.client.getSnapshot()).toMatchObject({
      status: 'connected',
      attempt: 0,
      failure: null,
    });
    h.advance(60_000);
    expect(h.socket.connectCalls).toBe(0);
  });

  it('survives a handshake error that is not even an object', () => {
    const h = harness();
    h.client.start();
    h.socket.reject('boom');
    expect(h.client.getSnapshot()).toMatchObject({ status: 'connecting', attempt: 1 });
  });
});

describe('losing the connection', () => {
  it('reconnects by itself after the server closed the socket on purpose', () => {
    const h = harness();
    connect(h);
    h.socket.drop('io server disconnect');

    expect(h.client.getSnapshot().status).toBe('reconnecting');
    h.advance(499);
    expect(h.socket.connectCalls).toBe(0);
    h.advance(1);
    expect(h.socket.connectCalls).toBe(1);
  });

  it('does not schedule anything after a transport failure (Socket.IO retries those)', () => {
    const h = harness();
    connect(h);
    h.socket.drop('transport close');

    expect(h.client.getSnapshot().status).toBe('reconnecting');
    h.advance(60_000);
    expect(h.socket.connectCalls).toBe(0);
  });

  it('ignores the disconnect it caused itself', () => {
    const h = harness();
    connect(h);
    h.socket.drop('io client disconnect');
    expect(h.client.getSnapshot().status).toBe('connected');
    h.advance(60_000);
    expect(h.socket.connectCalls).toBe(0);
  });

  it.each([
    ['devices_revoked', 'DEVICE_REVOKED'],
    ['session_closed', 'SESSION_CLOSED'],
  ] as const)('%s ends the connection as %s', (reason, code) => {
    const h = harness();
    connect(h);
    h.socket.push('session:revoked', { reason });

    expect(h.client.getSnapshot()).toMatchObject({ status: 'stopped', failure: { code } });
    h.advance(60_000);
    expect(h.socket.connectCalls).toBe(0);
  });

  it('treats an unreadable revocation as a revoked device', () => {
    const h = harness();
    connect(h);
    h.socket.push('session:revoked', 'whatever');
    expect(h.client.getSnapshot().failure?.code).toBe('DEVICE_REVOKED');
  });
});

describe('waking up', () => {
  it('reconnectNow() on a live connection pings and re-requests the snapshot', () => {
    const h = harness();
    connect(h);
    h.socket.push('state:sync', syncPayload(displayView()));
    h.advance(2_000);
    h.client.reconnectNow();

    expect(h.socket.emitsOf('client:ping')).toHaveLength(2);
    expect(h.socket.emitsOf('state:request')).toHaveLength(1);
  });

  it('reconnectNow() on a dead connection reconnects immediately and drops the scheduled retry', () => {
    const h = harness();
    connect(h);
    h.socket.drop('io server disconnect');
    h.client.reconnectNow();
    expect(h.socket.connectCalls).toBe(1);

    h.advance(60_000);
    expect(h.socket.connectCalls).toBe(1);
  });

  it('reconnectNow() does nothing before start() or after stop()', () => {
    const h = harness();
    h.client.reconnectNow();
    expect(h.sockets.all).toHaveLength(0);

    connect(h);
    const socket = h.socket;
    h.client.stop();
    h.client.reconnectNow();
    expect(socket.connectCalls).toBe(0);
  });

  it('wakes up when the tab becomes visible again', () => {
    const h = harness();
    connect(h);
    h.socket.drop('io server disconnect');
    setVisibility('hidden');
    expect(h.socket.connectCalls).toBe(0);
    setVisibility('visible');
    expect(h.socket.connectCalls).toBe(1);
  });

  it('follows the browser online/offline events', () => {
    const h = harness();
    connect(h);
    h.socket.drop('io server disconnect');

    window.dispatchEvent(new Event('offline'));
    expect(h.client.getSnapshot().networkOnline).toBe(false);

    window.dispatchEvent(new Event('online'));
    expect(h.client.getSnapshot().networkOnline).toBe(true);
    expect(h.socket.connectCalls).toBe(1);
  });
});

describe('teacher commands', () => {
  function teacherHarness(): {
    client: ReturnType<typeof createTeacherClient>;
    socket: FakeSocket;
  } {
    const sockets = createFakeSocketFactory();
    const client = createTeacherClient({
      baseUrl: BASE_URL,
      sessionId: 'session-1',
      getToken: () => 'teacher-token',
      createSocket: sockets.factory,
      now: () => 1_000_000,
      random: () => 0.5,
    });
    client.start();
    sockets.latest.accept();
    sockets.latest.push('state:sync', syncPayload(teacherView({ version: 4 })));
    return { client, socket: sockets.latest };
  }

  it('connects to the teacher namespace with the token and the session id', async () => {
    const { socket } = teacherHarness();
    expect(socket.url).toBe(`${BASE_URL}/teacher`);
    const auth = socket.options.auth;
    if (typeof auth !== 'function') throw new Error('auth must be a callback');
    const sent = await new Promise<unknown>((resolve) => auth((data) => resolve(data)));
    expect(sent).toEqual({ token: 'teacher-token', sessionId: 'session-1' });
  });

  it('refuses to send while disconnected, without throwing', async () => {
    const sockets = createFakeSocketFactory();
    const client = createTeacherClient({
      baseUrl: BASE_URL,
      sessionId: 'session-1',
      getToken: () => 'teacher-token',
      createSocket: sockets.factory,
    });
    await expect(client.sendCommand({ type: 'pause' })).resolves.toEqual({
      ok: false,
      error: { code: 'OFFLINE', message: expect.any(String) },
    });
  });

  it('resolves with the server verdict', async () => {
    const { client, socket } = teacherHarness();
    const result = client.sendCommand({ type: 'advance', expectedVersion: 4 });

    const sent = socket.lastEmit('teacher:command');
    expect(sent.args).toEqual([{ type: 'advance', expectedVersion: 4 }]);
    expect(sent.timeoutMs).toBe(5_000);

    socket.answer('teacher:command', { ok: true, version: 5 });
    await expect(result).resolves.toEqual({ ok: true, version: 5 });
  });

  it('passes a rejection from the server through', async () => {
    const { client, socket } = teacherHarness();
    const result = client.sendCommand({ type: 'advance', expectedVersion: 3 });
    socket.answer('teacher:command', {
      ok: false,
      error: { code: 'STALE_STATE', message: 'Out of date' },
    });
    await expect(result).resolves.toEqual({
      ok: false,
      error: { code: 'STALE_STATE', message: 'Out of date' },
    });
  });

  it('reports an answer it cannot understand as BAD_RESPONSE', async () => {
    const { client, socket } = teacherHarness();
    const result = client.sendCommand({ type: 'pause' });
    socket.answer('teacher:command', { ok: false, error: { code: 'WHAT', message: 'x' } });
    await expect(result).resolves.toMatchObject({ ok: false, error: { code: 'BAD_RESPONSE' } });
  });

  it('reports TIMEOUT and asks the server for the truth when no answer arrives', async () => {
    const { client, socket } = teacherHarness();
    const requestsBefore = socket.emitsOf('state:request').length;
    const result = client.sendCommand({ type: 'pause' });
    socket.timeOut('teacher:command');

    await expect(result).resolves.toMatchObject({ ok: false, error: { code: 'TIMEOUT' } });
    expect(socket.emitsOf('state:request').length).toBe(requestsBefore + 1);
  });
});

describe('checking a card (scan:check)', () => {
  const TEAM = { teamNo: 7, name: 'Cupid', emoji: '💘', color: '#d94b8c' };

  function scannerHarness(): {
    client: ReturnType<typeof createScannerClient>;
    socket: FakeSocket;
  } {
    const sockets = createFakeSocketFactory();
    const client = createScannerClient({
      baseUrl: BASE_URL,
      getToken: () => 'scanner-token',
      createSocket: sockets.factory,
      now: () => 1_000_000,
      random: () => 0.5,
    });
    client.start();
    sockets.latest.accept();
    sockets.latest.push('state:sync', syncPayload(scannerView({ version: 2 })));
    return { client, socket: sockets.latest };
  }

  it('connects to the scanner namespace', () => {
    expect(scannerHarness().socket.url).toBe(`${BASE_URL}/scanner`);
  });

  it('refuses to ask while disconnected, without throwing', async () => {
    const sockets = createFakeSocketFactory();
    const client = createScannerClient({
      baseUrl: BASE_URL,
      getToken: () => 'scanner-token',
      createSocket: sockets.factory,
    });
    await expect(client.checkCard('RR1-T07-Q')).resolves.toEqual({
      ok: false,
      error: { code: 'OFFLINE', message: expect.any(String) },
    });
  });

  it('sends the card text and resolves with the team the server names', async () => {
    const { client, socket } = scannerHarness();
    const result = client.checkCard('RR1-T07-Q');

    const sent = socket.lastEmit('scan:check');
    expect(sent.args).toEqual([{ payload: 'RR1-T07-Q' }]);
    expect(sent.timeoutMs).toBe(5_000);

    socket.answer('scan:check', { ok: true, team: TEAM });
    await expect(result).resolves.toEqual({ ok: true, team: TEAM });
  });

  it('passes the server refusal through', async () => {
    const { client, socket } = scannerHarness();
    const result = client.checkCard('RR1-T07-Q');
    socket.answer('scan:check', {
      ok: false,
      error: { code: 'UNKNOWN_CARD', message: 'This card does not belong to a team in this game' },
    });
    await expect(result).resolves.toEqual({
      ok: false,
      error: { code: 'UNKNOWN_CARD', message: 'This card does not belong to a team in this game' },
    });
  });

  it('reports an answer it cannot understand as BAD_RESPONSE', async () => {
    const { client, socket } = scannerHarness();
    const result = client.checkCard('RR1-T07-Q');
    socket.answer('scan:check', { ok: true });
    await expect(result).resolves.toMatchObject({ ok: false, error: { code: 'BAD_RESPONSE' } });
  });

  it('reports TIMEOUT when no answer arrives', async () => {
    const { client, socket } = scannerHarness();
    const result = client.checkCard('RR1-T07-Q');
    socket.timeOut('scan:check');
    await expect(result).resolves.toMatchObject({ ok: false, error: { code: 'TIMEOUT' } });
  });
});

describe('sending an answer (scan:submit)', () => {
  const TEAM = { teamNo: 7, name: 'Cupid', emoji: '💘', color: '#d94b8c' };
  const REQUEST = {
    payload: 'RR1-T07-Q',
    option: 'C',
    meta: { capturedAt: 1_700_000_000_000, frameId: 41, angleDeg: 178.6 },
  } as const;

  function scannerHarness(): {
    client: ReturnType<typeof createScannerClient>;
    socket: FakeSocket;
  } {
    const sockets = createFakeSocketFactory();
    const client = createScannerClient({
      baseUrl: BASE_URL,
      getToken: () => 'scanner-token',
      createSocket: sockets.factory,
      now: () => 1_000_000,
      random: () => 0.5,
    });
    client.start();
    sockets.latest.accept();
    sockets.latest.push('state:sync', syncPayload(scannerView({ version: 2 })));
    return { client, socket: sockets.latest };
  }

  it('refuses to send while disconnected, without throwing', async () => {
    const sockets = createFakeSocketFactory();
    const client = createScannerClient({
      baseUrl: BASE_URL,
      getToken: () => 'scanner-token',
      createSocket: sockets.factory,
    });
    await expect(client.submitAnswer(REQUEST)).resolves.toEqual({
      ok: false,
      error: { code: 'OFFLINE', message: expect.any(String) },
    });
    expect(sockets.all.every((socket) => socket.emitsOf('scan:submit').length === 0)).toBe(true);
  });

  it('sends the card text, the letter and the reading details, and resolves with the verdict', async () => {
    const { client, socket } = scannerHarness();
    const result = client.submitAnswer(REQUEST);

    const sent = socket.lastEmit('scan:submit');
    expect(sent.args).toEqual([REQUEST]);
    expect(sent.timeoutMs).toBe(5_000);

    socket.answer('scan:submit', { ok: true, team: TEAM, option: 'C' });
    await expect(result).resolves.toEqual({ ok: true, team: TEAM, option: 'C' });
  });

  it('never sends a team id: the server finds the team from the card text', async () => {
    const { client, socket } = scannerHarness();
    void client.submitAnswer(REQUEST);
    expect(Object.keys(socket.lastEmit('scan:submit').args[0] as object).sort()).toEqual([
      'meta',
      'option',
      'payload',
    ]);
  });

  it('passes a duplicate through with the team and the letter the server already holds', async () => {
    const { client, socket } = scannerHarness();
    const result = client.submitAnswer(REQUEST);
    socket.answer('scan:submit', {
      ok: false,
      error: { code: 'DUPLICATE_ANSWER', message: 'This team has already answered' },
      team: TEAM,
      recordedOption: 'A',
    });
    await expect(result).resolves.toEqual({
      ok: false,
      error: { code: 'DUPLICATE_ANSWER', message: 'This team has already answered' },
      team: TEAM,
      recordedOption: 'A',
    });
  });

  it('passes a refusal that names no team through as it is', async () => {
    const { client, socket } = scannerHarness();
    const result = client.submitAnswer(REQUEST);
    socket.answer('scan:submit', {
      ok: false,
      error: { code: 'UNKNOWN_CARD', message: 'This card does not belong to a team in this game' },
    });
    const verdict = await result;
    expect(verdict).toEqual({
      ok: false,
      error: { code: 'UNKNOWN_CARD', message: 'This card does not belong to a team in this game' },
    });
  });

  it('reports an answer it cannot understand as BAD_RESPONSE', async () => {
    const { client, socket } = scannerHarness();
    const result = client.submitAnswer(REQUEST);
    socket.answer('scan:submit', { ok: true, team: TEAM });
    await expect(result).resolves.toMatchObject({ ok: false, error: { code: 'BAD_RESPONSE' } });
  });

  it('reports a code this version does not know as BAD_RESPONSE rather than crashing', async () => {
    const { client, socket } = scannerHarness();
    const result = client.submitAnswer(REQUEST);
    socket.answer('scan:submit', { ok: false, error: { code: 'FROM_THE_FUTURE', message: 'x' } });
    await expect(result).resolves.toMatchObject({ ok: false, error: { code: 'BAD_RESPONSE' } });
  });

  it('reports TIMEOUT and asks the server for the truth when no answer arrives', async () => {
    const { client, socket } = scannerHarness();
    const requestsBefore = socket.emitsOf('state:request').length;
    const result = client.submitAnswer(REQUEST);
    socket.timeOut('scan:submit');

    await expect(result).resolves.toMatchObject({ ok: false, error: { code: 'TIMEOUT' } });
    // The answer may have arrived after all: the fresh snapshot shows a tick for that team (or not).
    expect(socket.emitsOf('state:request').length).toBe(requestsBefore + 1);
  });
});
