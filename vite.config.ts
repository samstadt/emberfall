import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset paths so dist/ works when served from any path.
  base: './',
  server: { port: 5173, strictPort: true },
  preview: { port: 4173 },
  build: {
    target: 'es2022',
    outDir: 'dist',
    chunkSizeWarningLimit: 2000,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
