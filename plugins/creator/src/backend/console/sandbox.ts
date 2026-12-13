import { createHash } from "node:crypto";
import { constants as fsConstants, promises as fs } from "node:fs";
import type { FileHandle } from "node:fs/promises";
import { tmpdir } from "node:os";
import {
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { CreatorBuildError, CreatorSandboxError } from "./errors.js";
import { validatePackageName } from "./planner.js";
import { redactSecrets, scanSecrets } from "./redaction.js";
import type {
  CreatorDiff,
  CreatorDiffEntry,
  CreatorPlan,
  CreatorPreview,
  CreatorPreviewFile,
  CreatorPreviewManifest,
  CreatorSecretScan,
} from "./types.js";

/**
 * @description Settings that bound the creator sandbox.
 * @interface SandboxSettings
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface SandboxSettings {
  /** Sandbox root directory; empty falls back to the OS temp dir. */
  sandboxRoot: string;
  /** Comma-separated or array allowlist of local source roots. */
  sourceRoots: string | string[];
  /** Maximum number of files hashed from a tree. */
  maxFiles: number;
  /** Maximum bytes per file before hashing degrades to `unhashed:<size>`. */
  maxFileBytes: number;
  /** Maximum total bytes copied into a snapshot or backup. */
  maxSnapshotBytes: number;
}

/**
 * @description Per-request filesystem layout inside the sandbox root.
 * @interface WorkspacePaths
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface WorkspacePaths {
  /** Per-request root directory. */
  requestRoot: string;
  /** Sandboxed build directory copied or scaffolded for apply. */
  buildDir: string;
  /** Backup directory holding a pre-apply snapshot for rollback. */
  backupDir: string;
  /** JSON preview artifact path. */
  previewPath: string;
}

/**
 * @description Hash and size stamp for one file.
 * @interface FileStamp
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface FileStamp {
  /** File size in bytes. */
  size: number;
  /** SHA-256 digest, or `unhashed:<size>` when the file exceeds the hash cap. */
  sha256: string;
}

/**
 * @description Hashed view of a package tree.
 * @interface TreeResult
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface TreeResult {
  /** Relative POSIX path to file stamp. */
  files: Map<string, FileStamp>;
  /** Whether the walk stopped early because of a configured limit. */
  truncated: boolean;
}

/**
 * @description Sanitized identity read from a package's `package.json`.
 * @interface PackageIdentity
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface PackageIdentity {
  /** Validated package name. */
  name: string;
  /** Package version, defaulting to `0.0.0`. */
  version: string;
  /** Optional plugin id from the `decaf.plugin` manifest. */
  id?: string;
  /** Optional manifest API version. */
  apiVersion?: number;
  /** Optional plugin entry module. */
  entry?: string;
  /** Declared bundle entrypoints. */
  bundles: string[];
  /** Declared plugin capabilities. */
  capabilities: string[];
  /** Raw parsed `package.json` for callers that need unprojected fields. */
  raw: Record<string, unknown>;
}

/**
 * @description Directory names skipped while hashing or copying a package.
 * @type {Set<string>}
 * @const SKIP_DIRECTORIES
 * @memberOf module:harness-creator
 * @category Plugins
 */
const SKIP_DIRECTORIES = new Set(["node_modules", ".git"]);

/**
 * @description Resolves the effective sandbox root directory.
 * @summary Uses the configured `sandboxRoot` when non-empty, resolved to an
 * absolute path; otherwise falls back to `harness-creator-sandbox` under the
 * OS temp directory.
 * @param {SandboxSettings} settings The active sandbox settings.
 * @return {string} the absolute sandbox root.
 * @function sandboxRoot
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function sandboxRoot(settings: SandboxSettings): string {
  return settings.sandboxRoot && settings.sandboxRoot.trim().length
    ? resolve(settings.sandboxRoot.trim())
    : join(tmpdir(), "harness-creator-sandbox");
}

function safeToken(value: string): string {
  const token = typeof value === "string" ? value.trim() : "";
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/.test(token)) {
    throw new CreatorSandboxError("The request id is not a safe workspace token");
  }
  return token;
}

/**
 * @description Computes the per-request workspace layout under the sandbox root.
 * @param {SandboxSettings} settings The active sandbox settings.
 * @param {string} requestId The request id; must be a safe workspace token.
 * @return {WorkspacePaths} the absolute paths for the build, backup, and preview.
 * @throws {CreatorSandboxError} when the request id contains unsafe characters.
 * @function workspacePaths
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function workspacePaths(
  settings: SandboxSettings,
  requestId: string
): WorkspacePaths {
  const token = safeToken(requestId);
  const root = sandboxRoot(settings);
  const requestRoot = join(root, token);
  return {
    requestRoot,
    buildDir: join(requestRoot, "build"),
    backupDir: join(requestRoot, "backup"),
    previewPath: join(requestRoot, "preview.json"),
  };
}

/**
 * @description Ensures a target path stays inside a root directory.
 * @summary Resolves the root and target, then rejects a target that escapes the
 * root; the thrown paths are redacted against `environment` so an embedded
 * secret cannot leak through the error message.
 * @param {string} root The root directory.
 * @param {string} target The candidate path.
 * @param {NodeJS.ProcessEnv} [environment] Environment used to redact the paths quoted in the escape error, defaults to `process.env`.
 * @return {string} the resolved target when it is inside `root`.
 * @throws {CreatorSandboxError} when the target escapes the root.
 * @function ensureInside
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function ensureInside(
  root: string,
  target: string,
  environment: NodeJS.ProcessEnv = process.env
): string {
  const resolvedRoot = resolve(root);
  const resolvedTarget = resolve(target);
  const rel = relative(resolvedRoot, resolvedTarget);
  if (rel === "") return resolvedTarget;
  if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new CreatorSandboxError(
      `Path "${redactSecrets(resolvedTarget, environment)}" escapes the sandbox root "${redactSecrets(resolvedRoot, environment)}"`
    );
  }
  return resolvedTarget;
}

function sourceRoots(settings: SandboxSettings): string[] {
  const configured = Array.isArray(settings.sourceRoots)
    ? settings.sourceRoots
    : String(settings.sourceRoots ?? "").split(",");
  const roots = [process.cwd(), sandboxRoot(settings), ...configured]
    .map((entry) => (typeof entry === "string" ? entry.trim() : ""))
    .filter((entry) => entry.length > 0)
    .map((entry) => resolve(entry));
  return [...new Set(roots)];
}

/**
 * @description Confines a local source directory to the configured source roots.
 * @summary Resolves symlinks with `realpath` and accepts the source only when
 * it is the process cwd, the sandbox root, or one of the configured roots.
 * @param {SandboxSettings} settings The active sandbox settings.
 * @param {string} source The candidate source directory.
 * @param {NodeJS.ProcessEnv} [environment] Environment used to redact the source path quoted when it is missing, defaults to `process.env`.
 * @return {Promise<string>} the resolved real source path.
 * @throws {CreatorBuildError} when the source is missing or outside the roots.
 * @function confineSource
 * @memberOf module:harness-creator
 * @category Plugins
 */
export async function confineSource(
  settings: SandboxSettings,
  source: string,
  environment: NodeJS.ProcessEnv = process.env
): Promise<string> {
  const resolved = resolve(source);
  let real: string;
  try {
    real = await fs.realpath(resolved);
  } catch {
    throw new CreatorBuildError(
      `The source package "${redactSecrets(resolved, environment)}" does not exist`
    );
  }
  for (const root of sourceRoots(settings)) {
    let realRoot: string;
    try {
      realRoot = await fs.realpath(root);
    } catch {
      continue;
    }
    const rel = relative(realRoot, real);
    if (rel === "" || (!rel.startsWith(`..${sep}`) && !isAbsolute(rel))) {
      return real;
    }
  }
  throw new CreatorBuildError(
    "The source package is outside the configured creator source roots"
  );
}

async function readJson(
  path: string,
  environment: NodeJS.ProcessEnv = process.env
): Promise<Record<string, any>> {
  const redactedPath = redactSecrets(path, environment);
  let text: string;
  try {
    text = await fs.readFile(path, "utf8");
  } catch {
    throw new CreatorBuildError(`Cannot read ${redactedPath}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new CreatorBuildError(`${redactedPath} does not contain valid JSON`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new CreatorBuildError(
      `${redactedPath} does not contain a JSON object`
    );
  }
  return parsed as Record<string, any>;
}

/**
 * @description Reads and projects a package's `decaf.plugin` identity.
 * @summary Parses `package.json`, requires a `decaf.plugin` object, validates
 * the package name, and projects the id, api version, entry, bundles, and
 * capabilities. It does not verify that declared files exist.
 * @param {string} directory The package directory.
 * @param {NodeJS.ProcessEnv} [environment] Environment used to redact the manifest path in read errors, defaults to `process.env`.
 * @return {Promise<PackageIdentity>} the projected package identity.
 * @throws {CreatorBuildError} when the manifest is unreadable, invalid, or lacks
 * a `decaf.plugin` object.
 * @function readPackageIdentity
 * @memberOf module:harness-creator
 * @category Plugins
 */
export async function readPackageIdentity(
  directory: string,
  environment: NodeJS.ProcessEnv = process.env
): Promise<PackageIdentity> {
  const manifest = await readJson(join(directory, "package.json"), environment);
  const name = validatePackageName(String(manifest.name ?? ""));
  const plugin =
    manifest.decaf && typeof manifest.decaf === "object"
      ? (manifest.decaf as Record<string, any>).plugin
      : undefined;
  if (!plugin || typeof plugin !== "object") {
    throw new CreatorBuildError(
      `Package "${name}" does not declare a decaf.plugin manifest`
    );
  }
  const bundles = Array.isArray(plugin.bundles)
    ? plugin.bundles.filter((entry: unknown): entry is string => typeof entry === "string")
    : [];
  const capabilities = Array.isArray(plugin.capabilities)
    ? plugin.capabilities.filter(
        (entry: unknown): entry is string => typeof entry === "string"
      )
    : [];
  return {
    name,
    version:
      typeof manifest.version === "string" && manifest.version.length
        ? manifest.version
        : "0.0.0",
    id: typeof plugin.id === "string" ? plugin.id : undefined,
    apiVersion:
      typeof plugin.apiVersion === "number" ? plugin.apiVersion : undefined,
    entry: typeof plugin.entry === "string" ? plugin.entry : undefined,
    bundles,
    capabilities,
    raw: manifest,
  };
}

async function fileExists(path: string): Promise<boolean> {
  try {
    const info = await fs.stat(path);
    return info.isFile();
  } catch {
    return false;
  }
}

/**
 * @description Validates a package directory for installation.
 * @summary Reads the identity, then confirms that either a v2 entry module or
 * at least one bundle entrypoint is declared and that every referenced file
 * exists inside the package directory.
 * @param {string} directory The package directory.
 * @param {NodeJS.ProcessEnv} [environment] Environment used to redact the manifest, entry, and bundle paths quoted in validation errors, defaults to `process.env`.
 * @return {Promise<PackageIdentity>} the validated package identity.
 * @throws {CreatorBuildError} when the manifest declares no entry/bundle or a
 * referenced file is missing or escapes the directory.
 * @function validatePackage
 * @memberOf module:harness-creator
 * @category Plugins
 */
export async function validatePackage(
  directory: string,
  environment: NodeJS.ProcessEnv = process.env
): Promise<PackageIdentity> {
  const identity = await readPackageIdentity(directory, environment);
  if (identity.apiVersion === 2) {
    if (identity.bundles.length === 0) {
      if (!identity.entry) {
        throw new CreatorBuildError(
          "A v2 plugin manifest must declare a bundle list or an entry module"
        );
      }
      const entryPath = ensureInside(
        directory,
        join(directory, identity.entry),
        environment
      );
      if (!(await fileExists(entryPath))) {
        throw new CreatorBuildError(
          `The plugin entry "${redactSecrets(identity.entry, environment)}" does not exist`
        );
      }
    }
  } else if (identity.bundles.length === 0) {
    throw new CreatorBuildError(
      "The plugin manifest declares neither bundles nor a v2 entry"
    );
  }
  for (const bundle of identity.bundles) {
    const bundlePath = ensureInside(
      directory,
      join(directory, bundle),
      environment
    );
    if (!(await fileExists(bundlePath))) {
      throw new CreatorBuildError(
        `The bundle entry "${redactSecrets(bundle, environment)}" does not exist`
      );
    }
  }
  return identity;
}

function pluginId(plan: CreatorPlan): string {
  const raw = plan.pluginName.replace(/^@/, "").replace(/[^a-zA-Z0-9._-]+/g, "-");
  return (raw || "creator-plugin").slice(0, 64);
}

function runtimeSlug(plan: CreatorPlan): string {
  const segment = plan.pluginName.split("/").pop() ?? plan.pluginName;
  const slug = segment
    .replace(/^harness-/, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "runtime-feature";
}

function scaffoldPackageJson(
  plan: CreatorPlan,
  prompt: string,
  environment: NodeJS.ProcessEnv
): Record<string, unknown> {
  const description = redactSecrets(plan.summary, environment).slice(0, 200);
  return {
    name: plan.pluginName,
    version: "0.0.1",
    description,
    type: "module",
    main: "./index.js",
    types: "./index.d.ts",
    files: ["index.js", "index.d.ts", "README.md"],
    keywords: ["decaf", "harness", "plugin"],
    license: "MPL-2.0",
    decaf: {
      plugin: {
        apiVersion: 2,
        id: pluginId(plan),
        capabilities: ["panels", "controllers"],
        entry: "./index.js",
      },
    },
    creator: {
      prompt: redactSecrets(prompt, environment),
    },
  };
}

function scaffoldEntry(plan: CreatorPlan): string {
  const id = pluginId(plan);
  const slug = runtimeSlug(plan);
  const endpoint = `/${slug}/ping`;
  const panelId = `${slug}.ping`;
  const title = slug
    .split(/[-_.]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
  return [
    `const PLUGIN_ID = ${JSON.stringify(id)};`,
    `const ENDPOINT = ${JSON.stringify(endpoint)};`,
    `const PANEL_ID = ${JSON.stringify(panelId)};`,
    'const REPLY = "DUMMY PLUGIN OK";',
    "",
    "function registerRoute(ctx) {",
    '  if (typeof ctx.registerRoute !== "function") return;',
    "  ctx.effect(",
    "    ctx.registerRoute({",
    '      method: "get",',
    "      path: ENDPOINT,",
    `      description: ${JSON.stringify(`Health endpoint for the ${title} plugin.`)},`,
    "      handler(_request, response) {",
    "        response.statusCode = 200;",
    '        response.setHeader("content-type", "text/plain; charset=utf-8");',
    "        response.end(REPLY);",
    "      },",
    "    })",
    "  );",
    "}",
    "",
    "function registerPanel(ctx) {",
    '  const register = typeof ctx.registerPanel === "function" ? ctx.registerPanel : ctx.registerContribution;',
    '  if (typeof register !== "function") return;',
    "  ctx.effect(",
    "    register.call(ctx, {",
    '      kind: "panel",',
    "      id: PANEL_ID,",
    '      slot: "dock",',
    `      title: ${JSON.stringify(`${title} Plugin`)},`,
    `      description: ${JSON.stringify(`Runtime feature panel contributed by the ${title} plugin.`)},`,
    "      order: 5,",
    "      weight: 1,",
    '      width: "auto",',
    "      collapsible: false,",
    '      component: "HarnessRuntimeFeaturePanel",',
    "      props: { endpoint: ENDPOINT, reply: REPLY },",
    "    })",
    "  );",
    "}",
    "",
    "const plugin = {",
    `  name: ${JSON.stringify(id)},`,
    "  register(ctx) {",
    "    registerRoute(ctx);",
    "    registerPanel(ctx);",
    "  },",
    "};",
    "",
    "export const bundles = [plugin];",
    "export default plugin;",
    "",
  ].join("\n");
}

function scaffoldTypes(): string {
  return [
    "export interface HarnessBundleShape {",
    "  readonly name: string;",
    "  register(): void | Promise<void>;",
    "}",
    "export declare const bundles: HarnessBundleShape[];",
    "declare const plugin: HarnessBundleShape;",
    "export default plugin;",
    "",
  ].join("\n");
}

function scaffoldReadme(
  plan: CreatorPlan,
  prompt: string,
  environment: NodeJS.ProcessEnv
): string {
  return [
    `# ${plan.pluginName}`,
    "",
    redactSecrets(plan.summary, environment),
    "",
    "## Request",
    "",
    redactSecrets(prompt, environment),
    "",
    "Generated by the harness creator console. Install through the creator pipeline; enabling remains a separate approval-gated step.",
    "",
  ].join("\n");
}

/**
 * @description Scaffolds a minimal installable plugin package in a directory.
 * @summary Writes a redacted `package.json` with a v2 `decaf.plugin` manifest,
 * a no-op bundle entrypoint, its type declarations, and a README. Files are
 * written with restrictive `0o600` permissions under a `0o700` directory.
 * @param {string} directory The target directory.
 * @param {CreatorPlan} plan The plan driving the scaffolded content.
 * @param {string} prompt The redacted request prompt recorded in the README.
 * @param {NodeJS.ProcessEnv} [environment] Environment used to redact scaffold text, defaults to `process.env`.
 * @return {Promise<void>} resolves after the files are written.
 * @function scaffold
 * @memberOf module:harness-creator
 * @category Plugins
 */
export async function scaffold(
  directory: string,
  plan: CreatorPlan,
  prompt: string,
  environment: NodeJS.ProcessEnv = process.env
): Promise<void> {
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  await fs.writeFile(
    join(directory, "package.json"),
    `${JSON.stringify(scaffoldPackageJson(plan, prompt, environment), null, 2)}\n`,
    { mode: 0o600 }
  );
  await fs.writeFile(join(directory, "index.js"), scaffoldEntry(plan), {
    mode: 0o600,
  });
  await fs.writeFile(join(directory, "index.d.ts"), scaffoldTypes(), {
    mode: 0o600,
  });
  await fs.writeFile(
    join(directory, "README.md"),
    scaffoldReadme(plan, prompt, environment),
    {
      mode: 0o600,
    }
  );
}

function shouldSkip(entryName: string): boolean {
  return (
    SKIP_DIRECTORIES.has(entryName) ||
    entryName.startsWith(".staging-") ||
    entryName.startsWith(".bak-")
  );
}

/**
 * @description Copies a package into a sandbox target with size limits.
 * @summary Walks the source, skipping `.git`, staging/backup directories,
 * symlinks, and (by default) `node_modules`, and aborts once the accumulated
 * byte count exceeds `maxBytes`, removing the partial target. Each file is
 * opened with `O_RDONLY | O_NOFOLLOW` so a symlink swapped in after the walk
 * cannot redirect the read outside the package.
 * @param {string} source The source package directory.
 * @param {string} target The destination directory.
 * @param {number} maxBytes The maximum total bytes allowed.
 * @param {boolean} [includeNodeModules] Include `node_modules` when `true`, defaults to `false`.
 * @return {Promise<number>} the total copied bytes.
 * @throws {CreatorBuildError} when the package exceeds `maxBytes`.
 * @throws {CreatorSandboxError} when the copy fails for another reason.
 * @function copyPackage
 * @memberOf module:harness-creator
 * @category Plugins
 */
export async function copyPackage(
  source: string,
  target: string,
  maxBytes: number,
  includeNodeModules = false
): Promise<number> {
  await fs.mkdir(target, { recursive: true, mode: 0o700 });
  let total = 0;
  const visit = async (srcDirectory: string, dstDirectory: string): Promise<void> => {
    const entries = await fs.readdir(srcDirectory, { withFileTypes: true });
    for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
      if (entry.name === ".git") continue;
      if (entry.name.startsWith(".staging-") || entry.name.startsWith(".bak-")) continue;
      if (entry.name === "node_modules" && !includeNodeModules) continue;
      const src = join(srcDirectory, entry.name);
      const dst = join(dstDirectory, entry.name);
      const info = await fs.lstat(src);
      if (info.isSymbolicLink()) continue;
      if (info.isDirectory()) {
        await fs.mkdir(dst, { recursive: true, mode: 0o700 });
        await visit(src, dst);
        continue;
      }
      if (!info.isFile()) continue;
      total += info.size;
      if (total > maxBytes) {
        await fs.rm(target, { recursive: true, force: true });
        throw new CreatorBuildError(
          `The package is larger than the ${maxBytes}-byte sandbox/snapshot cap`
        );
      }
      let handle: FileHandle;
      try {
        handle = await fs.open(
          src,
          fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW
        );
      } catch (error: unknown) {
        if ((error as NodeJS.ErrnoException)?.code === "ELOOP") continue;
        throw error;
      }
      try {
        await fs.writeFile(dst, await handle.readFile(), { mode: 0o600 });
      } finally {
        await handle.close();
      }
    }
  };
  try {
    await visit(source, target);
  } catch (error: unknown) {
    if (error instanceof CreatorBuildError) throw error;
    throw new CreatorSandboxError(
      `Cannot copy the package into the sandbox: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
  return total;
}

async function walk(
  root: string,
  directory: string,
  files: Map<string, FileStamp>,
  limits: { maxFiles: number; maxFileBytes: number }
): Promise<boolean> {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  let truncated = false;
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    if (shouldSkip(entry.name)) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (await walk(root, path, files, limits)) truncated = true;
      if (files.size >= limits.maxFiles) return true;
      continue;
    }
    if (!entry.isFile()) continue;
    if (files.size >= limits.maxFiles) return true;
    const info = await fs.stat(path);
    const rel = relative(root, path).split(sep).join("/");
    let sha256: string;
    if (info.size > limits.maxFileBytes) {
      sha256 = `unhashed:${info.size}`;
      truncated = true;
    } else {
      const content = await fs.readFile(path);
      sha256 = createHash("sha256").update(content).digest("hex");
    }
    files.set(rel, { size: info.size, sha256 });
  }
  return truncated;
}

/**
 * @description Hashes every file in a package tree.
 * @summary Walks the directory, skipping `.git`, `node_modules`, and
 * staging/backup directories. Marks the result truncated when the file cap or
 * per-file size cap is hit; oversized files are stamped `unhashed:<size>`.
 * @param {string} directory The package root to hash.
 * @param {number} maxFiles Maximum files to include.
 * @param {number} maxFileBytes Maximum bytes per file to hash.
 * @return {Promise<TreeResult>} the file stamps and truncation flag.
 * @throws {CreatorSandboxError} when the tree cannot be walked.
 * @function hashTree
 * @memberOf module:harness-creator
 * @category Plugins
 */
export async function hashTree(
  directory: string,
  maxFiles: number,
  maxFileBytes: number
): Promise<TreeResult> {
  const files = new Map<string, FileStamp>();
  let truncated: boolean;
  try {
    truncated = await walk(directory, directory, files, { maxFiles, maxFileBytes });
  } catch (error: unknown) {
    if (error instanceof CreatorBuildError) throw error;
    throw new CreatorSandboxError(
      `Cannot hash the package tree: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
  return { files, truncated };
}

/**
 * @description Computes a file-level diff between two hashed trees.
 * @summary Reports added, removed, and changed files by comparing size and
 * SHA-256, sorts entries by path, and carries the truncation flag forward.
 * @param {TreeResult} before The installed or prior tree.
 * @param {TreeResult} after The previewed or new tree.
 * @param {CreatorPlan["action"]} action The request action the diff belongs to.
 * @param {CreatorDiff["base"]} base Whether the diff is against an installed or absent plugin.
 * @return {CreatorDiff} the sorted diff with counts and summary.
 * @function diffTrees
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function diffTrees(
  before: TreeResult,
  after: TreeResult,
  action: CreatorPlan["action"],
  base: CreatorDiff["base"]
): CreatorDiff {
  const entries: CreatorDiffEntry[] = [];
  for (const [path, stamp] of after.files) {
    const prior = before.files.get(path);
    if (!prior) {
      entries.push({
        path,
        kind: "added",
        afterSha256: stamp.sha256,
        afterSize: stamp.size,
      });
    } else if (prior.sha256 !== stamp.sha256 || prior.size !== stamp.size) {
      entries.push({
        path,
        kind: "changed",
        beforeSha256: prior.sha256,
        afterSha256: stamp.sha256,
        beforeSize: prior.size,
        afterSize: stamp.size,
      });
    }
  }
  for (const [path, stamp] of before.files) {
    if (after.files.has(path)) continue;
    entries.push({
      path,
      kind: "removed",
      beforeSha256: stamp.sha256,
      beforeSize: stamp.size,
    });
  }
  entries.sort((left, right) => left.path.localeCompare(right.path));
  const added = entries.filter((entry) => entry.kind === "added").length;
  const removed = entries.filter((entry) => entry.kind === "removed").length;
  const changed = entries.filter((entry) => entry.kind === "changed").length;
  return {
    base,
    action,
    entries,
    added,
    removed,
    changed,
    truncated: before.truncated || after.truncated,
    summary: `${added} added, ${changed} changed, ${removed} removed`,
    generatedAt: Date.now(),
  };
}

/**
 * @description Projects a package identity into a preview manifest.
 * @param {PackageIdentity} identity The package identity to project.
 * @return {CreatorPreviewManifest} the manifest fields retained in a preview.
 * @function previewManifest
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function previewManifest(
  identity: PackageIdentity
): CreatorPreviewManifest {
  return {
    name: identity.name,
    version: identity.version,
    ...(identity.id ? { id: identity.id } : {}),
    ...(identity.apiVersion !== undefined
      ? { apiVersion: identity.apiVersion }
      : {}),
    ...(identity.entry ? { entry: identity.entry } : {}),
    bundles: [...identity.bundles],
    capabilities: [...identity.capabilities],
  };
}

/**
 * @description Projects a hashed tree into preview file entries.
 * @param {TreeResult} tree The hashed tree.
 * @return {CreatorPreviewFile[]} the file metadata sorted by path.
 * @function previewFiles
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function previewFiles(tree: TreeResult): CreatorPreviewFile[] {
  return [...tree.files.entries()]
    .map(([path, stamp]) => ({
      path,
      size: stamp.size,
      sha256: stamp.sha256,
    }))
    .sort((left, right) => left.path.localeCompare(right.path));
}

/**
 * @description Assembles a creator preview from a tree, diff, and secret scan.
 * @summary Produces the manifest projection, file list, counts, truncation, and
 * a human-readable summary; it never includes file contents or secret values.
 * @param {object} params The preview parts.
 * @param {PackageIdentity} params.identity The built package identity.
 * @param {TreeResult} params.tree The hashed tree being previewed.
 * @param {CreatorDiff} params.diff The diff against the installed state.
 * @param {CreatorSecretScan} params.secretScan The secret scan result.
 * @param {CreatorPreview["sourceKind"]} params.sourceKind The content provenance.
 * @return {CreatorPreview} the assembled preview.
 * @function buildPreview
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function buildPreview(params: {
  identity: PackageIdentity;
  tree: TreeResult;
  diff: CreatorDiff;
  secretScan: CreatorSecretScan;
  sourceKind: CreatorPreview["sourceKind"];
}): CreatorPreview {
  const files = previewFiles(params.tree);
  const summary = [
    `${params.identity.name}@${params.identity.version}`,
    `${files.length} file${files.length === 1 ? "" : "s"}`,
    params.diff.summary,
  ].join(" · ");
  return {
    pluginName: params.identity.name,
    version: params.identity.version,
    sourceKind: params.sourceKind,
    baseState: params.diff.base,
    manifest: previewManifest(params.identity),
    files,
    fileCount: files.length,
    truncated: params.tree.truncated || params.diff.truncated,
    secretScan: params.secretScan,
    summary,
    generatedAt: Date.now(),
  };
}

/**
 * @description Writes the preview and diff to a JSON artifact file.
 * @param {string} path The artifact path.
 * @param {CreatorPreview} preview The preview to persist.
 * @param {CreatorDiff} diff The diff to persist.
 * @return {Promise<void>} resolves after the artifact is written.
 * @function writePreviewArtifact
 * @memberOf module:harness-creator
 * @category Plugins
 */
export async function writePreviewArtifact(
  path: string,
  preview: CreatorPreview,
  diff: CreatorDiff
): Promise<void> {
  await fs.mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await fs.writeFile(
    path,
    `${JSON.stringify({ preview, diff }, null, 2)}\n`,
    { mode: 0o600 }
  );
}

/**
 * @description Deletes a request's sandbox workspace.
 * @summary Removes the per-request directory inside the sandbox root, refusing
 * to delete anything outside it.
 * @param {SandboxSettings} settings The active sandbox settings.
 * @param {string} requestId The request id whose workspace is removed.
 * @return {Promise<void>} resolves after removal.
 * @function cleanupWorkspace
 * @memberOf module:harness-creator
 * @category Plugins
 */
export async function cleanupWorkspace(
  settings: SandboxSettings,
  requestId: string
): Promise<void> {
  const root = sandboxRoot(settings);
  const target = ensureInside(root, join(root, safeToken(requestId)));
  await fs.rm(target, { recursive: true, force: true });
}

/**
 * @description File extensions whose text content is scanned for secrets.
 * @type {RegExp}
 * @const SCANNABLE_FILE
 * @memberOf module:harness-creator
 * @category Plugins
 */
const SCANNABLE_FILE = /\.(?:md|txt|json|jsonc|js|mjs|cjs|ts|tsx|jsx|ya?ml|toml|ini|cfg|conf|sh|env)$/i;

/**
 * @description Scans selected package files for secrets.
 * @summary Reads at most `maxScannedFiles` text-like files under `maxBytes`
 * each and merges their detected secret kinds and `env:`/`secret:` references.
 * Oversized and unhashed files are skipped; contents are never returned.
 * @param {string} directory The package root.
 * @param {Iterable<[string, FileStamp]>} files The files to consider.
 * @param {number} [maxScannedFiles] Maximum files to scan, defaults to `50`.
 * @param {number} [maxBytes] Maximum bytes per scanned file, defaults to `200000`.
 * @param {NodeJS.ProcessEnv} [environment] Environment used to detect secret values, defaults to `process.env`.
 * @return {Promise<CreatorSecretScan>} the merged secret scan.
 * @function scanPackageSecrets
 * @memberOf module:harness-creator
 * @category Plugins
 */
export async function scanPackageSecrets(
  directory: string,
  files: Iterable<[string, FileStamp]>,
  maxScannedFiles = 50,
  maxBytes = 200_000,
  environment: NodeJS.ProcessEnv = process.env
): Promise<CreatorSecretScan> {
  const kinds = new Set<string>();
  const references = new Set<string>();
  let scanned = 0;
  for (const [rel, stamp] of files) {
    if (scanned >= maxScannedFiles) break;
    if (!SCANNABLE_FILE.test(rel)) continue;
    if (stamp.sha256.startsWith("unhashed:")) continue;
    if (stamp.size > maxBytes) continue;
    scanned += 1;
    let content: string;
    try {
      content = await fs.readFile(join(directory, rel), "utf8");
    } catch {
      continue;
    }
    const scan = scanSecrets(content, environment);
    for (const kind of scan.kinds) kinds.add(kind);
    for (const reference of scan.secretReferences) references.add(reference);
  }
  return {
    found: kinds.size > 0,
    kinds: [...kinds].sort(),
    secretReferences: [...references].sort(),
  };
}
