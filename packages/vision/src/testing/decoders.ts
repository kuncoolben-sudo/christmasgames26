import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createZxingDecoder } from '../decoders/zxing';
import type { CvApi } from '../decoders/opencv';
import type { QrDecoder } from '../types';

const require = createRequire(import.meta.url);

/** The zxing decoder wired to the wasm file in `node_modules` (Node has no URL to fetch it from). */
export function createNodeZxingDecoder(): QrDecoder {
  const wasmPath = require.resolve('zxing-wasm/reader/zxing_reader.wasm');
  const bytes = readFileSync(wasmPath);
  const wasmBinary = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  return createZxingDecoder({ overrides: { wasmBinary } });
}

/** OpenCV.js loaded in Node (it initialises asynchronously, in about a quarter of a second). */
export async function loadNodeOpenCv(): Promise<CvApi> {
  const imported: unknown = require('@techstark/opencv-js');
  const settled = await Promise.resolve(imported);
  const candidate = settled as CvApi & { onRuntimeInitialized?: () => void };
  if (typeof (candidate as { Mat?: unknown }).Mat === 'function') return candidate;
  await new Promise<void>((resolve) => {
    candidate.onRuntimeInitialized = resolve;
  });
  return candidate;
}
