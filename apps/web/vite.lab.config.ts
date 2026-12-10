import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/**
 * The stand-alone Scanner Lab (`lab.html`): the card scanner with no game server behind it, small enough to host on any
 * static https page. An iPhone only opens its camera on https, so this is how the printed cards get tried on a real
 * phone before the game itself is deployed (see docs/CARDS.md §8). `base: './'` lets it live under any path.
 */
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  // The vision worker loads the OpenCV rescue stage on demand, which needs a code-splitting (ES module) worker.
  worker: { format: 'es' },
  build: {
    outDir: 'dist-lab',
    emptyOutDir: true,
    target: 'es2023',
    // A hosted copy has no use for maps (the OpenCV one alone is ~37 MB) and every error is shown on the page itself.
    sourcemap: false,
    chunkSizeWarningLimit: 1000,
    rollupOptions: { input: fileURLToPath(new URL('./lab.html', import.meta.url)) },
  },
});
