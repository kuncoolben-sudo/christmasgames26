/* eslint-disable no-console */
/**
 * Load test of the BUILT game server on a real PostgreSQL, over real sockets.
 *
 *   npm run load                           5 classes at once, a whole lesson each, then a reconnect storm
 *   npm run load -- --classes 20           more classes (a class = a teacher laptop + a projector + a phone)
 *   npm run load -- --quick                what CI runs: 3 classes, 40 steps; it checks correctness, not speed
 *   npm run load -- --rounds 4             after that, 4 more rounds of short lessons, to see what each one costs in RAM
 *   npm run load -- --transports websocket
 *
 * Read the numbers with these limits in mind (docs/RISKS_AND_TESTING.md §4D says the same):
 *  - everything runs on ONE machine: the server, PostgreSQL, the load generator and the scratch database share its
 *    CPU, so the latencies are an upper bound on what a dedicated server would show and no network is involved;
 *  - a scripted class presses "Next step" about 9 times a second (the per-socket limit) and sends ten answers a
 *    second; a teacher in a lesson does it about once every 25 seconds. One scripted class is therefore worth
 *    dozens of real ones for the work the server does — but a real class also has Wi-Fi, a phone camera and a
 *    projector's browser, none of which are here;
 *  - the load generator is one Node process. When it is the busy one the report says so: its own queueing is then
 *    part of every latency.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SOCKET_TUNING } from '@reindeer/shared';
import { ApiProxy } from './lib/api-proxy';
import { Api, Classroom, playLesson, type LessonOutcome, type Transport } from './lib/classroom';
import { productionEnv, TEACHER, WEB_ORIGIN } from './lib/fixtures';
import { freePort } from './lib/net';
import { adminUrlFromEnv, createScratchDatabase, type ScratchDatabase } from './lib/pg-admin';
import { ProcessWatcher, sampleProcess, type ProcessReport } from './lib/process-stats';
import { ROOT, runToExit, startServer, type ServerProcess } from './lib/proc';
import { roundedSummary, sleep, summarize, waitFor, type Summary } from './lib/stats';
import { deviceCounters } from './scenarios/helpers';

interface Options {
  classes: number;
  steps: number;
  submitGapMs: number;
  rounds: number;
  roundSteps: number;
  storm: boolean;
  transports: Transport[];
  skipBuild: boolean;
  quick: boolean;
}

function parseOptions(argv: string[]): Options {
  const flag = (name: string): boolean => argv.includes(`--${name}`);
  const value = (name: string): string | undefined => {
    const index = argv.indexOf(`--${name}`);
    return index < 0 ? undefined : argv[index + 1];
  };
  const number = (name: string, fallback: number): number => {
    const raw = value(name);
    if (raw === undefined) return fallback;
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 0)
      throw new Error(`--${name} needs a whole number, got "${raw}"`);
    return parsed;
  };
  const quick = flag('quick');
  const transports = (value('transports') ?? SOCKET_TUNING.transports.join(','))
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  for (const t of transports) {
    if (t !== 'polling' && t !== 'websocket')
      throw new Error(`--transports: "${t}" is not polling or websocket`);
  }
  const classes = number('classes', quick ? 3 : 5);
  if (classes < 1) throw new Error('--classes must be at least 1');
  return {
    classes,
    steps: number('steps', quick ? 40 : 110),
    submitGapMs: number('submit-gap', 60),
    rounds: number('rounds', 0),
    roundSteps: number('round-steps', 30),
    storm: !flag('no-storm'),
    transports: transports as Transport[],
    skipBuild: flag('skip-build') || process.env['LOAD_SKIP_BUILD'] === '1',
    quick,
  };
}

// ---- measuring --------------------------------------------------------------------------------------------------

function startHealthProbe(
  url: string,
  intervalMs = 200,
): { stop(): Promise<{ latencies: number[]; errors: number }> } {
  const latencies: number[] = [];
  let errors = 0;
  let stopped = false;
  const loop = (async () => {
    while (!stopped) {
      const started = performance.now();
      try {
        const response = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(5_000) });
        await response.text();
        if (response.ok) latencies.push(performance.now() - started);
        else errors += 1;
      } catch {
        errors += 1;
      }
      await sleep(intervalMs);
    }
  })();
  return {
    async stop() {
      stopped = true;
      await loop;
      return { latencies, errors };
    },
  };
}

/** What the load generator itself cost, so a reader can tell when it was the bottleneck. */
class SelfWatcher {
  private readonly cpuBefore = process.cpuUsage();
  private readonly started = performance.now();
  percentOfOneCore(): number {
    const used = process.cpuUsage(this.cpuBefore);
    return ((used.user + used.system) / 1000 / Math.max(1, performance.now() - this.started)) * 100;
  }
}

interface LessonSummary {
  classes: number;
  stepsPerClass: number;
  answers: number;
  wallSeconds: number;
  commandToTeacherMs: Summary;
  commandToProjectorMs: Summary;
  commandToPhoneMs: Summary;
  answerAcknowledgedMs: Summary;
  healthProbeMs: Summary;
  healthProbeErrors: number;
  throttledCommands: number;
  bytesPerSync: { teacher: number; display: number; scanner: number };
  writeLagMs: Summary;
  server: ProcessReport | null;
  loadGeneratorCpuPercentOfOneCore: number;
  problems: string[];
}

const rounded = (s: Summary): Summary => roundedSummary(s);

async function storedVersion(
  scratch: ScratchDatabase,
  sessionId: string,
): Promise<number | undefined> {
  const [row] = await scratch.query<{ version: number }>(
    'select version from public.game_sessions where id = $1',
    [sessionId],
  );
  return row?.version;
}

/** The database, the three screens and the script's own arithmetic must all say the same thing about one class. */
async function reconcile(
  scratch: ScratchDatabase,
  label: string,
  room: Classroom,
  outcome: LessonOutcome,
): Promise<{ problems: string[]; lagMs: number }> {
  const problems: string[] = [];
  const started = performance.now();
  const version = room.teacher.version;
  try {
    await waitFor(
      async () => (await storedVersion(scratch, room.sessionId)) === version,
      'the database to catch up',
      {
        timeoutMs: 30_000,
        intervalMs: 20,
      },
    );
  } catch (error) {
    problems.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
  }
  const lagMs = performance.now() - started;
  const stored = await scratch.query<{ score: number }>(
    'select score from public.session_teams where session_id = $1 order by team_no',
    [room.sessionId],
  );
  const same = (a: readonly number[], b: readonly number[]): boolean =>
    a.length === b.length && a.every((x, i) => x === b[i]);
  if (
    !same(
      stored.map((r) => r.score),
      outcome.expectedScores,
    )
  ) {
    problems.push(
      `${label}: stored scores ${JSON.stringify(stored.map((r) => r.score))} ≠ expected ${JSON.stringify(outcome.expectedScores)}`,
    );
  }
  const shown = room.teacherView.teams.map((t) => t.score);
  if (!same(shown, outcome.expectedScores)) {
    problems.push(
      `${label}: the teacher screen shows ${JSON.stringify(shown)} ≠ expected ${JSON.stringify(outcome.expectedScores)}`,
    );
  }
  if (
    !same(
      room.displayView.teams.map((t) => t.score),
      outcome.expectedScores,
    )
  ) {
    problems.push(`${label}: the projector shows other scores than the teacher`);
  }
  if (room.teacherView.boss.hp !== outcome.expectedBossHp) {
    problems.push(
      `${label}: boss HP ${room.teacherView.boss.hp} ≠ expected ${outcome.expectedBossHp}`,
    );
  }
  const [count] = await scratch.query<{ n: string }>(
    'select count(*) as n from public.answers where session_id = $1 and voided_at is null',
    [room.sessionId],
  );
  if (Number(count?.n) !== outcome.answers) {
    problems.push(
      `${label}: ${count?.n ?? '?'} live answers stored, ${outcome.answers} acknowledged`,
    );
  }
  if (room.teacherView.persistence !== 'ok')
    problems.push(`${label}: persistence is "${room.teacherView.persistence}"`);
  return { problems, lagMs };
}

// ---- phases -----------------------------------------------------------------------------------------------------

interface Env {
  options: Options;
  scratch: ScratchDatabase;
  server: ServerProcess;
  front: ApiProxy;
}

const apiFor = (env: Env, index: number): Api =>
  // every class gets its own "school": the server trusts one proxy hop and rate-limits per client address
  new Api(env.front.url, WEB_ORIGIN, {
    'X-Forwarded-For': `10.20.${Math.floor(index / 250)}.${(index % 250) + 1}`,
  });

async function openClasses(
  env: Env,
  count: number,
  firstIndex: number,
  title: string,
  device = {},
): Promise<Classroom[]> {
  return Promise.all(
    Array.from({ length: count }, (_, i) =>
      Classroom.open(apiFor(env, firstIndex + i), TEACHER, {
        title: `${title} ${firstIndex + i + 1}`,
        device: { transports: env.options.transports, ...device },
      }),
    ),
  );
}

async function concurrentLessons(
  env: Env,
  rooms: Classroom[],
  steps: number,
  label: string,
): Promise<LessonSummary> {
  const watcher = new ProcessWatcher(env.server.pid);
  const probe = startHealthProbe(env.front.url);
  const self = new SelfWatcher();
  const started = performance.now();
  watcher.start();

  const settled = await Promise.allSettled(
    rooms.map((room) =>
      playLesson(room, { maxSteps: steps, submitGapMs: env.options.submitGapMs }),
    ),
  );
  const wallSeconds = (performance.now() - started) / 1000;
  const problems: string[] = [];
  const outcomes: Array<LessonOutcome | null> = settled.map((result, i) => {
    if (result.status === 'fulfilled') return result.value;
    problems.push(
      `class ${i + 1} stopped: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`,
    );
    return null;
  });

  const lags: number[] = [];
  await Promise.all(
    rooms.map(async (room, i) => {
      const outcome = outcomes[i];
      if (!outcome) return;
      const result = await reconcile(env.scratch, `class ${i + 1}`, room, outcome);
      problems.push(...result.problems);
      lags.push(result.lagMs);
    }),
  );
  const server = watcher.stop();
  const health = await probe.stop();

  const all = <K extends keyof Classroom['timings']>(key: K): number[] =>
    rooms.flatMap((r) => r.timings[key]);
  const bytes = (role: 'teacher' | 'display' | 'scanner'): number => {
    const devices = rooms.map((r) => r[role]);
    const syncs = devices.reduce((a, d) => a + d.syncs, 0);
    return syncs === 0 ? 0 : Math.round(devices.reduce((a, d) => a + d.bytes, 0) / syncs);
  };
  const summary: LessonSummary = {
    classes: rooms.length,
    stepsPerClass: Math.round(
      outcomes.reduce((a, o) => a + (o?.steps ?? 0), 0) / Math.max(1, rooms.length),
    ),
    answers: outcomes.reduce((a, o) => a + (o?.answers ?? 0), 0),
    wallSeconds: Math.round(wallSeconds * 10) / 10,
    commandToTeacherMs: rounded(summarize(all('teacherSeesMs'))),
    commandToProjectorMs: rounded(summarize(all('displaySeesMs'))),
    commandToPhoneMs: rounded(summarize(all('scannerSeesMs'))),
    answerAcknowledgedMs: rounded(summarize(all('submitAckMs'))),
    healthProbeMs: rounded(summarize(health.latencies)),
    healthProbeErrors: health.errors,
    throttledCommands: rooms.reduce((a, r) => a + r.throttled, 0),
    bytesPerSync: {
      teacher: bytes('teacher'),
      display: bytes('display'),
      scanner: bytes('scanner'),
    },
    writeLagMs: rounded(summarize(lags)),
    server,
    loadGeneratorCpuPercentOfOneCore: Math.round(self.percentOfOneCore()),
    problems,
  };
  console.log(`\n▸ ${label}`);
  printLessons(summary);
  return summary;
}

function printLessons(s: LessonSummary): void {
  const row = (name: string, summary: Summary): void =>
    console.log(
      `  ${name.padEnd(36)} p50 ${String(summary.p50).padStart(7)}   p95 ${String(summary.p95).padStart(7)}   p99 ${String(summary.p99).padStart(7)}   max ${String(summary.max).padStart(7)}   (n=${summary.n})`,
    );
  console.log(
    `  ${s.classes} classes × ${s.stepsPerClass} steps, ${s.answers} answers, ${s.wallSeconds} s`,
  );
  row('"Next step" → teacher screen (ms)', s.commandToTeacherMs);
  row('"Next step" → projector (ms)', s.commandToProjectorMs);
  row('"Next step" → phone (ms)', s.commandToPhoneMs);
  row('answer sent → acknowledged (ms)', s.answerAcknowledgedMs);
  row('GET /api/health round trip (ms)', s.healthProbeMs);
  row('last answer → stored in database (ms)', s.writeLagMs);
  console.log(
    `  bytes per snapshot: teacher ${s.bytesPerSync.teacher}, projector ${s.bytesPerSync.display}, phone ${s.bytesPerSync.scanner}`,
  );
  console.log(
    `  commands the server had to refuse as "too fast" and the script repeated: ${s.throttledCommands}`,
  );
  if (s.server) {
    console.log(
      `  server: ${Math.round(s.server.cpuPercentOfOneCore)}% of one core on average (peak ${Math.round(s.server.cpuPeakPercentOfOneCore)}%), RSS ${Math.round(s.server.rssStartMiB)} → ${Math.round(s.server.rssPeakMiB)} MiB peak`,
    );
  }
  console.log(
    `  load generator: ${s.loadGeneratorCpuPercentOfOneCore}% of one core${s.loadGeneratorCpuPercentOfOneCore > 75 ? '  ← it was the busy one: latencies include its own queueing' : ''}`,
  );
}

interface StormSummary {
  devices: number;
  everyDeviceBackMs: number;
  perDeviceMs: Summary;
  healthProbeMs: Summary;
  healthProbeErrors: number;
  server: ProcessReport | null;
  problems: string[];
}

/** Every connection in the building drops at once (the Wi-Fi hiccups, a router restarts): how long until all are back? */
async function reconnectStorm(env: Env, rooms: Classroom[]): Promise<StormSummary> {
  const problems: string[] = [];
  const before = rooms.map((room) => deviceCounters(room));
  const flat = rooms.flatMap((room, r) =>
    room.devices.map((device, d) => ({ device, before: before[r], index: d, room })),
  );
  const versionsBefore = rooms.map((room) => room.teacher.version);

  const watcher = new ProcessWatcher(env.server.pid, 100);
  const probe = startHealthProbe(env.front.url, 100);
  watcher.start();
  const done = new Map<number, number>();
  const started = performance.now();
  env.front.sever();
  try {
    await waitFor(
      () => {
        flat.forEach((x, i) => {
          const connectsBefore = x.before?.connects[x.index] ?? 0;
          const syncsBefore = x.before?.syncs[x.index] ?? 0;
          if (
            !done.has(i) &&
            x.device.socket.connected &&
            x.device.connects > connectsBefore &&
            x.device.syncs > syncsBefore
          ) {
            done.set(i, performance.now() - started);
          }
        });
        return done.size === flat.length;
      },
      'every device to reconnect and receive a snapshot',
      { timeoutMs: 90_000, intervalMs: 10 },
    );
  } catch (error) {
    problems.push(error instanceof Error ? error.message : String(error));
  }
  const everyDeviceBackMs = performance.now() - started;
  await sleep(300);
  const server = watcher.stop();
  const health = await probe.stop();

  for (const [i, room] of rooms.entries()) {
    if (room.devices.some((d) => d.version !== room.teacher.version))
      problems.push(`class ${i + 1}: the three screens disagree after the storm`);
    if (room.teacher.version < (versionsBefore[i] ?? 0))
      problems.push(
        `class ${i + 1}: the lesson went backwards (v${room.teacher.version} < v${versionsBefore[i] ?? 0})`,
      );
  }
  // and the lessons are still playable
  const advanced = await Promise.allSettled(rooms.map((room) => room.advance()));
  advanced.forEach((result, i) => {
    if (result.status === 'rejected')
      problems.push(
        `class ${i + 1}: could not press "Next step" after the storm: ${String(result.reason)}`,
      );
  });

  const summary: StormSummary = {
    devices: flat.length,
    everyDeviceBackMs: Math.round(everyDeviceBackMs),
    perDeviceMs: rounded(summarize([...done.values()])),
    healthProbeMs: rounded(summarize(health.latencies)),
    healthProbeErrors: health.errors,
    server,
    problems,
  };
  console.log('\n▸ Reconnect storm: every connection is cut at the same moment');
  console.log(
    `  ${summary.devices} devices (${rooms.length} classes); all back with a fresh snapshot after ${summary.everyDeviceBackMs} ms`,
  );
  console.log(
    `  per device: p50 ${summary.perDeviceMs.p50} ms, p95 ${summary.perDeviceMs.p95} ms, max ${summary.perDeviceMs.max} ms`,
  );
  console.log(
    `  /api/health during the storm: p95 ${summary.healthProbeMs.p95} ms, max ${summary.healthProbeMs.max} ms, ${summary.healthProbeErrors} failures`,
  );
  if (server)
    console.log(
      `  server: peak ${Math.round(server.cpuPeakPercentOfOneCore)}% of one core, RSS peak ${Math.round(server.rssPeakMiB)} MiB`,
    );
  return summary;
}

interface RoundsSummary {
  rounds: number;
  sessionsPerRound: number;
  rssMiBAfterEachRound: number[];
  kibPerFinishedSession: number | null;
  sessionsThatFitIn512MiBIfEachStaysThirtyMinutes: number | null;
  problems: string[];
}

/**
 * A finished lesson stays in the server's memory for 30 minutes (so a refreshed projector still shows the podium).
 * Playing rounds of short lessons and reading the resident memory after each one says what a lesson costs to keep.
 */
async function memoryRounds(env: Env, startIndex: number): Promise<RoundsSummary> {
  const { options } = env;
  const problems: string[] = [];
  const rss: number[] = [];
  const baseline = sampleProcess(env.server.pid, Date.now())?.rssMiB ?? 0;
  for (let round = 0; round < options.rounds; round += 1) {
    const rooms = await openClasses(
      env,
      options.classes,
      startIndex + round * options.classes,
      `Round ${round + 1} class`,
    );
    const outcomes = await Promise.allSettled(
      rooms.map((room) =>
        playLesson(room, { maxSteps: options.roundSteps, submitGapMs: options.submitGapMs }),
      ),
    );
    outcomes.forEach((result, i) => {
      if (result.status === 'rejected')
        problems.push(`round ${round + 1}, class ${i + 1}: ${String(result.reason)}`);
    });
    for (const room of rooms) room.close();
    await sleep(1_500); // let sockets close and the write queue empty before reading the memory
    rss.push(Math.round((sampleProcess(env.server.pid, Date.now())?.rssMiB ?? 0) * 10) / 10);
  }
  const sessions = options.rounds * options.classes;
  const first = rss[0];
  const last = rss.at(-1);
  // growth from the first round to the last, per session, so the one-off cost of warming up is not counted
  const kib =
    first !== undefined && last !== undefined && options.rounds >= 2
      ? ((last - first) * 1024) / ((options.rounds - 1) * options.classes)
      : null;
  const summary: RoundsSummary = {
    rounds: options.rounds,
    sessionsPerRound: options.classes,
    rssMiBAfterEachRound: rss,
    kibPerFinishedSession: kib === null ? null : Math.round(kib),
    sessionsThatFitIn512MiBIfEachStaysThirtyMinutes:
      kib === null || kib <= 0 ? null : Math.floor(((512 - baseline) * 1024) / kib),
    problems,
  };
  console.log(
    `\n▸ Memory: ${options.rounds} rounds of ${options.classes} short lessons (${options.roundSteps} steps), sessions kept`,
  );
  console.log(
    `  RSS after each round (MiB): ${rss.join(' → ')}  (before the first: ${Math.round(baseline)})`,
  );
  if (summary.kibPerFinishedSession !== null) {
    console.log(
      `  ≈ ${summary.kibPerFinishedSession} KiB per lesson kept in memory over ${sessions} lessons`,
    );
  }
  return summary;
}

// ---- main -------------------------------------------------------------------------------------------------------

function buildServer(): void {
  console.log('Building the server (esbuild)…');
  const result = spawnSync('npm', ['run', 'build', '-w', '@reindeer/server'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  if (result.status !== 0)
    throw new Error(`the server build failed:\n${result.stdout}\n${result.stderr}`);
}

async function main(): Promise<number> {
  const options = parseOptions(process.argv.slice(2));
  if (!options.skipBuild) buildServer();
  const startedAt = new Date().toISOString();

  const scratch = await createScratchDatabase(adminUrlFromEnv(), 'reindeer_load');
  const problems: string[] = [];
  let server: ServerProcess | null = null;
  const front = new ApiProxy({ host: '127.0.0.1', port: 1 });
  const open: Classroom[] = [];
  const results: Record<string, unknown> = {};
  try {
    const migrated = await runToExit('migrate.js', {
      DATABASE_URL: scratch.url,
      NODE_ENV: 'production',
    });
    if (migrated.code !== 0)
      throw new Error(`could not migrate the scratch database:\n${migrated.output}`);
    const prod = await productionEnv();
    const port = await freePort();
    server = await startServer({ ...prod.env, DATABASE_URL: scratch.url, PORT: String(port) });
    front.retarget({ host: '127.0.0.1', port: server.port });
    await front.start();
    const env: Env = { options, scratch, server, front };

    const machine = {
      cpus: os.cpus().length,
      cpuModel: os.cpus()[0]?.model ?? 'unknown',
      memoryGiB: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10,
      node: process.version,
      platform: `${os.platform()} ${os.release()}`,
    };
    console.log(
      `Load test: ${options.classes} classes × ${options.steps} steps, transports ${options.transports.join('+')}, on ${machine.cpus} CPUs / ${machine.memoryGiB} GiB (the server, PostgreSQL and this script share them)`,
    );

    // 1. several classes play at the same time
    const rooms = await openClasses(env, options.classes, 0, 'Class');
    open.push(...rooms);
    const lessons = await concurrentLessons(
      env,
      rooms,
      options.steps,
      `${options.classes} classes play at the same time`,
    );
    problems.push(...lessons.problems);
    results['lessons'] = lessons;
    for (const room of rooms) room.close();
    open.length = 0;

    // 2. every connection drops at once, in the middle of a lesson, with the reconnection delays of the web app
    if (options.storm) {
      const stormRooms = await openClasses(env, options.classes, options.classes, 'Storm class', {
        reconnectionDelayMs: 500,
        reconnectionDelayMaxMs: 5_000,
      });
      open.push(...stormRooms);
      await Promise.all(
        stormRooms.map((room) =>
          playLesson(room, {
            maxSteps: Math.min(60, options.steps),
            submitGapMs: options.submitGapMs,
          }),
        ),
      );
      const storm = await reconnectStorm(env, stormRooms);
      problems.push(...storm.problems);
      results['storm'] = storm;
      for (const room of stormRooms) room.close();
      open.length = 0;
    }

    // 3. what a finished lesson costs to keep
    if (options.rounds > 0) {
      const rounds = await memoryRounds(env, options.classes * 2);
      problems.push(...rounds.problems);
      results['memory'] = rounds;
    }

    const exit = await server.stop('SIGTERM');
    if (exit.code !== 0)
      problems.push(`the server did not exit cleanly after the load: ${server.tail()}`);
    const errors = server.records(/./).filter((r) => r['level'] === 50 || r['level'] === 60);
    if (errors.length > 0)
      problems.push(
        `the server logged ${errors.length} error(s): ${errors
          .slice(0, 3)
          .map((r) => String(r['msg']))
          .join('; ')}`,
      );

    const report = { startedAt, machine, options, ...results, problems };
    const file = path.join(ROOT, 'ops', 'artifacts', 'load.json');
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`);
    console.log(`\nreport: ${file}`);
  } finally {
    for (const room of open) room.close();
    await front.stop().catch(() => undefined);
    await server?.stop().catch(() => undefined);
    await scratch
      .drop()
      .catch((error: unknown) => console.log(`could not drop ${scratch.name}: ${String(error)}`));
  }

  if (problems.length > 0) {
    console.log(`\n✗ ${problems.length} problem(s):`);
    for (const problem of problems) console.log(`  - ${problem}`);
    return 1;
  }
  console.log('\n✓ every class reconciled: the database, the three screens and the script agree');
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error instanceof Error ? error.stack : error);
    process.exit(2);
  },
);
