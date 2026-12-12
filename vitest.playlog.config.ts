import { defineConfig } from 'vitest/config';

/** `npm run playlog`: sums up run stats exported from the game (scripts/playlog-report.ts), kept out of `npm test`. */
export default defineConfig({
  test: {
    include: ['scripts/playlog-report.ts'],
    environment: 'node',
    silent: false,
    reporters: ['verbose'],
    testTimeout: 1800000,
  },
});
