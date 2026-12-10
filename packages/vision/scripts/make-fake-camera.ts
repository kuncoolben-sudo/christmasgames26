/**
 * Writes a short video for a browser's "fake camera" (Chromium's `--use-file-for-fake-video-capture`): one team card
 * held up to a phone. By default it is turned to C for a while and then to A, over and over; with one letter it is held
 * at that letter and never turned. The end-to-end test points a real browser at it to run the whole scanner — camera,
 * vision worker, WebAssembly decoder, Content Security Policy — without a person holding a card.
 *
 *   npx tsx packages/vision/scripts/make-fake-camera.ts <output.y4m> [teamNo] [secondsPerLetter] [letters]
 *
 *   letters   the letters to show, in order, comma-separated (default "C,A"); "A" alone is a card held perfectly still
 *
 * Each letter is held for `secondsPerLetter` seconds (default 6). A test that has to *react* to a turn needs the card
 * to stay put for far longer than the reader's own delay, on the slowest machine it will ever run on; a test that needs
 * a card that never moves should use a single letter instead of racing the clip (see `e2e/run-e2e.mjs`).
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

const [output, teamArg, secondsArg, lettersArg] = process.argv.slice(2);
if (!output) {
  console.error('usage: make-fake-camera.ts <output.y4m> [teamNo] [secondsPerLetter] [letters]');
  process.exit(2);
}

const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 10;
/** How long the card keeps each letter before it is turned to the next. */
const SECONDS_PER_LETTER = Number(secondsArg ?? 6);
if (!Number.isFinite(SECONDS_PER_LETTER) || SECONDS_PER_LETTER < 0.5 || SECONDS_PER_LETTER > 60) {
  console.error(`secondsPerLetter must be between 0.5 and 60, not "${secondsArg}"`);
  process.exit(2);
}
const MODULE_PX = 8;
const LETTERS = parseLetters(lettersArg ?? 'C,A');

function parseLetters(text: string): readonly OptionKey[] {
  const letters = text.split(',').map((letter) => letter.trim().toUpperCase());
  const valid = letters.every((letter): letter is OptionKey => /^[ABCD]$/.test(letter));
  if (!valid || letters.length === 0) {
    console.error(`letters must be a comma-separated list of A, B, C and D, not "${text}"`);
    process.exit(2);
  }
  return letters as OptionKey[];
}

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
  for (let i = 0; i < Math.round(FPS * SECONDS_PER_LETTER); i += 1) parts.push(frame);
});
writeFileSync(output, Buffer.concat(parts));

console.log(
  `${output}: ${WIDTH}x${HEIGHT} at ${FPS} fps, team ${teamNo} (${spec.cardCode}) ` +
    `${
      LETTERS.length === 1
        ? `held still at ${LETTERS[0]} (a ${SECONDS_PER_LETTER} s loop)`
        : `turned to ${LETTERS.join(' then ')}, ${SECONDS_PER_LETTER} s each`
    }, ${MODULE_PX} px per module; card artwork from ${
      usePrintFile ? `the print file ${pdf}` : 'the ink model (no print file or no poppler)'
    }.`,
);
