import { defineConfig } from 'vitest/config';

/** `npm run room-check`: the room-clearing bot (scripts/room-check.ts), kept out of `npm test`. */
export default defineConfig({
  test: {
    include: ['scripts/room-check.ts'],
    environment: 'node',
    silent: false,
    reporters: ['verbose'],
    testTimeout: 600000,
  },
});
