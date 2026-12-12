import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Api } from '../lib/classroom';
import { TEACHER } from '../lib/fixtures';
import { freePort } from '../lib/net';
import { ROOT, runCommand, startServer, type EnvMap, type ServerProcess } from '../lib/proc';
import { checkPageTargetsApi, checkServer, fetchText } from '../lib/remote-checks';
import { startStaticSite, type StaticSite } from '../lib/static-site';
import { runRemoteSmoke } from '../smoke-remote';
import type { Ctx } from './context';

const WEB = path.join(ROOT, 'apps', 'web');

/** `vite build` of the web app the way Vercel runs it. `extra` is what Vercel's project settings would hold. */
const buildWeb = (outDir: string, extra: EnvMap): ReturnType<typeof runCommand> =>
  runCommand('npx', ['vite', 'build', '--outDir', outDir, '--emptyOutDir'], {
    cwd: WEB,
    extra: { VERCEL: undefined, VITE_API_URL: undefined, ...extra },
  });

const throws = async (fn: () => unknown, pattern: RegExp, what: string): Promise<void> => {
  let message: string | null = null;
  try {
    await fn();
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }
  assert.ok(message !== null, `${what}: the check passed, it should have failed`);
  assert.match(message, pattern, `${what}: failed with another message`);
};

/**
 * `npm run smoke:remote` against a real, production-built web app and a production-mode server, both on this
 * machine: the web app is built for the server's address (as Vercel builds it with `VITE_API_URL`), served with the
 * headers and the rewrite of `apps/web/vercel.json`, and the same script an owner will point at the real Vercel and
 * Render URLs is run against it. That proves the script, and everything about the deployment that does not depend on
 * the two hosts themselves; it cannot prove the hosts (docs/DEPLOYMENT.md §9).
 */
export async function deployedSite(ctx: Ctx): Promise<void> {
  const { report } = ctx;
  const apiPort = await freePort();
  const apiUrl = `http://127.0.0.1:${apiPort}`;
  const scratch = await mkdtemp(path.join(os.tmpdir(), 'reindeer-remote-'));
  const dist = path.join(scratch, 'dist');
  let site: StaticSite | null = null;
  let server: ServerProcess | null = null;

  try {
    await report.step(
      'a Vercel build without VITE_API_URL is refused, and the message says what to set',
      async () => {
        const result = await buildWeb(path.join(scratch, 'refused-1'), { VERCEL: '1' });
        assert.notEqual(result.code, 0, 'the build succeeded without VITE_API_URL');
        assert.match(result.output, /VITE_API_URL is not set/);
        assert.ok(!existsSync(path.join(scratch, 'refused-1', 'index.html')), 'a page was built');
        report.measure('refused Vercel build, seconds', Math.round(result.ms / 100) / 10);
      },
    );

    await report.step('a Vercel build whose VITE_API_URL is not https is refused', async () => {
      const result = await buildWeb(path.join(scratch, 'refused-2'), {
        VERCEL: '1',
        VITE_API_URL: 'http://reindeer-race-api.example.test',
      });
      assert.notEqual(result.code, 0);
      assert.match(result.output, /must start with https:\/\//);
      assert.ok(!existsSync(path.join(scratch, 'refused-2', 'index.html')));
    });

    await report.step(
      'the production build of the web app, given the game server address',
      async () => {
        const result = await buildWeb(dist, { VITE_API_URL: apiUrl });
        assert.equal(result.code, 0, `vite build failed:\n${result.output}`);
        const html = readFileSync(path.join(dist, 'index.html'), 'utf8');
        const meta = /<meta http-equiv="Content-Security-Policy"[^>]*>/.exec(html)?.[0] ?? '';
        assert.ok(meta.includes(`${apiUrl} ws://127.0.0.1:${apiPort}`), `the policy tag: ${meta}`);
        assert.ok(html.indexOf(meta) < html.indexOf('<script'), 'the policy tag is not first');
        report.measure('production web build, seconds', Math.round(result.ms / 100) / 10);
      },
    );

    site = await startStaticSite({ root: dist });
    const web = site.url;
    server = await startServer(ctx.serverEnv({ PORT: String(apiPort), PUBLIC_WEB_ORIGINS: web }));
    assert.equal(server.url, apiUrl, 'the server listens where the page was built to look for it');

    await runRemoteSmoke(report, { api: apiUrl, web, credentials: TEACHER });

    report.section(
      'The checks do fail on a wrong deployment (against the same running site and server)',
    );
    await report.step('a page built for another game server is refused', async () => {
      const page = await fetchText(`${web}/`);
      await throws(
        () => checkPageTargetsApi(page.text, 'https://another-api.example.test'),
        /built for another game server/,
        'wrong API',
      );
      await throws(
        () =>
          checkPageTargetsApi(
            page.text.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, ''),
            apiUrl,
          ),
        /no narrowing Content-Security-Policy/,
        'no policy tag',
      );
    });
    await report.step(
      "a server that does not list the page's origin (PUBLIC_WEB_ORIGINS) is refused",
      async () => {
        await throws(
          () =>
            checkServer(
              new Api(apiUrl, 'https://not-the-site.example.test'),
              'https://not-the-site.example.test',
              false,
            ),
          /does not allow the web app's origin/,
          'wrong web origin',
        );
      },
    );

    await report.step('the server stayed healthy: no error in its log', async () => {
      const errors = server?.lines.filter(
        (l) => ((l.json?.['level'] as number | undefined) ?? 0) >= 50,
      );
      assert.deepEqual(
        errors?.map((l) => l.raw.slice(0, 200)),
        [],
      );
    });
  } finally {
    await site?.close();
    await server?.stop().catch(() => undefined);
    await rm(scratch, { recursive: true, force: true });
  }
}
