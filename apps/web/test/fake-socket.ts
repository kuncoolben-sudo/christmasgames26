import type { ManagerOptions, SocketOptions } from 'socket.io-client';
import type { RealtimeSocket, SocketFactory } from '../src/lib/realtime/client';

type Handler = (...args: unknown[]) => void;
export type AckCallback = (error: Error | null, response?: unknown) => void;
export type FakeSocketOptions = Partial<ManagerOptions & SocketOptions>;

export interface RecordedEmit {
  event: string;
  /** Payload arguments, without the trailing acknowledgement callback. */
  args: unknown[];
  ack: AckCallback | null;
  timeoutMs: number | null;
}

/**
 * Just enough of a Socket.IO client socket for `RealtimeClient`, plus "server side" helpers a test uses to play the
 * game server: accept the handshake, push events, drop the connection, reject the handshake, answer acks.
 */
export class FakeSocket {
  connected = false;
  /** Socket.IO sets this to `false` after a handshake rejection or a server-initiated close. */
  active = true;
  connectCalls = 0;
  disconnectCalls = 0;
  readonly emits: RecordedEmit[] = [];
  private readonly handlers = new Map<string, Handler[]>();

  constructor(
    readonly url: string,
    readonly options: FakeSocketOptions,
  ) {}

  // ---- the part of the Socket.IO API the client uses ------------------------------------------------------

  on(event: string, handler: Handler): this {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
    return this;
  }

  removeAllListeners(): this {
    this.handlers.clear();
    return this;
  }

  connect(): this {
    this.connectCalls += 1;
    this.active = true;
    return this;
  }

  disconnect(): this {
    this.disconnectCalls += 1;
    this.connected = false;
    this.active = false;
    return this;
  }

  timeout(timeoutMs: number): { emit: (event: string, ...args: unknown[]) => void } {
    return { emit: (event, ...args) => this.record(event, args, timeoutMs) };
  }

  // ---- test helpers: the game server's side ---------------------------------------------------------------

  /** The handshake succeeded. */
  accept(): void {
    this.connected = true;
    this.active = true;
    this.fire('connect');
  }

  /** The connection ended. `io server disconnect` is the only reason after which Socket.IO does not retry itself. */
  drop(reason: string): void {
    this.connected = false;
    this.active = reason !== 'io server disconnect' && reason !== 'io client disconnect';
    this.fire('disconnect', reason);
  }

  /** The handshake failed. `active: false` mimics a middleware rejection (Socket.IO will not retry on its own). */
  reject(error: unknown, options: { active?: boolean } = {}): void {
    this.connected = false;
    this.active = options.active ?? false;
    this.fire('connect_error', error);
  }

  push(event: string, payload?: unknown): void {
    this.fire(event, payload);
  }

  listenerCount(event: string): number {
    return this.handlers.get(event)?.length ?? 0;
  }

  emitsOf(event: string): RecordedEmit[] {
    return this.emits.filter((emit) => emit.event === event);
  }

  lastEmit(event: string): RecordedEmit {
    const found = this.emitsOf(event).at(-1);
    if (!found) throw new Error(`No "${event}" was emitted`);
    return found;
  }

  /** Answers the most recent emit of `event` the way the server would. */
  answer(event: string, response: unknown): void {
    const { ack } = this.lastEmit(event);
    if (!ack) throw new Error(`"${event}" was emitted without an acknowledgement callback`);
    ack(null, response);
  }

  /** Lets the acknowledgement time out, like Socket.IO's `.timeout()` does. */
  timeOut(event: string): void {
    const { ack } = this.lastEmit(event);
    if (!ack) throw new Error(`"${event}" was emitted without an acknowledgement callback`);
    ack(new Error('operation has timed out'));
  }

  // ---- internals ------------------------------------------------------------------------------------------

  private record(event: string, args: unknown[], timeoutMs: number): void {
    const last = args.at(-1);
    const ack = typeof last === 'function' ? (last as AckCallback) : null;
    this.emits.push({
      event,
      args: ack ? args.slice(0, -1) : args,
      ack,
      timeoutMs,
    });
  }

  private fire(event: string, ...args: unknown[]): void {
    for (const handler of [...(this.handlers.get(event) ?? [])]) handler(...args);
  }
}

/** A Socket.IO error as the server's handshake middleware produces it: `Error(code)` with `data`. */
export function handshakeError(code: string, message = `Rejected: ${code}`): Error {
  return Object.assign(new Error(code), { data: { code, message } });
}

export interface FakeSocketFactory {
  factory: SocketFactory;
  readonly all: readonly FakeSocket[];
  readonly latest: FakeSocket;
  /** Forgets every socket created so far (between tests that share one factory). */
  reset(): void;
}

export function createFakeSocketFactory(): FakeSocketFactory {
  const sockets: FakeSocket[] = [];
  return {
    factory: (url, options) => {
      const socket = new FakeSocket(url, options);
      sockets.push(socket);
      return socket as unknown as RealtimeSocket;
    },
    get all() {
      return sockets;
    },
    get latest() {
      const socket = sockets.at(-1);
      if (!socket) throw new Error('No socket was created');
      return socket;
    },
    reset: () => {
      sockets.length = 0;
    },
  };
}
