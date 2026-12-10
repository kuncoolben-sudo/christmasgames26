/**
 * Checks the REAL print files in `print/cards` — not the shape list they were drawn from.
 *
 *   npm run cards:verify               # every team, three distances, two joint gaps
 *   npm run cards:verify -- --dpi=100  # coarser (faster) rasterisation
 *
 * For each team PDF it checks the file itself (4 A4 pages, fonts embedded), then rasterises the four pages with
 * poppler, cuts them along the cut lines, lays them together, and lets the synthetic phone camera read the card turned
 * to A, B, C and D at several distances, with a perfect joint and with a 2 mm strip lost along the seams. It finally
 * reads every card out of `all-teams.pdf` (40 pages) to prove the page order. Needs `pdftoppm`, `pdfinfo`, `pdffonts`
 * (poppler-utils) and an up-to-date `npm run cards:build`. Exits non-zero if any letter is wrong or any file is bad.
 */
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { OPTION_KEYS } from '@reindeer/shared';
import { createEngine } from '../src';
import {
  assemblePrintedCard,
  cardItem,
  createNodeZxingDecoder,
  evaluate,
  hasPoppler,
  loadRoster,
  pdfFonts,
  pdfInfo,
  phoneCamera,
  rasterisePrintedSheets,
  renderScene,
  spinForOption,
  tally,
  buildMipRaster,
  type Evaluation,
} from '../src/testing';

const args = process.argv.slice(2);
const dpi = Number(args.find((a) => a.startsWith('--dpi='))?.slice(6) ?? 150);
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const printDir = join(repoRoot, 'print', 'cards');

const A4_PT = { width: 595.276, height: 841.89 };
const MODULE_PX = [12, 6, 4] as const;
const GAPS_MM = [0, 2] as const;

if (!hasPoppler()) {
  console.error(
    'poppler (pdftoppm, pdfinfo, pdffonts) is not installed — cannot verify the print files.',
  );
  process.exit(2);
}
if (!existsSync(printDir)) {
  console.error('print/cards does not exist — run `npm run cards:build` first.');
  process.exit(2);
}

const roster = loadRoster();
const camera = phoneCamera(1280, 720);
const engine = createEngine({ primary: createNodeZxingDecoder() });
let failures = 0;

function fail(message: string): void {
  failures += 1;
  console.error(`FAIL: ${message}`);
}

const pdfFor = (teamNo: number): string => {
  const prefix = `team-${String(teamNo).padStart(2, '0')}-`;
  const file = readdirSync(printDir).find((f) => f.startsWith(prefix) && f.endsWith('.pdf'));
  if (!file) throw new Error(`no print file for team ${teamNo}`);
  return join(printDir, file);
};

function checkFile(path: string, pages: number): { pagesOk: boolean; fontsOk: boolean } {
  const info = pdfInfo(path);
  const pagesOk =
    info.pages === pages &&
    Math.abs(info.widthPt - A4_PT.width) < 1 &&
    Math.abs(info.heightPt - A4_PT.height) < 1;
  if (!pagesOk)
    fail(
      `${path}: expected ${pages} A4 pages, found ${info.pages} (${info.widthPt} x ${info.heightPt} pt)`,
    );
  const fonts = pdfFonts(path);
  const loose = fonts.filter((f) => !f.embedded);
  if (loose.length > 0) fail(`${path}: fonts not embedded: ${loose.map((f) => f.name).join(', ')}`);
  return { pagesOk, fontsOk: loose.length === 0 };
}

async function readCard(
  spec: (typeof roster)[number],
  raster: ReturnType<typeof buildMipRaster>,
  option: (typeof OPTION_KEYS)[number],
  moduleSizePx: number,
  seed: number,
): Promise<Evaluation> {
  const placed = cardItem(
    camera,
    spec,
    { moduleSizePx, spinDeg: spinForOption(option) },
    { raster },
  );
  const { frame } = renderScene({
    camera,
    items: [placed.item],
    degradation: { seed, blurPx: 0.5, noise: 4 },
  });
  return evaluate(placed.truth, await engine.analyze(frame));
}

console.log(`Print files in print/cards, rasterised at ${dpi} dpi\n`);
console.log(
  '| team | file | A4 pages | fonts | read (12 / 6 / 4 px per module) | wrong | dots confirmed | dots vetoed |',
);
console.log('| --- | --- | --- | --- | --- | --- | --- | --- |');

for (const spec of roster) {
  const path = pdfFor(spec.teamNo);
  const file = checkFile(path, 4);
  const sheets = rasterisePrintedSheets(path, dpi);
  const perSize = new Map<number, Evaluation[]>();
  const all: { evaluation: Evaluation }[] = [];
  let seed = spec.teamNo * 100;
  for (const gapMm of GAPS_MM) {
    const raster = buildMipRaster(assemblePrintedCard(sheets, { dpi, gapMm }));
    for (const moduleSizePx of MODULE_PX) {
      for (const option of OPTION_KEYS) {
        seed += 1;
        const evaluation = await readCard(spec, raster, option, moduleSizePx, seed);
        all.push({ evaluation });
        perSize.set(moduleSizePx, [...(perSize.get(moduleSizePx) ?? []), evaluation]);
        if (evaluation.outcome === 'wrong') {
          fail(
            `team ${spec.teamNo} turned to ${option} read as ${evaluation.detection?.option ?? '?'} (gap ${gapMm} mm, ${moduleSizePx} px)`,
          );
        }
      }
    }
  }
  const t = tally(all);
  const bySize = MODULE_PX.map((px) => {
    const list = perSize.get(px) ?? [];
    return `${list.filter((e) => e.outcome === 'correct').length}/${list.length}`;
  }).join(' · ');
  // The two larger sizes must read every time; the smallest is reported, not required.
  for (const px of [12, 6]) {
    const list = perSize.get(px) ?? [];
    const good = list.filter((e) => e.outcome === 'correct').length;
    if (good !== list.length)
      fail(`team ${spec.teamNo}: only ${good}/${list.length} read at ${px} px per module`);
  }
  console.log(
    `| ${spec.cardCode} ${spec.name} | ${path.replace(`${repoRoot}/`, '')} | ${file.pagesOk ? 'ok' : 'BAD'} | ${file.fontsOk ? 'embedded' : 'BAD'} | ${bySize} | ${t.wrong} | ${t.markerConfirmed}/${t.correct} | ${t.markerVetoed} |`,
  );
}

// all-teams.pdf: forty pages, team N on pages 4N-3 … 4N
const allPath = join(printDir, 'all-teams.pdf');
checkFile(allPath, 4 * roster.length);
const order: string[] = [];
for (const spec of roster) {
  const firstPage = 4 * spec.teamNo - 3;
  const raster = buildMipRaster(
    assemblePrintedCard(rasterisePrintedSheets(allPath, dpi, firstPage), { dpi }),
  );
  const evaluation = await readCard(spec, raster, 'A', 12, 9000 + spec.teamNo);
  const found = evaluation.detection?.cardCode;
  if (evaluation.outcome !== 'correct' || found !== spec.cardCode) {
    fail(
      `all-teams.pdf pages ${firstPage}–${firstPage + 3} should be ${spec.cardCode}, read ${found ?? 'nothing'}`,
    );
  }
  order.push(`${spec.cardCode}${evaluation.outcome === 'correct' ? ' ✓' : ' ✗'}`);
}
console.log(`\nall-teams.pdf page order: ${order.join('  ')}`);

engine.dispose();
console.log(failures === 0 ? '\nAll print files verified.' : `\n${failures} problem(s) found.`);
process.exitCode = failures === 0 ? 0 : 1;
