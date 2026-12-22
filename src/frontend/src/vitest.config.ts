import { defineConfig } from 'vitest/config';

const rootModule = (name: string): string =>
  new URL(`../../../node_modules/${name}`, import.meta.url).pathname;

export default defineConfig({
  resolve: {
    preserveSymlinks: true,
    // `src/frontend/node_modules` links to the root one and symlinks are preserved, so a spec outside
    // `src/frontend` would load a second copy of this inlined package, with its own DI tokens.
    dedupe: ['@decaf-ts/for-angular'],
    alias: {
      '@harness/ui': new URL('../../ui/harness/public-api.ts', import.meta.url).pathname,
      '@xterm/xterm': rootModule('@xterm/xterm'),
      '@xterm/addon-fit': rootModule('@xterm/addon-fit'),
      echarts: rootModule('echarts'),
      apexcharts: rootModule('apexcharts'),
      '@cortex-js/compute-engine': rootModule('@cortex-js/compute-engine'),
    },
  },
  test: {
    server: {
      deps: {
        inline: [/@ionic\//, /@decaf-ts\/for-angular/],
      },
    },
  },
});
