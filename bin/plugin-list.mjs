#!/usr/bin/env node
/**
 * Generate `src/frontend/src/app/plugins/plugins.generated.ts`: the plugins of the application.
 *
 * A plugin is in the list when it has `plugins/<folder>/src/ui/plugin.ts` with a class that extends
 * `HarnessPlugin`, exported by the light entry of its package (`<package>/ui/shell`). One marked
 * `decaf.plugin.reference` in its package.json is an example to copy and stays out. `npm start`, the builds
 * and `npm run test:frontend` run this first; the tracked file lets `ng` and `tsc` run without it.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Write the list.
 * @param {string} [root] - repository root; the current working directory by default.
 * @returns {void}
 */
export function main(root = process.cwd()) {
  const folder = join(root, "plugins");
  const plugins = (existsSync(folder) ? readdirSync(folder).sort() : []).flatMap((name) => {
    const file = join(folder, name, "src", "ui", "plugin.ts");
    if (!existsSync(file)) return [];
    const manifest = JSON.parse(readFileSync(join(folder, name, "package.json"), "utf8"));
    if (manifest.decaf?.plugin?.reference === true) return [];
    const type = /^export class (\w+) extends HarnessPlugin\b/m.exec(readFileSync(file, "utf8"))?.[1];
    if (!type) {
      console.error(`${file} exports no class that extends HarnessPlugin`);
      process.exit(1);
    }
    return [{ type, from: `${manifest.name}/ui/shell` }];
  });
  const output = join(root, "src", "frontend", "src", "app", "plugins", "plugins.generated.ts");
  writeFileSync(
    output,
    `/**
 * GENERATED FILE — do not edit by hand.
 * Produced by \`bin/plugin-list.mjs\` (\`npm run plugin-list\`) from the plugins that have \`src/ui/plugin.ts\`.
 */
import type { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
${plugins.map(({ type, from }) => `import { ${type} } from "${from}";\n`).join("")}
export const HARNESS_PLUGINS: readonly HarnessPlugin[] = [${plugins.map(({ type }) => `new ${type}()`).join(", ")}];
`
  );
  console.log(`Wrote ${output}`);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) main();
