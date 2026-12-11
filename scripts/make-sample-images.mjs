/**
 * Draws the SAMPLE pictures of Santa's Picture Quiz, the ones `content/questions/picture-quiz.json` points to:
 *
 *   apps/web/public/images/picture-quiz/NN-x.webp     512 × 512, opaque, at most 60 KB each (GDD §4)
 *
 * What they are: every picture shows the thing its Thai caption names (a bell is a bell), drawn from the emoji font of
 * the machine that runs this script, plus a few shapes drawn here as SVG where no emoji exists (wreath, candy cane,
 * knitted hat, Christmas stocking, glass of water) and four colour swatches. They are sample art so that the whole quiz can be played
 * and tested now. They are NOT the game's final illustrations (Phase 5 / content delivery) — see ARCHITECTURE §9.
 *
 * The files are committed; run this only to change them:  npm run images:samples   (needs Chromium, like cards:build)
 *
 * The drawings are keyed by file name, so the script refuses to run when the content file and this table disagree:
 * a picture without a drawing, or a drawing nobody uses, is an error and not a silent gap.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const contentFile = join(repoRoot, 'content', 'questions', 'picture-quiz.json');
const outDir = join(repoRoot, 'apps', 'web', 'public', 'images');

const SIZE = 512;
const MAX_BYTES = 60 * 1024;
const QUALITY = 0.86;

/** File stem (`01-a` = question 1, option A) → the emoji that depicts it. */
const EMOJI = {
  '01-a': '🎄',
  '01-b': '🔔',
  '01-c': '🧦',
  '01-d': '⛄',
  '02-a': '⛵',
  '02-b': '🚆',
  '02-c': '🛷',
  '02-d': '🚲',
  '03-a': '⭐',
  '03-b': '🎁',
  '03-c': '🕯️',
  '03-d': '⛄',
  '04-a': '🎩',
  '04-b': '🎁',
  '04-c': '🥾',
  '04-d': '🧣',
  '05-a': '☂️',
  '05-b': '🕰️',
  '05-d': '👜',
  '06-b': '✏️',
  '06-c': '🥄',
  '06-d': '🪥',
  '07-a': '🐄',
  '07-b': '🐈',
  '07-c': '🐘',
  '07-d': '🦌',
  '09-a': '🧤',
  '09-d': '👖',
  '10-a': '🔔',
  '10-c': '📖',
  '10-d': '⚽',
};

const INK = '#14213d';
const RED = '#d62839';
const RED_DARK = '#7e0a1d';
const GREEN = '#2e9e57';
const GREEN_DARK = '#14532d';

const svg = (body, defs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE} ${SIZE}"><defs>${defs}</defs>${body}</svg>`;

/** A ring of leaves with berries and a bow. */
function wreath() {
  const cx = 256;
  const cy = 236;
  const radius = 138;
  const parts = [];
  for (let ring = 0; ring < 2; ring += 1) {
    const count = 22;
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2 + ring * (Math.PI / count);
      const r = radius + ring * 7;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      const turn = (a * 180) / Math.PI + 90 + (ring === 0 ? 24 : -24);
      parts.push(
        `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="46" ry="17" ` +
          `transform="rotate(${turn.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})" ` +
          `fill="${ring === 0 ? '#1f7a3d' : '#37b25f'}" stroke="${GREEN_DARK}" stroke-width="3"/>`,
      );
    }
  }
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    for (const [dx, dy] of [
      [0, 0],
      [17, 9],
      [-9, 17],
    ]) {
      const x = cx + Math.cos(a) * (radius + 3) + dx;
      const y = cy + Math.sin(a) * (radius + 3) + dy;
      parts.push(
        `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="12" fill="${RED}" stroke="${RED_DARK}" stroke-width="3"/>`,
        `<circle cx="${(x - 4).toFixed(1)}" cy="${(y - 4).toFixed(1)}" r="3.5" fill="#fff" opacity=".7"/>`,
      );
    }
  }
  const by = cy + radius + 2;
  parts.push(
    `<path d="M256 ${by} C196 ${by - 62} 124 ${by - 40} 142 ${by + 12} C154 ${by + 48} 222 ${by + 30} 256 ${by} Z" fill="${RED}" stroke="${RED_DARK}" stroke-width="6" stroke-linejoin="round"/>`,
    `<path d="M256 ${by} C316 ${by - 62} 388 ${by - 40} 370 ${by + 12} C358 ${by + 48} 290 ${by + 30} 256 ${by} Z" fill="${RED}" stroke="${RED_DARK}" stroke-width="6" stroke-linejoin="round"/>`,
    `<path d="M246 ${by + 6} L212 ${by + 78} L240 ${by + 66} L250 ${by + 90} L264 ${by + 8} Z" fill="#b01c2e" stroke="${RED_DARK}" stroke-width="5" stroke-linejoin="round"/>`,
    `<path d="M266 ${by + 6} L300 ${by + 78} L272 ${by + 66} L262 ${by + 90} L248 ${by + 8} Z" fill="#b01c2e" stroke="${RED_DARK}" stroke-width="5" stroke-linejoin="round"/>`,
    `<ellipse cx="256" cy="${by + 4}" rx="24" ry="21" fill="#e63946" stroke="${RED_DARK}" stroke-width="6"/>`,
  );
  return svg(parts.join(''));
}

/** A red and white striped cane with a hook. */
function candyCane() {
  const path = 'M304 446 V208 A68 68 0 0 0 168 208 V240';
  return svg(
    `<path d="${path}" fill="none" stroke="${RED_DARK}" stroke-width="86" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<rect width="${SIZE}" height="${SIZE}" fill="url(#stripes)" mask="url(#cane)"/>` +
      `<path d="${path}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="9" stroke-linecap="round" transform="translate(-17 0)" mask="url(#cane)"/>`,
    `<mask id="cane"><path d="${path}" fill="none" stroke="#fff" stroke-width="70" stroke-linecap="round" stroke-linejoin="round"/></mask>` +
      `<pattern id="stripes" width="70" height="70" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)">` +
      `<rect width="70" height="70" fill="#fff"/><rect width="35" height="70" fill="${RED}"/></pattern>`,
  );
}

/** A knitted hat: blue, striped, with a pom-pom (not red, so it is not mistaken for something Christmassy). */
function beanie() {
  const dome = 'M122 342 C108 190 190 160 256 160 C322 160 404 190 390 342 Z';
  const ribs = [];
  for (let x = 128; x <= 384; x += 24) {
    ribs.push(`<path d="M${x} 342 V396" stroke="#1d4f91" stroke-width="5" opacity=".5"/>`);
  }
  return svg(
    `<circle cx="256" cy="136" r="48" fill="#f4f7fb" stroke="#8fa6c4" stroke-width="6"/>` +
      `<circle cx="238" cy="120" r="9" fill="#fff"/>` +
      `<path d="${dome}" fill="#3b82d9" stroke="#1d4f91" stroke-width="8" stroke-linejoin="round"/>` +
      `<g clip-path="url(#dome)">` +
      `<path d="M100 296 C190 270 322 270 412 296" fill="none" stroke="#fff" stroke-width="18" opacity=".92"/>` +
      `<path d="M100 236 C190 210 322 210 412 236" fill="none" stroke="#fff" stroke-width="18" opacity=".92"/>` +
      `</g>` +
      `<rect x="104" y="326" width="304" height="86" rx="24" fill="#2a6cc0" stroke="#1d4f91" stroke-width="8"/>` +
      ribs.join(''),
    `<clipPath id="dome"><path d="${dome}"/></clipPath>`,
  );
}

/** The big red sock hung by the fireplace: white cuff, green heel and toe, a gold star. */
function stocking() {
  const body =
    'M186 124 H320 V304 C320 332 352 342 394 362 C444 388 442 454 396 462 C354 470 298 444 248 412 C200 380 186 350 186 304 Z';
  return svg(
    `<path d="M206 100 C196 52 244 44 252 96" fill="none" stroke="${RED_DARK}" stroke-width="11" stroke-linecap="round"/>` +
      `<path d="${body}" fill="${RED}" stroke="${RED_DARK}" stroke-width="8" stroke-linejoin="round"/>` +
      `<g clip-path="url(#body)">` +
      `<path d="M150 310 C190 330 222 376 268 430 L178 470 L150 470 Z" fill="${GREEN}" stroke="${GREEN_DARK}" stroke-width="6"/>` +
      `<path d="M352 440 C380 420 396 392 398 352 L470 352 L470 480 L352 480 Z" fill="${GREEN}" stroke="${GREEN_DARK}" stroke-width="6"/>` +
      `</g>` +
      `<path d="${body}" fill="none" stroke="${RED_DARK}" stroke-width="8" stroke-linejoin="round"/>` +
      `<path d="M253 190 l11 26 l28 3 l-21 19 l6 28 l-24 -15 l-24 15 l6 -28 l-21 -19 l28 -3 z" fill="#ffd23f" stroke="#8a5a00" stroke-width="5" stroke-linejoin="round"/>` +
      `<rect x="168" y="84" width="170" height="64" rx="28" fill="#fff" stroke="#8fa6c4" stroke-width="7"/>`,
    `<clipPath id="body"><path d="${body}"/></clipPath>`,
  );
}

/** A drinking glass with water (the only glass among the emoji holds milk). */
function waterGlass() {
  return svg(
    `<path d="M170 96 H342 L324 436 Q322 452 306 452 H206 Q190 452 188 436 Z" fill="#eaf5ff" fill-opacity=".6" stroke="#6a8fb8" stroke-width="9" stroke-linejoin="round"/>` +
      `<path d="M176 210 H336 L324 436 Q322 452 306 452 H206 Q190 452 188 436 Z" fill="#6ec3f0" fill-opacity=".85"/>` +
      `<path d="M178 210 H334" stroke="#fff" stroke-width="7" opacity=".75"/>` +
      `<path d="M206 124 L216 410" stroke="#fff" stroke-width="14" stroke-linecap="round" opacity=".7"/>` +
      `<circle cx="276" cy="300" r="9" fill="#fff" opacity=".55"/><circle cx="296" cy="352" r="6" fill="#fff" opacity=".5"/>` +
      `<path d="M170 96 H342" stroke="#6a8fb8" stroke-width="9" stroke-linecap="round"/>`,
  );
}

/** A solid colour, as a glossy rounded block (the colour question has no other content). */
function swatch(fill, edge) {
  return svg(
    `<rect x="106" y="86" width="300" height="300" rx="62" fill="${fill}" stroke="${edge}" stroke-width="10"/>` +
      `<rect x="134" y="112" width="120" height="30" rx="15" fill="#fff" opacity=".38"/>`,
  );
}

/** File stem → the SVG to draw (everything that is not an emoji). */
const DRAWN = {
  '05-c': wreath(),
  '06-a': candyCane(),
  '08-a': swatch('#4bb3f5', '#1b6ca8'),
  '08-b': swatch('#d62839', RED_DARK),
  '08-c': swatch(GREEN, GREEN_DARK),
  '08-d': swatch('#f5c518', '#8a5a00'),
  '09-b': beanie(),
  '09-c': stocking(),
  '10-b': waterGlass(),
};

/** Runs inside Chromium: paints one 512 × 512 picture per job and returns each as base64 WebP. */
async function paintInBrowser({ jobs, size, quality, ink }) {
  const toBase64 = (blob) =>
    new Promise((resolveData, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolveData(String(reader.result).split(',')[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });

  const result = {};
  for (const job of jobs) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d canvas');

    // A soft, bright backdrop that is the same for every picture, so the choices differ only by what they show.
    const backdrop = ctx.createRadialGradient(
      size * 0.36,
      size * 0.3,
      size * 0.05,
      size / 2,
      size / 2,
      size * 0.75,
    );
    backdrop.addColorStop(0, '#ffffff');
    backdrop.addColorStop(1, '#d6e6f6');
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, 0, size, size);

    // A little ground shadow so the object does not float.
    ctx.save();
    ctx.filter = 'blur(9px)';
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.16;
    ctx.beginPath();
    ctx.ellipse(size / 2, size * 0.8, size * 0.27, size * 0.045, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (job.emoji) {
      ctx.font = `${Math.round(size * 0.58)}px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(job.emoji, size / 2, size * 0.47);
    } else {
      const image = new Image();
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(job.svg)}`;
      await image.decode();
      ctx.drawImage(image, 0, 0, size, size);
    }

    const blob = await new Promise((resolveBlob) =>
      canvas.toBlob(resolveBlob, 'image/webp', quality),
    );
    if (!blob) throw new Error(`WebP encoding is not available (${job.stem})`);
    result[job.stem] = await toBase64(blob);
  }
  return result;
}

function plan() {
  const content = JSON.parse(readFileSync(contentFile, 'utf8'));
  const files = new Map(); // stem → relative path below public/images
  for (const question of content.questions) {
    for (const option of question.options) {
      const match = /^picture-quiz\/(\d\d-[a-d])\.webp$/.exec(option.image);
      if (!match)
        throw new Error(
          `${question.id}/${option.key}: "${option.image}" is not picture-quiz/NN-x.webp`,
        );
      files.set(match[1], option.image);
    }
  }
  const known = new Set([...Object.keys(EMOJI), ...Object.keys(DRAWN)]);
  const missing = [...files.keys()].filter((stem) => !known.has(stem));
  const unused = [...known].filter((stem) => !files.has(stem));
  if (missing.length > 0)
    throw new Error(`No drawing for: ${missing.join(', ')} — add them to this script.`);
  if (unused.length > 0)
    throw new Error(`Drawn but not in the content file: ${unused.join(', ')} — remove them.`);
  return [...files.entries()].sort(([a], [b]) => a.localeCompare(b));
}

const entries = plan();
const jobs = entries.map(([stem]) =>
  stem in EMOJI ? { stem, emoji: EMOJI[stem] } : { stem, svg: DRAWN[stem] },
);

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE } });
  const painted = await page.evaluate(paintInBrowser, {
    jobs,
    size: SIZE,
    quality: QUALITY,
    ink: INK,
  });
  let total = 0;
  for (const [stem, relative] of entries) {
    const bytes = Buffer.from(painted[stem], 'base64');
    if (bytes.length > MAX_BYTES) {
      throw new Error(
        `${relative} is ${bytes.length} bytes; the limit is ${MAX_BYTES}. Lower QUALITY.`,
      );
    }
    const target = join(outDir, relative);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes);
    total += bytes.length;
    console.log(`${relative.padEnd(28)} ${String(bytes.length).padStart(6)} bytes`);
  }
  console.log(
    `${entries.length} pictures, ${(total / 1024).toFixed(0)} KB in total, written to ${outDir}`,
  );
} finally {
  await browser.close();
}
