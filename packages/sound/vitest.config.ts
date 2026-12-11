import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    // Rendering a music loop (reverb included) takes one to two seconds on a laptop and several on a CI runner;
    // the composition suite renders every cue once.
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
