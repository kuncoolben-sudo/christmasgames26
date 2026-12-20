#!/usr/bin/env node
/**
 * End-to-end smoke test of the whole stack, in real browsers.
 *
 * What it does
 *   1. Builds the game server and the web app. The web app is built with `VITE_API_URL` pointing at a *different*
 *      origin than the page, exactly like the Vercel + Render deployment, so CORS and cross-origin Socket.IO are
 *      really exercised.
 *   2. Starts the server (in-memory store, development teacher account), a tiny static file server with the
 *      single-page-app fallback for the web build, and a TCP proxy in front of the API that can sever the
 *      connections of one device on demand (a real network outage, not a mocked one) and can answer every WebSocket
 *      upgrade with 403 like a school proxy that filters them (the devices must then play on long-polling).
 *   3. Drives three devices like a classroom would: the teacher's laptop, the projector and the teacher's phone. The
 *      projector has a browser of its own — its 3D scene is drawn in software here, and a classroom projector is another
 *      computer, so it must not share a graphics process with the phone — while the laptop and the phone share one.
 *      The phone's camera is Chromium's "fake camera" playing a video of a real printed team card turned to C and
 *      then to A (made by `packages/vision/scripts/make-fake-camera.ts`), so the whole card scanner — camera, vision
 *      worker, WebAssembly reader, `scan:check` against the game server — runs under the production security
 *      headers without anyone holding a card. A further browser opens the stand-alone Scanner Lab (`/lab`).
 *   4. Plays the first question like a lesson: the phone sends the card it sees as team 7's answer, the teacher types
 *      in team 1's, takes team 7's back and the phone sends again, then the answer is revealed. Each screen is checked
 *      for what it may and may not show at that moment (the projector shows who answered, not what, until the reveal).
 *   5. Plays the REST of the lesson through the teacher's buttons (the teacher types in the answers of a few teams): the
 *      rest of the Emoji Challenge, the whole Picture Quiz, the five boss questions and the podium. On the projector it
 *      checks, at every stop, that the 3D scene really draws (the WebGL canvas is not blank), that it stays inside the
 *      performance budget (triangles and draw calls, read from the scene's own probe), and that what the scene says —
 *      the plates, the medals, the captions, the Grinch's strength, the podium and its awards — is exactly what the
 *      server computed from the answers.
 *   6. Checks the page's own lock-down: the build writes a policy tag that names the game server, and under the
 *      production headers the browser blocks a request (or a WebSocket) to any other site while the game server's
 *      own requests go through (apps/web/build-tools/deployment.ts, docs/SECURITY.md).
 *   7. Checks every step against what a person sees (text, roles, `data-*` hooks), takes screenshots, and fails on
 *      any unexpected console error or uncaught exception.
 *
 * What it cannot show: that a particular real phone's lens and sensor read the printed card. That is tried by hand
 * with the Scanner Lab (docs/CARDS.md §8).
 *
 * Usage
 *   npm run e2e                    build everything, then run
 *   E2E_SKIP_BUILD=1 npm run e2e   reuse the previous build (same ports required)
 *   E2E_REQUIRE_WEBGL=1 npm run e2e   fail when the projector falls back to the non-3D scene (without it, a run that
 *                                  falls back still plays the lesson, and checks the plain screen instead of the 3D)
 *   node e2e/run-e2e.mjs --docs    also refresh the screenshots in docs/screenshots/
 *                                  (a flag does not survive `npm run e2e` from the repository root)
 *
 * Needs Chromium: `npx playwright install chromium`, or an existing PLAYWRIGHT_BROWSERS_PATH.
 * Output (git-ignored): e2e/artifacts/{screenshots,report.json}.
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARTIFACTS = path.join(ROOT, 'e2e', 'artifacts');
const WEB_DIST = path.join(ARTIFACTS, 'web-dist');
const SHOTS = path.join(ARTIFACTS, 'screenshots');
const DOCS_SHOTS = path.join(ROOT, 'docs', 'screenshots');
/**
 * The video the scanner phone's fake camera plays: team 7's printed card, turned to C and then to A, each held for a
 * while, on a loop. The phone step only has to see both letters, in whatever order the loop happens to show them.
 */
const FAKE_CAMERA_CLIP = path.join(ARTIFACTS, 'fake-camera', 'team-07.y4m');
const FAKE_CAMERA_TEAM = 7;
/**
 * How long that card keeps each letter, in seconds. The reader needs about half a second to commit to a letter on a
 * fast machine; a letter must stay up many times longer than that, or a slow runner never gets to show it.
 * The picture of a held card does not change, so a longer hold costs only disk space (about 14 MB per second).
 */
const FAKE_CAMERA_HOLD_SECONDS = 4;
/**
 * The video the Scanner Lab's fake camera plays: the same card, held perfectly still at one letter. A distance trial
 * starts a reading and expects the card to keep its letter until that reading ends, as a person holding a card up
 * would. Racing a card that turns by itself made that step depend on the speed of the machine: with a 3 s hold it
 * passed on a fast runner but failed once on a slower one (the first run on `main` after Phase 2 merged; its log only
 * said that the result never appeared). With a hold of 0.8 s it fails on a fast machine too, and the page then says
 * "Wrong letter!": the card had been turned in the middle of the reading.
 */
const FAKE_CAMERA_STILL_CLIP = path.join(ARTIFACTS, 'fake-camera', 'team-07-still-a.y4m');
const FAKE_CAMERA_STILL_LETTER = 'A';
/** Headless Chromium has no GPU: render WebGL in software so the 3D scene is really exercised. */
const SOFTWARE_GL_ARGS = [
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
];
/** Chromium flags for a camera that plays a video file, without a permission prompt. */
const fakeCameraArgs = (clip) => [
  '--use-fake-device-for-media-stream',
  '--use-fake-ui-for-media-stream',
  `--use-file-for-fake-video-capture=${clip}`,
];

/** What a classroom projector shows. The step that tries the phone's camera makes it smaller for a moment. */
const PROJECTOR_SIZE = { width: 1920, height: 1080 };

const SKIP_BUILD = process.env.E2E_SKIP_BUILD === '1';
const REQUIRE_WEBGL = process.env.E2E_REQUIRE_WEBGL === '1';
const WITH_DOCS_SHOTS = process.argv.includes('--docs');

const portFromEnv = (name, fallback) => Number(process.env[name] ?? fallback);
const API_PORT = portFromEnv('E2E_API_PORT', 18787);
const PROXY_PORT = portFromEnv('E2E_PROXY_PORT', 18788);
const WEB_PORT = portFromEnv('E2E_WEB_PORT', 14173);
const WEB_ORIGIN = `http://127.0.0.1:${WEB_PORT}`;
/** What the browsers use as the API address: the proxy, which forwards to the real server. */
const API_FOR_BROWSERS = `http://127.0.0.1:${PROXY_PORT}`;

/**
 * The whole run gives up after this long. A laptop plays the lesson in about two minutes; the GitHub runner, which draws
 * the 3D scenes in software on two cores, took about six with game 1 alone and now takes eleven to more than sixteen (on a
 * slow day) with game 2 played too — and the CI job itself is cut off at 30 minutes, about 45 s of which are spent installing and building
 * before this script starts.
 */
const WATCHDOG_MS = 24 * 60_000;
const WAIT_MS = 15_000;
/** The development teacher of the in-memory store (never exists in production). */
const TEACHER = { username: 'teacher', password: 'reindeer' };
const GAME_NAME = 'E2E smoke game';
const LOST_NOTICE = 'Connection lost — trying to reconnect…';
/** The performance budget of docs/GDD.md §8, as the scene's own probe reports it (`data-triangles`, `data-draw-calls`). */
const MAX_TRIANGLES = 150_000;
/** Not in the GDD: a guard against a model that stops being merged (the real scenes draw about 200). */
const MAX_DRAW_CALLS = 400;
/** Screenshots copied to docs/screenshots with `--docs`. */
const DOC_SHOTS = [
  '01-landing',
  '03-teacher-panel-lobby',
  '05-display-lobby',
  '07-scanner-lobby',
  '09-display-question-open',
  '09b-display-answers-in',
  '10-scanner-answers-open',
  '10b-scanner-answer-sent',
  '11b-display-answer-revealed',
  '12-teacher-panel-answers-open',
  '12b-teacher-panel-answers',
  '14-display-paused',
  '16-display-race-emoji',
  '17-display-race-picture',
  '18-display-boss-intro',
  '19-display-boss-battle',
  '20-display-boss-result',
  '21-display-podium',
  '22-display-opening-film',
  '23-display-ending-film',
];

// ---- small helpers ------------------------------------------------------------------------------------------------

const log = (message = '') => console.log(message);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A failure that retrying cannot fix (e.g. the server process died). */
class FatalError extends Error {}

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

/** Polls `check` until it returns something truthy and returns that value. */
async function eventually(description, check, { timeoutMs = WAIT_MS, intervalMs = 100 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  for (;;) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      if (error instanceof FatalError) throw error;
      lastError = error;
    }
    if (Date.now() > deadline) {
      const detail = lastError ? ` (last error: ${lastError.message})` : '';
      throw new Error(`Timed out after ${timeoutMs} ms waiting for ${description}${detail}`);
    }
    await sleep(intervalMs);
  }
}

/** Runs a command to completion; rejects with its output when it fails. */
function run(command, commandArgs, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, commandArgs, {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
      ...options,
    });
    let output = '';
    const collect = (chunk) => {
      output = (output + chunk).slice(-6000);
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.once('error', reject);
    child.once('close', (code) => {
      if (code === 0) resolve(output);
      else
        reject(new Error(`"${command} ${commandArgs.join(' ')}" exited with ${code}\n${output}`));
    });
  });
}

// ---- infrastructure: static web server, cuttable proxy, API process ------------------------------------------------

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  // Like every real host: the card reader's WebAssembly is compiled while it downloads only with this type.
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.glb': 'model/gltf-binary',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * The security headers production serves (apps/web/vercel.json), so the app is tested under its real Content
 * Security Policy. Only one thing differs: the test API is plain http/ws on loopback, which the production policy
 * (`https:`/`wss:`) rightly refuses, so that one origin is added to `connect-src`.
 */
function loadProductionHeaders() {
  const config = JSON.parse(readFileSync(path.join(ROOT, 'apps', 'web', 'vercel.json'), 'utf8'));
  const rule = config.headers.find((entry) => entry.source === '/(.*)');
  assert(rule, 'apps/web/vercel.json defines the headers for "/(.*)"');
  const headers = Object.fromEntries(rule.headers.map(({ key, value }) => [key, value]));
  const policy = headers['Content-Security-Policy'];
  assert(policy?.includes("connect-src 'self'"), 'the Content-Security-Policy has a connect-src');
  headers['Content-Security-Policy'] = policy.replace(
    "connect-src 'self'",
    `connect-src 'self' ${API_FOR_BROWSERS} ${API_FOR_BROWSERS.replace('http:', 'ws:')}`,
  );
  return headers;
}

/** Serves a built single-page app, falling back to `index.html` for client-side routes (like vercel.json does). */
function startStaticServer(root, port) {
  const securityHeaders = loadProductionHeaders();
  const server = http.createServer((request, response) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
    } catch {
      response.writeHead(400).end();
      return;
    }
    let file = path.join(root, pathname);
    const relative = path.relative(root, file);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      response.writeHead(403).end();
      return;
    }
    if (!existsSync(file) || !statSync(file).isFile()) file = path.join(root, 'index.html');
    response.writeHead(200, {
      ...securityHeaders,
      'Content-Type': MIME_TYPES[path.extname(file)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    createReadStream(file).pipe(response);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

/**
 * A TCP proxy in front of the API. Every browser context identifies itself with an `e2e-<device>` token in its
 * User-Agent, so `cut('display')` can sever just the projector's connections (WebSocket included) and refuse new
 * ones until `restore('display')` — while the teacher's connection stays up and keeps changing the game.
 */
function startCuttableProxy({ listenPort, targetPort }) {
  const open = new Set();
  const blocked = new Set();
  /** WebSocket upgrade requests seen per device tag; a refused one is what a filtering school proxy answers. */
  const upgrades = new Map();
  let refuseUpgrades = false;
  const server = net.createServer((client) => {
    client.once('data', (firstChunk) => {
      const head = firstChunk.toString('latin1', 0, Math.min(firstChunk.length, 4096));
      const tag = /^user-agent:[^\r\n]*\be2e-([a-z]+)/im.exec(head)?.[1] ?? 'other';
      if (blocked.has(tag)) {
        client.destroy();
        return;
      }
      if (/\r\nupgrade:\s*websocket/i.test(head)) {
        const counts = upgrades.get(tag) ?? { refused: 0, passed: 0 };
        upgrades.set(tag, counts);
        if (refuseUpgrades) {
          counts.refused += 1;
          client.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
          return;
        }
        counts.passed += 1;
      }
      const upstream = net.connect(targetPort, '127.0.0.1');
      const entry = { tag, client, upstream };
      open.add(entry);
      const drop = () => {
        open.delete(entry);
        client.destroy();
        upstream.destroy();
      };
      client.on('error', drop).on('close', drop);
      upstream.on('error', drop).on('close', drop);
      upstream.write(firstChunk);
      client.pipe(upstream);
      upstream.pipe(client);
    });
    client.on('error', () => client.destroy());
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(listenPort, '127.0.0.1', () =>
      resolve({
        cut(tag) {
          blocked.add(tag);
          for (const entry of [...open]) {
            if (entry.tag === tag) {
              entry.client.destroy();
              entry.upstream.destroy();
            }
          }
        },
        restore(tag) {
          blocked.delete(tag);
        },
        /** From now on every WebSocket upgrade is answered 403 (everything else, long-polling included, passes). */
        refuseWebSockets(on) {
          refuseUpgrades = on;
        },
        upgrades(tag) {
          return { ...(upgrades.get(tag) ?? { refused: 0, passed: 0 }) };
        },
        close() {
          for (const entry of open) {
            entry.client.destroy();
            entry.upstream.destroy();
          }
          return new Promise((done) => server.close(() => done()));
        },
      }),
    );
  });
}

/** Starts the built game server with the in-memory store, whatever the developer's shell has exported. */
async function startApi() {
  const env = { ...process.env };
  // Never let a developer's real database or accounts leak into a throw-away test run.
  for (const key of [
    'DATABASE_URL',
    'TEST_DATABASE_URL',
    'DATABASE_SSL',
    'DATABASE_SSL_CA',
    'BOOTSTRAP_TEACHER_USERNAME',
    'BOOTSTRAP_TEACHER_PASSWORD_HASH',
    'BOOTSTRAP_TEACHER_NAME',
  ]) {
    delete env[key];
  }
  Object.assign(env, {
    NODE_ENV: 'development',
    PORT: String(API_PORT),
    PUBLIC_WEB_ORIGINS: WEB_ORIGIN,
    JWT_SECRET: randomBytes(32).toString('hex'),
    LOG_LEVEL: 'warn',
  });
  const child = spawn(process.execPath, [path.join(ROOT, 'apps/server/dist/index.js')], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  const collect = (chunk) => {
    output = (output + chunk).slice(-6000);
  };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  await eventually(
    'the game server to answer /api/health',
    async () => {
      if (child.exitCode !== null) {
        throw new FatalError(`The game server exited with ${child.exitCode}\n${output}`);
      }
      try {
        return (await fetch(`http://127.0.0.1:${API_PORT}/api/health`)).ok;
      } catch {
        return false;
      }
    },
    { timeoutMs: 20_000, intervalMs: 150 },
  );
  return {
    child,
    output: () => output,
    async stop() {
      if (child.exitCode !== null) return;
      const exited = new Promise((resolve) => child.once('exit', resolve));
      child.kill('SIGTERM');
      const forced = setTimeout(() => child.kill('SIGKILL'), 3000);
      await exited;
      clearTimeout(forced);
    },
  };
}

// ---- the scenario -------------------------------------------------------------------------------------------------

async function main() {
  mkdirSync(ARTIFACTS, { recursive: true });
  rmSync(SHOTS, { recursive: true, force: true });
  mkdirSync(SHOTS, { recursive: true });

  // 1. build
  const marker = path.join(WEB_DIST, '.api-url');
  if (SKIP_BUILD) {
    const builtFor = existsSync(marker) ? readFileSync(marker, 'utf8') : null;
    if (builtFor !== API_FOR_BROWSERS) {
      throw new Error(
        `E2E_SKIP_BUILD=1 but the last build ${builtFor ? `points at ${builtFor}` : 'does not exist'}; ` +
          `run once without it (expected ${API_FOR_BROWSERS}).`,
      );
    }
    log('Reusing the previous build.');
  } else {
    log('Building the server…');
    await run('npm', ['run', 'build', '-w', '@reindeer/server'], { cwd: ROOT });
    log('Building the web app (API on a different origin, like production)…');
    await run('npx', ['vite', 'build', '--outDir', WEB_DIST, '--emptyOutDir'], {
      cwd: path.join(ROOT, 'apps', 'web'),
      env: { ...process.env, VITE_API_URL: API_FOR_BROWSERS },
    });
    writeFileSync(marker, API_FOR_BROWSERS);
  }

  // 1b. the videos the cameras will show: the phone's (a card turned to C, then to A) and the Lab's (a still card)
  const clips = [
    {
      file: FAKE_CAMERA_CLIP,
      what: 'a printed team card turned to C, then to A',
      args: [String(FAKE_CAMERA_TEAM), String(FAKE_CAMERA_HOLD_SECONDS), 'C,A'],
    },
    {
      file: FAKE_CAMERA_STILL_CLIP,
      what: `the same card held still at ${FAKE_CAMERA_STILL_LETTER}`,
      args: [String(FAKE_CAMERA_TEAM), '1', FAKE_CAMERA_STILL_LETTER],
    },
  ];
  for (const clip of clips) {
    if (SKIP_BUILD && existsSync(clip.file)) continue;
    log(`Making a fake-camera video (${clip.what})…`);
    mkdirSync(path.dirname(clip.file), { recursive: true });
    const made = await run(
      'npm',
      ['run', 'fake-camera', '-w', '@reindeer/vision', '--', clip.file, ...clip.args],
      { cwd: ROOT },
    );
    log(`  ${made.trim().split('\n').at(-1)}`);
  }

  // 2. start the system under test (inside the try, so a port clash never leaves the server running)
  let api;
  let proxy;
  let web;
  let browser;
  /** The projector's own browser: see the header (a software-drawn 3D scene must not slow the phone down). */
  let projectorBrowser;
  /** The Scanner Lab step's own browser (a camera that shows a card that never moves). */
  let labBrowser;
  const pages = new Map();
  const results = [];
  const shots = new Map();

  try {
    log('Starting the game server, the proxy and the static web server…');
    api = await startApi();
    apiProcess = api.child;
    proxy = await startCuttableProxy({ listenPort: PROXY_PORT, targetPort: API_PORT });
    web = await startStaticServer(WEB_DIST, WEB_PORT);

    browser = await chromium.launch({
      args: [
        ...SOFTWARE_GL_ARGS,
        // The phone's camera: the card turned to C and then to A. Only the contexts that ask for a camera are affected.
        ...fakeCameraArgs(FAKE_CAMERA_CLIP),
      ],
    });
    projectorBrowser = await chromium.launch({ args: SOFTWARE_GL_ARGS });
    const probe = await browser.newContext();
    const baseUserAgent = await (await probe.newPage()).evaluate(() => navigator.userAgent);
    await probe.close();
    const open = async (device, options, host = browser) => {
      const context = await host.newContext({
        ...options,
        userAgent: `${baseUserAgent} e2e-${device}`,
      });
      const page = await context.newPage();
      pages.set(device, page);
      watch(device, page);
      return page;
    };

    // Unexpected console errors and uncaught exceptions fail the run. While a device is deliberately cut off the
    // browser logs the failed requests; that noise (and only that) is expected during an outage.
    const problems = [];
    /** Errors a step provokes on purpose (each is allowed exactly as many times as announced). */
    const expectedErrors = [];
    const expectConsoleError = (pattern, count = 1) =>
      expectedErrors.push({ pattern, remaining: count });
    let outageNoiseUntil = 0;
    const OUTAGE_NOISE = /WebSocket|net::ERR_|Failed to load resource|XMLHttpRequest/i;
    /**
     * Every answer of 400 or more that a browser got, with what the server said: the browser's own console line ("Failed
     * to load resource: … 400") does not say which request it was. Reported with the problems, if there are any.
     */
    const refusals = [];
    /** Where a request went, without its query values (a pairing code, a Socket.IO session id). */
    const describeUrl = (raw) => {
      try {
        const url = new URL(raw);
        const transport = url.searchParams.get('transport');
        const detail = transport
          ? ` [${transport}${url.searchParams.has('sid') ? ', with a session id' : ''}]`
          : '';
        return `${url.host}${url.pathname}${detail}`;
      } catch {
        return '(an address that cannot be read)';
      }
    };
    const watch = (device, page) => {
      page.on('pageerror', (error) => problems.push(`[${device}] uncaught: ${error.message}`));
      page.on('console', (message) => {
        if (message.type() !== 'error') return;
        const text = message.text();
        const expected = expectedErrors.find((e) => e.remaining > 0 && e.pattern.test(text));
        if (expected) {
          expected.remaining -= 1;
          return;
        }
        if (Date.now() < outageNoiseUntil && OUTAGE_NOISE.test(text)) return;
        const where = message.location()?.url;
        problems.push(
          `[${device}] console.error: ${text.slice(0, 300)}${text.length > 300 ? '…' : ''}${
            where ? ` (${describeUrl(where)})` : ''
          }`,
        );
      });
      page.on('response', (response) => {
        const status = response.status();
        if (status < 400) return;
        const request = response.request();
        const line = `[${device}] ${new Date().toISOString().slice(11, 23)} HTTP ${status} ${request.method()} ${describeUrl(response.url())}`;
        response.text().then(
          (body) => refusals.push(`${line}: ${body.replace(/\s+/g, ' ').slice(0, 200)}`),
          () => refusals.push(line),
        );
      });
    };

    const shot = async (page, name) => {
      const file = path.join(SHOTS, `${name}.png`);
      await page.screenshot({ path: file });
      shots.set(name, file);
    };

    const step = async (name, fn) => {
      const started = Date.now();
      try {
        await fn();
        const ms = Date.now() - started;
        results.push({ name, ok: true, ms });
        log(`  ✓ ${name}${ms >= 1000 ? ` (${(ms / 1000).toFixed(1)} s)` : ''}`);
      } catch (error) {
        const ms = Date.now() - started;
        results.push({ name, ok: false, ms, error: error.message });
        log(
          `  ✗ ${name} (${(ms / 1000).toFixed(1)} s)\n      ${error.message.split('\n').join('\n      ')}`,
        );
        for (const [device, page] of pages) {
          await page
            .screenshot({ path: path.join(SHOTS, `FAILED-${device}.png`) })
            .catch(() => undefined);
        }
        throw error;
      }
    };

    const teacher = await open('teacher', { viewport: { width: 1366, height: 900 } });
    const display = await open(
      'display',
      { viewport: { width: PROJECTOR_SIZE.width, height: PROJECTOR_SIZE.height } },
      projectorBrowser,
    );
    // How many draw calls the projector's 3D scene has made so far: a step can tell a scene that draws from one that rests.
    await display.addInitScript(() => {
      window.__drawCalls = 0;
      for (const prototype of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
        for (const name of [
          'drawElements',
          'drawElementsInstanced',
          'drawArrays',
          'drawArraysInstanced',
        ]) {
          const original = Object.getOwnPropertyDescriptor(prototype, name)?.value;
          if (typeof original !== 'function') continue;
          prototype[name] = function (...args) {
            window.__drawCalls += 1;
            return original.apply(this, args);
          };
        }
      }
    });
    const phone = await open('scanner', {
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      permissions: ['camera'],
    });

    // Reading the UI.
    const next = teacher.getByTestId('next-step');
    const phaseOf = async () => (await teacher.getByTestId('current-phase').innerText()).trim();
    const nextLabel = async () => (await next.innerText()).trim();
    const where = async () => `${await phaseOf()} → ${await nextLabel()}`;
    const phoneState = () => phone.getByTestId('answer-state').getAttribute('data-answer-state');
    const overflowOf = (page) =>
      page.evaluate(() => ({
        horizontal: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        vertical: document.documentElement.scrollHeight - window.innerHeight,
      }));
    /** Clicks the big button and returns the control panel's new, settled position (not the in-flight "Working…"). */
    const advance = async () => {
      const before = await where();
      await next.click();
      return eventually(`the control panel to move on from "${before}"`, async () => {
        if ((await nextLabel()) === 'Working…') return null; // the command is still on its way
        const now = await where();
        return now !== before ? now : null;
      });
    };

    /** What the projector's 3D scene turned out to be: `webgl`, or `fallback` where this browser cannot draw it. */
    let sceneMode = 'loading';
    /** The projector's list of teams: plates inside the 3D race and podium scenes, the strip everywhere else. */
    const teamsOnProjector = () =>
      display.getByTestId(sceneMode === 'webgl' ? 'race-plate' : 'team-chip');
    let displayCode = '';
    let scannerLink = '';
    let scannerCode = '';
    const trace = [];

    /** A decoded screenshot, summarised: how many different colours it has, and how much of it the commonest one fills. */
    let analyser;
    const pictureStats = async (png) => {
      analyser ??= await (await browser.newContext()).newPage();
      return analyser.evaluate(async (base64) => {
        const image = new Image();
        image.src = `data:image/png;base64,${base64}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
        const bins = new Map();
        let sampled = 0;
        for (let i = 0; i < data.length; i += 16) {
          const bin = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
          bins.set(bin, (bins.get(bin) ?? 0) + 1);
          sampled += 1;
        }
        return { colours: bins.size, topShare: Math.max(...bins.values()) / sampled };
      }, png.toString('base64'));
    };

    /** The canvas on `page` draws: it is not blank and the scene's own probe reports figures inside the budget. */
    const measureCanvas = async (page, what) => {
      const canvas = page.locator('canvas[data-triangles]').first();
      // The probe writes its figures once a measuring window (two seconds of frames) is over.
      const figures = await eventually(
        `the 3D probe to report (${what})`,
        async () => {
          if ((await canvas.count()) === 0) return null;
          const read = async (name) => Number(await canvas.getAttribute(`data-${name}`));
          const triangles = await read('triangles');
          return triangles > 0
            ? { triangles, drawCalls: await read('draw-calls'), fps: await read('fps') }
            : null;
        },
        { timeoutMs: 30_000 },
      );
      assert(
        figures.triangles >= 2000 && figures.triangles <= MAX_TRIANGLES,
        `${what}: ${figures.triangles} triangles is not inside 2 000 … ${MAX_TRIANGLES}`,
      );
      assert(
        figures.drawCalls >= 5 && figures.drawCalls <= MAX_DRAW_CALLS,
        `${what}: ${figures.drawCalls} draw calls is not inside 5 … ${MAX_DRAW_CALLS}`,
      );
      const picture = await pictureStats(await canvas.screenshot());
      assert(
        picture.colours >= 40 && picture.topShare < 0.8,
        `${what}: the canvas looks blank (${JSON.stringify(picture)})`,
      );
      log(
        `      ${what}: ${figures.triangles} triangles, ${figures.drawCalls} draw calls, ${figures.fps} fps, ` +
          `${picture.colours} colours`,
      );
      return figures;
    };

    /**
     * The projector's 3D scene `sceneId` is up and draws (see `measureCanvas`). Without WebGL (a run that did not insist
     * on it) there is nothing to measure.
     */
    const checkScene = async (sceneId, what) => {
      if (sceneMode !== 'webgl') return null;
      await display
        .locator(`[data-scene="webgl"][data-scene-id="${sceneId}"]`)
        .waitFor({ timeout: 30_000 });
      return measureCanvas(display, what);
    };

    log('\nRunning the scenario:');

    await step('landing page: the game server reports it is online', async () => {
      await teacher.goto(`${WEB_ORIGIN}/`);
      await teacher.getByText(/Game server online/).waitFor({ timeout: WAIT_MS });
      for (const name of [/Teacher dashboard/, /Main screen/, /Scanner phone/]) {
        await teacher.getByRole('link', { name }).waitFor({ timeout: WAIT_MS });
      }
      await shot(teacher, '01-landing');
    });

    await step(
      'the page is locked to this game server: its policy tag names it, and the browser blocks a request anywhere else',
      async () => {
        // What the build wrote (apps/web/build-tools/deployment.ts): a second policy, first in <head>, that allows exactly
        // this game server. Vite writes the quotes as character references; the browser reads them as quotes.
        const html = readFileSync(path.join(WEB_DIST, 'index.html'), 'utf8');
        const tag = /<meta http-equiv="Content-Security-Policy" content="([^"]*)">/.exec(html);
        assert(tag, 'the built page has no policy tag: was it built without VITE_API_URL?');
        const websocketOrigin = API_FOR_BROWSERS.replace('http:', 'ws:');
        assert(
          tag[1].replaceAll('&#39;', "'") ===
            `connect-src 'self' ${API_FOR_BROWSERS} ${websocketOrigin}`,
          `the policy tag reads "${tag[1]}"`,
        );
        assert(
          html.indexOf(tag[0]) < html.indexOf('<script'),
          'the policy tag comes after a script',
        );

        // The header Vercel sends allows any https/wss host (it cannot know the game server's address); the tag narrows
        // it, and a browser enforces both. So a request to the game server goes through and one anywhere else does not.
        // Chromium reports a blocked fetch twice ("Refused to connect…" and "Fetch API cannot load…") and a blocked
        // WebSocket once. Only messages that name the probe's address are expected; any other violation still fails the run.
        expectConsoleError(/elsewhere\.example\.test/, 5);
        const outcome = await teacher.evaluate(async (api) => {
          const violations = [];
          document.addEventListener('securitypolicyviolation', (event) => {
            violations.push({ directive: event.violatedDirective, blocked: event.blockedURI });
          });
          const elsewhere = await fetch('https://elsewhere.example.test/probe', {
            mode: 'no-cors',
          }).then(
            () => 'sent',
            () => 'refused',
          );
          await new Promise((resolve) => {
            const socket = new WebSocket('wss://elsewhere.example.test/socket.io/');
            socket.onerror = () => resolve(undefined);
            socket.onclose = () => resolve(undefined);
            setTimeout(resolve, 3_000);
          });
          const own = await fetch(`${api}/api/health`).then(
            (response) => response.status,
            () => 0,
          );
          return { elsewhere, own, violations };
        }, API_FOR_BROWSERS);
        assert(outcome.own === 200, `the page could not reach its own game server: ${outcome.own}`);
        assert(outcome.elsewhere === 'refused', 'a request to another site was sent');
        const blocked = outcome.violations.filter(
          (violation) =>
            violation.directive.startsWith('connect-src') &&
            violation.blocked.includes('elsewhere.example.test'),
        );
        assert(
          blocked.some((violation) => violation.blocked.startsWith('https://')) &&
            blocked.some((violation) => violation.blocked.startsWith('wss://')),
          `the policy did not block both the request and the WebSocket: ${JSON.stringify(outcome.violations)}`,
        );
      },
    );

    await step('teacher: a wrong password is refused, the right one signs in', async () => {
      await teacher.goto(`${WEB_ORIGIN}/teacher`);
      expectConsoleError(/status of 401/); // the browser logs the refused login request
      await teacher.getByLabel('Username').fill(TEACHER.username);
      await teacher.getByLabel('Password').fill('definitely-the-wrong-password');
      await teacher.getByRole('button', { name: 'Sign in' }).click();
      await teacher.getByRole('alert').first().waitFor({ timeout: WAIT_MS });
      await teacher.getByLabel('Username').fill(TEACHER.username);
      await teacher.getByLabel('Password').fill(TEACHER.password);
      await teacher.getByRole('button', { name: 'Sign in' }).click();
      await teacher.getByText('Your games').waitFor({ timeout: WAIT_MS });
      await shot(teacher, '02-teacher-games');
    });

    await step('teacher: creates a game and opens its live control panel', async () => {
      await teacher.getByLabel('Game name').fill(GAME_NAME);
      await teacher.getByRole('button', { name: 'Create game' }).click();
      await teacher.waitForURL(/\/teacher\/sessions\/[^/]+$/, { timeout: WAIT_MS });
      await teacher.getByTestId('session-title').filter({ hasText: GAME_NAME }).waitFor();
      await teacher.getByText(/^Live/).first().waitFor({ timeout: WAIT_MS });
      assert(
        (await teacher.getByTestId('team-row').count()) === 10,
        'the panel lists exactly ten teams',
      );
      await teacher.getByText('Main screen: Not connected').waitFor();
      await teacher.getByText('Scanner phone: Not connected').waitFor();
    });

    await step(
      'teacher: shows a pairing code for the main screen and one for the phone',
      async () => {
        await teacher.getByRole('button', { name: 'Show pairing code' }).first().click();
        displayCode = (await teacher.getByTestId('pairing-code-display').innerText()).trim();
        // The first button now reads "New code", so the remaining "Show pairing code" belongs to the phone.
        await teacher.getByRole('button', { name: 'Show pairing code' }).first().click();
        scannerCode = (await teacher.getByTestId('pairing-code-scanner').innerText()).trim();
        assert(/^[A-Z0-9]{6}$/.test(displayCode), 'the main screen code has six characters');
        assert(/^[A-Z0-9]{6}$/.test(scannerCode), 'the phone code has six characters');
        assert(displayCode !== scannerCode, 'the two codes differ');
        scannerLink = (await teacher.getByText(/\/scanner\?code=/).innerText()).trim();
        assert(
          scannerLink === `${WEB_ORIGIN}/scanner?code=${scannerCode}`,
          'the link shown (and encoded in the QR code) opens the scanner page with its code',
        );
        await shot(teacher, '03-teacher-panel-lobby');
      },
    );

    await step(
      'main screen: pairs with the typed code and shows the game and the 3D scene',
      async () => {
        // `?quality=high`: the scene never lowers its own resolution, however slowly this software renderer runs.
        await display.goto(`${WEB_ORIGIN}/display?quality=high`);
        await display.getByLabel('Pairing code').fill(displayCode);
        await shot(display, '04-display-pair');
        await display.getByRole('button', { name: 'Connect' }).click();
        await display.getByTestId('phase-headline').waitFor({ timeout: WAIT_MS });
        // "loading" is the interim value while the lazy 3D chunk downloads; wait for the final one.
        const scene = await eventually(
          'the 3D scene to settle on "webgl" or "fallback"',
          async () => {
            const value = await display.locator('[data-scene]').first().getAttribute('data-scene');
            return value === 'webgl' || value === 'fallback' ? value : null;
          },
          { timeoutMs: 30_000 },
        );
        log(`      scene: ${scene}`);
        if (REQUIRE_WEBGL)
          assert(scene === 'webgl', `WebGL is required but the scene is "${scene}"`);
        sceneMode = scene;
        // The lobby is the race scene: its team names are plates level with the ten lanes. Without 3D they are the strip.
        await eventually(
          'ten teams on the projector',
          async () => (await teamsOnProjector().count()) === 10,
        );
        await display.waitForTimeout(1200); // let the first frames render before the screenshot
        if (scene === 'webgl') {
          // The scene's own figures, printed so a slow runner shows in the log how slowly it draws (the figures are
          // published every two seconds, so the first ones can take a while on a machine that draws a frame per second).
          const figures = await eventually(
            'the scene to publish its first figures',
            async () =>
              display
                .locator('canvas[data-fps]')
                .first()
                .evaluate((el) => ({ ...el.dataset })),
            { timeoutMs: 30_000 },
          );
          log(
            `      lobby scene: ${figures.triangles} triangles, ${figures.drawCalls} draw calls, ${figures.fps} fps` +
              ` (pixel ratio ${figures.dpr}, quality ${figures.quality})`,
          );
        }
        const overflow = await overflowOf(display);
        assert(
          overflow.horizontal <= 1 && overflow.vertical <= 1,
          `the projector view fits the screen without scrolling (${JSON.stringify(overflow)})`,
        );
        await shot(display, '05-display-lobby');
      },
    );

    await step(
      "projector: the production build serves the sample pictures of Santa's Picture Quiz, and its headers allow them",
      async () => {
        // The static server falls back to index.html for a file that is not there, which an <img> cannot decode.
        const width = await display.evaluate(
          (src) =>
            new Promise((resolve) => {
              const image = new Image();
              image.onload = () => resolve(image.naturalWidth);
              image.onerror = () => resolve(0);
              image.src = src;
            }),
          '/images/picture-quiz/01-a.webp',
        );
        assert(width === 512, `the first sample picture loads on the projector (width ${width})`);
      },
    );

    // ---- sound, then the opening film ----------------------------------------------------------------------------------
    //
    // The sound control's wrapper says what the sound engine is doing (`data-sound`, `data-music`, `data-sound-errors`) and
    // the captions region says where the film is (`data-shot`, `data-caption`). Both are what a person hears and reads, said
    // in attributes, so the run can check the soundtrack and the films of the production build without a speaker or a person.

    const soundHook = display.locator('[data-sound]');
    const soundState = (name) => soundHook.getAttribute(`data-${name}`);
    const captions = display.getByTestId('story-captions');
    const filmShot = async () => (await captions.getAttribute('data-shot')) ?? '';
    const captionText = async (lang) =>
      (await captions.locator(`[lang="${lang}"]`).allInnerTexts()).join(' ');
    /** The music the projector plays now is `music` (the soundtrack follows the game, so it changes with the phase). */
    const hearsMusic = (music) =>
      eventually(`the music "${music}"`, async () => (await soundState('music')) === music);
    /** A film has the whole stage: no strip of ten teams under it, unless the 3D could not be drawn and the strip stays. */
    const checkFilmStage = async (what, { video = false } = {}) => {
      const chips = await display.getByTestId('team-chip').count();
      const plates = await display.getByTestId('race-plate').count();
      // The opening is a video: it has the whole stage whether or not the 3D can be drawn.
      if (sceneMode === 'webgl' || video) {
        assert(
          chips === 0 && plates === 0,
          `${what}: the film has the whole stage (${chips} team chips, ${plates} plates)`,
        );
      } else {
        assert(chips === 10, `${what}: without 3D the strip of ten teams stays (${chips})`);
      }
    };

    await step(
      'projector: one click switches the sound on, and the lobby music starts',
      async () => {
        assert(
          (await soundState('sound')) === 'off',
          'the browser keeps the page silent until somebody clicks',
        );
        await display.getByRole('button', { name: 'Enable sound' }).click();
        await eventually(
          'the sound engine to switch on',
          async () => (await soundState('sound')) === 'on',
        );
        await hearsMusic('music-lobby');
      },
    );

    await step('scanner phone: opens the QR link, pairs and waits in the lobby', async () => {
      await phone.goto(scannerLink);
      assert(
        (await phone.getByLabel('Pairing code').inputValue()) === scannerCode,
        'the code from the link is prefilled',
      );
      await shot(phone, '06-scanner-pair');
      await phone.getByRole('button', { name: 'Connect' }).click();
      await phone.getByTestId('answer-state').waitFor({ timeout: WAIT_MS });
      assert((await phoneState()) === 'closed', 'answers are closed in the lobby');
      const overflow = await overflowOf(phone);
      assert(
        overflow.horizontal <= 1,
        `the phone view does not scroll sideways (${JSON.stringify(overflow)})`,
      );
      await shot(phone, '07-scanner-lobby');
    });

    await step('teacher: sees both devices connect', async () => {
      await teacher.getByText('Main screen: Connected').waitFor({ timeout: WAIT_MS });
      await teacher.getByText('Scanner phone: Connected').waitFor({ timeout: WAIT_MS });
    });

    /** The letter team 7's tile shows on a phone's scanner (`reading-7`), or null while no card is read there. */
    const letterOfTeam7 = async (page) => {
      const label = (await page.getByTestId('reading-7').getAttribute('aria-label')) ?? '';
      return /answer ([ABCD])/.exec(label)?.[1] ?? null;
    };

    // A classroom projector is another computer. Here it shares a small machine with the phone, and its software-drawn
    // 3D scene would take the processor from the camera pipeline, so it idles in a tiny window for the next two steps
    // and gets its full size back for the step that needs the projector again. The window is smaller than the screen
    // can be read in: with the sound buttons on (an earlier step switched them on) the header alone is taller than it,
    // so the 3D scene has no room at all. A scene with no room must not be drawn — it used to be, unseen and with nothing
    // to hold it back, until the software graphics driver was minutes behind and the page froze when the window grew.
    await display.setViewportSize({ width: 480, height: 120 });
    /** How many draw calls the projector's 3D scene has made; the number only moves while the scene draws. */
    const drawCallsOf = () => display.evaluate(() => window.__drawCalls ?? 0);
    /** Whether the projector's scene is drawing: another look a moment later finds more draw calls than the first. */
    const drawing = async () => {
      const before = await drawCallsOf();
      await sleep(700);
      return (await drawCallsOf()) > before;
    };
    await step('projector: a window with no room for the 3D scene stops drawing it', async () => {
      if (sceneMode !== 'webgl') return; // no WebGL here, nothing to stop
      await eventually(
        'the 3D scene to stop drawing in a window with no room for it',
        async () => !(await drawing()),
      );
    });

    await step(
      'scanner phone: the camera reads a printed card turned to C and then to A, and the game knows the card',
      async () => {
        await phone.getByRole('button', { name: 'Start camera' }).click();
        // The live camera fills the phone's screen, Plickers style, with the letters hidden at first.
        await phone
          .locator('[data-testid="camera-stage"][data-fullscreen="true"]')
          .waitFor({ timeout: WAIT_MS });
        assert(
          (await phone.getByTestId('team-readings').getAttribute('data-letters')) === 'hidden',
          'the tiles hide the letters until the teacher shows them',
        );
        await shot(phone, '08a-scanner-fullscreen-hidden');
        await phone.getByRole('button', { name: 'Show answers' }).click();
        const tile = phone.getByTestId('reading-7');
        // The clip may be at either letter when the camera opens; both must be read, in whatever order.
        const seen = new Set();
        await eventually(
          'team 7 to be read as C and as A',
          async () => {
            const letter = await letterOfTeam7(phone);
            if (letter) seen.add(letter);
            return seen.has('C') && seen.has('A');
          },
          { timeoutMs: 30_000, intervalMs: 50 },
        );
        // `scan:check`: the game server resolved the card's code to team 7.
        await eventually(
          'the game server to recognise the card',
          async () => (await tile.getAttribute('data-verified')) === 'true',
        );
        assert(
          /no card seen/.test(
            (await phone.getByTestId('reading-1').getAttribute('aria-label')) ?? '',
          ),
          'a team whose card is not in view shows no reading',
        );
        await shot(phone, '08-scanner-camera-live');
        const overflow = await overflowOf(phone);
        assert(
          overflow.horizontal <= 1,
          `the phone view does not scroll sideways with the camera on (${JSON.stringify(overflow)})`,
        );
        await phone.getByRole('button', { name: 'Stop camera' }).click();
        await phone.getByRole('button', { name: 'Start camera' }).waitFor({ timeout: WAIT_MS });
      },
    );

    await step(
      'scanner lab (no game, no sign-in): a distance trial against the printed card is recorded as right',
      async () => {
        // Its own browser, because a browser has one fake camera and this one has to show a card that never moves.
        labBrowser = await chromium.launch({ args: fakeCameraArgs(FAKE_CAMERA_STILL_CLIP) });
        const lab = await open(
          'lab',
          {
            viewport: { width: 390, height: 844 },
            deviceScaleFactor: 2,
            isMobile: true,
            hasTouch: true,
            permissions: ['camera'],
          },
          labBrowser,
        );
        await lab.goto(`${WEB_ORIGIN}/lab`);
        await lab.getByRole('heading', { level: 1, name: 'Scanner Lab' }).waitFor();
        await lab.getByRole('button', { name: 'Start camera' }).click();
        const letter = FAKE_CAMERA_STILL_LETTER;
        // The tile shows the letter once the reader has committed to it: camera, worker and reader all work.
        await eventually(
          `the Lab to read the card as ${letter}`,
          async () => (await letterOfTeam7(lab)) === letter,
          { timeoutMs: 30_000, intervalMs: 50 },
        );
        await lab.getByRole('radio', { name: letter, exact: true }).check({ force: true });
        await lab.getByRole('button', { name: 'Read now' }).click();
        // A trial ends by itself with one of three messages (the third after its own 8 s limit). Wait for whichever comes,
        // then insist on the first, so that a failure says what the page actually showed instead of "timed out".
        const ended = lab.getByText(/^(Right: |Wrong letter!|No reading within )/).first();
        await ended.waitFor({ timeout: 12_000 });
        const said = (await ended.innerText()).replace(/\s+/g, ' ').trim();
        assert(
          said.startsWith(`Right: ${letter} was read`),
          `the trial against the card held at ${letter} is recorded as right (the page said: "${said}")`,
        );
        assert(
          /right/.test((await lab.getByTestId(`cell-1-${letter}`).innerText()).toLowerCase()),
          'the distance table marks the cell as right',
        );
        await shot(lab, '08b-lab-trial-right');
        await lab.getByRole('button', { name: 'Stop camera' }).click();
        await labBrowser.close();
        labBrowser = undefined;
        pages.delete('lab');
      },
    );

    await step(
      'projector: the window gets its size back, and the 3D scene draws again',
      async () => {
        await display.setViewportSize(PROJECTOR_SIZE);
        if (sceneMode !== 'webgl') return;
        await eventually('the 3D scene to draw again in a window with room for it', drawing);
      },
    );

    await step('teacher renames a team and the projector shows the new name at once', async () => {
      await teacher
        .getByRole('button', { name: /^Rename: / })
        .first()
        .click();
      await teacher.getByLabel('New name for team 1').fill('Red Rockets');
      await teacher.getByRole('button', { name: 'Save' }).click();
      await teacher
        .getByTestId('team-row')
        .first()
        .getByText('Red Rockets')
        .waitFor({ timeout: WAIT_MS });
      await teamsOnProjector().filter({ hasText: 'Red Rockets' }).waitFor({ timeout: WAIT_MS });
    });

    await step(
      'projector: the opening film — its video, its words in two languages, its own sound',
      async () => {
        trace.push(await where());
        assert((await nextLabel()).includes('Start the game'), 'the lobby leads into the story');
        await advance(); // → the opening film
        await display
          .getByTestId('phase-headline')
          .filter({ hasText: 'The Grinch stole Christmas!' })
          .waitFor({ timeout: WAIT_MS });
        // The film begins once its video can play (a slow runner needs a while to load it).
        const first = await eventually(
          'the opening film to begin',
          async () => filmShot() || null,
          {
            timeoutMs: 45_000,
          },
        );
        assert(first === 'village', `the opening begins in the village (it began with "${first}")`);
        const words = await eventually('the first caption, in English and in Thai', async () => {
          const english = await captionText('en');
          const thai = await captionText('th');
          return english.length > 3 && /[\u0E00-\u0E7F]/.test(thai) ? { english, thai } : null;
        });
        log(`      first caption: ${words.english} / ${words.thai}`);
        await checkFilmStage('the opening', { video: true });
        // The picture is the video file itself, playing: its size is the file's, and its clock moves with the film's.
        const film = display.getByTestId('intro-video').locator('video');
        const reading = () =>
          film.evaluate((element) => ({
            ready: element.readyState,
            paused: element.paused,
            time: element.currentTime,
            width: element.videoWidth,
            height: element.videoHeight,
            source: element.currentSrc,
          }));
        const before = await eventually('the video to play', async () => {
          const now = await reading();
          return now.ready >= 3 && !now.paused && now.time > 0.2 ? now : null;
        });
        assert(
          before.width === 1920 && before.height >= 1080,
          `the video is the 1080p file (${before.width} x ${before.height})`,
        );
        assert(before.source.endsWith('/story/intro.mp4'), `it is the opening (${before.source})`);
        await display.waitForTimeout(1500);
        const after = await reading();
        assert(
          after.time > before.time + 0.8,
          `the video keeps playing (${before.time.toFixed(2)} s, then ${after.time.toFixed(2)} s)`,
        );
        // The video has its own music and noises; the game adds none over it.
        await hearsMusic('none');
        await shot(display, '22-display-opening-film');
      },
    );

    await step(
      'teacher steps through the story until answers open; the phone follows',
      async () => {
        trace.push(await where());
        for (let i = 0; i < 12 && !(await nextLabel()).includes('Close answers'); i += 1) {
          trace.push(await advance());
        }
        assert((await nextLabel()).includes('Close answers'), 'the game reached an open question');
        await eventually('the phone to report "open"', async () => (await phoneState()) === 'open');
        await hearsMusic('music-quiz');
        await display.waitForTimeout(1000); // the banner springs in with GSAP; capture the settled state
        await shot(display, '09-display-question-open');
        await shot(phone, '10-scanner-answers-open');
        await shot(teacher, '12-teacher-panel-answers-open');
        log(`      path: ${trace.join('  ›  ')}`);
      },
    );

    // ---- the first question, played: answers in, one taken back, then the reveal -------------------------------------

    const TEAM_7 = 'Cupid';
    const TEAM_1 = 'Red Rockets'; // renamed above
    const tile7 = phone.getByTestId('reading-7');
    const chip = (name) => display.getByTestId('team-chip').filter({ hasText: name });
    const chipStatus = (name) => chip(name).getAttribute('data-status');
    const projectorCount = async () =>
      (await display.getByTestId('question-progress').innerText()).trim();
    const teacherCount = async () =>
      (await teacher.getByTestId('answers-progress').innerText()).trim();
    /** The correct letter of the question on screen, as the teacher's panel states it. */
    let key = '';
    /** The letter the phone sent for team 7 (the card in the clip is turned to C or A, never to the key). */
    let sentLetter = '';

    await step(
      'teacher panel: the open question, its key and an empty list of answers',
      async () => {
        await teacher.getByTestId('question-panel').waitFor({ timeout: WAIT_MS });
        const said = (await teacher.getByTestId('question-key').innerText()).trim();
        key = /Correct answer: ([ABCD])$/.exec(said)?.[1] ?? '';
        assert(key !== '', `the panel states the correct answer (it said "${said}")`);
        assert(/^0 of 10/.test(await teacherCount()), 'nobody has answered yet');
        assert(
          (await teacher.getByTestId('answer-row-7').getByText('No answer yet').count()) === 1,
          'team 7 is listed as not having answered',
        );
        // The projector shows the same question, with the four answers and no result on it.
        await display.getByTestId('question-stage').waitFor({ timeout: WAIT_MS });
        assert(
          (await display.getByTestId('question-stage').getAttribute('data-revealed')) === 'false',
          'the answer is not revealed yet',
        );
        assert(
          (await display.getByTestId('question-stage').getAttribute('data-activity')) ===
            'emoji_challenge',
          'the projector shows the emoji question',
        );
        for (const letter of ['A', 'B', 'C', 'D']) {
          assert((await display.getByTestId(`option-${letter}`).count()) === 1, `option ${letter}`);
        }
        assert(/^0 of 10/.test(await projectorCount()), 'the projector counts no answers');
      },
    );

    await step("phone: the card on the camera becomes team 7's answer, with no tap", async () => {
      await phone.getByRole('button', { name: 'Start camera' }).click();
      await eventually(
        "the phone to send team 7's card",
        async () => (await tile7.getAttribute('data-answer')) === 'sent',
        { timeoutMs: 30_000, intervalMs: 100 },
      );
      const line = (await phone.getByTestId('answer-line-7').innerText()).trim();
      sentLetter = /^Sent ([ABCD])$/.exec(line)?.[1] ?? '';
      assert(
        sentLetter === 'A' || sentLetter === 'C',
        `the phone says which letter it sent (it said "${line}")`,
      );
      assert(
        /^1 of 10/.test((await phone.getByTestId('answered-summary').innerText()).trim()),
        'the phone counts one answer',
      );
      await shot(phone, '10b-scanner-answer-sent');
    });

    await step(
      'projector and teacher: both see the answer; the projector shows who answered, not what',
      async () => {
        await eventually(
          'the projector to tick team 7',
          async () => (await chipStatus(TEAM_7)) === 'answered',
        );
        await eventually('the projector to count one answer', async () =>
          /^1 of 10/.test(await projectorCount()),
        );
        assert(
          (await display.getByTestId('question-stage').getAttribute('data-revealed')) === 'false',
          'the answer is still hidden',
        );
        assert(
          (await display
            .getByTestId('team-chip')
            .filter({ hasText: /Wrong|Correct/ })
            .count()) === 0,
          'the projector says nothing about right or wrong before the reveal',
        );
        // The teacher sees everything: the letter, whether it is right, and how it got there.
        await eventually(
          "the teacher panel to list team 7's answer",
          async () => (await teacher.getByTestId('answer-letter-7').count()) === 1,
        );
        const letter = (await teacher.getByTestId('answer-letter-7').innerText()).trim();
        assert(
          letter.startsWith(sentLetter),
          `the panel shows letter ${sentLetter} (it shows "${letter}")`,
        );
        const verdict = sentLetter === key ? 'Correct' : 'Wrong';
        assert(
          (await teacher.getByTestId('answer-status-7').innerText()).includes(verdict),
          `the panel marks the answer ${verdict}`,
        );
        assert(
          (await teacher.getByTestId('answer-row-7').innerText()).includes('scanned'),
          'the panel says the answer was scanned',
        );
        assert(/^1 of 10/.test(await teacherCount()), 'the panel counts one answer');
        await display.waitForTimeout(600);
        await shot(display, '09b-display-answers-in');
        await shot(teacher, '12b-teacher-panel-answers');
      },
    );

    await step('phone: the card turns to the other letter; the first answer stays', async () => {
      const other = sentLetter === 'C' ? 'A' : 'C';
      await eventually(
        `the card to be steady on ${other}`,
        async () => (await tile7.getAttribute('data-letter')) === other,
        { timeoutMs: 30_000, intervalMs: 50 },
      );
      await sleep(1500); // long enough for a second send, if there were one, to reach the server
      assert(
        (await phone.getByTestId('answer-line-7').innerText()).trim() === `Sent ${sentLetter}`,
        'the phone still says it sent the first letter',
      );
      assert(
        (await teacher.getByTestId('answer-letter-7').innerText()).trim().startsWith(sentLetter),
        "the teacher's panel still has the first answer",
      );
      assert(/^1 of 10/.test(await teacherCount()), 'still one answer');
    });

    await step("teacher: types in team 1's answer, the right one, by hand", async () => {
      await teacher.getByRole('button', { name: /^Enter an answer for team 1 / }).click();
      const dialog = teacher.getByRole('dialog', { name: 'Answer for team 1' });
      await dialog.getByRole('button', { name: new RegExp(`^Letter ${key}:`) }).click();
      await teacher
        .getByTestId('answers-feedback')
        .filter({ hasText: `Answer ${key} saved for team 1.` })
        .waitFor({ timeout: WAIT_MS });
      const row = teacher.getByTestId('answer-row-1');
      assert(
        (await row.innerText()).includes('Correct'),
        "the panel marks team 1's answer correct",
      );
      assert(
        (await row.innerText()).includes('entered by the teacher'),
        'the panel says the teacher entered it',
      );
      await eventually('the projector to tick team 1 too', async () =>
        /^2 of 10/.test(await projectorCount()),
      );
      assert((await chipStatus(TEAM_1)) === 'answered', "team 1's chip is ticked");
    });

    await step(
      "teacher: takes team 7's answer back; the screens follow and the phone sends again",
      async () => {
        await teacher.getByRole('button', { name: /^Let team 7 .* answer again$/ }).click();
        await teacher
          .getByRole('dialog', { name: 'Let team 7 answer again?' })
          .getByRole('button', { name: 'Reopen answer' })
          .click();
        await teacher
          .getByTestId('answers-feedback')
          .filter({ hasText: 'Team 7 may answer again.' })
          .waitFor({ timeout: WAIT_MS });
        assert(
          (await teacher.getByTestId('answer-status-7').innerText()).includes('May answer again'),
          'the panel says team 7 may answer again',
        );
        await eventually("the projector to drop team 7's tick", async () =>
          /^1 of 10/.test(await projectorCount()),
        );
        assert((await chipStatus(TEAM_7)) !== 'answered', "team 7's chip is no longer ticked");
        await eventually(
          'the phone to say team 7 may answer again',
          async () => (await tile7.getAttribute('data-answer')) === 'reopened',
        );
        // The card is already steady, so the phone offers a tap for it: that sends what the card shows now.
        await eventually(
          'the phone to send team 7 again',
          async () => {
            if ((await tile7.getAttribute('data-answer')) === 'sent') return true;
            await tile7
              .getByRole('button')
              .click({ timeout: 2000 })
              .catch(() => undefined);
            return false;
          },
          { timeoutMs: 30_000, intervalMs: 250 },
        );
        await eventually(
          "the teacher panel to show team 7's new answer",
          async () => (await teacher.getByTestId('answer-letter-7').count()) === 1,
        );
        assert(/^2 of 10/.test(await teacherCount()), 'two answers again');
        await eventually('the projector to count two answers', async () =>
          /^2 of 10/.test(await projectorCount()),
        );
        // The activity feed tells the whole story.
        const feed = await teacher.getByTestId('event-row').allInnerTexts();
        const story = feed.join('\n');
        assert(
          /team 7 may answer again \(answer [AC] removed\)/.test(story),
          `the activity feed records the reopening (feed: ${story.replace(/\s+/g, ' ')})`,
        );
        assert(
          /team 1 answered [ABCD] \((correct|wrong), entered by the teacher\)/.test(story),
          'the activity feed records the typed-in answer',
        );
      },
    );

    await step(
      'the teacher closes the answers from the phone (Next step in the full-screen camera); the projector still shows no verdicts',
      async () => {
        const before = await where();
        const button = phone.getByTestId('scanner-next-step');
        assert(
          (await button.innerText()).trim() === 'Close answers',
          `the phone's Next step closes the answers (it says "${(await button.innerText()).trim()}")`,
        );
        await button.click();
        await eventually('the dashboard to follow the phone', async () => {
          if ((await nextLabel()) === 'Working…') return false;
          return (await where()) !== before;
        });
        await eventually(
          'the phone to report "closed"',
          async () => (await phoneState()) === 'closed',
        );
        assert(
          (await display.getByTestId('question-stage').getAttribute('data-revealed')) === 'false',
          'the answer is not revealed by closing',
        );
        assert(
          (await display
            .getByTestId('team-chip')
            .filter({ hasText: /Wrong|Correct/ })
            .count()) === 0,
          'the projector still says nothing about right or wrong',
        );
        assert(/^2 of 10/.test(await projectorCount()), 'the projector still counts two answers');
        await shot(phone, '11-scanner-answers-closed');
      },
    );

    await step(
      "teacher reveals the answer: the projector shows the key, each team's result and the new scores",
      async () => {
        await advance();
        await display
          .locator('[data-testid="question-stage"][data-revealed="true"]')
          .waitFor({ timeout: WAIT_MS });
        const footer = (await display.getByTestId('question-answer').innerText())
          .replace(/\s+/g, ' ')
          .trim();
        assert(
          footer === `The answer is ${key} · 1 of 10 teams got it right`,
          `the projector says which letter was right and how many teams got it (it said "${footer}")`,
        );
        // Team 1 typed the key (+10). Team 7's card said A or C, and the key is not that. The other eight did not answer.
        await eventually("team 1's chip to say it was right", async () =>
          (await chip(TEAM_1).innerText()).includes('Correct +10'),
        );
        assert((await chipStatus(TEAM_1)) === 'correct', "team 1's chip is marked correct");
        assert((await chipStatus(TEAM_7)) === 'wrong', "team 7's chip is marked wrong");
        const quiet = await display
          .locator('[data-testid="team-chip"][data-status="none"]')
          .count();
        assert(quiet === 8, `eight teams gave no answer (the projector shows ${quiet})`);
        assert(
          (await chip(TEAM_1).innerText()).split(/\s+/).includes('10'),
          "team 1's score on the projector is 10",
        );
        assert(
          (await chip(TEAM_7).innerText()).split(/\s+/).includes('0'),
          "team 7's score on the projector is still 0",
        );
        // The teacher's own table agrees with the projector.
        const first = teacher.getByTestId('team-row').first();
        await eventually("the teacher's table to show team 1's 10 points", async () =>
          (await first.innerText()).split(/\s+/).includes('10'),
        );
        await display.waitForTimeout(800); // the result stickers spring in
        await shot(display, '11b-display-answer-revealed');
        // The rest of the run is about connections, not cards.
        await phone.getByRole('button', { name: 'Stop camera' }).click();
        await phone.getByRole('button', { name: 'Start camera' }).waitFor({ timeout: WAIT_MS });
      },
    );

    await step('pause and resume reach the projector and the phone', async () => {
      await teacher.getByRole('button', { name: 'Pause game' }).click();
      await display.getByTestId('pause-overlay').waitFor({ timeout: WAIT_MS });
      await eventually(
        'the phone to report "paused"',
        async () => (await phoneState()) === 'paused',
      );
      await display.waitForTimeout(500);
      await shot(display, '14-display-paused');
      await shot(teacher, '13-teacher-panel-paused');
      await teacher.getByRole('button', { name: 'Resume game' }).click();
      await display.getByTestId('pause-overlay').waitFor({ state: 'hidden', timeout: WAIT_MS });
      await eventually(
        'the phone to leave "paused"',
        async () => (await phoneState()) !== 'paused',
      );
    });

    /**
     * Cuts one device off the network, changes the game while it is away, restores the network and checks that the
     * device catches up by itself (no reload, no new pairing code).
     */
    const survivesOutage = async ({ device, label, page, expectPausedAgain, expectResumed }) => {
      outageNoiseUntil = Date.now() + 90_000;
      proxy.cut(device);
      await page.getByText(LOST_NOTICE).first().waitFor({ timeout: WAIT_MS });
      await teacher.getByText(`${label}: Not connected`).waitFor({ timeout: WAIT_MS });
      await teacher.getByRole('button', { name: 'Pause game' }).click(); // the game moves on without this device
      await teacher.getByRole('button', { name: 'Resume game' }).waitFor({ timeout: WAIT_MS });
      await sleep(600);
      proxy.restore(device);
      await page.getByText(LOST_NOTICE).first().waitFor({ state: 'hidden', timeout: 40_000 });
      await expectPausedAgain();
      await teacher.getByText(`${label}: Connected`).waitFor({ timeout: WAIT_MS });
      await teacher.getByRole('button', { name: 'Resume game' }).click();
      await expectResumed();
    };

    await step(
      'reconnect: the projector loses the network, misses a pause and catches up on its own',
      async () => {
        await survivesOutage({
          device: 'display',
          label: 'Main screen',
          page: display,
          expectPausedAgain: () =>
            display.getByTestId('pause-overlay').waitFor({ timeout: WAIT_MS }),
          expectResumed: () =>
            display.getByTestId('pause-overlay').waitFor({ state: 'hidden', timeout: WAIT_MS }),
        });
      },
    );

    await step(
      'reconnect: the phone loses the network, misses a pause and catches up on its own',
      async () => {
        await survivesOutage({
          device: 'scanner',
          label: 'Scanner phone',
          page: phone,
          expectPausedAgain: () =>
            eventually(
              'the phone to report "paused"',
              async () => (await phoneState()) === 'paused',
            ),
          expectResumed: () =>
            eventually(
              'the phone to leave "paused"',
              async () => (await phoneState()) !== 'paused',
            ),
        });
      },
    );

    await step(
      'a network that blocks WebSockets: the projector and the phone reconnect over long-polling and still follow the game',
      async () => {
        outageNoiseUntil = Date.now() + 120_000; // the browser logs every refused upgrade as a console error
        const before = { display: proxy.upgrades('display'), scanner: proxy.upgrades('scanner') };
        proxy.refuseWebSockets(true);
        for (const device of ['display', 'scanner']) proxy.cut(device); // drops the WebSockets they hold
        await display.getByText(LOST_NOTICE).first().waitFor({ timeout: WAIT_MS });
        await phone.getByText(LOST_NOTICE).first().waitFor({ timeout: WAIT_MS });
        for (const device of ['display', 'scanner']) proxy.restore(device);
        await display.getByText(LOST_NOTICE).first().waitFor({ state: 'hidden', timeout: 40_000 });
        await phone.getByText(LOST_NOTICE).first().waitFor({ state: 'hidden', timeout: 40_000 });
        await teacher.getByText('Main screen: Connected').waitFor({ timeout: WAIT_MS });
        await teacher.getByText('Scanner phone: Connected').waitFor({ timeout: WAIT_MS });

        // the proof that this really is the long-polling path: the browsers asked for WebSockets and were refused
        for (const device of ['display', 'scanner']) {
          const now = proxy.upgrades(device);
          assert(
            now.refused > before[device].refused,
            `the ${device} never tried a WebSocket: ${JSON.stringify(now)}`,
          );
          assert(now.passed === before[device].passed, `a WebSocket got through to the ${device}`);
        }

        // and the class carries on: a pause reaches both devices, a resume releases them
        await teacher.getByRole('button', { name: 'Pause game' }).click();
        await display.getByTestId('pause-overlay').waitFor({ timeout: WAIT_MS });
        await eventually(
          'the phone to report "paused"',
          async () => (await phoneState()) === 'paused',
        );
        await teacher.getByRole('button', { name: 'Resume game' }).click();
        await display.getByTestId('pause-overlay').waitFor({ state: 'hidden', timeout: WAIT_MS });
        await eventually(
          'the phone to leave "paused"',
          async () => (await phoneState()) !== 'paused',
        );

        // the network is fixed: the next reconnect upgrades to a WebSocket again, with nobody doing anything
        proxy.refuseWebSockets(false);
        const refusedBefore = proxy.upgrades('display').refused;
        for (const device of ['display', 'scanner']) proxy.cut(device);
        await display.getByText(LOST_NOTICE).first().waitFor({ timeout: WAIT_MS });
        for (const device of ['display', 'scanner']) proxy.restore(device);
        await display.getByText(LOST_NOTICE).first().waitFor({ state: 'hidden', timeout: 40_000 });
        await phone.getByText(LOST_NOTICE).first().waitFor({ state: 'hidden', timeout: 40_000 });
        await eventually(
          'the projector to use a WebSocket again',
          async () => proxy.upgrades('display').passed > before.display.passed,
        );
        assert(proxy.upgrades('display').refused === refusedBefore, 'nothing is refused any more');
      },
    );

    await step('teacher disconnects every device; both return to the pairing screen', async () => {
      await teacher.getByRole('button', { name: 'Disconnect all devices' }).click();
      await teacher.getByRole('dialog').getByRole('button', { name: 'Disconnect all' }).click();
      await teacher.getByText('All devices were disconnected.').waitFor({ timeout: WAIT_MS });
      await display.getByLabel('Pairing code').waitFor({ timeout: WAIT_MS });
      await phone.getByLabel('Pairing code').waitFor({ timeout: WAIT_MS });
    });

    await step(
      'a disconnected projector can pair again with a new code and joins the running game',
      async () => {
        await teacher
          .getByRole('button', { name: /^(Show pairing code|New code)$/ })
          .first()
          .click();
        const code = (await teacher.getByTestId('pairing-code-display').innerText()).trim();
        assert(code !== displayCode, 'a fresh code was issued');
        await display.getByLabel('Pairing code').fill(code);
        await display.getByRole('button', { name: 'Connect' }).click();
        await display.getByTestId('phase-headline').waitFor({ timeout: WAIT_MS });
        await eventually(
          'ten team chips again',
          async () => (await display.getByTestId('team-chip').count()) === 10,
        );
        await display
          .getByTestId('team-chip')
          .filter({ hasText: 'Red Rockets' })
          .waitFor({ timeout: WAIT_MS });
      },
    );

    // ---- the rest of the lesson, played through the teacher's buttons ------------------------------------------------
    //
    // The teacher types in the answers of a few teams (the phone has done its part above), so the server computes real
    // scores, race positions and boss damage; the projector must then show exactly that, drawn by the 3D scene.
    // Teams (numbers as on the cards): 1 "Red Rockets" is always right, 2 "Dasher" right most of the time, 3 "Dancer"
    // and 4 "Prancer" now and then, 5 "Vixen" once; everybody else stays silent.
    //
    //   Emoji Challenge (10)  team 1: 10 right · team 2: 4 right (questions 2–5)
    //   Picture Quiz    (10)  team 1: 10 right · team 2: 10 right · team 4: 3 right
    //   Battle          (5)   team 1: 5 right · team 2: 5 right · team 3: 3 right · team 5: 1 right
    //   → points 250 / 190 / 30 / 30 / 10, a tie for third, six teams on nothing, and a Grinch brought down in question 3.

    const LETTERS = ['A', 'B', 'C', 'D'];
    const lesson = {
      emoji: (q) => ({ right: q < 5 ? [1, 2] : [1], wrong: q < 4 ? [3] : [] }),
      picture: (q) => ({ right: q < 3 ? [1, 2, 4] : [1, 2], wrong: q === 0 ? [3] : [] }),
      boss: (q) => ({
        right: [1, 2, ...(q < 3 ? [3] : []), ...(q === 0 ? [5] : [])],
        wrong: q < 2 ? [4] : [],
      }),
    };

    /** The teacher types in one team's answer for the open question; the panel must then call it `verdict`. */
    const typeAnswer = async (teamNo, letter, verdict) => {
      await teacher
        .getByRole('button', { name: new RegExp(`^Enter an answer for team ${teamNo} `) })
        .click();
      await teacher
        .getByRole('dialog', { name: `Answer for team ${teamNo}` })
        .getByRole('button', { name: new RegExp(`^Letter ${letter}:`) })
        .click();
      await eventually(`the panel to mark team ${teamNo}'s answer ${verdict}`, async () =>
        (await teacher.getByTestId(`answer-status-${teamNo}`).innerText()).includes(verdict),
      );
    };

    /** One question, from "Open answers" to the revealed answer; returns the correct letter. */
    const playQuestion = async ({ right, wrong }) => {
      assert(
        (await nextLabel()).includes('Open answers'),
        `a question is ready to open (the button says "${await nextLabel()}")`,
      );
      await advance();
      const said = (await teacher.getByTestId('question-key').innerText()).trim();
      const correct = /Correct answer: ([ABCD])$/.exec(said)?.[1] ?? '';
      assert(correct !== '', `the panel states the correct answer (it said "${said}")`);
      const mistake = LETTERS.find((letter) => letter !== correct);
      for (const no of right) await typeAnswer(no, correct, 'Correct');
      for (const no of wrong) await typeAnswer(no, mistake, 'Wrong');
      await advance(); // close the answers
      await advance(); // reveal the answer
      await display
        .locator('[data-testid="question-stage"][data-revealed="true"]')
        .waitFor({ timeout: WAIT_MS });
      if (right[0] !== undefined) {
        const first = display.getByTestId('team-chip').nth(right[0] - 1);
        await eventually(
          `the projector to mark team ${right[0]} right`,
          async () => (await first.getAttribute('data-status')) === 'correct',
        );
      }
      return correct;
    };

    /** Plays questions `from` … `total - 1` of an activity; the teacher is on the first of them ("Open answers"). */
    const playQuestions = async (activity, from, total, afterEach = async () => undefined) => {
      for (let q = from; q < total; q += 1) {
        await playQuestion(lesson[activity](q));
        await afterEach(q);
        if (q < total - 1) await advance(); // "Next question"
      }
    };

    const plate = (name) => display.getByTestId('race-plate').filter({ hasText: name });
    const plateLabel = async (name) => (await plate(name).first().getAttribute('aria-label')) ?? '';
    const saysOnPlate = async (name, text) => {
      const label = await eventually(`the plate of ${name} to read "${text}"`, async () => {
        const said = await plateLabel(name);
        return said === text ? said : null;
      });
      return label;
    };

    await step(
      'projector: the rest of the Emoji Challenge is played, then the 3D race shows who runs where',
      async () => {
        await advance(); // "Next question": the second of ten
        await playQuestions('emoji', 1, 10);
        assert(
          (await nextLabel()).includes('Show the race'),
          'the last question leads to the race',
        );
        await advance();
        await display
          .getByTestId('phase-headline')
          .filter({ hasText: 'The reindeer race!' })
          .waitFor({ timeout: WAIT_MS });
        await hearsMusic('music-race');
        if (sceneMode === 'webgl') {
          // The scene is the race: its plates carry the names, scores and medals, its captions say who is in front.
          await saysOnPlate('Red Rockets', 'Red Rockets, 100 points, First place');
          await saysOnPlate('Dasher', 'Dasher, 40 points, Second place');
          assert(
            (await plateLabel('Dancer')) === 'Dancer, 0 points',
            'a team on nothing has no medal',
          );
          assert(
            (await plateLabel('Cupid')) === 'Cupid, 0 points',
            "team 7's wrong answer scored nothing",
          );
          assert(
            (await display.getByTestId('race-medal').allInnerTexts()).join() === '1,2',
            'two medals, 1 and 2, because only two teams have scored',
          );
          await display
            .getByTestId('race-headline')
            .filter({ hasText: 'Red Rockets is in front!' })
            .waitFor({ timeout: WAIT_MS });
          await display
            .getByTestId('race-award')
            .filter({ hasText: 'Emoji Master: Red Rockets (10 right)' })
            .waitFor({ timeout: WAIT_MS });
        } else {
          assert((await teamsOnProjector().count()) === 10, 'without 3D the strip shows ten teams');
        }
        await checkScene('race', 'race after the Emoji Challenge');
        await display.waitForTimeout(3500); // the reindeer run for a few seconds: capture them on the track
        await shot(display, '16-display-race-emoji');
      },
    );

    await step(
      "projector: Santa's Picture Quiz is played, and the race moves on from where it stood",
      async () => {
        await advance(); // → the picture quiz's introduction
        await display
          .getByTestId('phase-headline')
          .filter({ hasText: "Santa's Picture Quiz" })
          .waitFor({ timeout: WAIT_MS });
        await advance(); // "Show the first question"
        await playQuestions('picture', 0, 10);
        assert(
          (await nextLabel()).includes('Show the race'),
          'the last question leads to the race',
        );
        await advance();
        await display
          .getByTestId('phase-headline')
          .filter({ hasText: 'The chase goes on!' })
          .waitFor({ timeout: WAIT_MS });
        if (sceneMode === 'webgl') {
          await saysOnPlate('Red Rockets', 'Red Rockets, 200 points, First place');
          await saysOnPlate('Dasher', 'Dasher, 140 points, Second place');
          await saysOnPlate('Prancer', 'Prancer, 30 points, Third place');
          assert(
            (await display.getByTestId('race-medal').allInnerTexts()).join() === '1,2,3',
            'medals 1, 2 and 3',
          );
          await display
            .getByTestId('race-award')
            .filter({ hasText: 'Picture Pro: Red Rockets and Dasher (10 right)' })
            .waitFor({ timeout: WAIT_MS });
        }
        await checkScene('race', 'race after the Picture Quiz');
        await display.waitForTimeout(3500);
        await shot(display, '17-display-race-picture');
      },
    );

    await step(
      'projector: the Battle of Christmas — the arena, then every right answer hits the Grinch',
      async () => {
        await advance(); // → the battle's introduction
        await display
          .getByTestId('phase-headline')
          .filter({ hasText: 'Battle of Christmas' })
          .waitFor({ timeout: WAIT_MS });
        await hearsMusic('music-boss');
        await checkScene('boss', 'the arena');
        await display.waitForTimeout(1200);
        await shot(display, '18-display-boss-intro');
        const meter = display.getByRole('meter', { name: "Grinch's strength" });
        assert((await meter.getAttribute('aria-valuenow')) === '100', 'the Grinch starts at 100');
        await advance(); // "Show the first question"

        // Shared strength: 10 off for every right answer of every team, never below nothing.
        let hp = 100;
        const caption = display.getByTestId('boss-caption');
        await playQuestions('boss', 0, 5, async (q) => {
          hp = Math.max(0, hp - 10 * lesson.boss(q).right.length);
          await eventually(
            `the Grinch's strength to settle at ${hp} after question ${q + 1}`,
            async () => (await meter.getAttribute('aria-valuenow')) === String(hp),
            { timeoutMs: 30_000 },
          );
          const hits = lesson.boss(q).right.length;
          const said =
            hp === 0
              ? 'The Grinch is down! Every right answer still scores points.'
              : `${hits} hits this round · ${hp} strength left`;
          await eventually(
            `the arena to say "${said}"`,
            async () => (await caption.innerText()).trim() === said,
          );
          if (q === 0) {
            await checkScene('boss', 'the battle');
            await shot(display, '19-display-boss-battle');
          }
        });
        assert(hp === 0, 'the plan brings the Grinch down');
        assert(
          (await meter.getAttribute('aria-valuetext')) === '0 / 100',
          'the meter says 0 / 100',
        );
      },
    );

    await step(
      'projector: the battle is won; the race screen shows the outcome and the final positions',
      async () => {
        assert(
          (await nextLabel()).includes('Show results'),
          'the last boss question leads to the result',
        );
        await advance();
        await display
          .getByTestId('phase-headline')
          .filter({ hasText: 'The battle is over' })
          .waitFor({ timeout: WAIT_MS });
        await hearsMusic('music-race');
        if (sceneMode === 'webgl') {
          await display
            .getByTestId('race-outcome')
            .filter({ hasText: 'The Grinch is defeated!' })
            .waitFor({ timeout: WAIT_MS });
          await saysOnPlate('Red Rockets', 'Red Rockets, 250 points, First place');
          await saysOnPlate('Dasher', 'Dasher, 190 points, Second place');
          // A tie shares its place: both teams on 30 points have the medal for third.
          await saysOnPlate('Dancer', 'Dancer, 30 points, Third place');
          await saysOnPlate('Prancer', 'Prancer, 30 points, Third place');
          await saysOnPlate('Vixen', 'Vixen, 10 points');
          assert(
            (await display.getByTestId('race-medal').allInnerTexts()).join() === '1,2,3,3',
            'medals 1, 2, 3 and 3 (the tie)',
          );
          await display
            .getByTestId('race-award')
            .filter({ hasText: 'Boss Buster: Red Rockets and Dasher (5 right)' })
            .waitFor({ timeout: WAIT_MS });
        }
        await checkScene('race', 'the result of the battle');
        await display.waitForTimeout(3500);
        await shot(display, '20-display-boss-result');
      },
    );

    await step(
      'projector: the ending film — the Grinch was beaten and Santa forgives him: the video, and its words',
      async () => {
        await advance(); // → the ending
        await display
          .getByTestId('phase-headline')
          .filter({ hasText: 'Santa forgives the Grinch' })
          .waitFor({ timeout: WAIT_MS });
        const first = await eventually('the ending film to begin', async () => filmShot() || null, {
          timeoutMs: 45_000,
        });
        assert(
          first === 'beaten',
          `the ending begins on the beaten Grinch (it began with "${first}")`,
        );
        // The battle ended with the Grinch on 0, so the film tells the telling in which he is beaten, not merely worn out.
        const words = await eventually('the first caption, in English and in Thai', async () => {
          const english = await captionText('en');
          const thai = await captionText('th');
          return english.length > 3 && /[\u0E00-\u0E7F]/.test(thai) ? { english, thai } : null;
        });
        assert(
          words.english.includes('The Grinch is beaten!'),
          `the ending tells that the Grinch was beaten (it says "${words.english}")`,
        );
        log(`      first caption: ${words.english} / ${words.thai}`);
        await checkFilmStage('the ending', { video: true });
        // The ending is a video too: the file itself, playing, with its own sound (the game adds no music over it).
        const film = display.getByTestId('ending-video').locator('video');
        const reading = () =>
          film.evaluate((element) => ({
            ready: element.readyState,
            paused: element.paused,
            time: element.currentTime,
            width: element.videoWidth,
            source: element.currentSrc,
          }));
        const before = await eventually('the ending video to play', async () => {
          const now = await reading();
          return now.ready >= 3 && !now.paused && now.time > 0.2 ? now : null;
        });
        assert(before.width === 1344, `the video is the ending file (${before.width} wide)`);
        assert(before.source.endsWith('/story/ending.mp4'), `it is the ending (${before.source})`);
        await display.waitForTimeout(1500);
        const after = await reading();
        assert(
          after.time > before.time + 0.8,
          `the video keeps playing (${before.time.toFixed(2)} s, then ${after.time.toFixed(2)} s)`,
        );
        await hearsMusic('none');
        await shot(display, '23-display-ending-film');
      },
    );

    await step(
      'projector: the podium — the best three on their steps, the ranking of all ten, the awards',
      async () => {
        // The teacher does not have to wait for the film to end: the next step leaves it at once, and its sounds stop.
        await advance(); // → the podium
        await display
          .getByTestId('phase-headline')
          .filter({ hasText: 'The podium' })
          .waitFor({ timeout: WAIT_MS });
        await hearsMusic('music-victory');
        if (sceneMode === 'webgl') {
          const rows = display.getByTestId('podium-row');
          await eventually('the ranking of all ten teams', async () => (await rows.count()) === 10);
          const labels = await rows.evaluateAll((nodes) =>
            nodes.map((node) => node.getAttribute('aria-label')),
          );
          assert(
            labels.slice(0, 5).join(' | ') ===
              [
                '1. Red Rockets: 250 points',
                '2. Dasher: 190 points',
                '3. Dancer: 30 points',
                '3. Prancer: 30 points',
                '5. Vixen: 10 points',
              ].join(' | '),
            `the ranking starts as the answers say (it says: ${labels.join(' | ')})`,
          );
          assert(
            labels.slice(5).every((label) => /^6\. .*: 0 points$/.test(label ?? '')),
            `the six teams without points share place 6 (${labels.slice(5).join(' | ')})`,
          );
          const awards = await display.getByTestId('podium-award').allInnerTexts();
          assert(
            awards.join(' | ') ===
              [
                'Emoji Master: Red Rockets (10 right)',
                'Picture Pro: Red Rockets and Dasher (10 right)',
                'Boss Buster: Red Rockets and Dasher (5 right)',
              ].join(' | '),
            `the three awards are named (${awards.join(' | ')})`,
          );
        }
        await checkScene('podium', 'the podium');
        await display.waitForTimeout(2500); // the confetti is in the air
        await shot(display, '21-display-podium');
      },
    );

    await step(
      'teacher: the last step finishes the game, and the projector stays on the podium',
      async () => {
        assert((await nextLabel()).includes('Finish the game'), 'the podium leads to the end');
        // The button goes with the last step, so `advance()` (which waits for the label to change) does not fit here.
        await next.click();
        await teacher.getByText('The game is finished.').waitFor({ timeout: WAIT_MS });
        assert((await next.count()) === 0, 'nothing is left to advance');
        await display
          .getByTestId('phase-headline')
          .filter({ hasText: 'Merry Christmas!' })
          .waitFor({ timeout: WAIT_MS });
        await checkScene('podium', 'the finished game');
        assert(
          (await soundState('sound-errors')) === '0',
          'every sound file the game asked for (music, effects, ambience) loaded and decoded',
        );
        await shot(teacher, '15-teacher-panel-finished');
      },
    );

    await step(
      'the story page: the heaviest picture of each film draws inside the 3D budget',
      async () => {
        // A film is a minute long, and the teacher may leave it at any moment, so a lesson's own run measures only its first
        // seconds. The preview page (`/story`) opens a film on any shot: the heaviest ones (ten reindeer, the village, the
        // fireworks) are measured here without waiting a minute for them.
        if (sceneMode !== 'webgl') return;
        const preview = await open(
          'story',
          { viewport: { width: 1280, height: 720 } },
          projectorBrowser,
        );
        const heaviest = [
          {
            game: 'christmas',
            film: 'intro',
            shot: 7,
            what: 'the last shot of the opening (the rally)',
          },
          {
            game: 'christmas',
            film: 'ending',
            shot: 7,
            what: 'the last shot of the ending (the village, the ten, the fireworks)',
          },
          {
            game: 'new_year',
            film: 'intro',
            shot: 7,
            what: 'game 2: the last shot of the opening (the ten, Grandpa Tock, Gloomy, the town)',
          },
          {
            game: 'new_year',
            film: 'ending',
            shot: 7,
            what: 'game 2: midnight (the ten, the rainbow, the fireworks, the confetti)',
          },
        ];
        for (const { game, film, shot: number, what } of heaviest) {
          await preview.goto(
            `${WEB_ORIGIN}/story?game=${game}&film=${film}&shot=${number}&at=1&play=1&chrome=0`,
          );
          const picture = preview.getByTestId('story-picture');
          await eventually(
            `the story page to draw ${what}`,
            async () => (await picture.getAttribute('data-ready')) === 'true',
            { timeoutMs: 45_000 },
          );
          assert(
            (await picture.getAttribute('data-failed')) === 'false',
            `${what}: the 3D picture did not fail`,
          );
          await measureCanvas(preview, what);
        }
        await preview.context().close();
        pages.delete('story');
      },
    );

    // ---- game 2: the New Year Countdown Race, played through ----------------------------------------------------------
    //
    // The same cards, devices and rules with game 2's story (docs/GDD_NEW_YEAR.md): the teacher picks it when creating the
    // game, and every screen must then speak of it — its title, its films (its own videos), its blocky
    // town, Gloomy and his strength — never of the Grinch. The teacher types in the answers of two teams only:
    //
    //   Emoji Challenge (12)  team 1 "Sparkle": question 1 right · team 2 "Rocket": question 1 wrong
    //   Picture Quiz    (12)  team 2: question 1 right
    //   Battle          (8)   team 1: 8 right · team 2: questions 1–5 right   → Gloomy beaten in question 5
    //   → points 90 / 60, and eight teams on nothing.

    const NEW_YEAR_GAME = 'E2E New Year game';
    const newYearLesson = {
      emoji: (q) => ({ right: q === 0 ? [1] : [], wrong: q === 0 ? [2] : [] }),
      picture: (q) => ({ right: q === 0 ? [2] : [], wrong: [] }),
      boss: (q) => ({ right: q < 5 ? [1, 2] : [1], wrong: [] }),
    };
    /** Checks that one of game 2's films is its video file, playing, with no music from the game over it. */
    const playsNewYearVideo = async (testId, file, what) => {
      const film = display.getByTestId(testId).locator('video');
      const reading = () =>
        film.evaluate((element) => ({
          ready: element.readyState,
          paused: element.paused,
          time: element.currentTime,
          width: element.videoWidth,
          source: element.currentSrc,
        }));
      const before = await eventually(`${what}'s video to play`, async () => {
        const now = await reading();
        return now.ready >= 3 && !now.paused && now.time > 0.2 ? now : null;
      });
      assert(before.width === 1344, `${what} is the 1344-wide video (${before.width} wide)`);
      assert(before.source.endsWith(`/story/${file}`), `${what} is ${file} (${before.source})`);
      await display.waitForTimeout(1500);
      const after = await reading();
      assert(
        after.time > before.time + 0.8,
        `the video keeps playing (${before.time.toFixed(2)} s, then ${after.time.toFixed(2)} s)`,
      );
      await hearsMusic('none');
    };

    /** Plays questions 0 … `total - 1` of one of game 2's activities; the teacher is on its first ("Open answers"). */
    const playNewYear = async (activity, total, afterEach = async () => undefined) => {
      for (let q = 0; q < total; q += 1) {
        await playQuestion(newYearLesson[activity](q));
        await afterEach(q);
        if (q < total - 1) await advance(); // "Next question"
      }
    };
    /** No message of game 1's story is on the projector. */
    const tellsNoChristmas = async (what) => {
      const said = await display.locator('body').innerText();
      assert(
        !/Grinch|Santa|reindeer|Christmas/i.test(said),
        `${what}: the projector names game 1's story ("${said.replace(/\s+/g, ' ').slice(0, 200)}")`,
      );
    };

    await step(
      'game 2: the teacher creates a New Year game; the projector pairs with it and shows its lobby',
      async () => {
        await teacher.goto(`${WEB_ORIGIN}/teacher`);
        // The choice is a card with the radio button inside it, as a teacher sees it: they click the card.
        await teacher.getByTestId('game-choice-new_year').click();
        assert(
          await teacher.getByRole('radio', { name: /New Year Countdown Race/ }).isChecked(),
          'clicking the card chooses game 2',
        );
        await teacher.getByLabel('Game name').fill(NEW_YEAR_GAME);
        await teacher.getByRole('button', { name: 'Create game' }).click();
        await teacher.waitForURL(/\/teacher\/sessions\/[^/]+$/, { timeout: WAIT_MS });
        await teacher.getByTestId('session-title').filter({ hasText: NEW_YEAR_GAME }).waitFor();
        await teacher.getByText(/^Live/).first().waitFor({ timeout: WAIT_MS });
        // Game 2's own teams: the same ten cards, named for the New Year.
        assert((await teacher.getByTestId('team-row').count()) === 10, 'ten teams');
        await teacher.getByTestId('team-row').filter({ hasText: 'Sparkle' }).waitFor();
        await teacher.getByTestId('team-row').filter({ hasText: 'Party' }).waitFor();
        await shot(teacher, '30-teacher-new-year-lobby');

        // The projector leaves the finished Christmas game and pairs with the new one.
        await display.getByRole('button', { name: 'Use a different code' }).click();
        await display.getByRole('dialog').getByRole('button', { name: 'Disconnect' }).click();
        await display.getByLabel('Pairing code').waitFor({ timeout: WAIT_MS });
        await teacher.getByRole('button', { name: 'Show pairing code' }).first().click();
        const code = (await teacher.getByTestId('pairing-code-display').innerText()).trim();
        await display.getByLabel('Pairing code').fill(code);
        await display.getByRole('button', { name: 'Connect' }).click();
        await display
          .getByTestId('phase-headline')
          .filter({ hasText: 'New Year Countdown Race' })
          .waitFor({ timeout: WAIT_MS });
        await eventually(
          'ten teams on the projector',
          async () => (await teamsOnProjector().count()) === 10,
        );
        if (sceneMode === 'webgl') {
          assert(
            (await plateLabel('Sparkle')) === 'Sparkle, 0 points',
            `team 1 is game 2's Sparkle (${await plateLabel('Sparkle')})`,
          );
        }
        await checkScene('race', "game 2's lobby (the block town)");
        await hearsMusic('music-ny-lobby');
        await tellsNoChristmas("game 2's lobby");
        await display.waitForTimeout(1200);
        await shot(display, '31-display-new-year-lobby');
      },
    );

    await step(
      'game 2: the opening film is its video — Gloomy stops the clock — with its words in two languages',
      async () => {
        assert((await nextLabel()).includes('Start the game'), 'the lobby leads into the story');
        await advance(); // → the opening film
        await display
          .getByTestId('phase-headline')
          .filter({ hasText: 'Gloomy stopped the clock!' })
          .waitFor({ timeout: WAIT_MS });
        const first = await eventually(
          'the opening film to begin',
          async () => filmShot() || null,
          {
            timeoutMs: 45_000,
          },
        );
        assert(first === 'town', `game 2's opening begins in the town (it began with "${first}")`);
        const words = await eventually('the first caption, in English and in Thai', async () => {
          const english = await captionText('en');
          const thai = await captionText('th');
          return english.length > 3 && /[\u0E00-\u0E7F]/.test(thai) ? { english, thai } : null;
        });
        assert(
          words.english.includes("New Year's Eve"),
          `the opening tells game 2's story (it says "${words.english}")`,
        );
        log(`      first caption: ${words.english} / ${words.thai}`);
        await checkFilmStage("game 2's opening", { video: true });
        await playsNewYearVideo('intro-video', 'new-year-intro.mp4', "game 2's opening");
        await shot(display, '32-display-new-year-opening');
      },
    );

    await step(
      "game 2: the New Year Emoji Challenge's twelve questions, then the race through the block town",
      async () => {
        for (let i = 0; i < 6 && !(await nextLabel()).includes('Open answers'); i += 1) {
          await advance();
        }
        assert((await nextLabel()).includes('Open answers'), 'the first question is ready');
        await playNewYear('emoji', 12, async (q) => {
          if (q !== 0) return;
          // Game 2's own questions: its first emoji is the fireworks.
          const stage = display.getByTestId('question-stage');
          assert(
            (await stage.getAttribute('data-activity')) === 'emoji_challenge',
            'an emoji question',
          );
          assert((await stage.innerText()).includes('🎆'), 'the first question is the fireworks');
          await shot(display, '33-display-new-year-question');
        });
        assert(
          (await nextLabel()).includes('Show the race'),
          'the last question leads to the race',
        );
        await advance();
        await display
          .getByTestId('phase-headline')
          .filter({ hasText: 'The countdown race!' })
          .waitFor({ timeout: WAIT_MS });
        await hearsMusic('music-ny-race');
        if (sceneMode === 'webgl') {
          await saysOnPlate('Sparkle', 'Sparkle, 10 points, First place');
          assert(
            (await plateLabel('Rocket')) === 'Rocket, 0 points',
            'a wrong answer scores nothing',
          );
        }
        await checkScene('race', "game 2's race");
        await tellsNoChristmas("game 2's race");
        await display.waitForTimeout(3500);
        await shot(display, '34-display-new-year-race');
      },
    );

    await step("game 2: the New Year Picture Quiz's twelve questions", async () => {
      await advance(); // → the picture quiz's introduction
      await display
        .getByTestId('phase-headline')
        .filter({ hasText: 'New Year Picture Quiz' })
        .waitFor({ timeout: WAIT_MS });
      await advance(); // "Show the first question"
      await playNewYear('picture', 12);
      assert((await nextLabel()).includes('Show the race'), 'the last question leads to the race');
      await advance();
      await display
        .getByTestId('phase-headline')
        .filter({ hasText: 'The race goes on!' })
        .waitFor({ timeout: WAIT_MS });
      if (sceneMode === 'webgl') {
        // A tie shares its place: both teams on 10 points are first.
        await saysOnPlate('Sparkle', 'Sparkle, 10 points, First place');
        await saysOnPlate('Rocket', 'Rocket, 10 points, First place');
      }
      await checkScene('race', "game 2's race after the Picture Quiz");
    });

    await step(
      'game 2: the Battle of the Countdown — every right answer takes 10 off Gloomy, who is beaten in question 5',
      async () => {
        await advance(); // → the battle's introduction
        await display
          .getByTestId('phase-headline')
          .filter({ hasText: 'Battle of the Countdown' })
          .waitFor({ timeout: WAIT_MS });
        await hearsMusic('music-boss');
        await checkScene('boss', "game 2's arena (the town square)");
        const meter = display.getByRole('meter', { name: "Gloomy's strength" });
        assert((await meter.getAttribute('aria-valuenow')) === '100', 'Gloomy starts at 100');
        await advance(); // "Show the first question"
        let hp = 100;
        const caption = display.getByTestId('boss-caption');
        await playNewYear('boss', 8, async (q) => {
          hp = Math.max(0, hp - 10 * newYearLesson.boss(q).right.length);
          await eventually(
            `Gloomy's strength to settle at ${hp} after question ${q + 1}`,
            async () => (await meter.getAttribute('aria-valuenow')) === String(hp),
            { timeoutMs: 30_000 },
          );
          const hits = newYearLesson.boss(q).right.length;
          const said =
            hp === 0
              ? "Gloomy's rain has run out! Every right answer still scores points."
              : `${hits} hits this round · ${hp} strength left`;
          await eventually(
            `the arena to say "${said}"`,
            async () => (await caption.innerText()).trim() === said,
          );
          if (q === 0) {
            await checkScene('boss', 'the battle against Gloomy');
            await tellsNoChristmas("game 2's battle");
            await shot(display, '35-display-new-year-battle');
          }
        });
        assert(hp === 0, 'the plan beats Gloomy');
        assert(
          (await nextLabel()).includes('Show results'),
          'the last question leads to the result',
        );
        await advance();
        await display
          .getByTestId('phase-headline')
          .filter({ hasText: 'The battle is over' })
          .waitFor({ timeout: WAIT_MS });
        if (sceneMode === 'webgl') {
          await display
            .getByTestId('race-outcome')
            .filter({ hasText: 'Gloomy is beaten!' })
            .waitFor({ timeout: WAIT_MS });
          await saysOnPlate('Sparkle', 'Sparkle, 90 points, First place');
          await saysOnPlate('Rocket', 'Rocket, 60 points, Second place');
        }
        await checkScene('race', "the result of game 2's battle");
      },
    );

    await step(
      'game 2: the ending film — Gloomy, beaten, gets a party hat and turns into a rainbow — is its video',
      async () => {
        await advance(); // → the ending
        await display
          .getByTestId('phase-headline')
          .filter({ hasText: 'Gloomy turns into a rainbow' })
          .waitFor({ timeout: WAIT_MS });
        const first = await eventually('the ending film to begin', async () => filmShot() || null, {
          timeoutMs: 45_000,
        });
        assert(first === 'rest', `game 2's ending begins in the square (it began with "${first}")`);
        const words = await eventually('the first caption, in English and in Thai', async () => {
          const english = await captionText('en');
          const thai = await captionText('th');
          return english.length > 3 && /[\u0E00-\u0E7F]/.test(thai) ? { english, thai } : null;
        });
        // Gloomy ended on 0, so the film tells the telling in which he is beaten, not merely worn out.
        assert(
          words.english.includes('Gloomy has no rain left'),
          `the ending tells that Gloomy was beaten (it says "${words.english}")`,
        );
        log(`      first caption: ${words.english} / ${words.thai}`);
        await checkFilmStage("game 2's ending", { video: true });
        await playsNewYearVideo('ending-video', 'new-year-ending.mp4', "game 2's ending");
        await shot(display, '36-display-new-year-ending');
      },
    );

    await step(
      'game 2: the podium, then the last step wishes everybody a happy New Year',
      async () => {
        await advance(); // → the podium
        await display
          .getByTestId('phase-headline')
          .filter({ hasText: 'The podium' })
          .waitFor({ timeout: WAIT_MS });
        await hearsMusic('music-ny-victory');
        if (sceneMode === 'webgl') {
          const rows = display.getByTestId('podium-row');
          await eventually('the ranking of all ten teams', async () => (await rows.count()) === 10);
          const labels = await rows.evaluateAll((nodes) =>
            nodes.map((node) => node.getAttribute('aria-label')),
          );
          assert(
            labels.slice(0, 2).join(' | ') === '1. Sparkle: 90 points | 2. Rocket: 60 points',
            `the ranking starts as the answers say (it says: ${labels.join(' | ')})`,
          );
          assert(
            labels.slice(2).every((label) => /^3\. .*: 0 points$/.test(label ?? '')),
            `the eight teams without points share place 3 (${labels.slice(2).join(' | ')})`,
          );
        }
        await checkScene('podium', "game 2's podium");
        await tellsNoChristmas("game 2's podium");
        await display.waitForTimeout(2500);
        await shot(display, '37-display-new-year-podium');
        assert((await nextLabel()).includes('Finish the game'), 'the podium leads to the end');
        await next.click();
        await teacher.getByText('The game is finished.').waitFor({ timeout: WAIT_MS });
        await display
          .getByTestId('phase-headline')
          .filter({ hasText: 'Happy New Year!' })
          .waitFor({ timeout: WAIT_MS });
        assert(
          (await soundState('sound-errors')) === '0',
          'every sound file game 2 asked for loaded and decoded',
        );
      },
    );

    await step(
      'teacher: a second game, ended early, is closed for everybody (nothing can be advanced any more)',
      async () => {
        await teacher.goto(`${WEB_ORIGIN}/teacher`);
        await teacher.getByLabel('Game name').fill('E2E second game');
        await teacher.getByRole('button', { name: 'Create game' }).click();
        await teacher.waitForURL(/\/teacher\/sessions\/[^/]+$/, { timeout: WAIT_MS });
        await teacher.getByTestId('session-title').filter({ hasText: 'E2E second game' }).waitFor();
        await teacher.getByRole('button', { name: 'End game' }).click();
        await teacher.getByRole('dialog').getByRole('button', { name: 'End game' }).click();
        await teacher.getByText('The game was ended early.').waitFor({ timeout: WAIT_MS });
        assert(
          (await next.count()) === 0 || (await next.isDisabled()),
          'nothing can be advanced any more',
        );
        await shot(teacher, '15-teacher-panel-ended');
      },
    );

    await step('teacher: the ended game is deleted from the games list for good', async () => {
      const panelUrl = teacher.url();
      await teacher.goto(`${WEB_ORIGIN}/teacher`);
      const games = teacher.getByRole('list', { name: 'Your games' });
      await games.getByText('E2E second game').waitFor({ timeout: WAIT_MS });
      await games.getByRole('button', { name: 'Delete the game E2E second game' }).click();
      await games.getByRole('button', { name: 'Delete for good' }).click();
      await games.getByText('E2E second game').waitFor({ state: 'detached', timeout: WAIT_MS });
      // Gone on the server too, not only from this page.
      await teacher.reload();
      await teacher.getByRole('list', { name: 'Your games' }).waitFor({ timeout: WAIT_MS });
      assert(
        (await teacher.getByText('E2E second game').count()) === 0,
        'the deleted game is still listed after a reload',
      );
      // An old link to the deleted game now says it cannot be found, with a way back to the list.
      await teacher.goto(panelUrl);
      await teacher.getByText('We could not find that.').waitFor({ timeout: WAIT_MS });
      await teacher.goto(`${WEB_ORIGIN}/teacher`);
      await teacher.getByRole('link', { name: 'Open' }).first().click();
      await teacher.waitForURL(/\/teacher\/sessions\/[^/]+$/, { timeout: WAIT_MS });
      await teacher.getByTestId('session-title').waitFor({ timeout: WAIT_MS });
    });

    await step('teacher signs out; the control panel link then asks for a sign-in', async () => {
      const panelUrl = teacher.url();
      await teacher.getByRole('button', { name: 'Sign out' }).click();
      await teacher.getByLabel('Username').waitFor({ timeout: WAIT_MS });
      await teacher.goto(panelUrl);
      await teacher.getByLabel('Username').waitFor({ timeout: WAIT_MS });
    });

    await step(
      'admin adds a second teacher on the web; that teacher signs in and sees no games of the first',
      async () => {
        const second = { username: 'kru.somsri', password: 'snowflake-2026' };
        await teacher.goto(`${WEB_ORIGIN}/teacher`);
        await teacher.getByLabel('Username').fill(TEACHER.username);
        await teacher.getByLabel('Password').fill(TEACHER.password);
        await teacher.getByRole('button', { name: 'Sign in' }).click();
        await teacher.getByRole('link', { name: 'Teacher accounts' }).click();
        await teacher.waitForURL(/\/teacher\/accounts$/, { timeout: WAIT_MS });
        await teacher.getByLabel('Username').fill(second.username);
        await teacher.getByLabel('Name shown on screen').fill('Kru Somsri');
        await teacher.getByLabel('Password', { exact: true }).fill(second.password);
        await teacher.getByRole('button', { name: 'Add teacher' }).click();
        await teacher.getByText(`Account ${second.username} added.`).waitFor({ timeout: WAIT_MS });
        await shot(teacher, '16-teacher-accounts');

        await teacher.getByRole('button', { name: 'Sign out' }).click();
        await teacher.getByLabel('Username').fill(second.username);
        await teacher.getByLabel('Password').fill(second.password);
        await teacher.getByRole('button', { name: 'Sign in' }).click();
        await teacher.getByText('Hello, Kru Somsri!').waitFor({ timeout: WAIT_MS });
        await teacher.getByText(/No games yet/).waitFor({ timeout: WAIT_MS });
        assert(
          (await teacher.getByRole('link', { name: 'Teacher accounts' }).count()) === 0,
          'a teacher who is not an admin gets no accounts link',
        );
        await teacher.getByRole('button', { name: 'Sign out' }).click();
        await teacher.getByLabel('Username').waitFor({ timeout: WAIT_MS });
      },
    );

    await step('no unexpected console errors or uncaught exceptions in any browser', async () => {
      assert(
        problems.length === 0,
        `\n${problems.join('\n')}${
          refusals.length > 0 ? `\nEvery answer of 400 or more seen:\n${refusals.join('\n')}` : ''
        }`,
      );
    });

    if (WITH_DOCS_SHOTS) {
      mkdirSync(DOCS_SHOTS, { recursive: true });
      for (const name of DOC_SHOTS) {
        const file = shots.get(name);
        if (file) copyFileSync(file, path.join(DOCS_SHOTS, `${name}.png`));
      }
      log(`\nCopied ${DOC_SHOTS.length} screenshots to docs/screenshots/.`);
    }
  } catch (error) {
    if (!(error instanceof Error) || results.every((result) => result.ok)) {
      log(`\nSetup failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (api) log(`\nGame server output (last lines):\n${api.output().trim() || '(none)'}`);
    throw error;
  } finally {
    writeFileSync(
      path.join(ARTIFACTS, 'report.json'),
      JSON.stringify({ finishedAt: new Date().toISOString(), results }, null, 2),
    );
    await labBrowser?.close().catch(() => undefined);
    await projectorBrowser?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (web) await new Promise((done) => web.close(() => done()));
    await proxy?.close();
    await api?.stop();
  }

  const passed = results.filter((result) => result.ok).length;
  const seconds = (results.reduce((sum, result) => sum + result.ms, 0) / 1000).toFixed(1);
  log(`\nEnd-to-end smoke test passed: ${passed}/${results.length} steps in ${seconds} s.`);
  log(`Screenshots: ${path.relative(ROOT, SHOTS)}/`);
}

/** Whatever happens (watchdog, Ctrl-C, crash), the server process this script started must not outlive it. */
let apiProcess;
process.on('exit', () => apiProcess?.kill('SIGKILL'));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(130));

const watchdog = setTimeout(() => {
  console.error(`End-to-end smoke test: still running after ${WATCHDOG_MS / 1000} s, giving up.`);
  process.exit(1);
}, WATCHDOG_MS);
watchdog.unref();

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(
      `\nEnd-to-end smoke test FAILED: ${error instanceof Error ? error.message : error}`,
    );
    process.exit(1);
  });
