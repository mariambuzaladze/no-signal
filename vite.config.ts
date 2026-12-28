import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 700 },
  test: { testTimeout: 30000, include: ['tests/**/*.test.ts'] },
});
