#!/usr/bin/env node
/**
 * @module desktop/scripts/pack
 * @summary Packs the compiled harness server, the plugins, the built client page
 * and the pinned Bubblewrap into `desktop/pack` (one-way door 4).
 *
 * The pack carries our compiled ES modules only: every `.js` file must still
 * have its TypeScript source and be fresher than it; UI builds, source maps,
 * declarations, `src`, `tests`, `.env` files and the `dummy` and `creator`
 * plugins never travel. Non-build files a plugin names in its manifest `files`
 * (its `skills/` folder, a notice file) travel beside its build. The built page
 * is accepted only when its build-time stamp (`build/client/source-stamp.json`,
 * commit and content hash of its sources) matches the present sources and
 * commit. `pack/pack.json` holds the content id (`sha256` of every packed file)
 * and the version of the root `package.json`.
 *
 * The manifests under `pack/server` are generated from the repository
 * manifests: the root manifest lists the root dependencies the packed code
 * imports plus the three pinned desktop dependencies (`node-pty`
 * `1.2.0-beta.19`, `@anthropic-ai/claude-agent-sdk` `0.3.358` and
 * `@decaf-ts/for-os`), every plugin manifest drops its dev and peer
 * dependencies and keeps its own dependencies (and its `files` list).
 * `desktop/server/package-lock.json` must match the generated manifests;
 * `--write-lock` writes it again with `npm install --package-lock-only` in an
 * empty user configuration, seeded with the locked versions of the root
 * `package-lock.json`, so the versions that ship are the ones the repository
 * runs.
 *
 * Bubblewrap comes from the address pinned in `desktop/runtime.json`: the
 * package is checked against its SHA-256 and unpacked to
 * `pack/bubblewrap/bwrap`, with its licence (`COPYING`), the Debian copyright
 * file and its three pinned source files beside it.
 *
 * Packages of ours whose `node_modules` build is ahead of the registry are
 * listed under `carried` in `desktop/runtime.json`, each with a one-line
 * reason. They are copied from `node_modules` as npm publishes them (their
 * `files`, licence included, without source maps, declarations, CommonJS/type
 * builds, `dist`, nested `node_modules` or `.env` files) into
 * `pack/server/carried/<folder>` as workspaces, so the lock and `npm ci` use
 * that copy until the registry publishes the same code. Every other
 * `@decaf-ts/*` package the pack takes from the registry is compared file by
 * file (compiled `.js`/`.cjs`/`.mjs`) against the tarball of the pack lock
 * and refused when it differs without a `carried` entry; a `carried` entry
 * whose build matches the registry tarball is refused as no longer needed.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { isBuiltin } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import {
  clientCommit,
  clientSourceHash,
  readClientStamp,
} from "../../bin/client-source-stamp.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = resolve(HERE, "..", "..");

/** Plugins left out of the package (plan, Out of scope). */
const EXCLUDED_PLUGINS = new Set(["dummy", "creator"]);

/** Pins the packed root manifest carries as normal dependencies. */
const PINNED_DEPENDENCIES = Object.freeze({
  "node-pty": "1.2.0-beta.19",
  "@anthropic-ai/claude-agent-sdk": "0.3.358",
  "@decaf-ts/for-os": "^1.2.0",
});

/** Root dependencies that belong to the browser page only and never travel in the pack. */
const FRONTEND_ONLY_DEPENDENCY =
  /^@angular\/|^@decaf-ts\/for-angular$|^@ionic\/angular$|^@ngx-translate\/|^@xterm\/|^(?:interactjs|ionicons|zone\.js|@bwip-js\/browser)$/;

/**
 * Optional peers the packed server loads from `@decaf-ts/integrations` (its
 * blob store factory imports every provider statically): they live in the root
 * devDependencies of the repository and travel as normal dependencies of the
 * pack.
 */
const SERVER_DEV_DEPENDENCIES = [
  "@aws-sdk/client-s3",
  "@aws-sdk/s3-request-presigner",
  "@azure/identity",
  "@azure/storage-blob",
  "@google-cloud/storage",
];

/** Command printed when the committed lock does not match the manifests. */
const WRITE_LOCK_COMMAND = "node desktop/scripts/pack.mjs --write-lock";

const SOURCE_EXTENSIONS = [".ts", ".mts", ".cts", ".tsx"];
const COMPILED_EXTENSIONS = new Set([".js", ".mjs", ".cjs"]);

/** Workspace folder under `pack/server` that holds the carried packages. */
const CARRIED_WORKSPACE_DIR = "carried";

/**
 * @description Whether a relative path holds a UI build or UI source
 * @param {string} rel path with `/` separators.
 * @return {boolean} true when one segment is `ui`.
 * @function isUiPath
 */
function isUiPath(rel) {
  return rel.split("/").includes("ui");
}

/**
 * @description Whether a source file takes part in the backend build
 * @param {string} rel path of the file under `src`, with `/` separators.
 * @return {boolean} true for TypeScript sources outside `ui`, declarations and specs.
 * @function isBuildSource
 */
function isBuildSource(rel, pluginSource = false) {
  if (!rel.endsWith(".ts") || rel.endsWith(".d.ts")) return false;
  if (/\.(spec|test)\.ts$/.test(rel)) return false;
  if (isUiPath(rel)) return false;
  if (pluginSource) return true;
  return rel === "index.ts" || rel.startsWith("backend/") || rel.startsWith("shared/");
}

/**
 * @description Walks a folder recursively and returns every regular file
 * @param {string} dir folder to walk; absent folders return nothing.
 * @param {string} [prefix] relative prefix used while recursing.
 * @return {string[]} file paths relative to `dir`, with `/` separators.
 * @function walkFiles
 */
function walkFiles(dir, prefix = "") {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const abs = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(abs, rel));
    } else if (entry.isFile()) {
      out.push(rel);
    }
  }
  return out.sort();
}

/**
 * @description Maps a built `.js` path to its TypeScript source path
 * @param {string} rel relative path of the compiled file.
 * @param {string} sourceRoot folder holding `src` of that package.
 * @return {string | undefined} the existing source path, or undefined.
 * @function sourceForCompiled
 */
function sourceForCompiled(rel, sourceRoot) {
  const ext = rel.slice(rel.lastIndexOf("."));
  if (!COMPILED_EXTENSIONS.has(ext)) return undefined;
  const base = rel.slice(0, -ext.length);
  for (const sourceExt of SOURCE_EXTENSIONS) {
    const candidate = join(sourceRoot, `${base}${sourceExt}`);
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

/**
 * @description Whether a source file replaced by a build is older than that build
 * @param {string} source source file.
 * @param {string} built built file.
 * @return {boolean} true when the source is newer than the build.
 * @function isSourceNewer
 */
function isSourceNewer(source, built) {
  return statSync(source).mtimeMs > statSync(built).mtimeMs;
}

/**
 * @description Hash of a file with SHA-256
 * @param {string} file file to hash.
 * @return {string} lowercase hex digest.
 * @function sha256File
 */
export function sha256File(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

/**
 * @description Reads the runtime pins of `desktop/runtime.json`
 * @param {string} root repository root.
 * @return {object} the parsed pins.
 * @function readRuntimePins
 */
export function readRuntimePins(root) {
  const file = join(root, "desktop", "runtime.json");
  if (!existsSync(file)) {
    throw new Error(`the runtime pins are missing: ${relative(root, file)}`);
  }
  return JSON.parse(readFileSync(file, "utf8"));
}

/**
 * @description Reads the packages the pack carries ahead of the registry
 * @summary Each entry names a package and gives a one-line reason; the list
 * lives under `carried` in `desktop/runtime.json`.
 * @param {object} runtime parsed runtime pins.
 * @return {Array<{name:string,reason:string}>} carried entries, sorted by name.
 * @throws {Error} when an entry has no name or no one-line reason, or repeats a name.
 * @function carriedPackages
 */
export function carriedPackages(runtime) {
  const list = runtime?.carried ?? [];
  if (!Array.isArray(list)) {
    throw new Error('desktop/runtime.json "carried" must be a list');
  }
  const seen = new Set();
  const entries = [];
  for (const raw of list) {
    if (!raw || typeof raw.name !== "string" || raw.name.trim().length === 0) {
      throw new Error('desktop/runtime.json "carried" entry needs a package name');
    }
    const name = raw.name.trim();
    const reason = typeof raw.reason === "string" ? raw.reason.trim() : "";
    if (!reason) throw new Error(`carried package ${name} needs a one-line reason in desktop/runtime.json`);
    if (/\r|\n/.test(reason)) {
      throw new Error(`carried package ${name} reason in desktop/runtime.json must be one line`);
    }
    if (seen.has(name)) throw new Error(`carried package ${name} is listed twice in desktop/runtime.json`);
    seen.add(name);
    entries.push({ name, reason });
  }
  return entries.sort((left, right) => left.name.localeCompare(right.name));
}

function carriedFolder(name) {
  return name.replace(/^@/, "").replace(/\//g, "__");
}

function carriedWorkspaces(root, runtime) {
  return carriedPackages(runtime).map((entry) => {
    const dir = join(root, "node_modules", entry.name);
    const manifestPath = join(dir, "package.json");
    if (!existsSync(manifestPath)) {
      throw new Error(
        `carried package ${entry.name} is not installed in node_modules of ${root}`
      );
    }
    return {
      ...entry,
      folder: carriedFolder(entry.name),
      dir,
      manifest: readJson(manifestPath),
    };
  });
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

function sortedObject(value) {
  const out = {};
  for (const key of Object.keys(value ?? {}).sort()) out[key] = value[key];
  return out;
}

function sameDependencies(left, right) {
  return JSON.stringify(sortedObject(left)) === JSON.stringify(sortedObject(right));
}

function resolveEsmTarget(value) {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return undefined;
  for (const key of ["import", "default", "require"]) {
    if (key in value) {
      const target = resolveEsmTarget(value[key]);
      if (target) return target;
    }
  }
  return undefined;
}

function esmExports(exportsField) {
  const out = {};
  for (const key of Object.keys(exportsField ?? {})) {
    const target = resolveEsmTarget(exportsField[key]);
    if (target) out[key] = target;
  }
  return out;
}

/**
 * @description Discovers the plugins that travel in the pack
 * @param {string} root repository root.
 * @return {Array<{folder:string,name:string,version:string,manifest:object,buildDir:string,sourceRoot:string}>}
 *   each packed plugin, sorted by folder name.
 * @function packedPlugins
 */
export function packedPlugins(root) {
  const pluginsRoot = join(root, "plugins");
  if (!existsSync(pluginsRoot)) return [];
  const plugins = [];
  for (const folder of readdirSync(pluginsRoot).sort()) {
    if (EXCLUDED_PLUGINS.has(folder)) continue;
    const manifestPath = join(pluginsRoot, folder, "package.json");
    if (!existsSync(manifestPath)) continue;
    const manifest = readJson(manifestPath);
    const entry = manifest?.decaf?.plugin?.entry ?? manifest?.main ?? "./lib/esm/index.js";
    plugins.push({
      folder,
      name: manifest.name,
      version: manifest.version,
      manifest,
      entry,
      buildDir: join(pluginsRoot, folder, dirname(entry)),
      sourceRoot: join(pluginsRoot, folder, "src"),
      packageDir: join(pluginsRoot, folder),
    });
  }
  return plugins;
}

/**
 * @description Validates that every build the pack needs exists and is fresh
 * @param {string} root repository root.
 * @param {ReturnType<typeof packedPlugins>} plugins the packed plugins.
 * @return {string[]} human-readable problems; empty when every build is fresh.
 * @function buildProblems
 */
export function buildProblems(root, plugins) {
  const problems = [];

  const checkTree = (label, sourceRoot, buildRoot, entryLabel, pluginSource = false) => {
    if (!existsSync(join(buildRoot, entryLabel))) {
      problems.push(`${label} is not built: missing ${relative(root, join(buildRoot, entryLabel))}`);
      return;
    }
    for (const rel of walkFiles(sourceRoot)) {
      if (!isBuildSource(rel, pluginSource)) continue;
      const base = rel.slice(0, -SOURCE_EXTENSIONS.find((ext) => rel.endsWith(ext)).length);
      const built = join(buildRoot, `${base}.js`);
      const source = join(sourceRoot, rel);
      if (!existsSync(built)) {
        problems.push(`${label} is older than its source: missing ${relative(root, built)} for ${relative(root, source)}`);
      } else if (isSourceNewer(source, built)) {
        problems.push(`${label} is older than its source: ${relative(root, source)}`);
      }
    }
  };

  checkTree("the server build (lib/esm)", join(root, "src"), join(root, "lib", "esm"), "index.js");
  checkTree(
    "the plugin SDK build (harness-plugin-sdk/lib/esm)",
    join(root, "harness-plugin-sdk", "src"),
    join(root, "harness-plugin-sdk", "lib", "esm"),
    "index.js"
  );

  for (const plugin of plugins) {
    const entryFile = join(plugin.packageDir, plugin.entry);
    checkTree(
      `plugin ${plugin.folder} (${plugin.name})`,
      plugin.sourceRoot,
      plugin.buildDir,
      relative(plugin.buildDir, entryFile),
      true
    );
  }

  const pageDir = join(root, "build", "client", "browser");
  const pageIndex = join(pageDir, "index.html");
  if (!existsSync(pageIndex)) {
    problems.push("the client page is not built: missing build/client/browser/index.html");
  } else {
    const stamp = readClientStamp(root);
    if (!stamp || typeof stamp.hash !== "string") {
      problems.push(
        "the client page has no source stamp: rebuild it with npm run build:client"
      );
    } else {
      if (stamp.hash !== clientSourceHash(root)) {
        problems.push(
          "the client page is older than its source: its sources changed after it was built; rebuild it with npm run build:client"
        );
      }
      const head = clientCommit(root);
      if (stamp.commit && head && stamp.commit !== head) {
        problems.push(
          `the client page was built on another commit (${String(stamp.commit).slice(0, 12)}, the checkout is ${head.slice(0, 12)}): rebuild it with npm run build:client`
        );
      }
    }
  }
  return problems;
}

/**
 * @description Lists the compiled files that travel from one build folder
 * @param {string} buildDir compiled output folder.
 * @param {string} sourceRoot matching `src` folder.
 * @return {string[]} relative paths inside the package, with `/` separators.
 * @function compiledFiles
 */
export function compiledFiles(buildDir, sourceRoot) {
  const files = [];
  for (const rel of walkFiles(buildDir)) {
    if (!COMPILED_EXTENSIONS.has(rel.slice(rel.lastIndexOf(".")))) continue;
    if (isUiPath(rel)) continue;
    if (rel.split("/").some((segment) => segment.startsWith("."))) continue;
    const source = sourceForCompiled(rel, sourceRoot);
    if (!source) continue;
    const sourceRel = relative(sourceRoot, source).split(sep).join("/");
    if (isUiPath(sourceRel)) continue;
    files.push(rel);
  }
  return files;
}

function trimmedRootManifest(root, dependencies, carried = []) {
  const manifest = readJson(join(root, "package.json"));
  const exportsField = esmExports(manifest.exports);
  const out = {
    name: manifest.name,
    version: manifest.version,
    private: true,
    type: manifest.type ?? "module",
  };
  if (exportsField["."]) out.main = exportsField["."];
  if (Object.keys(exportsField).length) out.exports = exportsField;
  out.workspaces = [
    "harness-plugin-sdk",
    "plugins/*",
    ...(carried.length ? [`${CARRIED_WORKSPACE_DIR}/*`] : []),
  ];
  if (manifest.engines) out.engines = manifest.engines;
  out.dependencies = sortedObject(dependencies);
  if (manifest.license) out.license = manifest.license;
  return out;
}

function trimmedPluginManifest(plugin) {
  const source = plugin.manifest;
  const out = {
    name: source.name,
    version: source.version,
  };
  if (source.type) out.type = source.type;
  if (source.main) out.main = source.main;
  if (source.module) out.module = source.module;
  const exportsField = esmExports(source.exports);
  if (Object.keys(exportsField).length) out.exports = exportsField;
  if (Array.isArray(source.files)) out.files = [...source.files];
  if (source.decaf) out.decaf = source.decaf;
  if (source.dependencies && Object.keys(source.dependencies).length) {
    out.dependencies = sortedObject(source.dependencies);
  }
  if (source.engines) out.engines = source.engines;
  if (source.license) out.license = source.license;
  return out;
}

function trimmedSdkManifest(root) {
  const manifest = readJson(join(root, "harness-plugin-sdk", "package.json"));
  const out = {
    name: manifest.name,
    version: manifest.version,
  };
  if (manifest.type) out.type = manifest.type;
  const exportsField = esmExports(manifest.exports);
  if (exportsField["."]) out.main = exportsField["."];
  if (Object.keys(exportsField).length) out.exports = exportsField;
  if (manifest.dependencies && Object.keys(manifest.dependencies).length) {
    out.dependencies = sortedObject(manifest.dependencies);
  }
  if (manifest.engines) out.engines = manifest.engines;
  if (manifest.license) out.license = manifest.license;
  return out;
}

function trimmedCarriedManifest(manifest) {
  const out = {
    name: manifest.name,
    version: manifest.version,
  };
  if (manifest.type) out.type = manifest.type;
  if (manifest.main) out.main = manifest.main;
  if (manifest.module) out.module = manifest.module;
  const exportsField = esmExports(manifest.exports);
  if (exportsField["."]) out.main = exportsField["."];
  if (Object.keys(exportsField).length) out.exports = exportsField;
  if (manifest.bin) out.bin = manifest.bin;
  if (manifest.dependencies && Object.keys(manifest.dependencies).length) {
    out.dependencies = sortedObject(manifest.dependencies);
  }
  if (manifest.engines) out.engines = manifest.engines;
  if (manifest.license) out.license = manifest.license;
  return out;
}

function packageNameOf(specifier) {
  if (specifier.startsWith("@")) return specifier.split("/").slice(0, 2).join("/");
  return specifier.split("/")[0];
}

function importsOfSource(source) {
  const info = ts.preProcessFile(source, true, true);
  return info.importedFiles.map((entry) => entry.fileName);
}

/**
 * @description Collects every bare package imported by files that travel in the pack
 * @param {object} options packed file list.
 * @param {string} options.root repository root.
 * @param {Array<{rel:string,abs:string}>} options.files files whose imports are read.
 * @param {Set<string>} options.workspaceNames names carried as workspaces.
 * @return {Map<string, Set<string>>} package name to the files importing it.
 * @function collectImports
 */
export function collectImports({ root, files, workspaceNames }) {
  const imported = new Map();
  for (const file of files) {
    const text = readFileSync(file.abs, "utf8");
    for (const specifier of importsOfSource(text)) {
      if (!specifier || specifier.startsWith(".") || specifier.startsWith("/")) continue;
      if (isBuiltin(specifier)) continue;
      const name = packageNameOf(specifier);
      if (workspaceNames.has(name)) continue;
      if (!imported.has(name)) imported.set(name, new Set());
      imported.get(name).add(relative(root, file.abs).split(sep).join("/"));
    }
  }
  return imported;
}

function resolveDependencyRange(name, root, rootManifest, plugins, sdkManifest, rootLock) {
  if (Object.prototype.hasOwnProperty.call(PINNED_DEPENDENCIES, name)) {
    return PINNED_DEPENDENCIES[name];
  }
  if (rootManifest.dependencies?.[name]) return rootManifest.dependencies[name];
  const ranges = new Set();
  for (const plugin of plugins) {
    const range = plugin.manifest.dependencies?.[name];
    if (range) ranges.add(range);
  }
  const sdkRange = sdkManifest.dependencies?.[name];
  if (sdkRange) ranges.add(sdkRange);
  if (ranges.size === 1) return [...ranges][0];
  if (ranges.size > 1) {
    throw new Error(
      `conflicting dependency ranges for ${name}: ${[...ranges].sort().join(", ")}`
    );
  }
  if (rootManifest.devDependencies?.[name]) return rootManifest.devDependencies[name];
  if (rootManifest.peerDependencies?.[name]) return rootManifest.peerDependencies[name];
  const locked = rootLock?.packages?.[`node_modules/${name}`]?.version;
  if (locked) return locked;
  if (typeof rootManifest.overrides?.[name] === "string") {
    return rootManifest.overrides[name];
  }
  throw new Error(`no version is known for imported package ${name}`);
}

function lockPackageNames(lock) {
  const names = new Set();
  for (const key of Object.keys(lock.packages ?? {})) {
    if (!key) continue;
    const marker = "node_modules/";
    const index = key.lastIndexOf(marker);
    if (index < 0) continue;
    names.add(packageNameOf(key.slice(index + marker.length)));
  }
  return names;
}

/**
 * @description Manifest keys of the generated pack, as the lock names them
 * @param {object} options generated manifests.
 * @return {Array<{key:string,manifest:object}>} root, SDK and plugin manifests.
 * @function manifestEntries
 */
function manifestEntries({ rootManifest, sdkManifest, plugins, carried = [] }) {
  return [
    { key: "", manifest: rootManifest },
    { key: "harness-plugin-sdk", manifest: sdkManifest },
    ...plugins.map((plugin) => ({
      key: `plugins/${plugin.folder}`,
      manifest: trimmedPluginManifest(plugin),
    })),
    ...carried.map((item) => ({
      key: `${CARRIED_WORKSPACE_DIR}/${item.folder}`,
      manifest: trimmedCarriedManifest(item.manifest),
    })),
  ];
}

/**
 * @description Validates the committed lock against the generated manifests
 * @summary Every workspace manifest must appear in the lock with its version
 * and dependencies, every package entry must carry an integrity hash, every
 * bare import must be named by a package or workspace of the lock, and the
 * lock may hold no Angular package (`@angular/*` or `@decaf-ts/for-angular`).
 * @param {object} options lock and manifests to compare.
 * @return {string[]} problems found; empty when the lock is valid.
 * @function lockProblems
 */
export function lockProblems({ lock, rootManifest, sdkManifest, plugins, carried = [], imported }) {
  const problems = [];
  if (!lock || typeof lock !== "object" || !lock.packages) {
    return ["the lock has no packages table"];
  }
  const packages = lock.packages;
  for (const entry of manifestEntries({ rootManifest, sdkManifest, plugins, carried })) {
    const lockEntry = packages[entry.key];
    const label = entry.key === "" ? "the root manifest" : entry.key;
    if (!lockEntry) {
      problems.push(`the lock has no entry for ${label}`);
      continue;
    }
    if (lockEntry.version !== entry.manifest.version) {
      problems.push(
        `the lock has ${label} at ${lockEntry.version}, the manifest is ${entry.manifest.version}`
      );
    }
    if (!sameDependencies(lockEntry.dependencies, entry.manifest.dependencies)) {
      problems.push(`the lock dependencies of ${label} do not match the manifest`);
    }
  }
  for (const item of carried) {
    const lockEntry = packages[`node_modules/${item.name}`];
    if (
      !lockEntry ||
      lockEntry.link !== true ||
      lockEntry.resolved !== `${CARRIED_WORKSPACE_DIR}/${item.folder}`
    ) {
      problems.push(
        `the lock does not link carried workspace ${item.name} at ${CARRIED_WORKSPACE_DIR}/${item.folder}`
      );
    }
  }
  const workspaceKeys = new Set(
    manifestEntries({ rootManifest, sdkManifest, plugins, carried }).map((entry) => entry.key)
  );
  for (const [key, entry] of Object.entries(packages)) {
    if (!key || workspaceKeys.has(key) || entry?.link === true) continue;
    if (typeof entry?.integrity !== "string" || entry.integrity.length === 0) {
      problems.push(`the lock entry ${key} has no integrity hash`);
    }
  }
  const locked = lockPackageNames(lock);
  for (const [name, files] of [...imported].sort(([a], [b]) => a.localeCompare(b))) {
    if (!locked.has(name)) {
      problems.push(
        `import of ${name} in ${[...files][0]} has no owner in the pack lock`
      );
    }
  }
  for (const name of locked) {
    if (name.startsWith("@angular/") || name === "@decaf-ts/for-angular") {
      problems.push(`the lock carries Angular package ${name}`);
    }
  }
  return problems;
}

/**
 * @description Downloads one pinned file into the cache after checking its SHA-256
 * @summary A cached file is reused only when its digest still matches the pin;
 * a mismatch deletes the cached file and throws, naming the file and both
 * digests. A missing file is fetched from its pinned URL and verified before
 * it is written to the cache.
 * @param {{file:string,url:string,sha256:string}} entry pinned download.
 * @param {string} cacheDir folder holding the downloads.
 * @return {Promise<string>} path of the checked file in the cache.
 * @throws {Error} when the download fails or its checksum differs from the pin.
 * @function fetchPinned
 */
export async function fetchPinned(entry, cacheDir) {
  mkdirSync(cacheDir, { recursive: true });
  const cached = join(cacheDir, entry.file);
  if (existsSync(cached)) {
    const actual = sha256File(cached);
    if (actual === entry.sha256) return cached;
    rmSync(cached, { force: true });
    throw new Error(
      `checksum of ${entry.file} is ${actual}, expected ${entry.sha256}`
    );
  }
  let response;
  try {
    response = await fetch(entry.url);
  } catch (error) {
    throw new Error(
      `could not download ${entry.file} from ${entry.url}: ${error.message}`,
      { cause: error }
    );
  }
  if (!response.ok) {
    throw new Error(`could not download ${entry.file} from ${entry.url}: HTTP ${response.status}`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== entry.sha256) {
    throw new Error(
      `checksum of ${entry.file} is ${actual}, expected ${entry.sha256}`
    );
  }
  writeFileSync(cached, bytes);
  return cached;
}

function registryPackageName(key) {
  const marker = "node_modules/";
  const index = key.lastIndexOf(marker);
  if (index < 0) return undefined;
  return packageNameOf(key.slice(index + marker.length));
}

function findRegistryReference(lock, name) {
  const packages = lock?.packages ?? {};
  const preferred = `node_modules/${name}`;
  const keys = Object.keys(packages).filter((key) => {
    if (key !== preferred && registryPackageName(key) !== name) return false;
    const entry = packages[key];
    return (
      entry &&
      entry.link !== true &&
      typeof entry.resolved === "string" &&
      typeof entry.integrity === "string"
    );
  });
  const key = keys.includes(preferred) ? preferred : keys[0];
  if (!key) return undefined;
  return { key, entry: packages[key] };
}

function compiledFilesHash(dir) {
  const hash = createHash("sha256");
  const files = walkFiles(dir)
    .filter((rel) => !rel.split("/").includes("node_modules"))
    .filter((rel) => /\.(js|cjs|mjs)$/.test(rel))
    .sort();
  for (const rel of files) {
    hash.update(rel);
    hash.update("\0");
    hash.update(readFileSync(join(dir, rel)));
    hash.update("\0");
  }
  return hash.digest("hex");
}

function integrityMatches(bytes, integrity) {
  const dash = integrity.indexOf("-");
  if (dash <= 0) return false;
  const algorithm = integrity.slice(0, dash);
  const expected = integrity.slice(dash + 1);
  try {
    return createHash(algorithm).update(bytes).digest("base64") === expected;
  } catch {
    return false;
  }
}

async function registryTarball(name, entry, cacheDir) {
  const dir = join(cacheDir, "registry");
  mkdirSync(dir, { recursive: true });
  const file = join(
    dir,
    `${name.replace(/^@/, "").replace(/\//g, "-")}-${entry.version}.tgz`
  );
  if (existsSync(file)) {
    const cachedBytes = readFileSync(file);
    if (integrityMatches(cachedBytes, entry.integrity)) return file;
    rmSync(file, { force: true });
  }
  let bytes;
  if (entry.resolved.startsWith("file:")) {
    bytes = readFileSync(fileURLToPath(entry.resolved));
  } else {
    let response;
    try {
      response = await fetch(entry.resolved);
    } catch (error) {
      throw new Error(
        `could not download the registry tarball of ${name}@${entry.version}: ${error.message}`,
        { cause: error }
      );
    }
    if (!response.ok) {
      throw new Error(
        `could not download the registry tarball of ${name}@${entry.version}: HTTP ${response.status}`
      );
    }
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (!integrityMatches(bytes, entry.integrity)) {
    throw new Error(
      `checksum of the registry tarball of ${name}@${entry.version} does not match the lock`
    );
  }
  writeFileSync(file, bytes);
  return file;
}

function tarballCompiledHash(tarPath, cacheDir, hashCache) {
  if (hashCache.has(tarPath)) return hashCache.get(tarPath);
  const extract = mkdtempSync(join(cacheDir, "registry-extract-"));
  try {
    runChecked("tar", ["-xzf", tarPath, "-C", extract]);
    const roots = readdirSync(extract, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    const rootName = roots.includes("package") ? "package" : roots[0];
    if (!rootName) throw new Error(`the tarball ${tarPath} has no package folder`);
    const digest = compiledFilesHash(join(extract, rootName));
    hashCache.set(tarPath, digest);
    return digest;
  } finally {
    rmSync(extract, { recursive: true, force: true });
  }
}

async function compareInstalledToRegistry(name, reference, root, cacheDir, hashCache) {
  const installedDir = existsSync(join(root, reference.key))
    ? join(root, reference.key)
    : join(root, "node_modules", name);
  if (!existsSync(join(installedDir, "package.json"))) {
    return { differs: true, reason: "not installed in node_modules" };
  }
  const installed = readJson(join(installedDir, "package.json"));
  if (installed.version !== reference.entry.version) {
    return {
      differs: true,
      reason: `installed version ${installed.version}, lock ${reference.entry.version}`,
    };
  }
  const tarPath = await registryTarball(name, reference.entry, cacheDir);
  const registryHash = tarballCompiledHash(tarPath, cacheDir, hashCache);
  if (compiledFilesHash(installedDir) !== registryHash) {
    return {
      differs: true,
      reason: `compiled files differ from the registry tarball of ${reference.entry.version}`,
    };
  }
  return { differs: false, reason: "matches the registry tarball" };
}

async function carriedRegistryProblems({ root, runtime, rootLock, lock, cacheDir }) {
  const problems = [];
  const carried = carriedPackages(runtime);
  const carriedNames = new Set(carried.map((entry) => entry.name));
  const hashCache = new Map();
  const checked = new Set();
  for (const [key, entry] of Object.entries(lock.packages ?? {})) {
    if (!key.includes("node_modules/") || entry?.link === true) continue;
    const name = registryPackageName(key);
    if (!name || !name.startsWith("@decaf-ts/") || checked.has(name)) continue;
    checked.add(name);
    if (carriedNames.has(name)) continue;
    // The version that ships is the one of the pack lock, never the root lock.
    const reference = { key, entry };
    const comparison = await compareInstalledToRegistry(
      name,
      reference,
      root,
      cacheDir,
      hashCache
    );
    if (comparison.differs) {
      problems.push(
        `node_modules/${name} is not the code of the registry tarball of the lock (${comparison.reason}); add ${name} to "carried" in desktop/runtime.json with a reason`
      );
    }
  }
  for (const entry of carried) {
    const reference = findRegistryReference(rootLock, entry.name);
    if (!reference) {
      problems.push(
        `carried package ${entry.name} has no registry tarball in package-lock.json to compare against; cannot tell whether it is still needed`
      );
      continue;
    }
    const comparison = await compareInstalledToRegistry(
      entry.name,
      reference,
      root,
      cacheDir,
      hashCache
    );
    if (!comparison.differs) {
      problems.push(
        `carried package ${entry.name} matches the registry tarball of ${reference.entry.version}; remove it from "carried" in desktop/runtime.json (no longer needed)`
      );
    }
  }
  return problems;
}

function runChecked(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: "utf8", ...options });
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed: ${(result.stderr || result.stdout || "").trim()}`
    );
  }
  return result.stdout ?? "";
}

async function prepareBubblewrap(runtime, cacheDir, outDir) {
  const pins = runtime.bubblewrap;
  if (!pins) throw new Error("desktop/runtime.json has no bubblewrap pins");
  const deb = await fetchPinned(
    { file: pins.file, url: pins.url, sha256: pins.sha256 },
    cacheDir
  );
  const sources = [];
  for (const source of pins.sources ?? []) {
    sources.push({
      file: source.file,
      path: await fetchPinned(source, cacheDir),
    });
  }
  const extract = mkdtempSync(join(cacheDir, "bwrap-extract-"));
  try {
    runChecked("dpkg-deb", ["-x", deb, extract]);
    const binary = join(extract, pins.binary ?? "usr/bin/bwrap");
    if (!existsSync(binary)) {
      throw new Error(`the Bubblewrap package has no ${pins.binary ?? "usr/bin/bwrap"}`);
    }
    const copyright = join(extract, "usr", "share", "doc", "bubblewrap", "copyright");
    if (!existsSync(copyright)) {
      throw new Error("the Bubblewrap package has no copyright file");
    }
    const orig = sources.find((source) => source.file.includes(".orig.tar"));
    if (!orig) throw new Error("desktop/runtime.json lists no Bubblewrap source tarball");
    const listing = runChecked("tar", ["-tJf", orig.path]);
    const copying = listing
      .split("\n")
      .map((line) => line.trim())
      .find((line) => /(^|\/)COPYING$/.test(line));
    if (!copying) throw new Error("the Bubblewrap source tarball has no COPYING file");
    const license = runChecked("tar", ["-xJf", orig.path, "-O", copying], {
      maxBuffer: 1024 * 1024,
    });

    const dest = join(outDir, "bubblewrap");
    mkdirSync(dest, { recursive: true });
    copyFileSync(binary, join(dest, "bwrap"));
    chmodSync(join(dest, "bwrap"), 0o755);
    writeFileSync(join(dest, "COPYING"), license);
    copyFileSync(copyright, join(dest, "copyright"));
    for (const source of sources) {
      copyFileSync(source.path, join(dest, source.file));
    }
    return sources.map((source) => source.file);
  } finally {
    rmSync(extract, { recursive: true, force: true });
  }
}

function copyCompiledTree(buildDir, sourceRoot, destDir) {
  let count = 0;
  for (const rel of compiledFiles(buildDir, sourceRoot)) {
    const destination = join(destDir, rel);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(join(buildDir, rel), destination);
    count += 1;
  }
  return count;
}

function copyClient(root, destDir) {
  const pageDir = join(root, "build", "client", "browser");
  let count = 0;
  for (const rel of walkFiles(pageDir)) {
    if (rel.endsWith(".map") || rel.endsWith(".d.ts")) continue;
    const destination = join(destDir, rel);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(join(pageDir, rel), destination);
    count += 1;
  }
  return count;
}

function globToRegExp(pattern) {
  const segments = pattern.split("/").map((segment) => {
    if (segment === "**") return "(?:.*)";
    return segment
      .split("*")
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
      .join("[^/]*");
  });
  return new RegExp(`^${segments.join("/")}$`);
}

/**
 * @description Lists the files npm would publish for one carried or plugin package
 * @summary Keeps `package.json`, the root licence and readme files (unless
 * `licenseFiles` is false) and every file matched by the manifest `files`
 * list; drops source maps, declaration files (`.d.ts`, `.d.cts`, `.d.mts`),
 * the CommonJS and type builds (`lib/cjs`, `lib/types`), the bundled `dist`
 * output, nested `node_modules` folders and `.env` files.
 * @param {string} dir package folder.
 * @param {object} manifest package manifest.
 * @param {{licenseFiles?: boolean}} [options] extra knobs.
 * @return {string[]} relative paths, sorted.
 * @function publishFiles
 */
export function publishFiles(dir, manifest, options = {}) {
  const all = walkFiles(dir).filter((rel) => !rel.split("/").includes("node_modules"));
  const included = new Set(["package.json"]);
  const includes = [];
  const excludes = [];
  for (const raw of Array.isArray(manifest?.files) ? manifest.files : []) {
    if (typeof raw !== "string") continue;
    const negate = raw.startsWith("!");
    const pattern = (negate ? raw.slice(1) : raw)
      .replace(/^\.\//, "")
      .replace(/\/+$/, "");
    if (!pattern) continue;
    (negate ? excludes : includes).push(pattern);
  }
  for (const pattern of includes) {
    if (!pattern.includes("*")) {
      const target = join(dir, pattern);
      if (existsSync(target) && statSync(target).isDirectory()) {
        for (const rel of all) {
          if (rel === pattern || rel.startsWith(`${pattern}/`)) included.add(rel);
        }
      } else if (all.includes(pattern)) {
        included.add(pattern);
      }
      continue;
    }
    const matcher = globToRegExp(pattern);
    for (const rel of all) if (matcher.test(rel)) included.add(rel);
  }
  if (options.licenseFiles !== false) {
    for (const rel of all) {
      if (!rel.includes("/") && /^(readme|license|licence|copying|notice)(\.|$)/i.test(rel)) {
        included.add(rel);
      }
    }
  }
  for (const pattern of excludes) {
    if (!pattern.includes("*")) {
      for (const rel of [...included]) {
        if (rel === pattern || rel.startsWith(`${pattern}/`)) included.delete(rel);
      }
      continue;
    }
    const matcher = globToRegExp(pattern);
    for (const rel of [...included]) if (matcher.test(rel)) included.delete(rel);
  }
  const droppedTops = new Set(["lib/cjs", "lib/types", "dist"]);
  return [...included]
    .filter((rel) => !rel.endsWith(".map"))
    .filter((rel) => !/\.d\.(ts|cts|mts)$/.test(rel))
    .filter((rel) => ![...droppedTops].some((top) => rel === top || rel.startsWith(`${top}/`)))
    .filter((rel) => !rel.split("/").some((segment) => segment === ".env" || segment.startsWith(".env.")))
    .filter((rel) => !rel.split("/").includes("node_modules"))
    .sort();
}

/**
 * @description Lists the non-build files a plugin names in its manifest `files`
 * @summary Plugins read these at run time (their `skills/` folder, a notice
 * file). The build folder travels through {@link compiledFiles}, not here.
 * @param {object} plugin entry of {@link packedPlugins}.
 * @return {string[]} relative paths inside the plugin package, sorted.
 * @function pluginRuntimeFiles
 */
export function pluginRuntimeFiles(plugin) {
  const buildTop = relative(plugin.packageDir, plugin.buildDir).split(sep)[0];
  const skip = new Set([buildTop, "src", "tests", "workdocs", "node_modules"]);
  return publishFiles(plugin.packageDir, plugin.manifest, { licenseFiles: false })
    .filter((rel) => rel !== "package.json")
    .filter((rel) => !skip.has(rel.split("/")[0]));
}

function copyCarriedPackage(item, destDir) {
  let count = 0;
  for (const rel of publishFiles(item.dir, item.manifest)) {
    if (rel === "package.json") continue;
    const destination = join(destDir, rel);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(join(item.dir, rel), destination);
    count += 1;
  }
  return count;
}

/**
 * @description Computes the content id of a pack folder
 * @summary SHA-256 over every file path and its bytes, sorted by path; the
 * `pack.json` file itself is left out.
 * @param {string} packDir folder holding the pack.
 * @return {string} lowercase hex digest.
 * @function computePackId
 */
export function computePackId(packDir) {
  const hash = createHash("sha256");
  for (const rel of walkFiles(packDir)) {
    if (rel === "pack.json") continue;
    hash.update(`${rel}\0`);
    hash.update(readFileSync(join(packDir, rel)));
    hash.update("\0");
  }
  return hash.digest("hex");
}

function sdkPaths(root) {
  return {
    packageDir: join(root, "harness-plugin-sdk"),
    sourceRoot: join(root, "harness-plugin-sdk", "src"),
    buildDir: join(root, "harness-plugin-sdk", "lib", "esm"),
  };
}

function computedPackFiles(root, plugins) {
  const files = [];
  const rootBuild = join(root, "lib", "esm");
  for (const rel of compiledFiles(rootBuild, join(root, "src"))) {
    files.push({ rel: `lib/esm/${rel}`, abs: join(rootBuild, rel) });
  }
  const sdk = sdkPaths(root);
  for (const rel of compiledFiles(sdk.buildDir, sdk.sourceRoot)) {
    files.push({ rel: `harness-plugin-sdk/lib/esm/${rel}`, abs: join(sdk.buildDir, rel) });
  }
  for (const plugin of plugins) {
    const buildRel = relative(plugin.packageDir, plugin.buildDir).split(sep).join("/");
    for (const rel of compiledFiles(plugin.buildDir, plugin.sourceRoot)) {
      files.push({
        rel: `plugins/${plugin.folder}/${buildRel}/${rel}`,
        abs: join(plugin.buildDir, rel),
      });
    }
  }
  return files;
}

function generatedManifests(root, plugins, runtime, rootLock) {
  const rootManifestSource = readJson(join(root, "package.json"));
  const sdkManifest = trimmedSdkManifest(root);
  const carried = carriedWorkspaces(root, runtime);
  const workspaceFields = new Set([
    rootManifestSource.name,
    sdkManifest.name,
    ...plugins.map((plugin) => plugin.name),
  ]);
  const workspaceNames = new Set([...workspaceFields, ...carried.map((item) => item.name)]);
  const imports = collectImports({
    root,
    files: computedPackFiles(root, plugins),
    workspaceNames,
  });
  const dependencies = {};
  // Server-side root dependencies travel even when only a third-party package
  // (for-nest's Swagger decorators, Nest's Express adapter) imports them by name.
  for (const name of Object.keys(rootManifestSource.dependencies ?? {})) {
    if (workspaceFields.has(name)) continue;
    if (name.startsWith("@decaf-ts/harness-")) continue;
    if (FRONTEND_ONLY_DEPENDENCY.test(name)) continue;
    dependencies[name] = rootManifestSource.dependencies[name];
  }
  for (const name of SERVER_DEV_DEPENDENCIES) {
    const range = rootManifestSource.devDependencies?.[name];
    if (range) dependencies[name] = range;
  }
  for (const name of [...imports.keys()].sort()) {
    if (dependencies[name]) continue;
    dependencies[name] = resolveDependencyRange(
      name,
      root,
      rootManifestSource,
      plugins,
      sdkManifest,
      rootLock
    );
  }
  for (const name of Object.keys(PINNED_DEPENDENCIES)) {
    dependencies[name] = PINNED_DEPENDENCIES[name];
  }
  const rootManifest = trimmedRootManifest(root, dependencies, carried);
  return { rootManifest, sdkManifest, plugins, carried, imported: imports };
}

function runNpmLock(manifestsDir, cacheDir) {
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const emptyConfig = join(cacheDir, "npmrc-empty");
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(emptyConfig, "");
  const args = [
    "install",
    "--package-lock-only",
    "--ignore-scripts",
    "--omit=dev",
    "--omit=optional",
    "--no-audit",
    "--no-fund",
  ];
  runChecked(npm, args, {
    cwd: manifestsDir,
    env: {
      ...process.env,
      npm_config_userconfig: emptyConfig,
      npm_config_cache: join(cacheDir, "npm"),
      npm_config_fund: "false",
      npm_config_audit: "false",
    },
  });
  return readFileSync(join(manifestsDir, "package-lock.json"), "utf8");
}

function writeManifestFiles(dir, { rootManifest, sdkManifest, plugins, carried = [] }) {
  mkdirSync(join(dir, "plugins"), { recursive: true });
  writeFileSync(join(dir, "package.json"), `${JSON.stringify(rootManifest, null, 2)}\n`);
  mkdirSync(join(dir, "harness-plugin-sdk"), { recursive: true });
  writeFileSync(
    join(dir, "harness-plugin-sdk", "package.json"),
    `${JSON.stringify(sdkManifest, null, 2)}\n`
  );
  for (const plugin of plugins) {
    const folder = join(dir, "plugins", plugin.folder);
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      join(folder, "package.json"),
      `${JSON.stringify(trimmedPluginManifest(plugin), null, 2)}\n`
    );
  }
  for (const item of carried) {
    const folder = join(dir, CARRIED_WORKSPACE_DIR, item.folder);
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      join(folder, "package.json"),
      `${JSON.stringify(trimmedCarriedManifest(item.manifest), null, 2)}\n`
    );
  }
}

/**
 * @description Seeds the locked versions of the repository into the pack lock run
 * @summary The pack lock must install the versions the repository already runs.
 * Before npm resolves anything, the root lock is cut down to the entries that
 * still belong to the pack (its workspace links for the packed plugins and the
 * SDK, and every installed package), so npm keeps those versions where the
 * ranges accept them. Workspace entries of plugins left out of the pack are
 * dropped so npm does not keep them as stale workspaces.
 * @param {object} rootLock parsed root `package-lock.json`.
 * @param {object} manifests generated pack manifests.
 * @return {object} the seed lock.
 * @function seedLock
 */
function seedLock(rootLock, manifests) {
  const workspaceKeys = new Set(
    manifestEntries(manifests)
      .map((entry) => entry.key)
      .filter((key) => key !== "")
  );
  const packages = {};
  for (const [key, entry] of Object.entries(rootLock.packages ?? {})) {
    if (key === "") {
      packages[key] = entry;
    } else if (key.startsWith("node_modules/")) {
      if (
        entry?.link === true &&
        typeof entry.resolved === "string" &&
        !workspaceKeys.has(entry.resolved)
      ) {
        continue;
      }
      packages[key] = entry;
    } else if (workspaceKeys.has(key)) {
      packages[key] = entry;
    }
  }
  return { ...rootLock, packages };
}

/**
 * @description Builds or rewrites the committed lock from the generated manifests
 * @param {string} root repository root.
 * @param {string} cacheDir download cache folder.
 * @return {string} the path of the written lock.
 * @function writeLock
 */
export function writeLock(root, cacheDir) {
  const plugins = packedPlugins(root);
  const runtime = readRuntimePins(root);
  const rootLock = existsSync(join(root, "package-lock.json"))
    ? readJson(join(root, "package-lock.json"))
    : undefined;
  const manifests = generatedManifests(root, plugins, runtime, rootLock);
  const temp = mkdtempSync(join(cacheDir, "pack-lock-"));
  try {
    writeManifestFiles(temp, manifests);
    if (rootLock) {
      writeFileSync(
        join(temp, "package-lock.json"),
        `${JSON.stringify(seedLock(rootLock, manifests), null, 2)}\n`
      );
    }
    const lockText = runNpmLock(temp, cacheDir);
    const target = join(root, "desktop", "server", "package-lock.json");
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, lockText);
    return target;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

/**
 * @description Packs the project into `desktop/pack`
 * @param {object} [options] packing options.
 * @param {string} [options.root] repository root.
 * @param {string} [options.out] output pack folder.
 * @param {string} [options.cache] download cache folder.
 * @return {Promise<{id:string,version:string,files:number}>} the written pack.
 * @throws {Error} when a build, manifest, lock or pinned download is refused.
 * @function packProject
 */
export async function packProject(options = {}) {
  const root = resolve(options.root ?? DEFAULT_ROOT);
  const outDir = resolve(options.out ?? join(root, "desktop", "pack"));
  const cacheDir = resolve(options.cache ?? join(root, "desktop", ".cache"));
  const runtime = readRuntimePins(root);
  const plugins = packedPlugins(root);
  if (plugins.length === 0) throw new Error("no plugin was found under plugins/");

  const problems = buildProblems(root, plugins);
  if (problems.length) {
    throw new Error(problems.join("\n"));
  }

  const rootLock = existsSync(join(root, "package-lock.json"))
    ? readJson(join(root, "package-lock.json"))
    : undefined;
  const generated = generatedManifests(root, plugins, runtime, rootLock);
  const lockFile = join(root, "desktop", "server", "package-lock.json");
  if (!existsSync(lockFile)) {
    throw new Error(
      `desktop/server/package-lock.json is missing; run ${WRITE_LOCK_COMMAND}`
    );
  }
  const lock = readJson(lockFile);
  const lockIssues = lockProblems({ lock, ...generated });
  if (lockIssues.length) {
    throw new Error(`${lockIssues.join("\n")}\nrun ${WRITE_LOCK_COMMAND} to write the lock again`);
  }
  const registryIssues = await carriedRegistryProblems({
    root,
    runtime,
    rootLock,
    lock,
    cacheDir,
  });
  if (registryIssues.length) {
    throw new Error(registryIssues.join("\n"));
  }

  const bubblewrapSources = runtime.bubblewrap?.sources ?? [];
  for (const source of bubblewrapSources) {
    if (existsSync(join(cacheDir, source.file)) && sha256File(join(cacheDir, source.file)) !== source.sha256) {
      throw new Error(`checksum of ${source.file} does not match desktop/runtime.json`);
    }
  }
  if (
    runtime.bubblewrap &&
    existsSync(join(cacheDir, runtime.bubblewrap.file)) &&
    sha256File(join(cacheDir, runtime.bubblewrap.file)) !== runtime.bubblewrap.sha256
  ) {
    throw new Error(
      `checksum of ${runtime.bubblewrap.file} does not match desktop/runtime.json`
    );
  }

  rmSync(outDir, { recursive: true, force: true });
  const serverDir = join(outDir, "server");
  mkdirSync(serverDir, { recursive: true });

  let fileCount = 0;
  fileCount += copyCompiledTree(join(root, "lib", "esm"), join(root, "src"), join(serverDir, "lib", "esm"));
  const sdk = sdkPaths(root);
  fileCount += copyCompiledTree(
    sdk.buildDir,
    sdk.sourceRoot,
    join(serverDir, "harness-plugin-sdk", "lib", "esm")
  );
  for (const plugin of plugins) {
    const buildRel = relative(plugin.packageDir, plugin.buildDir);
    fileCount += copyCompiledTree(
      plugin.buildDir,
      plugin.sourceRoot,
      join(serverDir, "plugins", plugin.folder, buildRel)
    );
    for (const rel of pluginRuntimeFiles(plugin)) {
      const destination = join(serverDir, "plugins", plugin.folder, rel);
      mkdirSync(dirname(destination), { recursive: true });
      copyFileSync(join(plugin.packageDir, rel), destination);
      fileCount += 1;
    }
  }
  writeManifestFiles(serverDir, generated);
  for (const item of generated.carried) {
    fileCount += copyCarriedPackage(
      item,
      join(serverDir, CARRIED_WORKSPACE_DIR, item.folder)
    );
  }
  fileCount += plugins.length + 2;
  copyFileSync(lockFile, join(serverDir, "package-lock.json"));
  const startSource = join(root, "desktop", "server", "start.mjs");
  if (!existsSync(startSource)) {
    throw new Error("desktop/server/start.mjs is missing");
  }
  copyFileSync(startSource, join(serverDir, "start.mjs"));
  fileCount += 2;

  fileCount += copyClient(root, join(outDir, "client"));
  await prepareBubblewrap(runtime, cacheDir, outDir);

  const version = readJson(join(root, "package.json")).version;
  const id = computePackId(outDir);
  writeFileSync(
    join(outDir, "pack.json"),
    `${JSON.stringify({ id, version }, null, 2)}\n`
  );
  return {
    id,
    version,
    files: fileCount,
    carried: generated.carried.map((item) => item.name),
  };
}

function parseArgs(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--write-lock") options.writeLock = true;
    else if (arg === "--root" || arg === "--out" || arg === "--cache") {
      const value = argv[index + 1];
      if (!value) throw new Error(`${arg} needs a folder`);
      options[arg.slice(2)] = value;
      index += 1;
    } else {
      throw new Error(`unknown argument ${arg}`);
    }
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const root = resolve(options.root ?? DEFAULT_ROOT);
  const cache = resolve(options.cache ?? join(root, "desktop", ".cache"));
  if (options.writeLock) {
    const written = writeLock(root, cache);
    process.stdout.write(`wrote ${relative(process.cwd(), written) || written}\n`);
    return;
  }
  const result = await packProject({ ...options, root, cache });
  process.stdout.write(`packed ${result.files} files: id ${result.id}, version ${result.version}\n`);
  process.stdout.write(
    `carried until published: ${
      result.carried.length ? result.carried.join(", ") : "none"
    } (listed in desktop/runtime.json; remove a name once the registry tarball matches its node_modules build)\n`
  );
}

const invokedDirectly =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  main().catch((error) => {
    process.stderr.write(`pack: ${error?.message ?? String(error)}\n`);
    process.exitCode = 1;
  });
}
