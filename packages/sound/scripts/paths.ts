import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

/** Where the files are written and served from: `apps/web/public/audio`. */
export const AUDIO_DIR = resolve(here, '../../../apps/web/public/audio');
