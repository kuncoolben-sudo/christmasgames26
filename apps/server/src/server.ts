import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp, type AppOptions } from './app';
import type { ServerContext } from './context';
import { createRealtime, type Realtime } from './realtime/gateway';

/**
 * How long a shutdown may spend writing the pending changes BEFORE it disconnects any device. The whole shutdown has
 * to fit the 10 s the process is given (index.ts), and the second flush in `ctx.close()` takes up to 5 s.
 */
const HANDOVER_FLUSH_MS = 3_000;
/** What is left for the second flush when the first one already found the database unreachable. */
const SECOND_FLUSH_AFTER_FAILURE_MS = 1_000;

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
  /**
   * Flushes pending writes, THEN disconnects the devices, then flushes what arrived meanwhile and releases the
   * database. Resolves `false` when something could not be written.
   */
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
      // Write first, disconnect second. A cut-off device reconnects at once, to whichever instance is serving by
      // then — during a rolling deploy that is the NEW one, which reads the lesson from the database. If this
      // instance disconnected the devices first, the new one could read a state that is a few commands old and the
      // class would watch the lesson jump backwards (docs/DEPLOYMENT.md §6, "Deploying").
      const flushed = await ctx.queue.drain(HANDOVER_FLUSH_MS);
      httpServer.closeIdleConnections();
      await realtime.close();
      // Anything accepted while the sockets were closing is written by this second flush.
      return ctx.close(flushed ? undefined : { drainTimeoutMs: SECOND_FLUSH_AFTER_FAILURE_MS });
    },
  };
}
