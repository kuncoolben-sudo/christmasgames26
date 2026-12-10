import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp, type AppOptions } from './app';
import type { ServerContext } from './context';
import { createRealtime, type Realtime } from './realtime/gateway';

export interface StartOptions {
  /** Defaults to `config.port`; use 0 for a random free port (tests). */
  port?: number;
  host?: string;
  app?: AppOptions;
}

export interface RunningServer {
  httpServer: HttpServer;
  realtime: Realtime;
  port: number;
  url: string;
  /** Stops accepting connections, disconnects sockets, flushes pending writes and releases the database. */
  close(): Promise<boolean>;
}

/** Builds the Express app + Socket.IO gateway around a context and starts listening. */
export async function startServer(
  ctx: ServerContext,
  options: StartOptions = {},
): Promise<RunningServer> {
  const app = createApp(ctx, options.app);
  const httpServer = createServer(app);
  const realtime = createRealtime(httpServer, ctx);

  const port = options.port ?? ctx.config.port;
  const host = options.host ?? ctx.config.host;
  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(port, host, () => {
      httpServer.off('error', reject);
      resolve();
    });
  });

  const address = httpServer.address() as AddressInfo;
  const urlHost = host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host;
  return {
    httpServer,
    realtime,
    port: address.port,
    url: `http://${urlHost}:${address.port}`,
    close: async () => {
      httpServer.closeIdleConnections();
      await realtime.close();
      return ctx.close();
    },
  };
}
