/**
 * Builds `<plugin>/src/ui` into `<plugin>/dist/ui`, a partial-Ivy Angular entry made by ng-packagr.
 * Run it in the plugin folder, after the plugin `tsc` build. The sources are copied to a stage folder
 * where every `../shared/...` import becomes `<package>/shared`: ng-packagr accepts no source outside
 * the entry folder, and this way the entry and the rest of the package share one copy of the models.
 */
import { cpSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { ngPackagr } from 'ng-packagr';

const plugin = process.cwd();
const src = join(plugin, 'src');
const ui = join(src, 'ui');
const stage = join(plugin, 'dist/.ui-stage');
const dest = join(plugin, 'dist/ui');
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const { name, version } = readJson(join(plugin, 'package.json'));
const { $schema, ...config } = readJson(join(ui, 'ng-package.json'));
const isSpec = (path) => path.endsWith('.spec.ts');

rmSync(stage, { recursive: true, force: true });
cpSync(ui, stage, { recursive: true, filter: (path) => !isSpec(path) });
for (const file of readdirSync(ui, { recursive: true })) {
  if (!file.endsWith('.ts') || isSpec(file)) continue;
  const text = readFileSync(join(ui, file), 'utf8');
  writeFileSync(
    join(stage, file),
    text.replace(/(\bfrom\s+|\bimport\s+|\bimport\()(["'])(\.\.?\/[^"']+)\2/g, (match, head, quote, path) => {
      const target = relative(src, resolve(dirname(join(ui, file)), path));
      return target.split(sep)[0] === 'shared' ? `${head}${quote}${name}/shared${quote}` : match;
    })
  );
}
writeFileSync(join(stage, 'package.json'), JSON.stringify({ name: `${name}/ui`, version, type: 'module', sideEffects: true }));
writeFileSync(join(stage, 'ng-package.json'), JSON.stringify({ ...config, dest: relative(stage, dest) }));

await ngPackagr()
  .forProject(join(stage, 'ng-package.json'))
  .withTsConfig(join(import.meta.dirname, '../plugins/tsconfig.ui.json'))
  .build();

// TypeScript finds the types beside the module, so `exports["./ui"]` is one string: the only form
// `build-scripts` leaves alone, because it drops the `types` of any other target outside `lib/`.
const flat = `${name.replace(/^@/, '').replaceAll('/', '-')}-ui`;
renameSync(join(dest, 'types', `${flat}.d.ts`), join(dest, 'fesm2022', `${flat}.d.mts`));
// The plugin package.json owns the entry: a nested manifest would shadow its `sideEffects`.
for (const path of [join(dest, 'types'), join(dest, 'package.json'), join(dest, '.npmignore'), stage]) {
  rmSync(path, { recursive: true, force: true });
}
