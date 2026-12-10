import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// The web app talks to the game server through `VITE_API_URL` (see src/lib/config.ts and .env.example).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  // The vision worker loads the OpenCV rescue stage on demand, which needs a code-splitting (ES module) worker.
  worker: { format: 'es' },
  build: {
    target: 'es2023',
    sourcemap: true,
    // The only chunk above Rollup's default 500 kB is the lazy 3D scene (three.js + React Three Fiber, ~0.9 MB).
    // It is fetched by the main-screen route alone; the teacher and scanner routes never load it.
    chunkSizeWarningLimit: 1000,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'test/**/*.test.{ts,tsx}'],
    css: false,
    restoreMocks: true,
  },
});
