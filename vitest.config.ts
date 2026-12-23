import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['server/test/**/*.test.ts', 'web/src/**/*.test.ts'],
    environment: 'node',
    testTimeout: 15000,
    server: {
      deps: {
        inline: ['@material/material-color-utilities'],
      },
    },
  },
});
