import { io, type Socket } from 'socket.io-client';
import { expect, vi } from 'vitest';
import {
  NAMESPACES,
  type Ack,
  type AnyView,
  type Presence,
  type Role,
  type StateSyncPayload,
  type TeacherCommand,
} from '@reindeer/shared';

export type ConnectResult = { ok: true } | { ok: false; code: string; message: string };

/** A connected (or failed) client plus everything the server sent it, in order. */
export class Probe {
  readonly syncs: StateSyncPayload<AnyView>[] = [];
  readonly presence: Presence[] = [];
  readonly revoked: Array<{ reason: string }> = [];
  readonly disconnects: string[] = [];
  /** Raw JSON of every `state:sync` payload as received — used to look for leaked secrets. */
  readonly rawSyncs: string[] = [];

  constructor(
    readonly role: Role,
    readonly socket: Socket,
  ) {
    socket.on('state:sync', (payload: StateSyncPayload<AnyView>) => {
      this.syncs.push(payload);
      this.rawSyncs.push(JSON.stringify(payload));
    });
    socket.on('presence:update', (p: Presence) => this.presence.push(p));
    socket.on('session:revoked', (p: { reason: string }) => this.revoked.push(p));
    socket.on('disconnect', (reason: string) => this.disconnects.push(reason));
  }

  /** Connects and resolves with the outcome — never rejects, so tests can assert on failures. */
  connect(): Promise<ConnectResult> {
    return new Promise((resolve) => {
      this.socket.once('connect', () => resolve({ ok: true }));
      this.socket.once(
        'connect_error',
        (error: Error & { data?: { code?: string; message?: string } }) =>
          resolve({
            ok: false,
            code: error.data?.code ?? error.message,
            message: error.data?.message ?? error.message,
          }),
      );
      this.socket.connect();
    });
  }

  get latest(): StateSyncPayload<AnyView> {
    const last = this.syncs.at(-1);
    if (!last) throw new Error(`${this.role} has not received a state:sync yet`);
    return last;
  }

  /** Waits (polling) until `condition` holds; the message names what we were waiting for. */
  async until(condition: () => boolean, what: string, timeout = 4_000): Promise<void> {
    await vi.waitFor(
      () => {
        if (!condition()) throw new Error(`timed out waiting for: ${what}`);
      },
      { timeout, interval: 10 },
    );
  }

  waitForSyncVersion(version: number): Promise<void> {
    return this.until(
      () => this.syncs.some((s) => s.version >= version),
      `${this.role} sync v${version}`,
    );
  }

  command(command: TeacherCommand | Record<string, unknown>): Promise<Ack<{ version: number }>> {
    return this.socket.timeout(4_000).emitWithAck('teacher:command', command) as Promise<
      Ack<{ version: number }>
    >;
  }

  request(): Promise<Ack<{ version: number }>> {
    return this.socket.timeout(4_000).emitWithAck('state:request') as Promise<
      Ack<{ version: number }>
    >;
  }

  /** Emits anything, with an acknowledgement — for abuse tests. */
  raw(event: string, ...args: unknown[]): Promise<unknown> {
    return this.socket.timeout(4_000).emitWithAck(event, ...args) as Promise<unknown>;
  }

  close(): void {
    this.socket.disconnect();
  }
}

export interface OpenOptions {
  token?: string | undefined;
  sessionId?: string | undefined;
  /** Replaces the whole `auth` payload (for malformed-handshake tests). */
  auth?: unknown;
  headers?: Record<string, string>;
  reconnection?: boolean;
  /** Defaults to WebSocket only (fast and deterministic); the long-polling tests ask for `['polling']`. */
  transports?: Array<'websocket' | 'polling'>;
}

const open: Probe[] = [];

export function openSocket(url: string, role: Role, options: OpenOptions = {}): Probe {
  const auth =
    options.auth !== undefined
      ? options.auth
      : {
          ...(options.token !== undefined ? { token: options.token } : {}),
          ...(options.sessionId ? { sessionId: options.sessionId } : {}),
        };
  const socket = io(`${url}${NAMESPACES[role]}`, {
    auth: auth as Record<string, unknown>,
    transports: options.transports ?? ['websocket'],
    forceNew: true,
    autoConnect: false,
    reconnection: options.reconnection ?? false,
    reconnectionDelay: 50,
    reconnectionDelayMax: 200,
    ...(options.headers ? { extraHeaders: options.headers } : {}),
  });
  const probe = new Probe(role, socket);
  open.push(probe);
  return probe;
}

/** Call from `afterEach` so a failing test never leaves sockets (and ports) behind. */
export function closeAllSockets(): void {
  for (const probe of open.splice(0)) probe.close();
}

export async function connectOk(probe: Probe): Promise<Probe> {
  const result = await probe.connect();
  expect(result, `${probe.role} should connect`).toEqual({ ok: true });
  return probe;
}
