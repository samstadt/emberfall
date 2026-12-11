import { defineConfig } from 'vitest/config';

/** `npm run perf`: simulation step time in the §30 worst case (scripts/perf-check.ts), kept out of `npm test`. */
export default defineConfig({
  test: {
    include: ['scripts/perf-check.ts'],
    environment: 'node',
    silent: false,
    reporters: ['verbose'],
    testTimeout: 600000,
  },
});
