import { existsSync } from 'node:fs';
import path from 'node:path';

/**
 * Walks up from this module (works for both `src/` under tsx and the bundled `dist/`) and returns the
 * first ancestor directory that contains `marker`, joined with the marker's directory part.
 */
export function findInAncestors(
  marker: string,
  startDir: string = import.meta.dirname,
): string | null {
  let dir = startDir;
  for (let i = 0; i < 8; i += 1) {
    if (existsSync(path.join(dir, marker))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}
