import cv from '@techstark/opencv-js';

/**
 * The only place the 13 MB OpenCV.js package is imported, so the bundler puts it (and nothing else) in a chunk of its
 * own and `opencv-loader.ts` can fetch that chunk on demand.
 *
 * What the package exports — a promise of the ready module in this version — is kept inside a plain object on
 * purpose. Handing the bare export back from a dynamic `import()` lets the bundler's interop for CommonJS wrap it in an
 * object that inherits from `Promise` without being one, and the first `await` of that fails ("Promise.prototype.then
 * called on incompatible receiver"). An object holding the export is never mistaken for a promise.
 */
export const opencv: { readonly ready: unknown } = { ready: cv };
