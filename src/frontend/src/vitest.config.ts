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
      // The type gate sees a declaration here (`browser-ui.d.ts`) and the package exports only `dist`.
      '@decaf-ts/harness-browser/ui/shell': new URL('../../../plugins/browser/src/ui/shell.ts', import.meta.url)
        .pathname,
      '@xterm/xterm': rootModule('@xterm/xterm'),
      '@xterm/addon-fit': rootModule('@xterm/addon-fit'),
      echarts: rootModule('echarts'),
      apexcharts: rootModule('apexcharts'),
      '@cortex-js/compute-engine': rootModule('@cortex-js/compute-engine'),
    },
  },
  test: {
    // The axe and compiled-stylesheet specs take 1 to 5 s on a busy machine.
    testTimeout: 20_000,
    server: {
      deps: {
        inline: [/@ionic\//, /@decaf-ts\/for-angular/],
      },
    },
  },
});
