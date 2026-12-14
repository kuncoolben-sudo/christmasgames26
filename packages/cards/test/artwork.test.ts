import { describe, expect, it } from 'vitest';
import jsQR from 'jsqr';
import {
  OPTION_KEYS,
  TEAM_COUNT,
  cardCodeForTeam,
  encodeCardPayload,
  parseCardPayload,
} from '@reindeer/shared';
import {
  CARD_MM,
  MODULE_MM,
  PIP,
  QR_MODULES,
  QR_ORIGIN_MM,
  QUIET_ZONE_MM,
  SEAM_MM,
  TILES,
  cardPayload,
  cardShapes,
  markerSites,
  moduleToMm,
  pipCenter,
  pipFilled,
  qrMatrixFor,
  renderCardSvg,
  renderInkRaster,
  renderSheetSvg,
  sampleInk,
  type CardSpec,
  type InkRaster,
} from '../src';

const TEAMS: CardSpec[] = [
  { teamNo: 1, cardCode: 'T01', name: 'Rudolph', emoji: '⭐', color: '#E63946' },
  { teamNo: 4, cardCode: 'T04', name: 'Prancer', emoji: '🍪', color: '#2A9D8F' },
  { teamNo: 10, cardCode: 'T10', name: 'Holly', emoji: '🌿', color: '#A1887F' },
];

function toRgba(raster: InkRaster): Uint8ClampedArray {
  const out = new Uint8ClampedArray(raster.width * raster.height * 4);
  for (let i = 0; i < raster.data.length; i += 1) {
    const v = raster.data[i] ?? 255;
    out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = v;
    out[i * 4 + 3] = 255;
  }
  return out;
}

describe('QR symbol', () => {
  it('is always version 1 (21 × 21) at ECC level H, for every team', () => {
    const seen = new Set<string>();
    for (let teamNo = 1; teamNo <= TEAM_COUNT; teamNo += 1) {
      const payload = encodeCardPayload(cardCodeForTeam(teamNo));
      const matrix = qrMatrixFor(payload);
      expect(matrix.size).toBe(QR_MODULES);
      expect(matrix.rows).toHaveLength(QR_MODULES);
      seen.add(matrix.rows.map((r) => r.map((d) => (d ? '1' : '0')).join('')).join('/'));
    }
    expect(seen.size).toBe(TEAM_COUNT); // ten different symbols
  });

  it('refuses a payload that would need a bigger symbol', () => {
    expect(() => qrMatrixFor('THIS-TEXT-IS-FAR-TOO-LONG-FOR-VERSION-ONE')).toThrow();
  });
});

describe('artwork shapes', () => {
  it('carry the right payload and never put ink inside the quiet zone', () => {
    for (const spec of TEAMS) {
      expect(parseCardPayload(cardPayload(spec))).toMatchObject({ ok: true, teamNo: spec.teamNo });
      const shapes = cardShapes(spec);
      expect(shapes[0]?.kind).toBe('qr');
      for (const shape of shapes) {
        if (shape.kind === 'qr') continue;
        const box =
          shape.kind === 'rect'
            ? { x0: shape.x, y0: shape.y, x1: shape.x + shape.w, y1: shape.y + shape.h }
            : shape.kind === 'circle'
              ? {
                  x0: shape.cx - shape.r,
                  y0: shape.cy - shape.r,
                  x1: shape.cx + shape.r,
                  y1: shape.cy + shape.r,
                }
              : shape.role === 'panel-number' || shape.role === 'panel-emoji'
                ? null // covered by its panel rectangle
                : {
                    x0: shape.x - shape.size,
                    y0: shape.y - shape.size,
                    x1: shape.x + shape.size,
                    y1: shape.y + shape.size,
                  };
        if (!box) continue;
        const overlaps =
          box.x0 < QUIET_ZONE_MM.x1 &&
          box.x1 > QUIET_ZONE_MM.x0 &&
          box.y0 < QUIET_ZONE_MM.y1 &&
          box.y1 > QUIET_ZONE_MM.y0;
        expect(overlaps, `${spec.cardCode} ${shape.role} intrudes into the quiet zone`).toBe(false);
      }
    }
  });

  it('draws four badges (one per letter) and sixteen marker dots', () => {
    const shapes = cardShapes(TEAMS[1]!);
    const letters = shapes
      .filter((s) => s.kind === 'text' && s.role === 'badge-letter')
      .map((s) => (s.kind === 'text' ? s.text : ''));
    expect(letters).toEqual([...OPTION_KEYS]);
    expect(shapes.filter((s) => s.role === 'pip')).toHaveLength(OPTION_KEYS.length * PIP.slots);
  });
});

describe('ink model', () => {
  const rasters = new Map<number, InkRaster>();
  const rasterFor = (spec: CardSpec): InkRaster => {
    let r = rasters.get(spec.teamNo);
    if (!r) {
      r = renderInkRaster(spec, 3);
      rasters.set(spec.teamNo, r);
    }
    return r;
  };

  it('rasterises the whole card at the requested scale', () => {
    const r = rasterFor(TEAMS[1]!);
    expect(r.width).toBe(Math.ceil(CARD_MM.width * 3));
    expect(r.height).toBe(Math.ceil(CARD_MM.height * 3));
  });

  it('reproduces every QR module exactly at the module centres', () => {
    for (const spec of TEAMS) {
      const raster = rasterFor(spec);
      const matrix = qrMatrixFor(cardPayload(spec));
      for (const [y, row] of matrix.rows.entries()) {
        for (const [x, dark] of row.entries()) {
          const c = moduleToMm({ x: x + 0.5, y: y + 0.5 });
          const v = sampleInk(raster, c.x, c.y);
          expect(
            v < 60 ? 'dark' : v > 200 ? 'light' : `grey ${v}`,
            `${spec.cardCode} module ${x},${y}`,
          ).toBe(dark ? 'dark' : 'light');
        }
      }
    }
  });

  it('leaves the quiet zone as clean paper', () => {
    for (const spec of TEAMS) {
      const raster = rasterFor(spec);
      const sx = Math.floor(QUIET_ZONE_MM.x0 * raster.pxPerMm);
      const ex = Math.ceil(QUIET_ZONE_MM.x1 * raster.pxPerMm);
      const sy = Math.floor(QUIET_ZONE_MM.y0 * raster.pxPerMm);
      const ey = Math.ceil(QUIET_ZONE_MM.y1 * raster.pxPerMm);
      const qx0 = Math.floor(QR_ORIGIN_MM.x * raster.pxPerMm) - 1;
      const qy0 = Math.floor(QR_ORIGIN_MM.y * raster.pxPerMm) - 1;
      const qx1 = Math.ceil((QR_ORIGIN_MM.x + QR_MODULES * MODULE_MM) * raster.pxPerMm) + 1;
      const qy1 = Math.ceil((QR_ORIGIN_MM.y + QR_MODULES * MODULE_MM) * raster.pxPerMm) + 1;
      let dirty = 0;
      for (let y = sy; y < ey; y += 1) {
        for (let x = sx; x < ex; x += 1) {
          if (x >= qx0 && x < qx1 && y >= qy0 && y < qy1) continue;
          if ((raster.data[y * raster.width + x] ?? 255) < 250) dirty += 1;
        }
      }
      expect(dirty, `${spec.cardCode} quiet zone`).toBe(0);
    }
  });

  it('shows filled marker dots dark and hollow ones light at the sample sites', () => {
    const raster = rasterFor(TEAMS[2]!);
    for (const option of OPTION_KEYS) {
      for (let slot = 0; slot < PIP.slots; slot += 1) {
        const c = pipCenter(option, slot);
        const v = sampleInk(raster, c.x, c.y);
        expect(
          v < 60,
          `${option}${slot} should be ${pipFilled(option, slot) ? 'dark' : 'light'} (is ${v})`,
        ).toBe(pipFilled(option, slot));
      }
    }
    expect(markerSites()).toHaveLength(16);
  });

  // jsQR is a pure-JS decoder tuned for phone photos: it copes with modules of up to ~15 px, not the 30 px of the
  // 3 px/mm raster used above, so the independent-decoder checks render the card at 1 px/mm (10.5 px modules).
  it('decodes with an independent QR decoder, for every sampled team', () => {
    for (const spec of TEAMS) {
      const raster = renderInkRaster(spec, 1);
      const hit = jsQR(toRgba(raster), raster.width, raster.height, {
        inversionAttempts: 'dontInvert',
      });
      expect(hit?.data, `${spec.cardCode}`).toBe(cardPayload(spec));
    }
  });

  it('still decodes when the four sheets are joined with a 1.5 mm gap along both seams', () => {
    const gapMm = 1.5;
    const raster = renderInkRaster(TEAMS[1]!, 1);
    const s = raster.pxPerMm;
    const gap = Math.round(gapMm * s);
    const seamX = Math.round(SEAM_MM.x * s);
    const seamY = Math.round(SEAM_MM.y * s);
    const w = raster.width + gap;
    const h = raster.height + gap;
    const joined = new Uint8Array(w * h).fill(255);
    for (let y = 0; y < raster.height; y += 1) {
      for (let x = 0; x < raster.width; x += 1) {
        const dx = x >= seamX ? gap : 0;
        const dy = y >= seamY ? gap : 0;
        joined[(y + dy) * w + (x + dx)] = raster.data[y * raster.width + x] ?? 255;
      }
    }
    const rgba = toRgba({ width: w, height: h, pxPerMm: s, data: joined });
    const hit = jsQR(rgba, w, h, { inversionAttempts: 'dontInvert' });
    expect(hit?.data).toBe(cardPayload(TEAMS[1]!));
  });
});

describe('SVG artwork', () => {
  it('draws the whole card at its true size', () => {
    const svg = renderCardSvg(TEAMS[1]!);
    expect(svg).toContain(`viewBox="0 0 ${CARD_MM.width} ${CARD_MM.height}"`);
    expect(svg).toContain(`width="${CARD_MM.width}mm"`);
    expect(svg).toContain('<path');
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('never prints the team name, on the card or in the margin (teams are renamed in the dashboard)', () => {
    const spec = { ...TEAMS[1]!, name: 'Zebra <script>alert("x")</script> & co' };
    for (const svg of [renderCardSvg(spec), ...TILES.map((tile) => renderSheetSvg(spec, tile))]) {
      expect(svg).not.toContain('Zebra');
      expect(svg).not.toContain('<script>');
    }
    expect(
      cardShapes(spec).some((shape) => shape.kind === 'text' && shape.text.includes('Zebra')),
    ).toBe(false);
  });

  it('prints each team on four A4 sheets with cut marks, a 100 mm ruler and a clip that includes the bleed', () => {
    const clips = new Set<string>();
    for (const tile of TILES) {
      const svg = renderSheetSvg(TEAMS[1]!, tile);
      expect(svg).toContain('width="210mm" height="297mm"');
      expect(svg).toContain('100 mm');
      expect(svg).toMatch(/<line /);
      expect(svg).not.toMatch(/NaN|undefined|Infinity/);
      clips.add(/clipPath id="([^"]+)"/.exec(svg)?.[1] ?? '');
    }
    expect(clips.size).toBe(4);
  });
});
