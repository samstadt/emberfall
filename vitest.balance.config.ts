import { defineConfig } from 'vitest/config';

/** `npm run balance`: 20 bot runs set beside the §31 targets (scripts/balance.ts), kept out of `npm test`. */
export default defineConfig({
  test: {
    include: ['scripts/balance.ts'],
    environment: 'node',
    silent: false,
    reporters: ['verbose'],
    testTimeout: 1800000,
  },
});
