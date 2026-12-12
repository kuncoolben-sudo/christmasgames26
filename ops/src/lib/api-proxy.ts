import net from 'node:net';

/**
 * A TCP proxy in front of the game server that can behave like a school network which does not let WebSockets
 * through: it refuses the upgrade (`refuse`, what a filtering proxy answers) or lets the connection open and then says
 * nothing (`hang`, what a firewall that silently drops it does). Everything else — the long-polling requests, the
 * REST calls — passes through untouched. It does not parse HTTP: an upgrade is recognised by its `Upgrade: websocket`
 * header in the first bytes of a connection, which is where a client always puts it.
 */

export type WebSocketMode = 'pass' | 'refuse' | 'hang';

const UPGRADE = /\r\nupgrade:\s*websocket/i;

export class ApiProxy {
  port = 0;
  webSocketMode: WebSocketMode = 'pass';
  readonly upgrades = { passed: 0, refused: 0, hung: 0 };

  private server: net.Server | null = null;
  private readonly sockets = new Set<net.Socket>();

  constructor(private target: { host: string; port: number }) {}

  /**
   * Points NEW connections at another server; connections that are already open stay where they are. That is what
   * a host's router does while a deploy rolls over: the old instance keeps the sockets it has until it is stopped.
   */
  retarget(target: { host: string; port: number }): void {
    this.target = target;
  }

  start(): Promise<number> {
    return new Promise((resolve, reject) => {
      const server = net.createServer((client) => this.accept(client));
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        server.off('error', reject);
        this.server = server;
        this.port = (server.address() as net.AddressInfo).port;
        resolve(this.port);
      });
    });
  }

  get url(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  /** Cuts every open connection (a network blip); new ones are accepted at once. */
  sever(): void {
    for (const socket of [...this.sockets]) socket.destroy();
    this.sockets.clear();
  }

  async stop(): Promise<void> {
    const server = this.server;
    this.server = null;
    this.sever();
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  private track<T extends net.Socket>(socket: T): T {
    this.sockets.add(socket);
    socket.on('error', () => undefined);
    socket.on('close', () => this.sockets.delete(socket));
    return socket;
  }

  private accept(rawClient: net.Socket): void {
    const client = this.track(rawClient);
    let upstream: net.Socket | null = null;

    client.on('data', (chunk: Buffer) => {
      const isUpgrade = upstream === null && UPGRADE.test(chunk.toString('latin1', 0, 2048));
      if (isUpgrade && this.webSocketMode === 'refuse') {
        this.upgrades.refused += 1;
        client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
        return;
      }
      if (isUpgrade && this.webSocketMode === 'hang') {
        this.upgrades.hung += 1;
        return; // keep the connection open and never answer
      }
      if (upstream === null) {
        if (isUpgrade) this.upgrades.passed += 1;
        const next = this.track(net.connect(this.target));
        upstream = next;
        next.on('data', (back: Buffer) => {
          if (!client.destroyed) client.write(back);
        });
        next.on('close', () => client.destroy());
        client.on('close', () => next.destroy());
        next.write(chunk); // a socket that is still connecting queues its writes in order
        return;
      }
      if (!upstream.destroyed) upstream.write(chunk);
    });
  }
}
