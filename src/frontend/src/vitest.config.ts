import { defineConfig } from 'vitest/config';

const rootModule = (name: string): string =>
  new URL(`../../../node_modules/${name}`, import.meta.url).pathname;

export default defineConfig({
  resolve: {
    preserveSymlinks: true,
    alias: {
      '@harness/ui': new URL('../../ui/harness/public-api.ts', import.meta.url).pathname,
      '@decaf-ts/harness-open-with/ui': new URL('../../../plugins/open-with/src/ui/index.ts', import.meta.url).pathname,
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
