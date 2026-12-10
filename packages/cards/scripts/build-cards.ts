/**
 * Builds the print-ready answer cards from `content/teams.json`:
 *
 *   print/cards/team-NN-name.pdf    four A4 pages per team (print at 100 %, cut, join — see docs/CARDS.md)
 *   print/cards/all-teams.pdf       all ten teams, 40 pages
 *   print/previews/team-NN-name.png the assembled card, for a quick look
 *
 * Needs Chromium (Playwright's, already installed for the end-to-end tests). Fonts are embedded in the PDFs, so the
 * files print the same anywhere. Run:  npm run cards:build
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { teamsFileSchema } from '@reindeer/shared';
import { CARD_MM, TILES, renderCardSvg, renderSheetSvg, type CardSpec } from '../src';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..', '..');
const outPdf = join(repoRoot, 'print', 'cards');
const outPreview = join(repoRoot, 'print', 'previews');

const slug = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

function loadSpecs(): CardSpec[] {
  const raw: unknown = JSON.parse(readFileSync(join(repoRoot, 'content', 'teams.json'), 'utf8'));
  return teamsFileSchema.parse(raw).teams.map((t) => ({
    teamNo: t.teamNo,
    cardCode: t.cardCode,
    name: t.name,
    emoji: t.emoji,
    color: t.color,
  }));
}

/** Mali (Thai + Latin, 700) from @fontsource, inlined as data URIs so the PDF embeds it. */
function fontCss(): string {
  const dir = join(repoRoot, 'node_modules', '@fontsource', 'mali', 'files');
  const face = (subset: string, range: string): string => {
    const data = readFileSync(join(dir, `mali-${subset}-700-normal.woff2`)).toString('base64');
    return `@font-face{font-family:'Mali';font-style:normal;font-weight:700;src:url(data:font/woff2;base64,${data}) format('woff2');unicode-range:${range};}`;
  };
  return [
    face('thai', 'U+02D7,U+0303,U+0331,U+0E01-0E5B,U+200C-200D,U+25CC'),
    face(
      'latin',
      'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
    ),
  ].join('');
}

function pagesHtml(title: string, specs: readonly CardSpec[]): string {
  const sheets = specs
    .flatMap((spec) =>
      TILES.map((tile) => `<section class="sheet">${renderSheetSvg(spec, tile)}</section>`),
    )
    .join('');
  return (
    `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${title}</title>` +
    `<style>${fontCss()}@page{size:210mm 297mm;margin:0}html,body{margin:0;padding:0;background:#fff}` +
    `.sheet{width:210mm;height:297mm;overflow:hidden;break-after:page}.sheet:last-child{break-after:auto}svg{display:block}</style>` +
    `</head><body>${sheets}</body></html>`
  );
}

async function main(): Promise<void> {
  const specs = loadSpecs();
  mkdirSync(outPdf, { recursive: true });
  mkdirSync(outPreview, { recursive: true });

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();

    const printPdf = async (
      title: string,
      list: readonly CardSpec[],
      file: string,
    ): Promise<void> => {
      await page.setContent(pagesHtml(title, list), { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.pdf({ path: file, preferCSSPageSize: true, printBackground: true });
      console.log(`wrote ${file.replace(repoRoot + '/', '')}`);
    };

    for (const spec of specs) {
      const base = `team-${String(spec.teamNo).padStart(2, '0')}-${slug(spec.name)}`;
      await printPdf(
        `Reindeer Race card ${spec.cardCode} ${spec.name} (4 x A4)`,
        [spec],
        join(outPdf, `${base}.pdf`),
      );
    }
    await printPdf(
      'Reindeer Race cards — all teams (4 x A4 each)',
      specs,
      join(outPdf, 'all-teams.pdf'),
    );

    // assembled previews
    const px = Math.ceil((CARD_MM.width / 25.4) * 96);
    const py = Math.ceil((CARD_MM.height / 25.4) * 96);
    const preview = await browser.newPage({
      viewport: { width: px, height: py },
      deviceScaleFactor: 0.6,
    });
    for (const spec of specs) {
      const base = `team-${String(spec.teamNo).padStart(2, '0')}-${slug(spec.name)}`;
      await preview.setContent(
        `<!doctype html><meta charset="utf-8"><style>${fontCss()}html,body{margin:0;background:#fff}svg{display:block}</style>${renderCardSvg(spec)}`,
      );
      await preview.evaluate(() => document.fonts.ready.then(() => undefined));
      const png = await preview.screenshot({ type: 'png' });
      writeFileSync(join(outPreview, `${base}.png`), png);
    }
    console.log(`wrote ${specs.length} previews to print/previews`);
  } finally {
    await browser.close();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
