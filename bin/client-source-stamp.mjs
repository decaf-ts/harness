#!/usr/bin/env node
/**
 * Stamps the built client page with the commit and the content hash of the
 * sources it was built from.
 *
 * `npm run build:client` ends with `node bin/client-source-stamp.mjs --write`,
 * which writes `build/client/source-stamp.json`. `desktop/scripts/pack.mjs`
 * recomputes the hash of the same sources and compares commit and hash, so a
 * page built from other sources or on another commit is refused.
 */
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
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

function pluginSourceRoots(root) {
  const pluginsDir = join(root, "plugins");
  if (!existsSync(pluginsDir)) return [];
  return readdirSync(pluginsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !EXCLUDED_PLUGINS.has(entry.name))
    .sort((left, right) => left.name.localeCompare(right.name))
    .flatMap((entry) => [
      `plugins/${entry.name}/src/ui`,
      `plugins/${entry.name}/src/shared`,
    ]);
}

/**
 * @description Source files the client page is built from
 * @summary The application shell, the frontend and plugin UI and shared
 * sources, the shared contracts, `src/ui` and the plugin SDK, sorted, as
 * repository-relative paths with `/` separators.
 * @param {string} root repository root.
 * @return {string[]} the files.
 * @function clientSourceFiles
 */
export function clientSourceFiles(root) {
  const roots = [
    "src/frontend/src",
    "src/frontend/angular.json",
    "src/frontend/tsconfig.app.json",
    "src/ui",
    "src/shared",
    "harness-plugin-sdk/src",
    ...pluginSourceRoots(root),
  ];
  const found = new Set();
  for (const rel of roots) for (const file of files(root, rel)) found.add(file);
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
    hash.update(rel);
    hash.update("\0");
    hash.update(readFileSync(join(root, ...rel.split("/"))));
    hash.update("\0");
  }
  return hash.digest("hex");
}

/**
 * @description The commit the working copy is on, when git answers
 * @param {string} root repository root.
 * @return {string | undefined} the HEAD commit, or undefined outside git.
 * @function clientCommit
 */
export function clientCommit(root) {
  const result = spawnSync("git", ["-C", root, "rev-parse", "HEAD"], { encoding: "utf8" });
  if (result.status !== 0) return undefined;
  const head = result.stdout.trim();
  return head.length > 0 ? head : undefined;
}

/**
 * @description Write the stamp of the sources the page was just built from
 * @param {string} [root] repository root; defaults to the one holding this file.
 * @return {{version:number,hash:string,commit:string|null}} the written stamp.
 * @function writeClientStamp
 */
export function writeClientStamp(root = ROOT) {
  const target = join(root, CLIENT_STAMP_FILE);
  mkdirSync(dirname(target), { recursive: true });
  const stamp = {
    version: 1,
    hash: clientSourceHash(root),
    commit: clientCommit(root) ?? null,
  };
  writeFileSync(target, `${JSON.stringify(stamp, null, 2)}\n`);
  return stamp;
}

/**
 * @description Read the stamp beside the built client page
 * @param {string} root repository root.
 * @return {{version?:number,hash?:string,commit?:string|null} | undefined} the stamp, or undefined.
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
  process.stdout.write(
    `stamped the client page: hash ${stamp.hash.slice(0, 12)}, commit ${stamp.commit ? stamp.commit.slice(0, 12) : "none"}\n`
  );
}
