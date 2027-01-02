import { defineConfig } from 'vitest/config';

const rootModule = (name: string): string =>
  new URL(`../../../node_modules/${name}`, import.meta.url).pathname;

export default defineConfig({
  resolve: {
    preserveSymlinks: true,
    // `src/frontend/node_modules` links to the root one and symlinks are preserved, so a spec outside
    // `src/frontend` would load a second copy of this inlined package, with its own DI tokens.
    dedupe: ['@decaf-ts/for-angular', '@ionic/angular'],
    // Whole names only: a package may read a path of its own, as `apexcharts/core`.
    alias: Object.entries({
      '@xterm/xterm': rootModule('@xterm/xterm'),
      '@xterm/addon-fit': rootModule('@xterm/addon-fit'),
      apexcharts: rootModule('apexcharts'),
      '@cortex-js/compute-engine': rootModule('@cortex-js/compute-engine'),
    }).map(([name, replacement]) => ({ find: new RegExp(`^${name}$`), replacement })),
  },
  test: {
    // The Angular runner defaults to `isolate: false`: every file of a worker shares the module registry,
    // the jsdom document and its prototypes. A full run then keeps ~4 GB of live heap per worker (V8 dies
    // out of memory with 2 workers) and a leak of one file reaches every later file of that worker. With
    // isolation each file runs in a fresh worker (about 450 MB peak); the cost is evaluating the setup and
    // imports per file (2 workers: ~12 min for the whole suite).
    isolate: true,
    // The axe and compiled-stylesheet specs take 1 to 5 s on a busy machine.
    testTimeout: 20_000,
    server: {
      deps: {
        inline: [/@ionic\//, /@decaf-ts\/for-angular/],
      },
    },
  },
});
