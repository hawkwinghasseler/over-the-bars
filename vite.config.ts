import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: { assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  test: { include: ['test/**/*.test.ts'], testTimeout: 60_000 },
});
