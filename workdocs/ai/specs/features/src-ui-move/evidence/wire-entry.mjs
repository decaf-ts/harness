#!/usr/bin/env node
/**
 * Writes the wiring an entry of a plugin needs: the paths of the three front-end tsconfigs, the alias of Vitest, and,
 * for a plugin with its first screen, `include`/`exclude`, the source of Tailwind, `exports`, optional peers, the
 * `exclude` of its server tsconfig, `plugin.ts` and `shell.ts`. Safe to run again.
 *
 *   node wire-entry.mjs --root <checkout> <plugin>[/<entry>] ...      e.g. workspaces/menu core/common board
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
const at = process.argv.indexOf("--root"), root = resolve(process.argv[at + 1]);
const asked = process.argv.slice(2).filter((_, i, all) => all[i] !== "--root" && all[i - 1] !== "--root");
const read = (file) => readFileSync(join(root, file), "utf8"), write = (file, text) => writeFileSync(join(root, file), text);
const F = "src/frontend", CONFIGS = [`${F}/tsconfig.json`, `${F}/tsconfig.spec.json`, `${F}/src/app/plugins/tsconfig.browser-app.json`];
const ANGULAR = { "@angular/common": "^21.2.17", "@angular/core": "^21.2.17", "@decaf-ts/for-angular": "^1.7.2", "@decaf-ts/harness": "^0.5.0", "@decaf-ts/harness-core": "^0.1.0", "@ngx-translate/core": "^17.0.0" };

function path(name, target) {
  for (const file of CONFIGS) {
    const text = read(file);
    if (text.includes(`"${name}":`)) continue;
    write(file, text.replace(/(\n {6}"@decaf-ts\/harness-core\/ui": \[[^\]]*\],)/, `$1\n      "${name}": ["../../${target}"],`));
  }
  const text = read("vitest.config.ts"), find = name.replaceAll("/", "\\/");
  if (!text.includes(`^${find}$`)) write("vitest.config.ts", text.replace(/(\n {6}\{ find: \/\^@harness\\\/agent\$)/, `\n      { find: /^${find}$/, replacement: root("./${target}") },$1`));
}

for (const one of asked) {
  if (one === "testing") { // the alias of the test support, beside the one of the stories
    // All three: `include` of the build also takes the test helpers of the plugins (`testing.ts`).
    for (const file of CONFIGS) { const text = read(file); if (!text.includes('"@harness/testing/*"')) write(file, text.replace(/(\n {6}"@harness\/files": \[[^\]]*\],)/, '$1\n      "@harness/testing/*": ["../ui/testing/*"],')); }
    continue;
  }
  const [id, entry] = one.split("/"), dir = `plugins/${id}`, manifest = JSON.parse(read(`${dir}/package.json`)), name = manifest.name;
  if (entry === "undrawn") {
    write(`${dir}/src/ui/undrawn/package.json`, `${JSON.stringify({ private: true, sideEffects: false }, null, 2)}\n`);
    continue;
  }
  if (entry) { path(`${name}/ui/${entry}`, `${dir}/src/ui/${entry}.ts`); continue; }
  path(`${name}/ui`, `${dir}/src/ui/public-api.ts`);
  path(`${name}/ui/shell`, `${dir}/src/ui/shell.ts`);
  // An entry that only had models gives way to the one with the components.
  for (const file of CONFIGS) write(file, read(file).replace(`["../../${dir}/src/ui/index.ts"]`, `["../../${dir}/src/ui/public-api.ts"]`));
  const browser = CONFIGS[2], up = "../../../../../";
  let text = read(browser);
  if (!text.includes(`${up}${dir}/src/ui/**/*.ts`)) text = text.replace(/("include": \[)/, `$1\n    "${up}${dir}/src/ui/**/*.ts",`);
  if (!text.includes(`${up}${dir}/src/ui/**/*.spec.ts`)) text = text.replace(/("exclude": \[)/, `$1\n    "${up}${dir}/src/ui/**/*.spec.ts",`);
  write(browser, text);
  const css = read(`${F}/src/tailwind.css`), source = `@source "../../../${dir}/src/ui/**/*.{html,ts}";`;
  if (!css.includes(source)) write(`${F}/src/tailwind.css`, `${css.trimEnd()}\n${source}\n`);
  const label = id.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join("");
  if (!existsSync(join(root, `${dir}/src/ui/plugin.ts`))) write(`${dir}/src/ui/plugin.ts`, `/**\n * @module harness-${id}/ui/plugin\n * @description The ${id} plugin in the browser.\n */\nimport { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";\n\n/** Gives the application the state of the plugin; no route and no slot draws its screens today. */\nexport class ${label}Plugin extends HarnessPlugin {\n  readonly id = "${manifest.decaf.plugin.id}";\n}\n`);
  if (!existsSync(join(root, `${dir}/src/ui/shell.ts`))) write(`${dir}/src/ui/shell.ts`, `/**\n * @module harness-${id}/ui/shell\n * @description What the application needs from the ${id} plugin at start (\`${name}/ui/shell\`).\n * @summary Nothing here may import a component.\n */\nexport { ${label}Plugin } from "./plugin";\n`);
  manifest.exports["./ui"] ??= manifest.exports["./shared"] ?? manifest.exports["."];
  manifest.peerDependencies ??= {}; manifest.peerDependenciesMeta ??= {};
  for (const [peer, range] of Object.entries(ANGULAR)) { if (!manifest.dependencies?.[peer]) { manifest.peerDependencies[peer] ??= range; manifest.peerDependenciesMeta[peer] = { optional: true }; } }
  write(`${dir}/package.json`, `${JSON.stringify(manifest, null, 2)}\n`);
  const lock = JSON.parse(read("package-lock.json")), row = lock.packages[dir];
  if (row) { row.peerDependencies = manifest.peerDependencies; row.peerDependenciesMeta = manifest.peerDependenciesMeta; write("package-lock.json", `${JSON.stringify(lock, null, 2)}\n`); }
  const config = read(`${dir}/tsconfig.json`);
  if (!config.includes('"src/ui"')) write(`${dir}/tsconfig.json`, config.replace(/("exclude": \[)([^\]]*)\]/, '$1$2, "src/ui"]'));
}
