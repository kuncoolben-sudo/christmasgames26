// Bundles the server (and the inlined @reindeer/shared workspace package) into dist/ with esbuild.
// Runtime dependencies stay external and are installed with `npm ci` on the host.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const external = Object.keys(pkg.dependencies).filter((name) => name !== '@reindeer/shared');

await build({
  entryPoints: {
    index: 'src/index.ts',
    migrate: 'src/db/migrate-cli.ts',
    'hash-password': 'src/auth/hash-cli.ts',
  },
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  external,
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  logLevel: 'info',
});
