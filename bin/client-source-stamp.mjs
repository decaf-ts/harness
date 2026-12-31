#!/usr/bin/env node
/**
 * Stamps the built client page with the content hash of the sources it was
 * built from.
 *
 * `npm run build:client` runs `bin/build-client.mjs`, which takes the hash
 * before `ng build` and writes `build/client/source-stamp.json` after it
 * succeeds, so a source saved while the page is being built is not stamped as
 * if it were in the page. `desktop/scripts/pack.mjs` recomputes the hash of the
 * same sources and refuses a page whose stamp is missing or different.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");

/** Path of the stamp, relative to the repository root. */
export const CLIENT_STAMP_FILE = join("build", "client", "source-stamp.json");

/** Plugins left out of the client build and of the pack. */
const EXCLUDED_PLUGINS = new Set(["dummy", "creator"]);

/** Files that do not take part in the client build. */
const IGNORED = /(^|\/)(node_modules|dist|\.angular|build)(\/|$)|\.(spec|test)\.[cm]?[jt]s$|\.md$/;

function files(root, rel) {
  const abs = join(root, ...rel.split("/"));
  if (!existsSync(abs)) return [];
  if (!statSync(abs).isDirectory()) return IGNORED.test(rel) ? [] : [rel];
  return readdirSync(abs)
    .sort()
    .flatMap((name) => files(root, `${rel}/${name}`));
}

/**
 * The installed Angular library the page compiles against: the resolved
 * `@decaf-ts/for-angular` package (a symlink to the local checkout here). Every
 * regular file is hashed; maps and documents inside it are left out because
 * the build does not read them.
 */
function installedLibraryFiles(root) {
  const rel = "node_modules/@decaf-ts/for-angular";
  const abs = join(root, ...rel.split("/"));
  if (!existsSync(abs)) return [];
  const walk = (dir, prefix) => {
    const out = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const nextRel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const nextAbs = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules") out.push(...walk(nextAbs, nextRel));
      } else if (entry.isFile() && !/\.(map|md)$/.test(entry.name)) {
        out.push(`${rel}/${nextRel}`);
      }
    }
    return out;
  };
  return walk(abs, "").sort();
}

function pluginSourceRoots(root) {
  const pluginsDir = join(root, "plugins");
  if (!existsSync(pluginsDir)) return [];
  return readdirSync(pluginsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !EXCLUDED_PLUGINS.has(entry.name))
    .sort((left, right) => left.name.localeCompare(right.name))
    .flatMap((entry) => [`plugins/${entry.name}/src/ui`, `plugins/${entry.name}/src/shared`]);
}

/**
 * @description Source files the client page is built from
 * @summary The application shell and its configuration (`angular.json`,
 * `icons-sprites.keep.txt`, `tsconfig.app.json`, `tsconfig.json`), the root `tsconfig.json`, `src/ui`,
 * `src/shared`, the plugin SDK, every plugin's UI and shared sources, and the
 * installed `@decaf-ts/for-angular` library, sorted, as repository-relative
 * paths with `/` separators.
 * @param {string} root repository root.
 * @return {string[]} the files.
 * @function clientSourceFiles
 */
export function clientSourceFiles(root) {
  const roots = [
    "src/frontend/src",
    "src/frontend/angular.json",
    "src/frontend/icons-sprites.keep.txt",
    "src/frontend/tsconfig.app.json",
    "src/frontend/tsconfig.json",
    "tsconfig.json",
    "src/ui",
    "src/shared",
    "harness-plugin-sdk/src",
    ...pluginSourceRoots(root),
  ];
  const found = new Set();
  for (const rel of roots) for (const file of files(root, rel)) found.add(file);
  for (const file of installedLibraryFiles(root)) found.add(file);
  return [...found].sort();
}

/**
 * @description SHA-256 over the path and bytes of every client source file
 * @param {string} root repository root.
 * @return {string} lowercase hex digest.
 * @function clientSourceHash
 */
export function clientSourceHash(root) {
  const hash = createHash("sha256");
  for (const rel of clientSourceFiles(root)) {
    const abs = join(root, ...rel.split("/"));
    let bytes;
    try {
      bytes = readFileSync(abs);
    } catch {
      // The library link disappeared between the walk and the read: keep a marker.
      hash.update(rel);
      hash.update("\0missing\0");
      continue;
    }
    hash.update(rel);
    hash.update("\0");
    hash.update(bytes);
    hash.update("\0");
  }
  return hash.digest("hex");
}

/**
 * @description Write the stamp of the sources the page was built from
 * @summary Pass the hash taken before `ng build`; the plain call hashes the
 * sources at the moment it runs.
 * @param {string} [root] repository root; defaults to the one holding this file.
 * @param {string} [hash] the content hash taken before the build.
 * @return {{version:number,hash:string}} the written stamp.
 * @function writeClientStamp
 */
export function writeClientStamp(root = ROOT, hash = clientSourceHash(root)) {
  const target = join(root, CLIENT_STAMP_FILE);
  mkdirSync(dirname(target), { recursive: true });
  const stamp = { version: 1, hash };
  writeFileSync(target, `${JSON.stringify(stamp, null, 2)}\n`);
  return stamp;
}

/**
 * @description Read the stamp beside the built client page
 * @param {string} root repository root.
 * @return {{version?:number,hash?:string} | undefined} the stamp, or undefined.
 * @function readClientStamp
 */
export function readClientStamp(root) {
  const file = join(root, CLIENT_STAMP_FILE);
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
}

const invokedDirectly =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  if (!process.argv.includes("--write")) {
    process.stderr.write("usage: node bin/client-source-stamp.mjs --write\n");
    process.exit(1);
  }
  const stamp = writeClientStamp(ROOT);
  process.stdout.write(`stamped the client page: hash ${stamp.hash.slice(0, 12)}\n`);
}
