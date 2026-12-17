import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    server: {
      deps: {
        inline: [/@ionic\//, /@decaf-ts\/for-angular/],
      },
    },
  },
});
