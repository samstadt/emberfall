import { defineConfig } from 'vitest/config';

/** `npm run room-check`: the room-clearing bot (scripts/full-run.ts), kept out of `npm test`. */
export default defineConfig({
  test: {
    include: ['scripts/full-run.ts'],
    environment: 'node',
    silent: false,
    reporters: ['verbose'],
    testTimeout: 600000,
  },
});
