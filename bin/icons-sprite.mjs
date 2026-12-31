#!/usr/bin/env node
/**
 * Writes the trimmed Tabler icon sprite shipped by the application.
 *
 * Scans the frontend, plugins and shared/backend sources with the `icons` command of the vendored
 * `@decaf-ts/for-angular` CLI (`tools/src/cli/icons.js`) and writes only the icons the app uses,
 * the icons the library itself references and the runtime names listed in the keep file. The
 * generated file lives in `src/frontend/src/assets`, which the Angular asset glob copies to
 * `assets/icons-sprites.svg`; it is not committed and every build entry point runs this script
 * first.
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

/** Scan folders relative to the repository root: every place that can name an icon. */
export const SCAN_DIRS = ["src/frontend", "plugins", "src/ui", "src/shared", "src/backend"];
/** Keep file with icon names built at run time or stored in data. */
export const KEEP_FILE = "src/frontend/icons-sprites.keep.txt";
/** Generated sprite, relative to the repository root. */
export const SPRITE_FILE = "src/frontend/src/assets/icons-sprites.svg";

const TABLER_SPRITE = "@tabler/icons-sprite/dist/tabler-sprite.svg";

/**
 * Resolves the vendored icons module of the installed `@decaf-ts/for-angular` package.
 * @param {string} root repository root.
 * @returns {string} absolute path of `tools/src/cli/icons.js`.
 */
function iconsModulePath(root) {
  const packageJson = require.resolve("@decaf-ts/for-angular/package.json", { paths: [root] });
  return join(dirname(packageJson), "tools", "src", "cli", "icons.js");
}

/**
 * Makes the Tabler sprite resolve when `@tabler/icons-sprite` is not installed in a sibling
 * `node_modules` (a partial install of the library checkout). Falls back to the library's full
 * `assets/icons-sprites.svg`, which holds the same Tabler symbol set.
 * @param {object} req the local require function.
 * @param {string} libraryRoot installed `@decaf-ts/for-angular` folder.
 * @param {string} root repository root.
 * @returns {() => void} restore function; no-op when the package resolves normally.
 */
function tablerSpriteFallback(req, libraryRoot, root) {
  try {
    req.resolve(TABLER_SPRITE, { paths: [root, libraryRoot] });
    return () => {};
  } catch {
    const fallback = join(libraryRoot, "assets", "icons-sprites.svg");
    const Module = req("node:module");
    const original = Module._resolveFilename;
    Module._resolveFilename = function (request, ...rest) {
      if (request === TABLER_SPRITE) return fallback;
      return original.call(this, request, ...rest);
    };
    return () => {
      Module._resolveFilename = original;
    };
  }
}

/**
 * Generates the trimmed sprite.
 * @param {object} [options] generation options.
 * @param {string} [options.root] repository root; defaults to this checkout.
 * @param {string} [options.out] output sprite file; defaults to {@link SPRITE_FILE}.
 * @param {string} [options.keep] keep file; defaults to {@link KEEP_FILE}.
 * @param {string[]} [options.scan] folders to scan, relative to `root` unless absolute.
 * @returns {{out: string, kept: number, total: number}} output path and symbol counts.
 */
export function generateSprite(options = {}) {
  const root = resolve(options.root ?? ROOT);
  const libraryRoot = dirname(require.resolve("@decaf-ts/for-angular/package.json", { paths: [root] }));
  const icons = require(iconsModulePath(root));
  const out = resolve(root, options.out ?? SPRITE_FILE);
  const keep = resolve(root, options.keep ?? KEEP_FILE);
  const scan = (options.scan ?? SCAN_DIRS).map((dir) => resolve(root, dir));
  if (!existsSync(keep)) throw new Error(`keep file not found: ${keep}`);
  const tempDir = mkdtempSync(join(tmpdir(), "harness-icons-sprite-"));
  const tempOut = join(tempDir, basename(out));
  const restore = tablerSpriteFallback(require, libraryRoot, root);
  try {
    const result = icons.generateIconSprite({ scan, out: tempOut, keep });
    const next = readFileSync(tempOut);
    const current = existsSync(out) ? readFileSync(out) : undefined;
    if (!current || !current.equals(next)) {
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, next);
    }
    return { ...result, out };
  } finally {
    restore();
    rmSync(tempDir, { recursive: true, force: true });
  }
}

function parseArgs(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--out") options.out = argv[++index];
    else if (argv[index] === "--keep") options.keep = argv[++index];
  }
  return options;
}

const invokedDirectly =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  try {
    const result = generateSprite(parseArgs(process.argv.slice(2)));
    process.stdout.write(`icons-sprites.svg written to ${result.out} (${result.kept} of ${result.total} icons).\n`);
  } catch (error) {
    process.stderr.write(`icons-sprite: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }
}
