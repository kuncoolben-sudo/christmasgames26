import type * as ZxingReader from 'zxing-wasm/reader';
import type { ZXingModuleOverrides } from 'zxing-wasm/reader';
import type { ImageDataLike, QrDecoder, RawSymbol } from '../types';

export interface ZxingDecoderOptions {
  /**
   * How the WebAssembly module is found. In the browser: `{ locateFile: () => wasmUrl }` with a URL Vite fingerprints
   * (`import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url'`), so nothing is fetched from a third party. In
   * Node: `{ wasmBinary }`. Left out, the library would fetch the file from a public CDN — never what we want.
   */
  overrides: ZXingModuleOverrides;
  /** Search the whole frame more thoroughly (slower on frames without a code). Default true. */
  tryHarder?: boolean;
}

/**
 * The primary decoder: ZXing-C++ compiled to WebAssembly. In synthetic tests it reads symbols down to about three
 * pixels per module, through noise, blur and strong perspective, in 4–12 ms per 720p frame — which is why it is the
 * primary (see docs/PHASE2_REPORT.md §3 for the measurements). It reports each symbol's four corners in the
 * symbol's own order, which is what the orientation reading is built on.
 */
export function createZxingDecoder(options: ZxingDecoderOptions): QrDecoder {
  let ready: Promise<typeof ZxingReader> | null = null;

  const load = (): Promise<typeof ZxingReader> => {
    ready ??= (async () => {
      const lib = await import('zxing-wasm/reader');
      await lib.prepareZXingModule({ overrides: options.overrides, fireImmediately: true });
      return lib;
    })();
    // A failed start must not be remembered forever: the next frame may succeed (a flaky network, a late asset).
    ready.catch(() => {
      ready = null;
    });
    return ready;
  };

  return {
    name: 'zxing',
    async decode(frame: ImageDataLike, maxSymbols: number): Promise<RawSymbol[]> {
      const lib = await load();
      // zxing-wasm only reads `data`, `width` and `height`; it is typed for the DOM's ImageData, which Node lacks.
      const results = await lib.readBarcodes(frame as unknown as ImageData, {
        formats: ['QRCode'],
        tryHarder: options.tryHarder ?? true,
        tryRotate: true,
        tryDownscale: true,
        maxNumberOfSymbols: Math.max(1, maxSymbols),
      });
      const symbols: RawSymbol[] = [];
      for (const r of results) {
        if (!r.isValid) continue;
        const p = r.position;
        symbols.push({
          text: r.text,
          quad: {
            tl: { x: p.topLeft.x, y: p.topLeft.y },
            tr: { x: p.topRight.x, y: p.topRight.y },
            br: { x: p.bottomRight.x, y: p.bottomRight.y },
            bl: { x: p.bottomLeft.x, y: p.bottomLeft.y },
          },
          decoder: 'zxing',
          mirrored: r.isMirrored,
        });
      }
      return symbols;
    },
  };
}
