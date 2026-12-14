import { io, type ManagerOptions, type Socket, type SocketOptions } from 'socket.io-client';
import { z } from 'zod';
import {
  ERROR_CODES,
  FATAL_CONNECT_ERRORS,
  NAMESPACES,
  PROTOCOL_VERSION,
  SOCKET_TUNING,
  displayViewSchema,
  isErrorCode,
  presenceSchema,
  scanCheckResultSchema,
  scanSubmitResultSchema,
  scannerViewSchema,
  teacherViewSchema,
  type DisplayView,
  type ErrorCode,
  type OptionKey,
  type Role,
  type ScanCheckRequest,
  type ScanSubmitRequest,
  type ScannedTeam,
  type ScannerView,
  type ScannerCommand,
  type TeacherCommand,
  type TeacherView,
} from '@reindeer/shared';
import { SOCKET_PATH } from '../config';
import type { CommandErrorCode, CommandResult, Failure, RealtimeSnapshot } from './types';

/**
 * Realtime client shared by the three roles (docs/REALTIME_PROTOCOL.md §6).
 *
 * Everything that arrives from the server is treated as `unknown` and validated with the shared zod schemas, so a
 * server/client version skew shows up as a clear "reload the page" state instead of undefined-property crashes.
 *
 * Behaviour in one place:
 *  - Socket.IO retries transport failures itself (500 ms → 5 s back-off, jittered, unlimited).
 *  - Socket.IO does NOT retry after the server rejected the handshake or closed the socket on purpose, so those
 *    cases are retried here with the same back-off — unless the error is fatal (signed out, revoked, …).
 *  - A snapshot older than the one on screen is ignored, except the first one after each (re)connect.
 *  - Waking the tab or regaining the network triggers an immediate reconnect / resync.
 */

type CoreListen = {
  'state:sync': (payload: unknown) => void;
  'presence:update': (payload: unknown) => void;
  'session:revoked': (payload: unknown) => void;
};
type CoreEmit = {
  'state:request': (ack: (result: unknown) => void) => void;
  'client:ping': (ack: (serverTimeMs: unknown) => void) => void;
  'teacher:command': (command: TeacherCommand, ack: (result: unknown) => void) => void;
  'scan:check': (request: ScanCheckRequest, ack: (result: unknown) => void) => void;
  'scan:submit': (request: ScanSubmitRequest, ack: (result: unknown) => void) => void;
  'scan:command': (command: ScannerCommand, ack: (result: unknown) => void) => void;
};
export type RealtimeSocket = Socket<CoreListen, CoreEmit>;
export type SocketFactory = (
  url: string,
  options: Partial<ManagerOptions & SocketOptions>,
) => RealtimeSocket;

const defaultSocketFactory: SocketFactory = (url, options) => io(url, options);

const COMMAND_TIMEOUT_MS = 5_000;
const PING_INTERVAL_MS = 5_000;
const PING_TIMEOUT_MS = 3_000;
const SYNC_WATCHDOG_MS = 4_000;
const MIN_RESYNC_GAP_MS = 1_000;
const CONNECT_TIMEOUT_MS = 10_000;
const JITTER = 0.5;

const envelopeSchema = z.object({
  protocol: z.number().int(),
  version: z.number().int().min(0),
  serverTime: z.number(),
  view: z.unknown(),
});
const revokedSchema = z.object({ reason: z.enum(['devices_revoked', 'session_closed']) });
const ackSchema = z.union([
  z.object({ ok: z.literal(true), version: z.number().int().min(0) }),
  z.object({
    ok: z.literal(false),
    error: z.object({ code: z.enum(ERROR_CODES), message: z.string() }),
  }),
]);
const connectErrorSchema = z.object({
  message: z.string(),
  data: z.object({ code: z.string(), message: z.string() }).optional(),
});

/** Socket.IO delivers handshake rejections as `Error(code)` with `data = { code, message }`. */
function describeConnectError(error: unknown): { code: ErrorCode | null; message: string } {
  const parsed = connectErrorSchema.safeParse(error);
  if (!parsed.success) return { code: null, message: 'Connection failed' };
  const candidate = parsed.data.data?.code ?? parsed.data.message;
  return {
    code: isErrorCode(candidate) ? candidate : null,
    message: parsed.data.data?.message ?? parsed.data.message,
  };
}

function browserIsOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

export interface RealtimeAuth {
  token: string;
  sessionId?: string;
}

export interface RealtimeOptions<V extends { version: number }> {
  role: Role;
  baseUrl: string;
  viewSchema: z.ZodType<V>;
  /** Evaluated on every connection attempt, so a refreshed token is used without recreating the client. */
  getAuth: () => RealtimeAuth | null;
  createSocket?: SocketFactory;
  now?: () => number;
  random?: () => number;
}

export class RealtimeClient<V extends { version: number }> {
  protected socket: RealtimeSocket | null = null;

  private snapshot: RealtimeSnapshot<V>;
  private readonly listeners = new Set<() => void>();
  private readonly options: RealtimeOptions<V>;
  private readonly createSocket: SocketFactory;
  protected readonly now: () => number;
  private readonly random: () => number;

  private started = false;
  private everConnected = false;
  private awaitingFirstSync = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private watchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private lastResyncAt = Number.NEGATIVE_INFINITY;
  private detachBrowser: (() => void) | null = null;

  constructor(options: RealtimeOptions<V>) {
    this.options = options;
    this.createSocket = options.createSocket ?? defaultSocketFactory;
    this.now = options.now ?? Date.now;
    this.random = options.random ?? Math.random;
    this.snapshot = {
      status: 'idle',
      networkOnline: browserIsOnline(),
      view: null,
      presence: null,
      failure: null,
      rttMs: null,
      lastSyncAt: null,
      clockOffsetMs: null,
      attempt: 0,
    };
  }

  // ---- external store contract (useSyncExternalStore) -------------------------------------------------------

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getSnapshot = (): RealtimeSnapshot<V> => this.snapshot;

  // ---- lifecycle ---------------------------------------------------------------------------------------------

  /** Opens the connection. Idempotent; can be called again after `stop()` or a fatal failure. */
  start(): void {
    if (this.started) return;
    this.started = true;
    this.everConnected = false;
    this.patch({
      status: 'connecting',
      failure: null,
      attempt: 0,
      networkOnline: browserIsOnline(),
    });
    this.attachBrowserListeners();
    this.openSocket();
  }

  /** Closes the connection and every timer. The last view stays readable. */
  stop(): void {
    this.started = false;
    this.teardown();
    this.patch({ status: 'idle', rttMs: null, attempt: 0 });
  }

  /**
   * Wake-up call after the tab was hidden or the network came back, and the target of a "retry" button:
   * don't wait for the next back-off tick.
   */
  reconnectNow(): void {
    const socket = this.socket;
    if (!this.started || !socket) return;
    if (socket.connected) {
      this.sendPing();
      this.requestResync();
      return;
    }
    this.clearRetry();
    socket.connect();
  }

  // ---- socket wiring -----------------------------------------------------------------------------------------

  private openSocket(): void {
    if (!this.options.getAuth()) {
      this.fail({ code: 'UNAUTHENTICATED', message: 'Not signed in' });
      return;
    }
    const socket = this.createSocket(`${this.options.baseUrl}${NAMESPACES[this.options.role]}`, {
      path: SOCKET_PATH,
      transports: [...SOCKET_TUNING.transports],
      auth: (callback) => callback(this.options.getAuth() ?? {}),
      reconnection: true,
      reconnectionDelay: SOCKET_TUNING.reconnectionDelayMs,
      reconnectionDelayMax: SOCKET_TUNING.reconnectionDelayMaxMs,
      randomizationFactor: JITTER,
      timeout: CONNECT_TIMEOUT_MS,
    });
    this.socket = socket;

    socket.on('connect', () => this.handleConnect());
    socket.on('disconnect', (reason) => this.handleDisconnect(reason));
    socket.on('connect_error', (error) => this.handleConnectError(error));
    socket.on('state:sync', (payload) => this.handleSync(payload));
    socket.on('presence:update', (payload) => this.handlePresence(payload));
    socket.on('session:revoked', (payload) => this.handleRevoked(payload));
  }

  private handleConnect(): void {
    this.everConnected = true;
    this.awaitingFirstSync = true;
    this.clearRetry();
    this.patch({ status: 'connected', attempt: 0, failure: null });
    this.startPingLoop();
    this.armWatchdog();
  }

  private handleDisconnect(reason: string): void {
    this.stopPingLoop();
    this.clearWatchdog();
    if (!this.started || reason === 'io client disconnect') return;
    this.patch({ status: 'reconnecting', rttMs: null });
    // The server closed the socket on purpose (abuse limit, expiry …): Socket.IO will not retry by itself.
    if (reason === 'io server disconnect') this.scheduleManualReconnect();
  }

  private handleConnectError(error: unknown): void {
    if (!this.started) return;
    const { code, message } = describeConnectError(error);
    if (code !== null && FATAL_CONNECT_ERRORS.includes(code)) {
      this.fail({ code, message });
      return;
    }
    this.patch({
      status: this.everConnected ? 'reconnecting' : 'connecting',
      attempt: this.snapshot.attempt + 1,
    });
    // `active` is false after a handshake rejection (INTERNAL, RATE_LIMITED …): nobody else will retry.
    if (this.socket && !this.socket.active) this.scheduleManualReconnect();
  }

  private handleSync(raw: unknown): void {
    const envelope = envelopeSchema.safeParse(raw);
    if (!envelope.success) {
      this.requestResync();
      return;
    }
    if (envelope.data.protocol !== PROTOCOL_VERSION) {
      this.fail({
        code: 'PROTOCOL_MISMATCH',
        message: 'The app and the server use different protocol versions',
      });
      return;
    }
    const view = this.options.viewSchema.safeParse(envelope.data.view);
    if (!view.success) {
      const issue = view.error.issues[0];
      console.error('Ignored an invalid state snapshot', issue?.path.join('.'), issue?.message);
      this.requestResync();
      return;
    }

    const held = this.snapshot.view?.version ?? -1;
    // Older than what is on screen → a late/duplicated packet. The first snapshot after a (re)connect is exempt:
    // the server may have restarted from an older persisted state, and the server is the single source of truth.
    if (!this.awaitingFirstSync && view.data.version < held) return;

    this.awaitingFirstSync = false;
    this.clearWatchdog();
    const at = this.now();
    this.patch({
      view: view.data,
      lastSyncAt: at,
      clockOffsetMs: envelope.data.serverTime - at,
    });
  }

  private handlePresence(raw: unknown): void {
    const parsed = presenceSchema.safeParse(raw);
    if (parsed.success) this.patch({ presence: parsed.data });
  }

  private handleRevoked(raw: unknown): void {
    const parsed = revokedSchema.safeParse(raw);
    if (parsed.success && parsed.data.reason === 'session_closed') {
      this.fail({ code: 'SESSION_CLOSED', message: 'The teacher ended this session' });
    } else {
      this.fail({ code: 'DEVICE_REVOKED', message: 'The teacher disconnected this device' });
    }
  }

  // ---- helpers -----------------------------------------------------------------------------------------------

  /** Terminal state: no automatic retry can fix this; the UI decides what the user has to do. */
  private fail(failure: Failure): void {
    this.started = false;
    this.teardown();
    this.patch({ status: 'stopped', failure, rttMs: null });
  }

  private teardown(): void {
    this.clearRetry();
    this.stopPingLoop();
    this.clearWatchdog();
    this.detachBrowser?.();
    this.detachBrowser = null;
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.removeAllListeners();
      socket.disconnect();
    }
  }

  private scheduleManualReconnect(): void {
    if (this.retryTimer !== null) return;
    const { reconnectionDelayMs, reconnectionDelayMaxMs } = SOCKET_TUNING;
    // attempt 0 (server closed us) and attempt 1 (first handshake rejection) both wait the base delay;
    // then 1 s, 2 s, 4 s, capped — the same curve Socket.IO uses for transport failures.
    const exponent = Math.min(Math.max(0, this.snapshot.attempt - 1), 8);
    const base = Math.min(reconnectionDelayMaxMs, reconnectionDelayMs * 2 ** exponent);
    const delay = Math.round(base * (1 + (this.random() * 2 - 1) * JITTER));
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      const socket = this.socket;
      if (this.started && socket && !socket.connected) socket.connect();
    }, delay);
  }

  private clearRetry(): void {
    if (this.retryTimer !== null) clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.sendPing();
    this.pingTimer = setInterval(() => this.sendPing(), PING_INTERVAL_MS);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) clearInterval(this.pingTimer);
    this.pingTimer = null;
  }

  private sendPing(): void {
    const socket = this.socket;
    if (!socket?.connected) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const sentAt = this.now();
    socket.timeout(PING_TIMEOUT_MS).emit('client:ping', (error) => {
      this.patch({ rttMs: error ? null : Math.max(0, this.now() - sentAt) });
    });
  }

  /** Safety net: the server pushes a snapshot right after connecting; if it never arrives, ask for one. */
  private armWatchdog(): void {
    this.clearWatchdog();
    this.watchdogTimer = setTimeout(() => {
      this.watchdogTimer = null;
      if (!this.awaitingFirstSync) return;
      this.requestResync();
      this.armWatchdog();
    }, SYNC_WATCHDOG_MS);
  }

  private clearWatchdog(): void {
    if (this.watchdogTimer !== null) clearTimeout(this.watchdogTimer);
    this.watchdogTimer = null;
  }

  /** Asks the server to re-send the snapshot (it arrives as an ordinary `state:sync`). Rate-limited locally. */
  protected requestResync(): void {
    const socket = this.socket;
    if (!socket?.connected) return;
    const at = this.now();
    if (at - this.lastResyncAt < MIN_RESYNC_GAP_MS) return;
    this.lastResyncAt = at;
    socket.timeout(COMMAND_TIMEOUT_MS).emit('state:request', () => undefined);
  }

  private attachBrowserListeners(): void {
    if (typeof window === 'undefined') return;
    const onVisibility = (): void => {
      if (document.visibilityState === 'visible') this.reconnectNow();
    };
    const onOnline = (): void => {
      this.patch({ networkOnline: true });
      this.reconnectNow();
    };
    const onOffline = (): void => this.patch({ networkOnline: false });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    this.detachBrowser = () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }

  private patch(partial: Partial<RealtimeSnapshot<V>>): void {
    const next = { ...this.snapshot, ...partial };
    const keys = Object.keys(partial) as (keyof RealtimeSnapshot<V>)[];
    if (keys.every((key) => Object.is(this.snapshot[key], next[key]))) return;
    this.snapshot = next;
    for (const listener of [...this.listeners]) listener();
  }

  /** Sends one teacher command and resolves with the server's verdict. Never rejects. */
  protected emitTeacherCommand(command: TeacherCommand): Promise<CommandResult> {
    const socket = this.socket;
    if (!socket?.connected) {
      return Promise.resolve({
        ok: false,
        error: { code: 'OFFLINE', message: 'Not connected to the game server' },
      });
    }
    return new Promise((resolve) => {
      socket.timeout(COMMAND_TIMEOUT_MS).emit('teacher:command', command, (error, raw) => {
        if (error) {
          // The command may or may not have been applied; ask for the truth. `expectedVersion` makes a retry safe.
          this.requestResync();
          resolve({
            ok: false,
            error: { code: 'TIMEOUT', message: 'The server did not answer in time' },
          });
          return;
        }
        const ack = ackSchema.safeParse(raw);
        resolve(
          ack.success
            ? ack.data
            : {
                ok: false,
                error: { code: 'BAD_RESPONSE', message: 'The server sent an unexpected answer' },
              },
        );
      });
    });
  }
}

export class TeacherRealtimeClient extends RealtimeClient<TeacherView> {
  sendCommand(command: TeacherCommand): Promise<CommandResult> {
    return this.emitTeacherCommand(command);
  }
}

/** The server's answer to "whose card is this?" — never rejects; a lost connection or a bad reply is a failure value. */
export type CheckCardResult =
  | { ok: true; team: ScannedTeam }
  | { ok: false; error: { code: CommandErrorCode; message: string } };

export class ScannerRealtimeClient extends RealtimeClient<ScannerView> {
  /**
   * Phase 2 dry run (`scan:check`): asks the server whether the text read from a card belongs to a team of this game.
   * Changes nothing and scores nothing. Safe to call for every newly steady card.
   */
  checkCard(payload: string): Promise<CheckCardResult> {
    const socket = this.socket;
    if (!socket?.connected) {
      return Promise.resolve({
        ok: false,
        error: { code: 'OFFLINE', message: 'Not connected to the game server' },
      });
    }
    return new Promise((resolve) => {
      socket.timeout(COMMAND_TIMEOUT_MS).emit('scan:check', { payload }, (error, raw) => {
        if (error) {
          resolve({
            ok: false,
            error: { code: 'TIMEOUT', message: 'The server did not answer in time' },
          });
          return;
        }
        const result = scanCheckResultSchema.safeParse(raw);
        resolve(
          result.success
            ? result.data
            : {
                ok: false,
                error: { code: 'BAD_RESPONSE', message: 'The server sent an unexpected answer' },
              },
        );
      });
    });
  }

  /**
   * The teacher's next step or end of the game, sent from the phone (`scan:command`). Like a dashboard command it
   * carries the version the phone is looking at, so a double tap can never skip a step.
   */
  sendCommand(command: ScannerCommand): Promise<CommandResult> {
    const socket = this.socket;
    if (!socket?.connected) {
      return Promise.resolve({
        ok: false,
        error: { code: 'OFFLINE', message: 'Not connected to the game server' },
      });
    }
    return new Promise((resolve) => {
      socket.timeout(COMMAND_TIMEOUT_MS).emit('scan:command', command, (error, raw) => {
        if (error) {
          this.requestResync();
          resolve({
            ok: false,
            error: { code: 'TIMEOUT', message: 'The server did not answer in time' },
          });
          return;
        }
        const ack = ackSchema.safeParse(raw);
        resolve(
          ack.success
            ? ack.data
            : {
                ok: false,
                error: { code: 'BAD_RESPONSE', message: 'The server sent an unexpected answer' },
              },
        );
      });
    });
  }

  /**
   * Phase 3: sends the answer a card shows (`scan:submit`). The server judges it; this only reports its verdict.
   * Safe to repeat: the server accepts one answer per team and question, so a retry after a lost acknowledgement
   * comes back as `DUPLICATE_ANSWER` with the letter it already holds, never as a second answer.
   */
  submitAnswer(request: ScanSubmitRequest): Promise<SubmitAnswerResult> {
    const socket = this.socket;
    if (!socket?.connected) {
      return Promise.resolve({
        ok: false,
        error: { code: 'OFFLINE', message: 'Not connected to the game server' },
      });
    }
    return new Promise((resolve) => {
      socket.timeout(COMMAND_TIMEOUT_MS).emit('scan:submit', request, (error, raw) => {
        if (error) {
          // The answer may or may not have arrived; the snapshot that follows tells which (a tick for that team).
          this.requestResync();
          resolve({
            ok: false,
            error: { code: 'TIMEOUT', message: 'The server did not answer in time' },
          });
          return;
        }
        const result = scanSubmitResultSchema.safeParse(raw);
        resolve(
          result.success
            ? result.data
            : {
                ok: false,
                error: { code: 'BAD_RESPONSE', message: 'The server sent an unexpected answer' },
              },
        );
      });
    });
  }
}

/**
 * The server's verdict on one answer — never rejects; a lost connection or a bad reply is a failure value.
 * A refusal that happened after the card was recognised still names the team, and `recordedOption` is the letter the
 * server already holds for it (only with `DUPLICATE_ANSWER`).
 */
export type SubmitAnswerResult =
  | { ok: true; team: ScannedTeam; option: OptionKey }
  | {
      ok: false;
      error: { code: CommandErrorCode; message: string };
      team?: ScannedTeam;
      recordedOption?: OptionKey;
    };

export interface ClientFactoryArgs {
  baseUrl: string;
  getToken: () => string | null;
  createSocket?: SocketFactory;
  now?: () => number;
  random?: () => number;
}

export function createTeacherClient(
  args: ClientFactoryArgs & { sessionId: string },
): TeacherRealtimeClient {
  return new TeacherRealtimeClient({
    role: 'teacher',
    baseUrl: args.baseUrl,
    viewSchema: teacherViewSchema,
    getAuth: () => {
      const token = args.getToken();
      return token ? { token, sessionId: args.sessionId } : null;
    },
    createSocket: args.createSocket,
    now: args.now,
    random: args.random,
  });
}

function deviceAuth(args: ClientFactoryArgs): () => RealtimeAuth | null {
  return () => {
    const token = args.getToken();
    return token ? { token } : null;
  };
}

export function createDisplayClient(args: ClientFactoryArgs): RealtimeClient<DisplayView> {
  return new RealtimeClient({
    role: 'display',
    baseUrl: args.baseUrl,
    viewSchema: displayViewSchema,
    getAuth: deviceAuth(args),
    createSocket: args.createSocket,
    now: args.now,
    random: args.random,
  });
}

export function createScannerClient(args: ClientFactoryArgs): ScannerRealtimeClient {
  return new ScannerRealtimeClient({
    role: 'scanner',
    baseUrl: args.baseUrl,
    viewSchema: scannerViewSchema,
    getAuth: deviceAuth(args),
    createSocket: args.createSocket,
    now: args.now,
    random: args.random,
  });
}
