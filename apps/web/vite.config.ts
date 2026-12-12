import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import { assertDeployable, narrowConnectSrc } from './build-tools/deployment.ts';

// The web app talks to the game server through `VITE_API_URL` (see src/lib/config.ts and .env.example).
export default defineConfig(({ command, mode }) => {
  const apiUrl =
    loadEnv(mode, process.cwd(), 'VITE_')['VITE_API_URL'] ?? process.env['VITE_API_URL'];
  if (command === 'build')
    assertDeployable({ VERCEL: process.env['VERCEL'], VITE_API_URL: apiUrl });
  return {
    plugins: [react(), tailwindcss(), narrowConnectSrc(apiUrl)],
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
  };
});
