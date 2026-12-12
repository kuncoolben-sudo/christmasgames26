import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Runs the BUILT server (`apps/server/dist`) as a separate process, the way Render does: from the repository root,
 * with nothing but the environment variables we hand it. Its output is captured so a scenario can assert on what
 * was logged — and on what was NOT (secrets).
 */

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const SERVER_DIST = path.join(ROOT, 'apps', 'server', 'dist');

export interface LogLine {
  raw: string;
  /** The parsed pino record, or `null` for plain text (a refused configuration prints plain text). */
  json: Record<string, unknown> | null;
  atMs: number;
}

export interface ExitInfo {
  code: number | null;
  signal: NodeJS.Signals | null;
  /** How long after the exit was requested (0 when it exited by itself). */
  ms: number;
}

export type EnvMap = Record<string, string | undefined>;

/** A deliberately small environment: nothing from the developer's shell leaks into the run. */
export function cleanEnv(extra: EnvMap): Record<string, string> {
  const env: Record<string, string> = {
    PATH: process.env['PATH'] ?? '/usr/bin:/bin',
    HOME: process.env['HOME'] ?? '/tmp',
    NODE_ENV: 'production',
    LOG_LEVEL: 'info',
    PORT: '0',
    HOST: '127.0.0.1',
  };
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

function parseLine(raw: string): LogLine {
  let json: Record<string, unknown> | null = null;
  if (raw.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null) json = parsed as Record<string, unknown>;
    } catch {
      json = null;
    }
  }
  return { raw, json, atMs: Date.now() };
}

const LISTENING = 'Christmas Reindeer Race server listening';

export class ServerProcess {
  readonly lines: LogLine[] = [];
  port = 0;
  readonly exited: Promise<ExitInfo>;
  private exitInfo: ExitInfo | null = null;
  private stopRequestedAt = 0;
  private partial = { out: '', err: '' };

  constructor(
    readonly child: ChildProcess,
    readonly entry: string,
  ) {
    const onData = (stream: 'out' | 'err') => (chunk: Buffer) => {
      const text = this.partial[stream] + chunk.toString('utf8');
      const parts = text.split('\n');
      this.partial[stream] = parts.pop() ?? '';
      for (const part of parts) {
        if (part.trim() === '') continue;
        const line = parseLine(part);
        this.lines.push(line);
        if (line.json?.['msg'] === LISTENING && typeof line.json['port'] === 'number') {
          this.port = line.json['port'];
        }
      }
    };
    child.stdout?.on('data', onData('out'));
    child.stderr?.on('data', onData('err'));
    this.exited = new Promise((resolve) => {
      child.once('exit', (code, signal) => {
        for (const stream of ['out', 'err'] as const) {
          if (this.partial[stream].trim() !== '') this.lines.push(parseLine(this.partial[stream]));
          this.partial[stream] = '';
        }
        this.exitInfo = {
          code,
          signal,
          ms: this.stopRequestedAt === 0 ? 0 : Date.now() - this.stopRequestedAt,
        };
        resolve(this.exitInfo);
      });
    });
  }

  get url(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  get pid(): number {
    return this.child.pid ?? -1;
  }

  get hasExited(): boolean {
    return this.exitInfo !== null;
  }

  /** Everything the process printed, one line per record. */
  text(): string {
    return this.lines.map((l) => l.raw).join('\n');
  }

  /** The pino records whose message equals (or matches) `msg`. */
  records(msg: string | RegExp): Record<string, unknown>[] {
    return this.lines
      .map((l) => l.json)
      .filter((j): j is Record<string, unknown> => {
        if (!j) return false;
        const m = j['msg'];
        if (typeof m !== 'string') return false;
        return typeof msg === 'string' ? m === msg : msg.test(m);
      });
  }

  async waitForLog(match: string | RegExp, timeoutMs = 15_000): Promise<LogLine> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const found = this.lines.find((l) =>
        typeof match === 'string' ? l.raw.includes(match) : match.test(l.raw),
      );
      if (found) return found;
      if (this.exitInfo) {
        throw new Error(
          `the server exited (${describeExit(this.exitInfo)}) before logging ${String(match)}\n${this.tail()}`,
        );
      }
      if (Date.now() > deadline) {
        throw new Error(
          `no log line matching ${String(match)} within ${timeoutMs} ms\n${this.tail()}`,
        );
      }
      await new Promise((r) => setTimeout(r, 20));
    }
  }

  tail(count = 12): string {
    return this.lines
      .slice(-count)
      .map((l) => `    | ${l.raw.slice(0, 300)}`)
      .join('\n');
  }

  /** Asks the process to stop and waits for it. SIGTERM is what Render sends on a deploy. */
  async stop(signal: NodeJS.Signals = 'SIGTERM', timeoutMs = 20_000): Promise<ExitInfo> {
    if (this.exitInfo) return this.exitInfo;
    this.stopRequestedAt = Date.now();
    this.child.kill(signal);
    const timer = setTimeout(() => this.child.kill('SIGKILL'), timeoutMs);
    try {
      return await this.exited;
    } finally {
      clearTimeout(timer);
    }
  }
}

export function describeExit(info: ExitInfo): string {
  return info.signal ? `signal ${info.signal}` : `exit code ${String(info.code)}`;
}

function spawnEntry(entry: string, env: EnvMap): ServerProcess {
  const child = spawn(process.execPath, [path.join(SERVER_DIST, entry)], {
    cwd: ROOT,
    env: cleanEnv(env),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return new ServerProcess(child, entry);
}

/** Starts `dist/index.js` and resolves once it says it is listening. Rejects (with its output) if it exits first. */
export async function startServer(env: EnvMap, timeoutMs = 20_000): Promise<ServerProcess> {
  const server = spawnEntry('index.js', env);
  await server.waitForLog(LISTENING, timeoutMs).catch(async (error: unknown) => {
    await server.stop('SIGKILL', 2_000).catch(() => undefined);
    throw error;
  });
  return server;
}

export interface RunResult {
  code: number | null;
  signal: NodeJS.Signals | null;
  output: string;
  ms: number;
}

/** Runs a built entry point (`index.js` that must refuse to start, `migrate.js`) until it exits by itself. */
export async function runToExit(
  entry: string,
  env: EnvMap,
  timeoutMs = 30_000,
): Promise<RunResult> {
  const started = Date.now();
  const proc = spawnEntry(entry, env);
  const timer = setTimeout(() => proc.child.kill('SIGKILL'), timeoutMs);
  try {
    const info = await proc.exited;
    return { code: info.code, signal: info.signal, output: proc.text(), ms: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Runs any command (the web build, for one) to its end with the developer's own environment, plus `extra`
 * (`undefined` removes a variable). Only the tail of the output is kept: a failed build prints its reason last.
 */
export async function runCommand(
  command: string,
  args: string[],
  options: { cwd?: string; extra?: EnvMap; timeoutMs?: number } = {},
): Promise<RunResult> {
  const started = Date.now();
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries({ ...process.env, ...(options.extra ?? {}) })) {
    if (value !== undefined) env[key] = value;
  }
  const child = spawn(command, args, {
    cwd: options.cwd ?? ROOT,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  const collect = (chunk: Buffer): void => {
    output = (output + chunk.toString('utf8')).slice(-8_000);
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  const timer = setTimeout(() => child.kill('SIGKILL'), options.timeoutMs ?? 180_000);
  try {
    const [code, signal] = await new Promise<[number | null, NodeJS.Signals | null]>(
      (resolve, reject) => {
        child.once('error', reject);
        child.once('close', (c, s) => resolve([c, s]));
      },
    );
    return { code, signal, output, ms: Date.now() - started };
  } finally {
    clearTimeout(timer);
  }
}
