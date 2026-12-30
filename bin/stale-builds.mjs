/**
 * The parts `npm start` builds when their build is missing or older than a source: the workspaces
 * of the `build:plugins` script of `package.json`, and the server, built before the plugins.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/** Tests and documents: a change of one builds nothing. */
const IGNORED = /\.(spec|test)\.[cm]?[jt]s$|\.md$/;

/** @param {string} path - a JSON file. @returns {any} its content. */
function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

/**
 * Every source file under a path.
 * @param {string} path - a file or a folder; a missing one has none.
 * @param {string} [skip] - a folder left out.
 * @returns {string[]} the files.
 */
function files(path, skip) {
  if (path === skip || !existsSync(path)) return [];
  // ponytail: files only, so a source that was only deleted builds nothing.
  if (!statSync(path).isDirectory()) return IGNORED.test(path) ? [] : [path];
  return readdirSync(path).flatMap((name) => files(join(path, name), skip));
}

/** The files a `package.json` promises: the leaves of `exports["."]`, `main` and `types`. */
function entries(value) {
  if (typeof value === "string") return [value];
  return Object.values(value ?? {}).flatMap(entries);
}

/**
 * The parts of a repository, in the order they are built.
 * @param {string} root - repository root.
 * @returns {{name: string, args: string[], sources: string[], outputs: string[]}[]} each part with its
 * `npm` arguments, its sources and the outputs it needs; none without a `package.json`.
 */
export function buildParts(root) {
  const manifest = join(root, "package.json");
  if (!existsSync(manifest)) return [];
  const list = readJson(manifest).scripts?.["build:plugins"]?.match(/for d in ([^;]+);/)?.[1].trim().split(/\s+/) ?? [];
  const part = (directory, sources) => {
    const base = join(root, directory);
    const { exports, main, types } = readJson(join(base, "package.json"));
    return {
      name: directory === "." ? "the server" : directory,
      args: directory === "." ? ["run", "build"] : ["--prefix", directory, "run", "build"],
      sources,
      outputs: [...new Set(entries([exports?.["."], main, types]))].map((path) => join(base, path)),
    };
  };
  const workspace = (directory) => {
    const base = join(root, directory);
    if (!existsSync(join(base, "package.json"))) return [];
    return [part(directory, [join(base, "package.json"), ...files(join(base, "src"), join(base, "src", "ui"))])];
  };
  const server = [...files(join(root, "src", "shared")), ...files(join(root, "src", "backend"))];
  const plugin = (directory) => directory.startsWith("plugins/");
  return [
    ...list.filter((directory) => !plugin(directory)).flatMap(workspace),
    ...(server.length ? [part(".", server)] : []),
    ...list.filter(plugin).flatMap(workspace),
  ];
}

/**
 * Whether a part has to be built.
 * @param {{sources: string[], outputs: string[]}} part - a part of {@link buildParts}.
 * @returns {boolean} true when an output is missing or the newest source is newer than the oldest one.
 */
export function isStale({ sources, outputs }) {
  if (!outputs.every((path) => existsSync(path))) return true;
  const times = (paths) => paths.map((path) => statSync(path).mtimeMs);
  return Math.max(...times(sources)) > Math.min(...times(outputs));
}
