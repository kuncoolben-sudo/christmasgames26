import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COMPOSITIONS, renderCue } from '../src/compose';
import { CUES, CUE_IDS, type CueId } from '../src/cues';
import { SAMPLE_RATE, peakOf, rmsOf } from '../src/dsp/core';
import { MAX_EFFECT_RMS } from '../src/sfx/finish';
import { allFinite, seamJump } from '../src/dsp/analysis';

/** Rendering a loop takes a second or two, so every cue is rendered once and shared by all the checks below. */
const rendered = new Map<CueId, Float32Array>();
function render(id: CueId): Float32Array {
  let samples = rendered.get(id);
  if (!samples) {
    samples = renderCue(id);
    rendered.set(id, samples);
  }
  return samples;
}

interface ManifestEntry {
  samples: number;
  seconds: number;
  peak: number;
  rms: number;
  bytes: { ogg: number; mp3: number };
}
interface Manifest {
  sampleRate: number;
  cues: Record<string, ManifestEntry>;
}
const manifest = JSON.parse(
  readFileSync(new URL('../../../apps/web/public/audio/manifest.json', import.meta.url), 'utf8'),
) as Manifest;

describe('compositions', () => {
  it('has one composition for every cue of the registry and no others', () => {
    expect(Object.keys(COMPOSITIONS).sort()).toEqual([...CUE_IDS].sort());
  });

  describe.each(CUE_IDS)('%s', (id) => {
    const spec = CUES[id];

    it('is exactly as long as the registry says', () => {
      const expected = Math.round(spec.seconds * SAMPLE_RATE);
      expect(Math.abs(render(id).length - expected)).toBeLessThanOrEqual(1);
    });

    it('is made of real numbers, is audible, and does not clip', () => {
      const samples = render(id);
      expect(allFinite(samples)).toBe(true);
      expect(peakOf(samples)).toBeGreaterThan(0.2);
      expect(peakOf(samples)).toBeLessThanOrEqual(0.9);
      expect(rmsOf(samples)).toBeGreaterThan(0.05);
      expect(rmsOf(samples)).toBeLessThan(0.16);
    });

    if (spec.loop) {
      it('loops without a click at the seam', () => {
        const samples = render(id);
        // A click would be a jump as big as the sound itself, many times the ordinary step between neighbours.
        expect(seamJump(samples)).toBeLessThanOrEqual(2);
      });
    } else {
      it('begins and ends in silence, and is no louder than an effect may be', () => {
        const samples = render(id);
        expect(Math.abs(samples[0] ?? 1)).toBeLessThan(0.02);
        expect(Math.abs(samples[samples.length - 1] ?? 1)).toBeLessThan(0.005);
        expect(rmsOf(samples)).toBeLessThanOrEqual(MAX_EFFECT_RMS + 1e-6);
      });
    }

    it('matches the committed manifest, so the shipped files are the ones this code makes', () => {
      const samples = render(id);
      const entry = manifest.cues[id];
      expect(entry, `${id} is missing from manifest.json: run npm run audio:build`).toBeDefined();
      if (!entry) return;
      expect(manifest.sampleRate).toBe(SAMPLE_RATE);
      expect(entry.samples).toBe(samples.length);
      // The code is deterministic; the margin only absorbs a different maths library on another machine.
      expect(Math.abs(entry.peak - peakOf(samples))).toBeLessThan(0.01);
      expect(Math.abs(entry.rms - rmsOf(samples))).toBeLessThan(0.003);
    });
  });

  it('renders the same samples every time', () => {
    for (const id of ['sfx-lock', 'sfx-hit', 'sfx-throw', 'sfx-answer-in'] as const) {
      expect(Array.from(renderCue(id))).toEqual(Array.from(render(id)));
    }
  });

  it('balances the music: no loop is much louder than another', () => {
    const levels = CUE_IDS.filter((id) => CUES[id].kind === 'music').map((id) => rmsOf(render(id)));
    expect(Math.max(...levels) / Math.min(...levels)).toBeLessThan(1.7);
  });
});
