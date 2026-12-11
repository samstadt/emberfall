import { defineConfig } from 'vitest/config';

/** `npm run combo-check`: the 2,000-combination stress test (scripts/combo-check.ts), kept out of `npm test`. */
export default defineConfig({
  test: {
    include: ['scripts/combo-check.ts'],
    environment: 'node',
    silent: false,
    reporters: ['verbose'],
    testTimeout: 600000,
  },
});
