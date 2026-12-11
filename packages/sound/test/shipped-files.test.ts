import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AUDIO_FORMATS, CUE_IDS } from '../src/cues';

const AUDIO = new URL('../../../apps/web/public/audio/', import.meta.url);

interface Manifest {
  sampleRate: number;
  cues: Record<string, { seconds: number; bytes: Record<string, number> }>;
}
const manifest = JSON.parse(readFileSync(new URL('manifest.json', AUDIO), 'utf8')) as Manifest;

function head(file: string, count: number): number[] {
  return Array.from(readFileSync(new URL(file, AUDIO)).subarray(0, count));
}
const text = (bytes: readonly number[]): string => String.fromCharCode(...bytes);

describe('the audio files the game plays', () => {
  it('lists exactly the cues of the registry in the manifest', () => {
    expect(Object.keys(manifest.cues).sort()).toEqual([...CUE_IDS].sort());
  });

  describe.each(CUE_IDS)('%s', (id) => {
    it.each(AUDIO_FORMATS)('has a real %s file of the size the manifest recorded', (format) => {
      const size = statSync(new URL(`${id}.${format}`, AUDIO)).size;
      expect(size).toBeGreaterThan(2_000);
      expect(size).toBeLessThan(500_000);
      expect(manifest.cues[id]?.bytes[format]).toBe(size);
    });

    it('starts the Ogg file with the Ogg signature and the MP3 file with an ID3 tag or a frame', () => {
      expect(text(head(`${id}.ogg`, 4))).toBe('OggS');
      const [a = 0, b = 0, c = 0] = head(`${id}.mp3`, 3);
      const id3 = text([a, b, c]) === 'ID3';
      const frame = a === 0xff && (b & 0xe0) === 0xe0;
      expect(id3 || frame).toBe(true);
    });
  });

  it('keeps the soundtrack light enough for a classroom network', () => {
    const total = (format: 'ogg' | 'mp3'): number =>
      CUE_IDS.reduce((sum, id) => sum + (manifest.cues[id]?.bytes[format] ?? 0), 0);
    // A browser downloads one format. Ogg is the usual one.
    expect(total('ogg')).toBeLessThan(3 * 1024 * 1024);
    expect(total('mp3')).toBeLessThan(4 * 1024 * 1024);
  });
});
