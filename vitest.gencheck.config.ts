import { defineConfig } from 'vitest/config';

/** `npm run gen-check`: the floor generator stress test (scripts/gen-check.ts), kept out of `npm test`. */
export default defineConfig({
  test: {
    include: ['scripts/gen-check.ts'],
    environment: 'node',
    // Print the report even though the check passes.
    silent: false,
    reporters: ['verbose'],
  },
});
