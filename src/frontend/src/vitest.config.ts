import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@harness/ui': new URL('../../ui/harness/public-api.ts', import.meta.url).pathname } },
  test: {
    server: {
      deps: {
        inline: [/@ionic\//, /@decaf-ts\/for-angular/],
      },
    },
  },
});
