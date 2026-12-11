/**
 * Renders every cue of the registry and writes the files the game plays:
 *
 *     apps/web/public/audio/<id>.ogg   Vorbis (gapless loops in Chrome, Edge and Firefox)
 *     apps/web/public/audio/<id>.mp3   MP3 (the fallback for a browser without Vorbis)
 *     apps/web/public/audio/manifest.json   what was rendered (length, loudness, file sizes)
 *
 * Needs `ffmpeg` with libvorbis and libmp3lame. The files are committed, so nobody needs ffmpeg just to run the game;
 * run this only after changing a composition (`npm run audio:build` from the repository root), and commit the result.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CUES, CUE_IDS, type AudioFormat, type CueId } from '../src/cues';
import { renderCue } from '../src/compose';
import { SAMPLE_RATE, peakOf, rmsOf } from '../src/dsp/core';
import { encodeWav } from '../src/dsp/wav';
import { AUDIO_DIR } from './paths';

const ENCODERS: Readonly<Record<AudioFormat, readonly string[]>> = {
  ogg: ['-c:a', 'libvorbis', '-q:a', '3'],
  mp3: ['-c:a', 'libmp3lame', '-b:a', '96k'],
};

function encode(wav: Uint8Array, format: AudioFormat, target: string): void {
  const result = spawnSync(
    'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-f',
      'wav',
      '-i',
      'pipe:0',
      '-ac',
      '1',
      ...ENCODERS[format],
      target,
    ],
    { input: wav },
  );
  if (result.error) throw new Error(`Could not run ffmpeg: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`ffmpeg failed for ${target}: ${result.stderr.toString().trim()}`);
  }
}

const round = (value: number, digits = 4): number => Number(value.toFixed(digits));

interface ManifestEntry {
  samples: number;
  seconds: number;
  peak: number;
  rms: number;
  bytes: Record<AudioFormat, number>;
}

function main(): void {
  mkdirSync(AUDIO_DIR, { recursive: true });
  const entries: Record<string, ManifestEntry> = {};
  let total = 0;
  for (const id of CUE_IDS as readonly CueId[]) {
    const samples = renderCue(id);
    const wav = encodeWav(samples);
    const bytes = { ogg: 0, mp3: 0 };
    for (const format of ['ogg', 'mp3'] as const) {
      const target = join(AUDIO_DIR, `${id}.${format}`);
      encode(wav, format, target);
      bytes[format] = statSync(target).size;
      total += bytes[format];
    }
    entries[id] = {
      samples: samples.length,
      seconds: round(samples.length / SAMPLE_RATE),
      peak: round(peakOf(samples)),
      rms: round(rmsOf(samples)),
      bytes,
    };
    console.log(
      `${id.padEnd(18)} ${String(CUES[id].seconds).padStart(5)} s  peak ${entries[id].peak.toFixed(2)}  ` +
        `rms ${entries[id].rms.toFixed(3)}  ogg ${(bytes.ogg / 1024).toFixed(0)} kB  mp3 ${(bytes.mp3 / 1024).toFixed(0)} kB`,
    );
  }
  writeFileSync(
    join(AUDIO_DIR, 'manifest.json'),
    `${JSON.stringify({ sampleRate: SAMPLE_RATE, cues: entries }, null, 2)}\n`,
  );
  console.log(
    `\n${CUE_IDS.length} cues, ${(total / 1024 / 1024).toFixed(2)} MB written to ${AUDIO_DIR}`,
  );
}

main();
