/**
 * Writes a short video for a browser's "fake camera" (Chromium's `--use-file-for-fake-video-capture`): one team card
 * held up to a phone, turned to C for a while and then to A, over and over. The end-to-end test points a real browser
 * at it to run the whole scanner — camera, vision worker, WebAssembly decoder, Content Security Policy — without a
 * person holding a card.
 *
 *   npx tsx packages/vision/scripts/make-fake-camera.ts <output.y4m> [teamNo]
 *
 * The card is the real print file (`print/cards/team-NN-*.pdf`, rasterised with poppler) when it can be had, and the
 * artwork's ink model otherwise. It says which, on the last line. Either way this is a synthetic camera view, not a
 * photograph: it proves the software path works, not that a particular phone's lens does.
 */
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { OptionKey } from '@reindeer/shared';
import {
  cardItem,
  hasPoppler,
  loadRoster,
  phoneCamera,
  printedCardRaster,
  renderScene,
  spinForOption,
} from '../src/testing';

const [output, teamArg] = process.argv.slice(2);
if (!output) {
  console.error('usage: make-fake-camera.ts <output.y4m> [teamNo]');
  process.exit(2);
}

const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 10;
const SECONDS_PER_LETTER = 3;
const MODULE_PX = 8;
const LETTERS: readonly OptionKey[] = ['C', 'A'];

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const teamNo = Number(teamArg ?? 7);
const found = loadRoster().find((candidate) => candidate.teamNo === teamNo);
if (!found) {
  console.error(`there is no team ${teamNo}`);
  process.exit(2);
}
/** The same card, as a constant the functions below can rely on (they are hoisted, so they do not see the check above). */
const spec = found;

const printDir = join(repoRoot, 'print', 'cards');
const prefix = `team-${String(teamNo).padStart(2, '0')}-`;
const pdf = existsSync(printDir)
  ? readdirSync(printDir).find((f) => f.startsWith(prefix) && f.endsWith('.pdf'))
  : undefined;
const usePrintFile = pdf !== undefined && hasPoppler();
const raster = usePrintFile ? printedCardRaster(join(printDir, pdf), { dpi: 100 }) : null;

const camera = phoneCamera(WIDTH, HEIGHT);

/** One grey frame as YUV 4:2:0 (grey: the chroma planes sit at the neutral 128). */
function yuvFrame(option: OptionKey, seed: number): Buffer {
  const placed = cardItem(
    camera,
    spec,
    { moduleSizePx: MODULE_PX, spinDeg: spinForOption(option) },
    raster ? { raster } : {},
  );
  const { frame } = renderScene({
    camera,
    items: [placed.item],
    degradation: { seed, blurPx: 0.5, noise: 3 },
  });
  const luma = Buffer.alloc(WIDTH * HEIGHT);
  for (let i = 0; i < luma.length; i += 1) luma[i] = frame.data[i * 4] ?? 0;
  const chroma = Buffer.alloc((WIDTH / 2) * (HEIGHT / 2), 128);
  return Buffer.concat([Buffer.from('FRAME\n'), luma, chroma, chroma]);
}

const parts: Buffer[] = [
  Buffer.from(`YUV4MPEG2 W${WIDTH} H${HEIGHT} F${FPS}:1 Ip A1:1 C420jpeg\n`),
];
LETTERS.forEach((option, index) => {
  // The picture of a card held still does not change from frame to frame, so each letter is rendered once.
  const frame = yuvFrame(option, 100 + index);
  for (let i = 0; i < FPS * SECONDS_PER_LETTER; i += 1) parts.push(frame);
});
writeFileSync(output, Buffer.concat(parts));

console.log(
  `${output}: ${WIDTH}x${HEIGHT} at ${FPS} fps, team ${teamNo} (${spec.cardCode}) turned to ${LETTERS.join(' then ')}, ` +
    `${SECONDS_PER_LETTER} s each, ${MODULE_PX} px per module; card artwork from ${
      usePrintFile ? `the print file ${pdf}` : 'the ink model (no print file or no poppler)'
    }.`,
);
