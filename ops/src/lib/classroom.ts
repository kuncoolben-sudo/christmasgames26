import { io, type Socket } from 'socket.io-client';
import {
  NAMESPACES,
  OPTION_KEYS,
  cardCodeForTeam,
  encodeCardPayload,
  type Ack,
  type AnyView,
  type DisplayView,
  type LoginResponse,
  type OptionKey,
  type PairingResponse,
  type RedeemResponse,
  type Role,
  type ScanSubmitResult,
  type ScannerView,
  type StateSyncPayload,
  type TeacherCommand,
  type TeacherView,
} from '@reindeer/shared';
import { sleep } from './stats';

/**
 * A simulated classroom: the teacher's laptop, the projector and the teacher's phone, talking to a game server over
 * real HTTP and real Socket.IO, exactly as the browsers do (login → session → pairing codes → three sockets). It is
 * used by the production-mode scenarios, the load test and the smoke test of a deployed site.
 */

export const SOCKET_PATH = '/socket.io';

export type Transport = 'websocket' | 'polling';

// ---- REST -------------------------------------------------------------------------------------------------------

export interface HttpResult<T> {
  status: number;
  body: T;
  headers: Headers;
  ms: number;
}

export class Api {
  constructor(
    readonly base: string,
    /** Sent as the `Origin` header, like a browser on the web app's page would. */
    readonly origin?: string,
    /** Sent with every request, e.g. `X-Forwarded-For` to look like another school (the server trusts one proxy hop). */
    readonly defaultHeaders: Record<string, string> = {},
  ) {}

  async request<T = unknown>(
    method: 'GET' | 'POST' | 'OPTIONS',
    path: string,
    options: {
      token?: string;
      body?: unknown;
      headers?: Record<string, string>;
      origin?: string | null;
      timeoutMs?: number;
    } = {},
  ): Promise<HttpResult<T>> {
    const headers: Record<string, string> = { ...this.defaultHeaders, ...(options.headers ?? {}) };
    const origin = options.origin === undefined ? this.origin : (options.origin ?? undefined);
    if (origin) headers['Origin'] = origin;
    if (options.token) headers['Authorization'] = `Bearer ${options.token}`;
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    const started = performance.now();
    const response = await fetch(`${this.base}${path}`, {
      method,
      headers,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
    });
    const text = await response.text();
    let body: unknown = text;
    if (text.length > 0 && (response.headers.get('content-type') ?? '').includes('json')) {
      body = JSON.parse(text) as unknown;
    }
    return {
      status: response.status,
      body: body as T,
      headers: response.headers,
      ms: performance.now() - started,
    };
  }

  async login(username: string, password: string): Promise<LoginResponse> {
    const res = await this.request<LoginResponse>('POST', '/api/auth/login', {
      body: { username, password },
    });
    if (res.status !== 200)
      throw new Error(`login answered ${res.status}: ${JSON.stringify(res.body)}`);
    return res.body;
  }

  async createSession(token: string, title: string): Promise<{ id: string }> {
    const res = await this.request<{ session: { id: string } }>('POST', '/api/sessions', {
      token,
      body: { title },
    });
    if (res.status !== 201)
      throw new Error(`create session answered ${res.status}: ${JSON.stringify(res.body)}`);
    return res.body.session;
  }

  async pairingCode(
    token: string,
    sessionId: string,
    role: 'display' | 'scanner',
  ): Promise<string> {
    const res = await this.request<PairingResponse>('POST', `/api/sessions/${sessionId}/pairing`, {
      token,
      body: { role },
    });
    if (res.status !== 201)
      throw new Error(`pairing answered ${res.status}: ${JSON.stringify(res.body)}`);
    return res.body.code;
  }

  async redeem(code: string): Promise<RedeemResponse> {
    const res = await this.request<RedeemResponse>('POST', '/api/pair/redeem', { body: { code } });
    if (res.status !== 200)
      throw new Error(`redeem answered ${res.status}: ${JSON.stringify(res.body)}`);
    return res.body;
  }
}

// ---- one device -------------------------------------------------------------------------------------------------

export interface DeviceOptions {
  transports?: Transport[];
  /** Socket.IO reconnection back-off; the web app uses 500 … 5000 ms with jitter. */
  reconnectionDelayMs?: number;
  reconnectionDelayMaxMs?: number;
  /** Sent as the `Origin` header of the handshake. */
  origin?: string;
  /** Raise to follow Socket.IO's own `tryAllTransports` option (see docs/REALTIME_PROTOCOL.md). */
  tryAllTransports?: boolean;
  connectTimeoutMs?: number;
}

export class Device {
  readonly socket: Socket;
  view: AnyView | null = null;
  version = -1;
  syncs = 0;
  /** Approximate bytes of `state:sync` payloads received (their JSON length). */
  bytes = 0;
  connects = 0;
  readonly disconnectReasons: string[] = [];
  private closed = false;
  private readonly waiters = new Set<{ version: number; resolve: () => void }>();
  private readonly syncListeners = new Set<(version: number) => void>();

  constructor(
    readonly role: Role,
    baseUrl: string,
    auth: Record<string, unknown>,
    options: DeviceOptions = {},
  ) {
    this.socket = io(`${baseUrl}${NAMESPACES[role]}`, {
      path: SOCKET_PATH,
      auth,
      transports: options.transports ?? ['websocket'],
      ...(options.tryAllTransports !== undefined
        ? { tryAllTransports: options.tryAllTransports }
        : {}),
      forceNew: true,
      autoConnect: false,
      reconnection: true,
      reconnectionDelay: options.reconnectionDelayMs ?? 200,
      reconnectionDelayMax: options.reconnectionDelayMaxMs ?? 1_000,
      randomizationFactor: 0.5,
      timeout: options.connectTimeoutMs ?? 10_000,
      ...(options.origin ? { extraHeaders: { Origin: options.origin } } : {}),
    });
    this.socket.on('connect', () => {
      this.connects += 1;
    });
    this.socket.on('disconnect', (reason: string) => {
      this.disconnectReasons.push(reason);
      // Socket.IO does not retry after the server closed the socket on purpose (an abuse limit, a revoked device);
      // the web app reconnects by hand in that case (apps/web/src/lib/realtime/client.ts), and so does this.
      if (reason === 'io server disconnect' && !this.closed) {
        setTimeout(() => {
          if (!this.closed) this.socket.connect();
        }, options.reconnectionDelayMs ?? 200);
      }
    });
    this.socket.on('state:sync', (payload: StateSyncPayload<AnyView>) => {
      this.syncs += 1;
      this.bytes += JSON.stringify(payload).length;
      this.view = payload.view;
      this.version = payload.version;
      for (const waiter of [...this.waiters]) {
        if (this.version >= waiter.version) {
          this.waiters.delete(waiter);
          waiter.resolve();
        }
      }
      for (const listener of [...this.syncListeners]) listener(payload.version);
    });
  }

  /** Connects and resolves with the first snapshot; rejects with the server's error code on a refusal. */
  connect(timeoutMs = 15_000): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () =>
          fail(new Error(`${this.role} did not receive its first snapshot within ${timeoutMs} ms`)),
        timeoutMs,
      );
      const cleanup = (): void => {
        clearTimeout(timer);
        this.socket.off('connect_error', onError);
        this.syncListeners.delete(onSync);
      };
      const fail = (error: Error): void => {
        cleanup();
        this.socket.disconnect();
        reject(error);
      };
      const onError = (error: Error & { data?: { code?: string } }): void =>
        fail(new Error(`${this.role} connect_error: ${error.data?.code ?? error.message}`));
      const onSync = (): void => {
        cleanup();
        resolve();
      };
      this.socket.on('connect_error', onError);
      this.syncListeners.add(onSync);
      this.socket.connect();
    });
  }

  /** The name of the transport in use right now (`websocket` once an upgrade succeeded). */
  get transport(): string {
    return this.socket.io.engine?.transport?.name ?? 'none';
  }

  waitForVersion(version: number, timeoutMs = 10_000): Promise<void> {
    if (this.version >= version) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const waiter = {
        version,
        resolve: () => {
          clearTimeout(timer);
          resolve();
        },
      };
      const timer = setTimeout(() => {
        this.waiters.delete(waiter);
        reject(
          new Error(
            `${this.role} is at version ${this.version}, expected ${version} within ${timeoutMs} ms`,
          ),
        );
      }, timeoutMs);
      this.waiters.add(waiter);
    });
  }

  /** Cuts the connection from this side, as a network drop would; Socket.IO then reconnects by itself. */
  dropConnection(): void {
    this.socket.io.engine?.close();
  }

  close(): void {
    this.closed = true;
    this.socket.removeAllListeners();
    this.socket.disconnect();
  }

  ack<T>(event: string, ...args: unknown[]): Promise<T> {
    return this.socket.timeout(10_000).emitWithAck(event, ...args) as Promise<T>;
  }
}

// ---- the classroom ----------------------------------------------------------------------------------------------

export interface ClassroomOptions {
  title?: string;
  device?: DeviceOptions;
  /**
   * The least time between two teacher commands (default 110 ms). The server gives the teacher's socket a burst of
   * 20 packets and then 10 a second, and cuts a socket off after 25 refused packets, so a script that presses faster
   * than a person can is throttled and then disconnected. Pass 0 to flood on purpose.
   */
  commandGapMs?: number;
}

export interface Credentials {
  username: string;
  password: string;
}

export interface Timings {
  /** Teacher's `advance` → the teacher's own acknowledgement. */
  advanceAckMs: number[];
  /** Teacher's `advance` → each device holds the new version. */
  teacherSeesMs: number[];
  displaySeesMs: number[];
  scannerSeesMs: number[];
  /** `scan:submit` → its acknowledgement. */
  submitAckMs: number[];
}

export const emptyTimings = (): Timings => ({
  advanceAckMs: [],
  teacherSeesMs: [],
  displaySeesMs: [],
  scannerSeesMs: [],
  submitAckMs: [],
});

export class Classroom {
  readonly timings = emptyTimings();

  private constructor(
    readonly api: Api,
    readonly sessionId: string,
    readonly teacher: Device,
    readonly display: Device,
    readonly scanner: Device,
    readonly teacherToken: string,
    private readonly commandGapMs: number,
  ) {}

  /** Logs in, creates a session, pairs the projector and the phone and connects all three. */
  static async open(
    api: Api,
    credentials: Credentials,
    options: ClassroomOptions = {},
  ): Promise<Classroom> {
    const login = await api.login(credentials.username, credentials.password);
    const session = await api.createSession(login.token, options.title ?? 'Ops classroom');
    const [displayCode, scannerCode] = await Promise.all([
      api.pairingCode(login.token, session.id, 'display'),
      api.pairingCode(login.token, session.id, 'scanner'),
    ]);
    const [displayGrant, scannerGrant] = await Promise.all([
      api.redeem(displayCode),
      api.redeem(scannerCode),
    ]);
    const device = { ...options.device, ...(api.origin ? { origin: api.origin } : {}) };
    const teacher = new Device(
      'teacher',
      api.base,
      { token: login.token, sessionId: session.id },
      device,
    );
    const display = new Device('display', api.base, { token: displayGrant.token }, device);
    const scanner = new Device('scanner', api.base, { token: scannerGrant.token }, device);
    const classroom = new Classroom(
      api,
      session.id,
      teacher,
      display,
      scanner,
      login.token,
      options.commandGapMs ?? 110,
    );
    try {
      await Promise.all([teacher.connect(), display.connect(), scanner.connect()]);
    } catch (error) {
      classroom.close();
      throw error;
    }
    return classroom;
  }

  get devices(): Device[] {
    return [this.teacher, this.display, this.scanner];
  }

  get teacherView(): TeacherView {
    const view = this.teacher.view;
    if (!view || view.role !== 'teacher') throw new Error('the teacher has no snapshot yet');
    return view;
  }

  get displayView(): DisplayView {
    const view = this.display.view;
    if (!view || view.role !== 'display') throw new Error('the display has no snapshot yet');
    return view;
  }

  get scannerView(): ScannerView {
    const view = this.scanner.view;
    if (!view || view.role !== 'scanner') throw new Error('the scanner has no snapshot yet');
    return view;
  }

  private lastCommandAt = 0;

  /** Waits out the human-speed gap since the last teacher command (see `ClassroomOptions.commandGapMs`). */
  private async pace(): Promise<void> {
    const wait = this.lastCommandAt + this.commandGapMs - performance.now();
    if (wait > 0) await sleep(wait);
    this.lastCommandAt = performance.now();
  }

  async command(command: TeacherCommand): Promise<Ack<{ version: number }>> {
    await this.pace();
    return this.teacher.ack<Ack<{ version: number }>>('teacher:command', command);
  }

  /** How many times the server answered RATE_LIMITED to a command and the script had to wait and press again. */
  throttled = 0;

  /**
   * Presses "Next step" once and waits until all three devices show the new version. A teacher socket may send a
   * burst of 20 packets and then 10 a second; a script that goes faster is told RATE_LIMITED (before anything
   * happens, so pressing again is safe) and, like a person, waits a moment and presses again.
   */
  async advance(): Promise<number> {
    for (let attempt = 0; ; attempt += 1) {
      await this.pace(); // outside the timed part: a person's pause is not the server's latency
      const expected = this.teacher.version;
      const started = performance.now();
      const ack = await this.teacher.ack<Ack<{ version: number }>>('teacher:command', {
        type: 'advance',
        expectedVersion: expected,
      });
      if (!ack.ok && ack.error.code === 'RATE_LIMITED' && attempt < 5) {
        this.throttled += 1;
        await sleep(400);
        continue;
      }
      this.timings.advanceAckMs.push(performance.now() - started);
      if (!ack.ok)
        throw new Error(`advance refused at v${expected}: ${ack.error.code} ${ack.error.message}`);
      const target = ack.version;
      await Promise.all([
        this.teacher
          .waitForVersion(target)
          .then(() => this.timings.teacherSeesMs.push(performance.now() - started)),
        this.display
          .waitForVersion(target)
          .then(() => this.timings.displaySeesMs.push(performance.now() - started)),
        this.scanner
          .waitForVersion(target)
          .then(() => this.timings.scannerSeesMs.push(performance.now() - started)),
      ]);
      return target;
    }
  }

  /** The scanner phone sends "team N's card shows letter X". */
  async submit(teamNo: number, option: OptionKey): Promise<ScanSubmitResult> {
    const started = performance.now();
    const result = await this.scanner.ack<ScanSubmitResult>('scan:submit', {
      payload: encodeCardPayload(cardCodeForTeam(teamNo)),
      option,
    });
    this.timings.submitAckMs.push(performance.now() - started);
    return result;
  }

  close(): void {
    for (const device of this.devices) device.close();
  }
}

// ---- a scripted lesson ------------------------------------------------------------------------------------------

export interface QuestionContext {
  activity: string;
  index: number;
  teamNo: number;
  /** The key of the question (the teacher's view carries it). */
  correct: OptionKey;
}

/** Decides what a team's card shows on a question; `null` means the team does not answer. */
export type AnswerPlan = (question: QuestionContext) => OptionKey | null;

/** Most teams answer and most are right; team 10 never answers; every third pick is wrong. Deterministic. */
export const defaultPlan: AnswerPlan = ({ teamNo, index, correct }) => {
  if (teamNo === 10) return null;
  if ((teamNo + index) % 3 === 0) return OPTION_KEYS.find((k) => k !== correct) ?? 'A';
  return correct;
};

export interface LessonOutcome {
  steps: number;
  answers: number;
  /** What the scores and the boss must be, worked out from the answers the script sent. */
  expectedScores: number[];
  /** The boss's HP as the screens show it: 100 less 10 per right boss answer, never below 0. */
  expectedBossHp: number;
  /** Right answers on boss questions. Each is recorded with 10 damage even when the boss is already down. */
  bossHits: number;
}

export interface LessonOptions {
  plan?: AnswerPlan;
  /** Stop after this many steps (default: play to the end, 110 steps). */
  maxSteps?: number;
  /** Pause between steps, like a teacher who reads the screen. */
  paceMs?: number;
  /**
   * Pause between one team's answer and the next. A phone scans one card at a time, and the server gives a scanner
   * socket a burst of 40 packets and then 20 a second, so a script that fires ten answers in the same millisecond on
   * every question is refused with RATE_LIMITED. `0` (the default) sends a question's answers all at once.
   */
  submitGapMs?: number;
  /** Called after each step, for progress and for the load test's bookkeeping. */
  onStep?: (step: number) => void;
}

const POINTS = 10;
const BOSS_HP = 100;
const BOSS_DAMAGE = 10;

/**
 * Plays the lesson through the teacher's "Next step" and the phone's answers, working out what the scores and the
 * boss HP must be on the way (the oracle), so a test can compare them with what the server says.
 */
export async function playLesson(
  room: Classroom,
  options: LessonOptions = {},
): Promise<LessonOutcome> {
  const plan = options.plan ?? defaultPlan;
  const maxSteps = options.maxSteps ?? 1_000;
  const gap = options.submitGapMs ?? 0;
  const expectedScores = Array.from({ length: 10 }, () => 0);
  let bossHits = 0;
  let answers = 0;
  let steps = 0;
  const answered = new Set<string>();

  while (steps < maxSteps) {
    const view = room.teacherView;
    if (view.flow.phase === 'finished' || view.flow.status !== 'active') break;

    const cursor = view.flow.question;
    const question = view.activeQuestion;
    if (cursor?.status === 'open' && question) {
      const key = `${cursor.activity}:${cursor.index}`;
      if (!answered.has(key)) {
        answered.add(key);
        const send = async (teamNo: number, option: OptionKey): Promise<void> => {
          const result = await room.submit(teamNo, option);
          if (!result.ok) {
            throw new Error(`team ${teamNo} was refused on ${key}: ${result.error.code}`);
          }
          answers += 1;
          if (option === question.correct) {
            expectedScores[teamNo - 1] = (expectedScores[teamNo - 1] ?? 0) + POINTS;
            if (cursor.activity === 'boss_battle') bossHits += 1;
          }
        };
        const picks: Array<{ teamNo: number; option: OptionKey }> = [];
        for (let teamNo = 1; teamNo <= 10; teamNo += 1) {
          const option = plan({
            activity: cursor.activity,
            index: cursor.index,
            teamNo,
            correct: question.correct,
          });
          if (option !== null) picks.push({ teamNo, option });
        }
        if (gap > 0) {
          for (const pick of picks) {
            await send(pick.teamNo, pick.option);
            await sleep(gap);
          }
        } else {
          await Promise.all(picks.map((pick) => send(pick.teamNo, pick.option)));
        }
      }
    }

    await room.advance();
    steps += 1;
    options.onStep?.(steps);
    if (options.paceMs) await sleep(options.paceMs);
  }

  return {
    steps,
    answers,
    expectedScores,
    expectedBossHp: Math.max(0, BOSS_HP - BOSS_DAMAGE * bossHits),
    bossHits,
  };
}
