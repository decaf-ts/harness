import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/postcss';
import { transform } from 'esbuild';
import ts from 'typescript';
import { mergeConfig, type Plugin } from 'vite';
import type { StorybookConfig } from '@storybook/angular-vite';

const root = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

// zone.js cannot track native async/await (a caught rejection is reported as unhandled), so
// downlevel it like @angular/build does when zone.js is loaded. Vite does not do this.
// `files` must only match modules that are already JavaScript when the hook runs.
const zoneAsyncAwait = (files: RegExp): Plugin => ({
  name: 'dcf:zone-async-await',
  enforce: 'post',
  async transform(code, id) {
    if (!files.test(id) || !/\basync\b/.test(code)) return null;
    const result = await transform(code, {
      loader: 'js',
      sourcefile: id,
      sourcemap: true,
      supported: { 'async-await': false },
      // esbuild renames the inner binding of `X = class X`; models and components need `X.name`.
      keepNames: true,
    });
    return { code: result.code, map: result.map };
  },
});

/**
 * Vite does not read the tsconfig `paths`, so the aliases of the application are read from its
 * tsconfig. A path that only points at declarations is left to the package resolution.
 */
function appAliases(): { find: RegExp; replacement: string }[] {
  const { config } = ts.readConfigFile(root('src/frontend/tsconfig.json'), (file) => ts.sys.readFile(file));
  const paths: Record<string, string[]> = config.compilerOptions.paths;
  return Object.entries(paths)
    .filter(([, [target]]) => /\.(ts|js)$|\*$/.test(target) && !/\.d\.[mc]?ts$/.test(target))
    .map(([name, [target]]) => ({
      find: new RegExp(`^${name.replace('*', '(.*)')}$`),
      replacement: root(`src/frontend/${target.replace('*', '$1')}`),
    }));
}

const config: StorybookConfig = {
  core: { disableTelemetry: true },
  stories: ['../src/ui/**/*.stories.ts', '../plugins/*/src/ui/**/*.stories.ts', '../src/frontend/src/app/pages/**/*.stories.ts'],
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y'],
  framework: {
    name: '@storybook/angular-vite',
    options: {},
  },
  staticDirs: [
    { from: '../src/frontend/src/assets', to: '/assets' },
    { from: '../node_modules/@decaf-ts/for-angular/assets', to: '/assets' },
    { from: '../node_modules/@decaf-ts/for-angular/assets/images', to: '/assets/images' },
    { from: '../src/frontend/src/assets/harness/icons', to: '/assets/harness/icons' },
    { from: '../src/ui/stories/media', to: '/assets/media' },
  ],
  viteFinal: async (config) =>
    mergeConfig(config, {
      // Runs last, so TypeScript sources are already compiled.
      plugins: [zoneAsyncAwait(/\.[cm]?[jt]sx?($|\?)/)],
      // The dev server pre-bundles dependencies outside the plugin pipeline above. Its scan also
      // runs these plugins on raw TypeScript, so match JavaScript files only. shimMissingExports:
      // some optional server-only exports are missing from the browser builds of dependencies.
      optimizeDeps: {
        rolldownOptions: {
          plugins: [zoneAsyncAwait(/\.[cm]?js$/)],
          shimMissingExports: true,
        },
      },
      // The application reads this from `src/frontend/.postcssrc.json`, outside the root of Vite.
      css: { postcss: { plugins: [tailwindcss()] } },
      // Other runs create tests and scaffold folders under `.claude/` and at the checkout root; watching them reloads the open page.
      server: {
        watch: {
          ignored: ['**/node_modules/**', '**/.git/**', '**/.claude/**', '**/.creator-scaffold-*'],
        },
      },
      resolve: {
        dedupe: ['@angular/core', '@decaf-ts/for-angular', '@ionic/angular', '@ngx-translate/core'],
        alias: [{ find: /^pdf-parse$/, replacement: root('.storybook/stubs/pdf-parse.ts') }, ...appAliases()],
      },
      // Dynamic components and models are resolved by class name.
      build: {
        rolldownOptions: {
          shimMissingExports: true,
          external: ['pdf-parse'],
          output: { keepNames: true },
        },
      },
    }),
};
export default config;
