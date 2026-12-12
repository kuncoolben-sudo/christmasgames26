import net from 'node:net';
import tls from 'node:tls';

/**
 * A PostgreSQL wire-protocol proxy that behaves like the things between Render and Supabase can behave:
 *
 *  - `down()` / `up()`   the database (or the pooler) is gone and comes back: connections are refused, then accepted;
 *  - `sever()`           the pooler restarts: every open connection is cut, new ones work at once;
 *  - `blackhole(true)`   a hung pooler: connections open but nothing ever comes back;
 *  - `latencyMs`         a far-away database;
 *  - `tls`               a server that offers TLS (a plain local PostgreSQL usually does not), with a self-signed
 *                        certificate the scenario made;
 *  - `requireTls`        a hosted pooler that refuses a plaintext start-up;
 *  - `allowedStartupParams`  PgBouncer's default: a start-up parameter it does not track (for example
 *                        `statement_timeout`) is refused with "unsupported startup parameter".
 *
 * It only reads the first message of each connection (SSLRequest / StartupMessage) and forwards everything else
 * untouched to a real PostgreSQL, so the server under test talks to a real database through it.
 */

export const SSL_REQUEST_CODE = 80_877_103;
export const CANCEL_REQUEST_CODE = 80_877_102;
export const PROTOCOL_3_0 = 196_608;

export interface StartupMessage {
  protocol: number;
  params: Record<string, string>;
}

/** Reads the parameters of a StartupMessage (`length, protocol, key\0value\0 … \0`). `null` if it is not one. */
export function parseStartupMessage(message: Buffer): StartupMessage | null {
  if (message.length < 9) return null;
  const length = message.readUInt32BE(0);
  const protocol = message.readUInt32BE(4);
  if (length !== message.length || protocol !== PROTOCOL_3_0) return null;
  const params: Record<string, string> = {};
  let offset = 8;
  while (offset < message.length - 1) {
    const keyEnd = message.indexOf(0, offset);
    if (keyEnd < 0) return null;
    const valueEnd = message.indexOf(0, keyEnd + 1);
    if (valueEnd < 0) return null;
    params[message.toString('utf8', offset, keyEnd)] = message.toString(
      'utf8',
      keyEnd + 1,
      valueEnd,
    );
    offset = valueEnd + 1;
  }
  return { protocol, params };
}

/** A FATAL `ErrorResponse`, as a server sends it before closing the connection. */
export function errorResponse(message: string, sqlState = '08P01'): Buffer {
  const field = (code: string, value: string): Buffer =>
    Buffer.concat([Buffer.from(code, 'latin1'), Buffer.from(value, 'utf8'), Buffer.from([0])]);
  const body = Buffer.concat([
    field('S', 'FATAL'),
    field('V', 'FATAL'),
    field('C', sqlState),
    field('M', message),
    Buffer.from([0]),
  ]);
  const header = Buffer.alloc(5);
  header.write('E', 0, 'latin1');
  header.writeInt32BE(body.length + 4, 1);
  return Buffer.concat([header, body]);
}

export interface PgProxyOptions {
  upstreamHost: string;
  upstreamPort: number;
  /** PEM private key and certificate: answers an SSLRequest with `S` and speaks TLS to the client. */
  tls?: { key: string; cert: string };
  requireTls?: boolean;
  allowedStartupParams?: readonly string[];
  latencyMs?: number;
}

export class PgProxy {
  port = 0;
  /** Start-up messages seen so far (parameter names only, never values of interest to a log). */
  readonly startups: Array<{ secure: boolean; params: string[] }> = [];
  /** Connections that were refused by the proxy's own rules (TLS required, unsupported parameter). */
  readonly refusals: string[] = [];
  latencyMs: number;

  private server: net.Server | null = null;
  private readonly sockets = new Set<net.Socket>();
  private blackholed = false;
  private readonly secureContext: tls.SecureContext | null;

  constructor(private readonly options: PgProxyOptions) {
    this.latencyMs = options.latencyMs ?? 0;
    this.secureContext = options.tls ? tls.createSecureContext(options.tls) : null;
  }

  get connectionCount(): number {
    return this.sockets.size;
  }

  start(): Promise<number> {
    return this.listen(0);
  }

  /** The database is unreachable: open connections are cut and new ones are refused until `up()`. */
  async down(): Promise<void> {
    const server = this.server;
    this.server = null;
    this.sever();
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  async up(): Promise<void> {
    if (this.server) return;
    await this.listen(this.port);
  }

  /** Cuts every open connection; new ones are accepted at once (a pooler that restarted). */
  sever(): void {
    for (const socket of [...this.sockets]) socket.destroy();
    this.sockets.clear();
  }

  /** A hung pooler: connections are accepted but no byte is forwarded, in either direction. */
  blackhole(on: boolean): void {
    this.blackholed = on;
  }

  async stop(): Promise<void> {
    await this.down();
  }

  private listen(port: number): Promise<number> {
    return new Promise((resolve, reject) => {
      const server = net.createServer((client) => this.accept(client));
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => {
        server.off('error', reject);
        this.server = server;
        this.port = (server.address() as net.AddressInfo).port;
        resolve(this.port);
      });
    });
  }

  private track<T extends net.Socket>(socket: T): T {
    this.sockets.add(socket);
    socket.on('error', () => undefined);
    socket.on('close', () => this.sockets.delete(socket));
    return socket;
  }

  private accept(raw: net.Socket): void {
    this.track(raw);
    raw.once('data', (first) => {
      if (this.blackholed) return; // accepted, then silence
      this.handleFirst(raw, first);
    });
  }

  private handleFirst(raw: net.Socket, first: Buffer): void {
    if (first.length === 8 && first.readUInt32BE(0) === 8) {
      const code = first.readUInt32BE(4);
      if (code === SSL_REQUEST_CODE) {
        if (!this.secureContext) {
          raw.write('N');
          raw.once('data', (next) => this.handleStartup(raw, next, false, raw));
          return;
        }
        raw.write('S');
        // Everything after the 'S' is the client's TLS handshake: hand the socket to a TLS server stream now.
        const secure = this.track(
          new tls.TLSSocket(raw, { isServer: true, secureContext: this.secureContext }),
        );
        secure.once('data', (next: Buffer) => this.handleStartup(raw, next, true, secure));
        return;
      }
      raw.destroy(); // CancelRequest, GSSENCRequest …: not needed here
      return;
    }
    this.handleStartup(raw, first, false, raw);
  }

  private handleStartup(
    raw: net.Socket,
    message: Buffer,
    secure: boolean,
    client: net.Socket,
  ): void {
    const startup = parseStartupMessage(message);
    if (!startup) {
      client.destroy();
      return;
    }
    const names = Object.keys(startup.params);
    this.startups.push({ secure, params: names });

    if (this.options.requireTls && !secure) {
      this.refuse(client, 'SSL connection is required', '28000');
      return;
    }
    const allowed = this.options.allowedStartupParams;
    if (allowed) {
      const unsupported = names.find((name) => !allowed.includes(name));
      if (unsupported) {
        this.refuse(client, `unsupported startup parameter: ${unsupported}`);
        return;
      }
    }

    const upstream = this.track(
      net.connect({ host: this.options.upstreamHost, port: this.options.upstreamPort }),
    );
    upstream.once('connect', () => {
      upstream.write(message);
      this.forward(client, upstream);
      this.forward(upstream, client);
    });
    upstream.on('close', () => {
      client.destroy();
      raw.destroy();
    });
    client.on('close', () => upstream.destroy());
    raw.on('close', () => upstream.destroy());
  }

  private refuse(client: net.Socket, message: string, sqlState?: string): void {
    this.refusals.push(message);
    client.write(errorResponse(message, sqlState), () => client.end());
  }

  private forward(from: net.Socket, to: net.Socket): void {
    from.on('data', (chunk: Buffer) => {
      if (this.blackholed) return;
      const send = (): void => {
        if (!to.destroyed) to.write(chunk);
      };
      if (this.latencyMs > 0) setTimeout(send, this.latencyMs);
      else send();
    });
  }
}
