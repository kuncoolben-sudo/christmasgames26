/**
 * Checks the files that are really in `apps/web/public/audio`, the way a player meets them: ffprobe says what each file
 * is and how long it plays, and ffmpeg decodes it back to samples so its loudness and its loop seam can be measured
 * after the lossy encoding. Run it after `npm run audio:build`, or after replacing a file with a recording
 * (`npm run audio:verify` from the repository root). It needs `ffmpeg` and `ffprobe`; the unit tests do not.
 *
 * Exit code 0 means every file passed; anything else lists what is wrong.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AUDIO_FORMATS, CUES, CUE_IDS, type AudioFormat, type CueId } from '../src/cues';
import { seamJump } from '../src/dsp/analysis';
import { SAMPLE_RATE, peakOf, rmsOf } from '../src/dsp/core';
import { AUDIO_DIR } from './paths';

/** How far the length of a file may be from the registry's `seconds`: MP3 carries a little padding, Ogg almost none. */
const LENGTH_TOLERANCE_SECONDS: Readonly<Record<AudioFormat, number>> = { ogg: 0.06, mp3: 0.15 };
const EXPECTED_CODEC: Readonly<Record<AudioFormat, string>> = { ogg: 'vorbis', mp3: 'mp3' };
/** A lossy file may be a little louder or quieter than the synthesized original, never wildly so. */
const LOUDNESS_TOLERANCE = 0.2;
/** The codec must not push a peak into clipping. */
const MAX_DECODED_PEAK = 0.98;
/** A loop's seam, in ordinary steps: the synthesized loops are at 1 or below; a click is many times more. */
const MAX_SEAM_JUMP = 3;

interface Manifest {
  cues: Record<string, { rms: number; peak: number }>;
}

interface ProbeResult {
  codec: string;
  sampleRate: number;
  channels: number;
  seconds: number;
}

function probe(file: string): ProbeResult {
  const run = spawnSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'stream=codec_name,sample_rate,channels:format=duration',
      '-of',
      'json',
      file,
    ],
    { encoding: 'utf8' },
  );
  if (run.error) throw new Error(`Could not run ffprobe: ${run.error.message}`);
  if (run.status !== 0) throw new Error(`ffprobe failed for ${file}: ${run.stderr.trim()}`);
  const parsed = JSON.parse(run.stdout) as {
    streams?: { codec_name?: string; sample_rate?: string; channels?: number }[];
    format?: { duration?: string };
  };
  const stream = parsed.streams?.[0];
  return {
    codec: stream?.codec_name ?? '?',
    sampleRate: Number(stream?.sample_rate ?? 0),
    channels: stream?.channels ?? 0,
    seconds: Number(parsed.format?.duration ?? 0),
  };
}

function decode(file: string): Float32Array {
  const run = spawnSync(
    'ffmpeg',
    ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', String(SAMPLE_RATE), 'pipe:1'],
    { maxBuffer: 256 * 1024 * 1024 },
  );
  if (run.error) throw new Error(`Could not run ffmpeg: ${run.error.message}`);
  if (run.status !== 0)
    throw new Error(`ffmpeg failed for ${file}: ${run.stderr.toString().trim()}`);
  const bytes = run.stdout;
  // A copy, because a Buffer from the pool does not start on a multiple of four bytes.
  return new Float32Array(
    bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength - (bytes.byteLength % 4),
    ),
  );
}

function main(): void {
  const manifestPath = join(AUDIO_DIR, 'manifest.json');
  if (!existsSync(manifestPath)) {
    console.error(`No manifest at ${manifestPath}: run npm run audio:build first.`);
    process.exit(1);
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Manifest;
  const problems: string[] = [];
  const complain = (id: CueId, format: AudioFormat, message: string): void => {
    problems.push(`${id}.${format}: ${message}`);
  };

  for (const id of CUE_IDS as readonly CueId[]) {
    const spec = CUES[id];
    const entry = manifest.cues[id];
    const line: string[] = [id.padEnd(18)];
    for (const format of AUDIO_FORMATS) {
      const file = join(AUDIO_DIR, `${id}.${format}`);
      if (!existsSync(file)) {
        complain(id, format, 'missing');
        line.push(`${format} MISSING`);
        continue;
      }
      const info = probe(file);
      if (info.codec !== EXPECTED_CODEC[format]) {
        complain(id, format, `codec is ${info.codec}, expected ${EXPECTED_CODEC[format]}`);
      }
      if (info.sampleRate !== SAMPLE_RATE) {
        complain(id, format, `sample rate is ${info.sampleRate}, expected ${SAMPLE_RATE}`);
      }
      if (info.channels !== 1) complain(id, format, `${info.channels} channels, expected mono`);
      const off = Math.abs(info.seconds - spec.seconds);
      if (off > LENGTH_TOLERANCE_SECONDS[format]) {
        complain(
          id,
          format,
          `plays ${info.seconds.toFixed(3)} s, the registry says ${spec.seconds} s (off by ${off.toFixed(3)} s)`,
        );
      }

      const samples = decode(file);
      const rms = rmsOf(samples);
      const peak = peakOf(samples);
      if (entry && Math.abs(rms - entry.rms) > entry.rms * LOUDNESS_TOLERANCE) {
        complain(
          id,
          format,
          `decoded loudness ${rms.toFixed(3)} is far from the original ${entry.rms}`,
        );
      }
      if (peak > MAX_DECODED_PEAK) complain(id, format, `decoded peak ${peak.toFixed(3)} clips`);
      let seam = '';
      if (spec.loop && format === 'ogg') {
        // Only Ogg is judged for its seam: MP3 always pads its ends, and is only the fallback.
        const jump = seamJump(samples);
        seam = ` seam ${jump.toFixed(1)}`;
        if (jump > MAX_SEAM_JUMP)
          complain(id, format, `loop seam is ${jump.toFixed(1)} steps: a click`);
      }
      line.push(
        `${format} ${info.seconds.toFixed(2)}s rms ${rms.toFixed(3)} peak ${peak.toFixed(2)}${seam}`,
      );
    }
    console.log(line.join('  '));
  }

  if (problems.length > 0) {
    console.error(`\n${problems.length} problem(s):`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(`\nAll ${CUE_IDS.length} cues pass in ${AUDIO_FORMATS.join(' and ')}.`);
}

main();
