import { defineConfig } from 'vitest/config';

/** `npm run mac-app`: builds release/Emberfall.app from dist/ (scripts/mac-app.ts), kept out of `npm test`. */
export default defineConfig({
  test: {
    include: ['scripts/mac-app.ts'],
    environment: 'node',
    silent: false,
    testTimeout: 600000,
  },
});
