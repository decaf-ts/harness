#!/usr/bin/env node
/**
 * @module plugins/gen-ui/scripts/build-assets
 * @description Copies the installed lazy rendering engines into the plugin asset folder.
 * @summary `GenuiEnvironment.genui.assets.directory` defaults to `dist/assets` inside the
 * plugin package and `GET /genui/assets/:file` serves flat `.js` names; the client loader
 * requests `mermaid.js`, `three.js` and `maplibre.js`. This build step copies
 * each engine package that is installed in the repository under those route names. An
 * engine whose package is absent (or has no distribution file) is skipped, so its route
 * keeps answering 404 and the loader keeps its clear "Failed to load GenUI asset" error.
 * Optional output directory argument; defaults to `<plugin>/dist/assets`.
 */
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(process.argv[2] ?? join(pluginRoot, "dist", "assets"));

/** Route file name requested by the client loader -> [package name, distribution file]. */
const ENGINES = {
  "mermaid.js": ["mermaid", "dist/mermaid.min.js"],
  "three.js": ["three", "build/three.min.js"],
  "maplibre.js": ["maplibre-gl", "dist/maplibre-gl.js"],
};

/**
 * Directory of an installed package, found through `node_modules` from the plugin up.
 * `require.resolve('<pkg>/package.json')` fails for packages whose `exports` hides
 * `./package.json` (three 0.160.0 does), so the package is located by its folder.
 * @param {string} pkg - package name.
 * @returns {string | undefined} absolute package directory, or `undefined` when missing.
 */
function packageDirectory(pkg) {
  for (let dir = pluginRoot; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", pkg, "package.json");
    if (existsSync(candidate)) return dirname(candidate);
    if (dirname(dir) === dir) return undefined;
  }
}

mkdirSync(outDir, { recursive: true });

const copied = [];
const skipped = [];
for (const [file, [pkg, entry]] of Object.entries(ENGINES)) {
  const directory = packageDirectory(pkg);
  if (!directory) {
    skipped.push(`${file} (${pkg} not installed)`);
    continue;
  }
  const source = join(directory, entry);
  if (!existsSync(source)) {
    skipped.push(`${file} (${pkg} has no ${entry})`);
    continue;
  }
  copyFileSync(source, join(outDir, file));
  copied.push(file);
}

process.stdout.write(
  `genui assets: copied ${copied.join(", ") || "none"} into ${outDir}` +
    (skipped.length ? `; skipped ${skipped.join(", ")}` : "") +
    "\n"
);
