import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    // Synthetic frames take a few hundred milliseconds each to render; the accuracy suites render dozens.
    testTimeout: 120_000,
    hookTimeout: 60_000,
  },
});
