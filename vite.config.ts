import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 7) ?? 'local') },
  build: { assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  test: { include: ['test/**/*.test.ts'], testTimeout: 60_000 },
});
