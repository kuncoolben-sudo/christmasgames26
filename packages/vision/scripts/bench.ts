/**
 * Accuracy sweeps of the card detector on synthetic camera frames.
 *
 *   npm run bench -w @reindeer/vision            # every sweep (several minutes)
 *   npm run bench -w @reindeer/vision -- --quick # a handful of frames per cell
 *   npm run bench -w @reindeer/vision -- distance tilt   # only the named sweeps
 *
 * Prints one Markdown table per sweep. The numbers in docs/PHASE2_REPORT.md come from here. Everything is seeded,
 * so a run is repeatable. "wrong" is the column that must stay at zero.
 */
import { OPTION_KEYS, type OptionKey } from '@reindeer/shared';
import { QR_MODULES, markerSites } from '@reindeer/cards/layout';
import {
  createEngine,
  createJsqrDecoder,
  createOpenCvEnhancer,
  type EnhancementName,
  type Engine,
  type QrDecoder,
} from '../src';
import {
  cardItem,
  createNodeZxingDecoder,
  createRng,
  evaluate,
  loadNodeOpenCv,
  loadRoster,
  misassembledCardRaster,
  phoneCamera,
  renderScene,
  spinForOption,
  tally,
  type CameraModel,
  type CardPlacement,
  type Degradation,
  type MipRaster,
  type Occluder,
  type Rng,
} from '../src/testing';

const args = process.argv.slice(2);
const quick = args.includes('--quick');
const wanted = args.filter((a) => !a.startsWith('--'));
const option = (name: string): string | undefined =>
  args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const FRAMES = Number(option('frames') ?? (quick ? 8 : 24));
const onlyKinds = option('kinds')?.split(',');
const onlyRows = option('rows')?.split(',').map(Number);

const roster = loadRoster();
const camera720: CameraModel = phoneCamera(1280, 720);

interface Case {
  placement: CardPlacement;
  degradation: Degradation;
  seamGapMm?: number;
  camera?: CameraModel;
  /** Build the card with its QR symbol turned this many quarter turns relative to the artwork. */
  misassembledTurns?: number;
}

type CaseMaker = (rng: Rng, i: number, option: OptionKey) => Case;

interface Row {
  label: string;
  make: CaseMaker;
}

const engines = new Map<string, Engine>();
const faulty = new Map<string, MipRaster>();
type KindName = 'zxing' | 'jsqr' | 'zxing-nomarkers' | `rescue:${EnhancementName}` | 'rescue:all';
const rescueNames: Record<string, readonly EnhancementName[]> = {
  'rescue:all': ['sharp', 'up2'],
};

function engineFor(kind: Kind): Engine {
  let e = engines.get(kind);
  if (!e) {
    const primary: QrDecoder = kind === 'jsqr' ? createJsqrDecoder() : createNodeZxingDecoder();
    const rescue = kind.startsWith('rescue:');
    const variants = rescue
      ? (rescueNames[kind] ?? [kind.slice('rescue:'.length) as EnhancementName])
      : [];
    e = createEngine({
      primary,
      markers: kind === 'zxing-nomarkers' ? false : undefined,
      enhancer: rescue ? createOpenCvEnhancer({ loadOpenCv: loadNodeOpenCv, variants }) : undefined,
    });
    engines.set(kind, e);
  }
  return e;
}

type Kind = KindName;

/** Renders each frame once and reads it with every decoder asked for, so the columns compare like with like. */
async function runRow(
  row: Row,
  kinds: readonly Kind[],
): Promise<Map<Kind, ReturnType<typeof tally>>> {
  const results = new Map<Kind, { evaluation: ReturnType<typeof evaluate>; decodeMs: number }[]>();
  for (const k of kinds) results.set(k, []);
  for (let i = 0; i < FRAMES; i += 1) {
    const rng = createRng(1000 + i * 7919);
    const spec = roster[i % roster.length];
    if (!spec) continue;
    const option = OPTION_KEYS[i % OPTION_KEYS.length] as OptionKey;
    const c = row.make(rng, i, option);
    const cam = c.camera ?? camera720;
    let raster: MipRaster | undefined;
    if (c.misassembledTurns) {
      const key = `${spec.cardCode}:${c.misassembledTurns}`;
      raster = faulty.get(key) ?? misassembledCardRaster(spec, c.misassembledTurns);
      faulty.set(key, raster);
    }
    const placed = cardItem(cam, spec, c.placement, { seamGapMm: c.seamGapMm, raster });
    const { frame } = renderScene({
      camera: cam,
      items: [placed.item],
      degradation: { seed: 5000 + i, ...c.degradation },
    });
    for (const k of kinds) {
      const analysis = await engineFor(k).analyze(frame, { enhance: k.startsWith('rescue:') });
      results.get(k)?.push({
        evaluation: evaluate(placed.truth, analysis),
        decodeMs: analysis.timings.decodeMs,
      });
    }
  }
  return new Map([...results].map(([k, r]) => [k, tally(r)]));
}

function line(label: string, t: ReturnType<typeof tally>): string {
  const pct = (n: number): string => `${Math.round((n / t.frames) * 100)}%`;
  return (
    `| ${label} | ${t.frames} | ${pct(t.correct)} | **${t.wrong}** | ${t.ambiguous} | ${t.rejected} | ${t.missed} | ` +
    `${t.markerConfirmed}/${t.markerUnverified}/${t.markerVetoed} | ` +
    `${t.maxCornerErrorPx.toFixed(2)} | ${t.maxAngleErrorDeg.toFixed(1)} | ${t.meanDecodeMs.toFixed(1)} |`
  );
}

const HEADER =
  '| condition | frames | correct | wrong | ambiguous | rejected | missed | dots ok/unsure/veto | max corner err (px) | max angle err (°) | decode (ms) |\n' +
  '|---|---|---|---|---|---|---|---|---|---|---|';

const jitter = (rng: Rng, deg: number): number => rng.range(-deg, deg);

/** Image position of a point given in QR module coordinates, for a card held square-on, turned `spinDeg`. */
function moduleToImage(
  m: { x: number; y: number },
  modulePx: number,
  spinDeg: number,
): { x: number; y: number } {
  const dx = (m.x - QR_MODULES / 2) * modulePx;
  const dy = (m.y - QR_MODULES / 2) * modulePx;
  const a = (spinDeg * Math.PI) / 180;
  return {
    x: 640 + dx * Math.cos(a) - dy * Math.sin(a),
    y: 360 + dx * Math.sin(a) + dy * Math.cos(a),
  };
}
const DOT_SITES = markerSites();
const base = (
  option: OptionKey,
  rng: Rng,
  moduleSizePx: number,
  extra: Partial<CardPlacement> = {},
): CardPlacement => ({
  moduleSizePx,
  spinDeg: spinForOption(option) + jitter(rng, 8),
  ...extra,
});

const sweeps: Record<string, { title: string; kinds: KindName[]; rows: Row[] }> = {
  distance: {
    title: 'Distance (pixels per QR module), clean frame, roll ±8°',
    kinds: ['zxing', 'jsqr'],
    rows: [2, 2.5, 3, 3.5, 4, 5, 6, 8, 12, 20, 30].map((m) => ({
      label: `${m} px/module`,
      make: (rng, _i, option) => ({
        placement: base(option, rng, m),
        degradation: { noise: 2, blurPx: 0.5 },
      }),
    })),
  },
  roll: {
    title: 'Card roll relative to the nearest letter (6 px/module)',
    kinds: ['zxing'],
    rows: [0, 10, 15, 20, 24, 28, 35, 45].map((dev) => ({
      label: `${dev}° off a letter`,
      make: (rng, _i, option) => ({
        placement: {
          moduleSizePx: 6,
          spinDeg: spinForOption(option) + (rng.next() < 0.5 ? -dev : dev),
        },
        degradation: { noise: 2, blurPx: 0.5 },
      }),
    })),
  },
  tilt: {
    title: 'Tilt of the card (yaw and pitch, degrees), 6 px/module',
    kinds: ['zxing', 'jsqr'],
    rows: [
      [0, 0],
      [20, 0],
      [0, 20],
      [35, 20],
      [45, 0],
      [0, 45],
      [50, 30],
      [60, 0],
      [65, 20],
      [70, 0],
    ].map(([yaw, pitch]) => ({
      label: `yaw ${yaw}°, pitch ${pitch}°`,
      make: (rng, _i, option) => ({
        placement: base(option, rng, 6, {
          yawDeg: (rng.next() < 0.5 ? -1 : 1) * (yaw ?? 0),
          pitchDeg: (rng.next() < 0.5 ? -1 : 1) * (pitch ?? 0),
        }),
        degradation: { noise: 2, blurPx: 0.5 },
      }),
    })),
  },
  noise: {
    title: 'Sensor noise (grey levels, σ), 5 px/module',
    kinds: ['zxing', 'jsqr'],
    rows: [0, 4, 8, 12, 16, 24].map((n) => ({
      label: `σ ${n}`,
      make: (rng, _i, option) => ({
        placement: base(option, rng, 5),
        degradation: { noise: n, blurPx: 0.5 },
      }),
    })),
  },
  blur: {
    title: 'Blur (Gaussian σ in pixels), 6 px/module',
    kinds: ['zxing', 'jsqr'],
    rows: [0, 0.7, 1.0, 1.4, 1.8, 2.4].map((b) => ({
      label: `σ ${b} px`,
      make: (rng, _i, option) => ({
        placement: base(option, rng, 6),
        degradation: { noise: 2, blurPx: b },
      }),
    })),
  },
  contrast: {
    title: 'Low contrast / exposure (gain about mid-grey), 6 px/module',
    kinds: ['zxing', 'jsqr'],
    rows: [
      { gain: 1, bias: 0 },
      { gain: 0.6, bias: 0 },
      { gain: 0.4, bias: -20 },
      { gain: 0.25, bias: 30 },
      { gain: 0.15, bias: 0 },
    ].map((g) => ({
      label: `gain ${g.gain}, bias ${g.bias}`,
      make: (rng, _i, option) => ({
        placement: base(option, rng, 6),
        degradation: { noise: 3, blurPx: 0.6, gain: g.gain, bias: g.bias },
      }),
    })),
  },
  light: {
    title: 'Glare and shadow across the card, 6 px/module',
    kinds: ['zxing', 'jsqr'],
    rows: [
      {
        label: 'none',
        make: (rng, _i, option): Case => ({
          placement: base(option, rng, 6),
          degradation: { noise: 3, blurPx: 0.6 },
        }),
      },
      {
        label: 'shadow across the card (×0.4)',
        make: (rng, _i, option): Case => ({
          placement: base(option, rng, 6),
          degradation: {
            noise: 3,
            blurPx: 0.6,
            shadow: {
              point: { x: 640 + jitter(rng, 40), y: 360 },
              angleDeg: jitter(rng, 90),
              softnessPx: 25,
              factor: 0.4,
            },
          },
        }),
      },
      {
        label: 'glare patch on the symbol',
        make: (rng, _i, option): Case => ({
          placement: base(option, rng, 6),
          degradation: {
            noise: 3,
            blurPx: 0.6,
            glare: {
              center: { x: 640 + jitter(rng, 60), y: 360 + jitter(rng, 60) },
              radiusPx: 45,
              strength: 160,
            },
          },
        }),
      },
    ],
  },
  seam: {
    title: 'Imperfect join of the four sheets (gap in mm, grey board showing), 6 px/module',
    kinds: ['zxing', 'jsqr'],
    rows: [0, 0.5, 1, 2, 3].map((g) => ({
      label: `${g} mm gap`,
      make: (rng, _i, option): Case => ({
        placement: base(option, rng, 6),
        degradation: { noise: 3, blurPx: 0.6 },
        seamGapMm: g,
      }),
    })),
  },
  stress: {
    title: 'Combined stress: small symbol + blur + noise + low contrast (+ tilt)',
    kinds: ['zxing', 'jsqr'],
    rows: [
      { m: 4, blur: 1.0, noise: 8, gain: 0.5, tilt: 0 },
      { m: 3, blur: 1.0, noise: 8, gain: 0.6, tilt: 0 },
      { m: 3, blur: 1.4, noise: 12, gain: 0.4, tilt: 0 },
      { m: 2.5, blur: 1.0, noise: 8, gain: 1, tilt: 0 },
      { m: 4, blur: 1.8, noise: 16, gain: 0.3, tilt: 35 },
      { m: 3.5, blur: 1.0, noise: 8, gain: 0.7, tilt: 45 },
    ].map((r) => ({
      label: `${r.m} px/mod, blur ${r.blur}, noise ${r.noise}, gain ${r.gain}, tilt ${r.tilt}°`,
      make: (rng, _i, option): Case => ({
        placement: base(option, rng, r.m, { yawDeg: (rng.next() < 0.5 ? -1 : 1) * r.tilt }),
        degradation: { noise: r.noise, blurPx: r.blur, gain: r.gain },
      }),
    })),
  },
  motion: {
    title: 'Motion blur from a moving hand (smear length in pixels, random direction)',
    kinds: ['zxing', 'jsqr'],
    rows: [
      [6, 0],
      [6, 4],
      [6, 8],
      [6, 14],
      [6, 20],
      [4, 4],
      [4, 8],
    ].map(([m, len]) => ({
      label: `${m} px/mod, smear ${len} px`,
      make: (rng, _i, option): Case => ({
        placement: base(option, rng, m ?? 6),
        degradation: {
          noise: 3,
          blurPx: 0.5,
          motion: { lengthPx: len ?? 0, angleDeg: rng.range(0, 180) },
        },
      }),
    })),
  },
  occlusion: {
    title:
      'Something in front of the card (6 px/module); sleeves are dark (level 40), skin is mid (level 170)',
    kinds: ['zxing'],
    rows: [
      ['thumb over the middle of the data', 'data', 170],
      ['thumb over one finder pattern', 'finder', 170],
      ['dark sleeve over the top dots', 'dots-top', 40],
      ['skin over the top dots', 'dots-top', 170],
      ['dark sleeve over everything below the symbol', 'bottom', 40],
      ['skin over everything below the symbol', 'bottom', 170],
    ].map(([label, where, level]) => ({
      label: String(label),
      make: (rng, _i, option): Case => {
        const m = 6;
        const placement = base(option, rng, m);
        const roll = placement.spinDeg;
        const occluders: Occluder[] = [];
        if (where === 'data') {
          occluders.push({
            shape: 'ellipse',
            center: moduleToImage({ x: 10.5, y: 10.5 }, m, roll),
            halfWidthPx: 3 * m,
            halfHeightPx: 4 * m,
            angleDeg: roll,
            level: Number(level),
          });
        } else if (where === 'finder') {
          occluders.push({
            shape: 'ellipse',
            center: moduleToImage({ x: 3.5, y: 3.5 }, m, roll),
            halfWidthPx: 4.5 * m,
            halfHeightPx: 4.5 * m,
            angleDeg: roll,
            level: Number(level),
          });
        } else if (where === 'dots-top') {
          const top = DOT_SITES.filter((d) => d.option === OPTION_KEYS[0]);
          const mid = top.reduce(
            (a, d) => ({ x: a.x + d.at.x / top.length, y: a.y + d.at.y / top.length }),
            { x: 0, y: 0 },
          );
          occluders.push({
            shape: 'rect',
            center: moduleToImage(mid, m, roll),
            halfWidthPx: 5 * m,
            halfHeightPx: 1.6 * m,
            angleDeg: roll,
            level: Number(level),
          });
        } else {
          occluders.push({
            shape: 'rect',
            center: moduleToImage({ x: 10.5, y: 33.5 }, m, roll),
            halfWidthPx: 14 * m,
            halfHeightPx: 11 * m,
            angleDeg: roll,
            level: Number(level),
          });
        }
        return { placement, degradation: { noise: 3, blurPx: 0.6, occluders } };
      },
    })),
  },
  misprint: {
    title:
      'A card assembled wrongly: QR sticker turned relative to the letters and dots (module px varies)',
    kinds: ['zxing', 'zxing-nomarkers'],
    rows: [
      ['6 px/mod, QR turned 90°', 6, 1],
      ['6 px/mod, QR turned 180°', 6, 2],
      ['6 px/mod, QR turned 270°', 6, 3],
      ['4 px/mod, QR turned 90°', 4, 1],
      ['3 px/mod, QR turned 90°', 3, 1],
      ['12 px/mod, QR turned 180°', 12, 2],
    ].map(([label, m, turns]) => ({
      label: String(label),
      make: (rng, _i, option): Case => ({
        placement: base(option, rng, Number(m)),
        degradation: { noise: 3, blurPx: 0.6 },
        misassembledTurns: Number(turns),
      }),
    })),
  },
  rescue: {
    title:
      'Rescue stage: frames the plain decoder struggles with, with each OpenCV cleanup tried on its own',
    kinds: ['zxing', 'rescue:sharp', 'rescue:up2', 'rescue:all'],
    rows: [
      { label: '3 px/mod, blur 1.0, noise 8, gain 0.6', m: 3, blur: 1.0, noise: 8, gain: 0.6 },
      { label: '3 px/mod, blur 1.4, noise 12, gain 0.4', m: 3, blur: 1.4, noise: 12, gain: 0.4 },
      { label: '2.5 px/mod, blur 1.0, noise 8', m: 2.5, blur: 1.0, noise: 8, gain: 1 },
      { label: '2 px/mod, blur 0.7, noise 4', m: 2, blur: 0.7, noise: 4, gain: 1 },
      {
        label: '4 px/mod, blur 1.8, noise 16, gain 0.3, tilt 35°',
        m: 4,
        blur: 1.8,
        noise: 16,
        gain: 0.3,
        tilt: 35,
      },
      { label: '6 px/mod, smear 14 px', m: 6, blur: 0.5, noise: 3, gain: 1, smear: 14 },
      { label: '6 px/mod, smear 20 px', m: 6, blur: 0.5, noise: 3, gain: 1, smear: 20 },
      { label: '4 px/mod, smear 8 px', m: 4, blur: 0.5, noise: 3, gain: 1, smear: 8 },
      { label: '6 px/mod, gain 0.12, noise 6', m: 6, blur: 0.6, noise: 6, gain: 0.12 },
      { label: '6 px/mod, heavy shadow (×0.12)', m: 6, blur: 0.6, noise: 3, gain: 1, shadow: 0.12 },
    ].map((r) => ({
      label: r.label,
      make: (rng: Rng, _i: number, option: OptionKey): Case => ({
        placement: base(option, rng, r.m, { yawDeg: (rng.next() < 0.5 ? -1 : 1) * (r.tilt ?? 0) }),
        degradation: {
          noise: r.noise,
          blurPx: r.blur,
          gain: r.gain,
          motion: r.smear ? { lengthPx: r.smear, angleDeg: rng.range(0, 180) } : undefined,
          shadow: r.shadow
            ? {
                point: { x: 640 + jitter(rng, 30), y: 360 },
                angleDeg: jitter(rng, 90),
                softnessPx: 12,
                factor: r.shadow,
              }
            : undefined,
        },
      }),
    })),
  },
  position: {
    title: 'Position of the symbol in the frame (centre offset, pixels), 6 px/module',
    kinds: ['zxing'],
    rows: [
      [0, 0],
      [300, 150],
      [-450, -200],
      [520, 260],
    ].map(([dx, dy]) => ({
      label: `offset ${dx}, ${dy}`,
      make: (rng, _i, option): Case => ({
        placement: base(option, rng, 6, { centerPx: { x: 640 + (dx ?? 0), y: 360 + (dy ?? 0) } }),
        degradation: { noise: 3, blurPx: 0.6 },
      }),
    })),
  },
};

async function main(): Promise<void> {
  const names = wanted.length > 0 ? wanted : Object.keys(sweeps);
  for (const name of names) {
    const sweep = sweeps[name];
    if (!sweep) {
      console.error(`unknown sweep "${name}" (have: ${Object.keys(sweeps).join(', ')})`);
      continue;
    }
    const kinds = onlyKinds ? sweep.kinds.filter((k) => onlyKinds.includes(k)) : sweep.kinds;
    const tables = new Map<Kind, string[]>(kinds.map((k) => [k, []]));
    for (const [index, row] of sweep.rows.entries()) {
      if (onlyRows && !onlyRows.includes(index)) continue;
      const tallies = await runRow(row, kinds);
      for (const [k, t] of tallies) tables.get(k)?.push(line(row.label, t));
    }
    for (const [k, lines] of tables) {
      console.log(`\n### ${sweep.title} — decoder: ${k}\n`);
      console.log(HEADER);
      for (const l of lines) console.log(l);
    }
  }
  for (const e of engines.values()) e.dispose();
}

void main();
