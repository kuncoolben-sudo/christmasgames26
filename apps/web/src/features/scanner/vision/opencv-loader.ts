import type { CvApi } from '@reindeer/vision';

/**
 * Loads OpenCV.js (a 13 MB script with its WebAssembly inside) on demand, in the worker.
 *
 * The package exports either the ready module, or a promise of it, or a module that announces readiness through
 * `onRuntimeInitialized`, depending on version and bundler; all three are handled. The import is dynamic so that
 * the bundler puts it in a chunk of its own, which is only downloaded when the scanner asks for the rescue stage.
 *
 * OpenCV.js builds some of its functions with the `Function` constructor, which a Content Security Policy without
 * `'unsafe-eval'` forbids. That is checked first, so a page that cannot run it does not download 13 MB to find out:
 * the load is refused with a plain reason, and the scanner carries on without the rescue stage (docs/SECURITY.md §6).
 */

export interface OpenCvLoadDeps {
  /** Fetches the chunk that holds OpenCV.js. */
  importModule?: () => Promise<{ readonly opencv: { readonly ready: unknown } }>;
  /** Can this page evaluate code built from a string? Replaced in tests. */
  canEvaluate?: () => boolean;
}

export const EVAL_FORBIDDEN =
  "The page's security policy does not allow the extra clean-up (OpenCV.js needs 'unsafe-eval').";

export function canEvaluateCode(): boolean {
  try {
    // Asking the security policy, not running anything: the string is trivial and nothing it builds is kept.
    new Function('return 1');
    return true;
  } catch {
    return false;
  }
}

export async function loadOpenCv(deps: OpenCvLoadDeps = {}): Promise<CvApi> {
  const canEvaluate = deps.canEvaluate ?? canEvaluateCode;
  const importModule = deps.importModule ?? (() => import('./opencv-entry'));
  if (!canEvaluate()) throw new Error(EVAL_FORBIDDEN);

  const { opencv } = await importModule();
  const settled = (await Promise.resolve(opencv.ready)) as CvApi & {
    onRuntimeInitialized?: () => void;
  };
  if (typeof (settled as { Mat?: unknown }).Mat === 'function') return settled;
  await new Promise<void>((resolve) => {
    settled.onRuntimeInitialized = resolve;
  });
  return settled;
}
