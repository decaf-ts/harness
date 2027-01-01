import "reflect-metadata";
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import Module, { createRequire, isBuiltin } from "node:module";
import {
  cp,
  lstat,
  mkdir,
  mkdtemp,
  open,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  rmdir,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { constants as fsConstants, readFileSync } from "node:fs";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  parse,
  relative,
  resolve,
  sep,
} from "node:path";
import { pathToFileURL } from "node:url";
import { isPathInside } from "../core/tools/FileSystemService";
import { harnessHomePath } from "../core/config";
import { promisify } from "node:util";
import {
  Repository,
  Service,
  service,
  type MaybeContextualArg,
  type Repo,
} from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { satisfies, validRange } from "semver";
import type { Model, ModelConstructor } from "@decaf-ts/decorator-validation";
import type {
  PanelContribution,
  PluginContribution,
  PluginDefinition,
} from "@decaf-ts/ui-decorators/plugin";
import { ObjectLoader } from "@decaf-ts/integrations/loader";
import { Logging } from "@decaf-ts/logging";
import { redactSecrets } from "@decaf-ts/harness-plugin-sdk";
import { withHarnessContext } from "../core/context";
import {
  asHarnessError,
  describeError,
  HarnessError,
  PluginDisabledByConfigError,
  PluginLoadError,
  PluginManagementError,
  PluginMissingDependencyError,
  PluginNotInstalledError,
  PluginNotTrustedError,
  PluginToggleRefusedError,
} from "../../shared/errors";
import type { LlmProviderContribution } from "../../shared/llm/decorators";
import type {
  HarnessRegistry,
  ServiceChangeEvent,
} from "../core/registry/HarnessRegistry";
import {
  CoreSeamCapabilityError,
  normalizeSeamServiceKey,
} from "../core/registry/ReplaceableService";
import {
  collectModuleContributions,
  collectModuleLlmProviders,
  collectPluginBundles,
  collectPluginDefinitions,
  createPluginContext,
} from "./contributions/context";
import { ContributionRegistry } from "./contributions/ContributionRegistry";
import { CommandRegistry } from "./commands/CommandRegistry";
import {
  capabilitiesForManifest,
  restrictBundleContext,
  unknownPluginCapabilities,
} from "./capabilities";
import {
  isHarnessBundle,
  PLUGIN_TRUST_MODEL,
  type BundleContext,
  type EffectDisposer,
  type EffectOptions,
  type EffectRecord,
  type HarnessBundle,
  type HarnessPluginManifest,
  type HarnessPluginPackageManifest,
  type InstalledPlugin,
  type ManifestCompatibility,
  type PluginConfigChangeHandler,
  type PluginConfigStatus,
  type PluginConfigUpdateOptions,
  type PluginEffectSummary,
  type PluginLoadingMode,
  type PluginOnboardingDeclaration,
  type PluginOnboardingText,
  type PluginRuntimeState,
  type PluginSettingsSection,
  type PluginStatus,
  type PluginUnwindFailure,
  type ResolvedBundle,
} from "./types";
import {
  changedConfigKeys,
  clonePluginConfig,
  freezePluginConfig,
  isPlainConfigObject,
  jsonEqual,
  mergePluginConfig,
  validatePluginConfig,
} from "./config";
import { redactHarnessConfig } from "./inspect/redaction";

/**
 * @description Minimal `package.json` shape needed for compatibility checking
 * @interface ManifestCompatibilityPackage
 * @category Plugins
 */
export interface ManifestCompatibilityPackage {
  readonly engines?: Readonly<Record<string, string>>;
  readonly decaf?: {
    readonly plugin?: {
      readonly apiVersion?: number | string;
      readonly compatibility?: { readonly harness?: string };
    };
  };
}

/**
 * @description Check a plugin package manifest against the harness version
 * @param pkg - parsed package.json contents.
 * @param harnessVersion - running harness semver version.
 * @return the compatibility result.
 */
export function checkManifestCompatibility(
  pkg: ManifestCompatibilityPackage,
  harnessVersion: string
): ManifestCompatibility {
  const plugin = pkg?.decaf?.plugin;
  const apiVersion = plugin?.apiVersion;
  if (apiVersion !== undefined && apiVersion !== 1 && apiVersion !== 2) {
    return {
      ok: false,
      harnessVersion,
      reason: `unsupported plugin apiVersion ${String(apiVersion)}`,
    };
  }
  const range = plugin?.compatibility?.harness ?? pkg?.engines?.harness;
  if (range !== undefined) {
    if (typeof range !== "string" || !validRange(range)) {
      return {
        ok: false,
        harnessVersion,
        ...(typeof range === "string" ? { required: range } : {}),
        reason: `invalid harness compatibility range "${String(range)}"`,
      };
    }
    const compatible = (() => {
      try {
        return satisfies(harnessVersion, range);
      } catch {
        return false;
      }
    })();
    if (!compatible) {
      return {
        ok: false,
        harnessVersion,
        required: range,
        reason: `harness ${harnessVersion} does not satisfy "${range}"`,
      };
    }
    return { ok: true, harnessVersion, required: range };
  }
  return { ok: true, harnessVersion };
}

const HARNESS_VERSION_FALLBACK = "0.0.0";

function resolveHarnessVersion(explicit?: string): string {
  if (typeof explicit === "string" && explicit.trim().length) {
    return explicit.trim();
  }
  const candidates: string[] = [];
  if (typeof __dirname === "string") {
    candidates.push(
      resolve(__dirname, "../../../package.json"),
      resolve(__dirname, "../../../../package.json")
    );
  }
  candidates.push(resolve(process.cwd(), "package.json"));
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(readFileSync(candidate, "utf8")) as {
        name?: unknown;
        version?: unknown;
      };
      if (
        parsed?.name === "@decaf-ts/harness" &&
        typeof parsed.version === "string" &&
        parsed.version.length
      ) {
        return parsed.version;
      }
    } catch {
      // Try the next candidate.
    }
  }
  return HARNESS_VERSION_FALLBACK;
}

/**
 * @description Loader configuration
 * @summary `enabled` is the boot-activation allowlist and `disabled` is the
 * kill-switch; both compare against the installed package name.
 * @interface PluginLoaderConfig
 * @category Plugins
 */
export interface PluginLoaderConfig {
  /**
   * npm-module roots scanned for installed plugin packages. Each child (and
   * each `@scope/name` child) is a `node_modules`-shaped plugin directory.
   */
  roots?: string[];
  /**
   * Compiled-source roots scanned for plugin packages loaded in place. Each
   * child is a built plugin package folder (for example the harness
   * `plugins/*` folders). These are NOT npm workspaces: a harness workspace is
   * a folder on disk that an agent can browse, while these roots only describe
   * where compiled plugin packages live.
   */
  sourceRoots?: string[];
  /**
   * Individual plugin package directories scanned in addition to `roots`.
   * These are always treated as compiled-source packages.
   */
  pluginDirs?: string[];
  /**
   * How plugins are loaded: `source` from compiled packages in place, `npm`
   * from npm-installed modules, or `auto` to derive the mode from the
   * configured source roots/directories. Creator skills and the creator
   * console are loading-mode independent.
   */
  loadingMode?: PluginLoadingMode | "auto";
  /** Boot allowlist of package names that may activate during `activateAll()`. */
  enabled?: string[];
  /**
   * Package names that are always allowlisted and can never be disabled, uninstalled or removed: the
   * other lists do not apply to them.
   */
  locked?: readonly string[];
  /**
   * Immutable operator boot kill-switch (config/env/CLI `plugins.disabled`).
   * It wins over every enable source (boot allowlist, patch overlay enable,
   * runtime `enable()`/`setEnabled(name, true)`) and cannot be lifted at runtime.
   */
  disabled?: string[];
  /**
   * Persisted patch-overlay allowlist extension (`harness.patch.json`
   * `plugins.enable`). Extends the effective boot allowlist only for names not
   * disabled by `disabled` or `patchDisabled`.
   */
  patchEnabled?: string[];
  /**
   * Persisted patch-overlay kill-switch (`harness.patch.json`
   * `plugins.disable` and rejected runtime disables). It wins at boot over the
   * boot allowlist and `patchEnabled`, and is lifted only by an explicit
   * operator runtime enable while the name is not in `disabled`.
   */
  patchDisabled?: string[];
  /**
   * Optional operator-approved trust list for always-served surfaces
   * (`HarnessBundle.registerAlways`). When omitted, every allowlisted
   * (`enabled` minus `disabled`) or explicitly enabled plugin is trusted for
   * always registration. When provided, only names listed here (and also
   * explicitly enabled and not disabled) may register always effects.
   */
  always?: string[];
  /** Adapter alias plugin models are registered against. */
  adapterAlias?: string;
  /**
   * Directory that receives `install(...)` placements. Defaults to the first
   * configured root and then to `~/.decaf-harness/plugins`.
   */
  installRoot?: string;
  /** npm registry URLs tried in order when a remote package install runs. */
  registries?: string[];
  /**
   * Maximum time in milliseconds to await a single plugin effect disposer
   * during activation rollback, disable, removal, update, or discovery prune
   * before recording a timeout in {@link PluginStatus.unwindErrors} and
   * continuing with the remaining effects. Defaults to 8000. Set to `0`,
   * `Infinity`, or any non-positive/non-finite value to wait indefinitely.
   */
  effectDisposeTimeoutMs?: number;
  /** Server-plane contribution catalog shared with the catalog endpoint. */
  contributions?: ContributionRegistry;
  /**
   * Persists an explicit operator enable/disable so the next boot honours it.
   * Internal unwinding during shutdown, remove, and update never calls it.
   */
  persistEnabled?: (name: string, enabled: boolean) => void | Promise<void>;
  /** Harness version used for manifest compatibility checks; defaults to package version. */
  harnessVersion?: string;
  /** Plugin names logically uninstalled and skipped by discovery. */
  uninstalled?: string[];
  /** Persists a logical uninstall/reinstall so the next boot honours it. */
  persistUninstalled?: (
    name: string,
    uninstalled: boolean
  ) => void | Promise<void>;
  /** Persisted runtime config overrides keyed by plugin package name or manifest id. */
  config?: Record<string, Record<string, unknown>>;
  /** Alias for `config`. */
  pluginConfig?: Record<string, Record<string, unknown>>;
  /** Persists a plugin's runtime config override so the next boot honours it. */
  persistConfig?: (
    name: string,
    config: Record<string, unknown>
  ) => void | Promise<void>;
}

/**
 * @description Options accepted by {@link PluginLoaderService.install}
 * @summary `registry` is tried before the configured registry fallback list;
 * `root` overrides the install directory for one call. Installed packages are
 * never activated implicitly: the boot allowlist and explicit `enable(...)`
 * remain the only activation paths.
 * @interface PluginInstallOptions
 * @category Plugins
 */
export interface PluginInstallOptions {
  /** Registry URL to try before the configured fallbacks. */
  registry?: string;
  /** Directory that receives the package; defaults to the configured install root. */
  root?: string;
  /**
   * Register a local directory in place instead of copying it into the
   * `node_modules`-shaped install root. Requires a local `file:`/path spec.
   * The directory becomes a discovered compiled-source plugin package.
   */
  inPlace?: boolean;
}

/**
 * @description Creates the bundle context for one installed plugin
 * @typedef BundleContextFactory
 * @category Plugins
 */
export type BundleContextFactory = (
  plugin: InstalledPlugin
) => BundleContext;

interface ResolvedModules {
  bundles: ResolvedBundle[];
  contributions: PluginContribution[];
  definitions: PluginDefinition[];
  llmProviders: LlmProviderContribution[];
  snapshotRoot?: string;
  snapshotDigest?: string;
  previousSnapshotRoot?: string;
}

interface ModuleSnapshot {
  root: string;
  digest: string;
  sourceDigest: string;
  cacheRoot: string;
  packageRoot: string;
}

interface LifecycleLockHandle {
  readonly held: Set<string>;
}

interface UpdateSnapshot {
  name: string;
  version: string;
  directory: string;
  backupDirectory: string;
  wasEnabled: boolean;
  wasDesired: boolean;
  wasTrusted: boolean;
  sourceSpec?: string;
}

interface LoadedPlugin {
  plugin: InstalledPlugin;
  bundles: ResolvedBundle[];
  contributions: PluginContribution[];
  definitions: PluginDefinition[];
  llmProviders: LlmProviderContribution[];
  disposers: Array<EffectRecord>;
  alwaysDisposers: Array<EffectRecord>;
  alwaysRegistered: boolean;
  /** Operator granted process-level trust via allowlist or explicit enable. */
  trusted: boolean;
  enabled: boolean;
  desired: boolean;
  state: PluginRuntimeState;
  missingDependencies?: string[];
  missingServices?: string[];
  transition?: "activating" | "disabling";
  error?: string;
  requiresRestart?: boolean;
  restartReason?: string;
  unwindErrors?: PluginUnwindFailure[];
  /** Detached disposers from the last unwind that are still running. */
  pendingStops: PendingStop[];
  configHandlers: PluginConfigChangeHandler[];
}

type CachedPluginModules = Pick<
  ResolvedModules,
  "bundles" | "contributions" | "definitions" | "llmProviders"
>;

interface PluginDependencyCheck {
  missing: string[];
}

const MANIFEST_FIELD = "decaf.plugin";
const MODULE_CACHE_DIR = "module-cache";
const MODULE_SNAPSHOT_FORMAT_VERSION = 2;
/** Folder inside a snapshot with one empty file, named after the pid, per process using it. */
const SNAPSHOT_USERS_DIR = ".users";
/** How long a folder of a dead (or unnamed) owner stays untouched before the prune removes it. */
const ABANDONED_SNAPSHOT_AGE_MS = 60 * 60 * 1000;

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error: unknown) {
    return (error as NodeJS.ErrnoException)?.code === "EPERM";
  }
}

/** Pids recorded as users of a snapshot folder. */
async function snapshotUsers(root: string): Promise<number[]> {
  const names = await readdir(join(root, SNAPSHOT_USERS_DIR)).catch(() => []);
  return names.map(Number).filter((pid) => Number.isInteger(pid) && pid > 0);
}

/**
 * @description Records this process as a user of an existing snapshot folder
 * @param {string} root - snapshot (or staging) folder; it is never created here.
 * @return {Promise<void>} resolves once the marker is written.
 * @throws when `root` no longer exists or cannot be written.
 */
async function markSnapshotUser(root: string): Promise<void> {
  const users = join(root, SNAPSHOT_USERS_DIR);
  await mkdir(users, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EEXIST") throw error;
  });
  await writeFile(join(users, String(process.pid)), "", { mode: 0o600 });
}

/** Whether a live process other than this one uses the snapshot folder. */
async function isUsedByOtherProcess(root: string): Promise<boolean> {
  return (await snapshotUsers(root)).some(
    (pid) => pid !== process.pid && isProcessAlive(pid)
  );
}

/**
 * @description Whether a module cache folder is certainly abandoned
 * @summary A staging folder is owned by the pid in its name, a snapshot by its
 * user markers. A live owner other than this process always keeps it. This
 * process's own folder goes at once; a dead or unnamed owner's folder goes only
 * after {@link ABANDONED_SNAPSHOT_AGE_MS} without a change.
 * ponytail: pids are only meaningful among processes of one machine and pid
 * namespace; a cache shared across hosts would need a heartbeat instead.
 * @param {string} path - the folder.
 * @param {string} name - its base name.
 * @return {Promise<boolean>} true when it may be removed.
 */
async function isAbandonedSnapshot(
  path: string,
  name: string
): Promise<boolean> {
  const staging = name.startsWith(".staging-");
  const owner = /^\.staging-(\d{1,10})-/.exec(name)?.[1];
  const owners = staging
    ? owner
      ? [Number(owner)]
      : []
    : await snapshotUsers(path);
  if (owners.some((pid) => pid !== process.pid && isProcessAlive(pid)))
    return false;
  if (owners.length && owners.every((pid) => pid === process.pid)) return true;
  const paths = [
    path,
    ...(staging
      ? []
      : owners.map((pid) => join(path, SNAPSHOT_USERS_DIR, String(pid)))),
  ];
  const touched = await Promise.all(
    paths.map((entry) =>
      stat(entry).then(
        (info) => info.mtimeMs,
        () => Date.now()
      )
    )
  );
  return Date.now() - Math.max(...touched) > ABANDONED_SNAPSHOT_AGE_MS;
}

function snapshotResolutionModeKey(): string {
  const preserveSymlinks =
    process.execArgv.includes("--preserve-symlinks") ||
    process.execArgv.includes("--preserve-symlinks-main") ||
    /(?:^|\s)--preserve-symlinks(?:-main)?(?:\s|$)/.test(
      process.env.NODE_OPTIONS ?? ""
    ) ||
    process.env.NODE_PRESERVE_SYMLINKS === "1";
  return preserveSymlinks ? "preserve-symlinks" : "";
}
const BACKUP_DIR = ".backups";
/**
 * Total time, in milliseconds, the server gives every plugin effect to end on
 * shutdown (all plugins share this one budget). It stays below the desktop
 * server's 20 s stop limit (`desktop/server/start.mjs`).
 */
export const PLUGIN_STOP_BUDGET_MS = 8_000;
/**
 * Longest time an interactive plugin switch (Settings) waits for effect
 * disposal before answering; the remaining unwinding continues detached.
 */
export const PLUGIN_SWITCH_ANSWER_MS = 2_000;
const DEFAULT_EFFECT_DISPOSE_TIMEOUT_MS = PLUGIN_STOP_BUDGET_MS;
const MAX_EFFECT_LABEL_CHARS = 128;
const MAX_UNWIND_MESSAGE_CHARS = 500;
const execFileAsync = promisify(execFile);
const DEFAULT_PLUGIN_INSTALL_TIMEOUT_MS = 120_000;

/** Plugins that own long-running processes end first on shutdown. */
const PROCESS_OWNER_PLUGINS = new Set([
  "@decaf-ts/harness-terminal",
  "@decaf-ts/harness-browser",
  "@decaf-ts/harness-providers",
  "@decaf-ts/harness-remote",
  "@decaf-ts/harness-office",
  "@decaf-ts/harness-hooks",
  "terminal",
  "browser",
  "providers",
  "remote",
  "office",
  "hooks",
]);

interface UnwindOptions {
  /** Absolute epoch milliseconds after which disposal stops waiting. */
  deadline?: number;
}

interface PendingStop {
  label?: string;
  group?: string;
  promise: Promise<void>;
}

const NPM_PACKAGE_NAME_PATTERN =
  /^(?:@[a-z0-9-*~][a-z0-9-*._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;

function validatePluginPackageName(name: unknown): string {
  const value = typeof name === "string" ? name : "";
  const fail = (reason: string): never => {
    throw new PluginLoadError(
      `Invalid plugin package name "${String(name)}": ${reason}`
    );
  };
  if (!value) fail("a package name is required");
  if (value !== value.trim()) fail("leading or trailing whitespace is not allowed");
  if (value.length > 214) fail("the name exceeds 214 characters");
  if (value === "." || value === "..") fail("path traversal is not allowed");
  if (value.startsWith(".") || value.startsWith("_"))
    fail("the name cannot start with a period or underscore");
  if (value === "node_modules" || value === "favicon.ico")
    fail("the name is reserved by npm");
  if (!NPM_PACKAGE_NAME_PATTERN.test(value))
    fail(
      "names must be lowercase, URL-safe, and either unscoped or a single @scope/name pair"
    );
  return value;
}

/**
 * @description Whether a path must never trigger plugin hot reloads
 * @summary Ignores dependency trees (`node_modules`), the vendored `upstream`
 * checkout, git metadata, loader module-cache snapshots, update backup trees,
 * and in-flight staging directories so the watcher only reacts to plugin source
 * changes. The check applies to any path segment, so nested ignored folders are
 * excluded as well as ignored roots.
 * @param {string} target - absolute or relative path to classify.
 * @return {boolean} true when the path must be ignored by the watcher.
 * @function isIgnoredPluginWatchPath
 * @category Plugins
 */
export function isIgnoredPluginWatchPath(target: string): boolean {
  const segments = resolve(target).split(/[\\/]+/);
  return segments.some(
    (segment) =>
      segment === "node_modules" ||
      segment === "upstream" ||
      segment === ".git" ||
      segment === "module-cache" ||
      segment === ".backups" ||
      segment.startsWith(".staging-") ||
      segment.startsWith(".bak-")
  );
}

function safeToken(value: string): string {
  const cleaned = value
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^[._]+/, "")
    .slice(0, 96);
  if (cleaned) return cleaned;
  return createHash("sha256").update(value).digest("hex").slice(0, 16);
}

function clearRequireCacheUnder(root: string): void {
  if (typeof require === "undefined" || !require?.cache) return;
  const resolved = resolve(root);
  const prefix = `${resolved}${sep}`;
  for (const key of Object.keys(require.cache)) {
    if (key === resolved || key.startsWith(prefix)) {
      delete require.cache[key];
    }
  }
}

const snapshotResolutionRoots = new Map<string, string>();
let snapshotCjsResolverInstalled = false;

function registerSnapshotResolutionRoot(
  packageRoot: string,
  sourceRoot: string
): void {
  installSnapshotCjsResolver();
  snapshotResolutionRoots.set(resolve(packageRoot), resolve(sourceRoot));
}

function unregisterSnapshotResolutionRoot(snapshotRoot: string): void {
  const root = resolve(snapshotRoot);
  const prefix = `${root}${sep}`;
  for (const key of [...snapshotResolutionRoots.keys()]) {
    if (key === root || key.startsWith(prefix)) {
      snapshotResolutionRoots.delete(key);
    }
  }
}

function originalSourcePathForSnapshotFile(
  file: string
): string | undefined {
  const resolvedFile = resolve(file);
  let matched: { root: string; sourceRoot: string } | undefined;
  for (const [root, sourceRoot] of snapshotResolutionRoots) {
    if (isPathInside(root, resolvedFile)) {
      if (!matched || root.length > matched.root.length) {
        matched = { root, sourceRoot };
      }
    }
  }
  if (!matched) return undefined;
  return join(
    matched.sourceRoot,
    relative(matched.root, resolvedFile)
  );
}

function isSnapshotBareSpecifier(request: unknown): request is string {
  return (
    typeof request === "string" &&
    request.length > 0 &&
    !request.startsWith(".") &&
    !request.startsWith("#") &&
    !request.startsWith("/") &&
    !isAbsolute(request) &&
    !isBuiltin(request)
  );
}

function installSnapshotCjsResolver(): void {
  if (snapshotCjsResolverInstalled) return;
  snapshotCjsResolverInstalled = true;
  const moduleApi = Module as unknown as {
    _resolveFilename?: (
      request: string,
      parent?: { filename?: string },
      isMain?: boolean,
      options?: unknown
    ) => string;
  };
  const original = moduleApi._resolveFilename;
  if (typeof original !== "function") return;
  moduleApi._resolveFilename = function (
    request: string,
    parent?: { filename?: string },
    isMain?: boolean,
    options?: unknown
  ): string {
    if (parent?.filename && isSnapshotBareSpecifier(request)) {
      const originalFile = originalSourcePathForSnapshotFile(
        parent.filename
      );
      if (originalFile) {
        try {
          return createRequire(originalFile).resolve(request);
        } catch {
          // Fall through to the default resolver when the plugin-local
          // dependency cannot be resolved from the original package root.
        }
      }
    }
    return original.call(moduleApi, request, parent, isMain, options);
  };
}

interface JsToken {
  type: "ident" | "string" | "punct" | "number" | "template" | "regex";
  start: number;
  end: number;
  value: string;
}

interface SnapshotImportReplacement {
  start: number;
  end: number;
  value: string;
}

interface SnapshotResolutionCache {
  esm: Map<string, string>;
  cjs: Map<string, string>;
  packageJson: Map<string, Record<string, any> | undefined>;
}

const JS_REGEX_PREFIX_KEYWORDS = new Set([
  "await",
  "case",
  "delete",
  "do",
  "else",
  "in",
  "instanceof",
  "new",
  "of",
  "return",
  "throw",
  "typeof",
  "void",
  "yield",
]);

function decodeJsStringContent(raw: string): string | undefined {
  let output = "";
  for (let index = 0; index < raw.length; index += 1) {
    const character = raw[index];
    if (character !== "\\") {
      output += character;
      continue;
    }
    index += 1;
    if (index >= raw.length) return undefined;
    const escape = raw[index];
    switch (escape) {
      case "n":
        output += "\n";
        break;
      case "r":
        output += "\r";
        break;
      case "t":
        output += "\t";
        break;
      case "b":
        output += "\b";
        break;
      case "f":
        output += "\f";
        break;
      case "v":
        output += "\v";
        break;
      case "0":
        output += "\0";
        break;
      case "\n":
        break;
      case "\r":
        if (raw[index + 1] === "\n") index += 1;
        break;
      case "x": {
        const hex = raw.slice(index + 1, index + 3);
        if (!/^[0-9a-fA-F]{2}$/.test(hex)) return undefined;
        output += String.fromCharCode(parseInt(hex, 16));
        index += 2;
        break;
      }
      case "u": {
        if (raw[index + 1] === "{") {
          const end = raw.indexOf("}", index + 2);
          if (end < 0) return undefined;
          const hex = raw.slice(index + 2, end);
          if (!/^[0-9a-fA-F]+$/.test(hex)) return undefined;
          const codePoint = parseInt(hex, 16);
          if (codePoint > 0x10ffff) return undefined;
          output += String.fromCodePoint(codePoint);
          index = end;
        } else {
          const hex = raw.slice(index + 1, index + 5);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) return undefined;
          output += String.fromCharCode(parseInt(hex, 16));
          index += 4;
        }
        break;
      }
      default:
        output += escape;
        break;
    }
  }
  return output;
}

function readJsStringToken(
  source: string,
  start: number
): { end: number; value?: string } {
  const quote = source[start];
  let raw = "";
  let index = start + 1;
  while (index < source.length) {
    const character = source[index];
    if (character === "\\") {
      raw += character;
      if (index + 1 < source.length) {
        raw += source[index + 1];
        index += 2;
      } else {
        index += 1;
      }
      continue;
    }
    if (character === quote) {
      return { end: index + 1, value: decodeJsStringContent(raw) };
    }
    if (character === "\n" || character === "\r") {
      return { end: index };
    }
    raw += character;
    index += 1;
  }
  return { end: index };
}

function skipJsTemplateLiteral(source: string, start: number): number {
  let index = start + 1;
  let mode: "template" | "code" = "template";
  let braceDepth = 0;
  while (index < source.length) {
    const character = source[index];
    if (mode === "template") {
      if (character === "\\") {
        index += 2;
        continue;
      }
      if (character === "`") return index + 1;
      if (character === "$" && source[index + 1] === "{") {
        mode = "code";
        braceDepth = 1;
        index += 2;
        continue;
      }
      index += 1;
      continue;
    }
    if (character === "'" || character === '"') {
      index = Math.max(readJsStringToken(source, index).end, index + 1);
      continue;
    }
    if (character === "`") {
      index = Math.max(skipJsTemplateLiteral(source, index), index + 1);
      continue;
    }
    if (character === "/" && source[index + 1] === "/") {
      index += 2;
      while (
        index < source.length &&
        source[index] !== "\n" &&
        source[index] !== "\r"
      ) {
        index += 1;
      }
      continue;
    }
    if (character === "/" && source[index + 1] === "*") {
      const end = source.indexOf("*/", index + 2);
      index = end < 0 ? source.length : end + 2;
      continue;
    }
    if (character === "{") {
      braceDepth += 1;
      index += 1;
      continue;
    }
    if (character === "}") {
      braceDepth -= 1;
      index += 1;
      if (braceDepth === 0) mode = "template";
      continue;
    }
    index += 1;
  }
  return index;
}

function skipJsRegexLiteral(source: string, start: number): number {
  let index = start + 1;
  let inClass = false;
  while (index < source.length) {
    const character = source[index];
    if (character === "\\") {
      index += 2;
      continue;
    }
    if (character === "[") {
      inClass = true;
      index += 1;
      continue;
    }
    if (character === "]") {
      inClass = false;
      index += 1;
      continue;
    }
    if (character === "/" && !inClass) {
      index += 1;
      while (index < source.length && /[A-Za-z]/.test(source[index])) {
        index += 1;
      }
      return index;
    }
    if (character === "\n" || character === "\r") return index;
    index += 1;
  }
  return index;
}

function canStartJsRegex(previous: JsToken | undefined): boolean {
  if (!previous) return true;
  if (previous.type === "punct") {
    return ![")", "]", "}"].includes(previous.value);
  }
  if (previous.type === "ident") {
    return JS_REGEX_PREFIX_KEYWORDS.has(previous.value);
  }
  return false;
}

function tokenizeJs(source: string): JsToken[] {
  const tokens: JsToken[] = [];
  let index = 0;
  while (index < source.length) {
    const character = source[index];
    if (/\s/.test(character)) {
      index += 1;
      continue;
    }
    if (character === "/" && source[index + 1] === "/") {
      index += 2;
      while (
        index < source.length &&
        source[index] !== "\n" &&
        source[index] !== "\r"
      ) {
        index += 1;
      }
      continue;
    }
    if (character === "/" && source[index + 1] === "*") {
      const end = source.indexOf("*/", index + 2);
      index = end < 0 ? source.length : end + 2;
      continue;
    }
    if (character === '"' || character === "'") {
      const result = readJsStringToken(source, index);
      tokens.push({
        type: "string",
        start: index,
        end: result.end,
        value: result.value ?? "",
      });
      index = Math.max(result.end, index + 1);
      continue;
    }
    if (character === "`") {
      const end = skipJsTemplateLiteral(source, index);
      tokens.push({ type: "template", start: index, end, value: "" });
      index = Math.max(end, index + 1);
      continue;
    }
    if (
      character === "/" &&
      canStartJsRegex(tokens[tokens.length - 1])
    ) {
      const end = skipJsRegexLiteral(source, index);
      tokens.push({ type: "regex", start: index, end, value: "" });
      index = Math.max(end, index + 1);
      continue;
    }
    if (/[A-Za-z_$]/.test(character)) {
      let end = index + 1;
      while (end < source.length && /[A-Za-z0-9_$]/.test(source[end])) {
        end += 1;
      }
      tokens.push({
        type: "ident",
        start: index,
        end,
        value: source.slice(index, end),
      });
      index = end;
      continue;
    }
    if (
      /[0-9]/.test(character) ||
      (character === "." && /[0-9]/.test(source[index + 1] ?? ""))
    ) {
      let end = index + 1;
      while (end < source.length && /[0-9A-Za-z_.]/.test(source[end])) {
        end += 1;
      }
      tokens.push({
        type: "number",
        start: index,
        end,
        value: source.slice(index, end),
      });
      index = end;
      continue;
    }
    tokens.push({
      type: "punct",
      start: index,
      end: index + 1,
      value: character,
    });
    index += 1;
  }
  return tokens;
}

function isUnrewritableSpecifier(specifier: string): boolean {
  return (
    !specifier ||
    specifier.startsWith("/") ||
    specifier.startsWith("#") ||
    specifier.startsWith("file:") ||
    specifier.startsWith("data:") ||
    specifier.startsWith("node:") ||
    isAbsolute(specifier) ||
    isBuiltin(specifier)
  );
}

function parseBareSpecifier(
  specifier: string
): { name: string; subpath: string } | undefined {
  const parts = specifier.split("/");
  if (specifier.startsWith("@")) {
    if (parts.length < 2) return undefined;
    const name = `${parts[0]}/${parts[1]}`;
    return {
      name,
      subpath: parts.length === 2 ? "." : `./${parts.slice(2).join("/")}`,
    };
  }
  return {
    name: parts[0],
    subpath: parts.length === 1 ? "." : `./${parts.slice(1).join("/")}`,
  };
}

async function findPackageDirectoryFor(
  packageName: string,
  startDirectory: string
): Promise<string | undefined> {
  let directory = resolve(startDirectory);
  for (let depth = 0; depth < 128; depth += 1) {
    const candidate = join(directory, "node_modules", packageName);
    try {
      const info = await stat(candidate);
      if (info.isDirectory()) return candidate;
    } catch {
      // Keep walking up the source ancestors.
    }
    const parent = dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  return undefined;
}

async function readPackageJsonForSnapshot(
  packageDirectory: string,
  cache: SnapshotResolutionCache
): Promise<Record<string, any> | undefined> {
  if (cache.packageJson.has(packageDirectory)) {
    return cache.packageJson.get(packageDirectory);
  }
  try {
    const parsed = JSON.parse(
      await readFile(join(packageDirectory, "package.json"), "utf8")
    ) as Record<string, any>;
    cache.packageJson.set(packageDirectory, parsed);
    return parsed;
  } catch {
    cache.packageJson.set(packageDirectory, undefined);
    return undefined;
  }
}

function resolveConditionalExportTarget(
  value: unknown,
  conditions: Set<string>,
  patternMatch?: string
): string | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === "string") {
    if (!value.startsWith("./")) return undefined;
    return patternMatch !== undefined
      ? value.split("*").join(patternMatch)
      : value;
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      const resolved = resolveConditionalExportTarget(
        entry,
        conditions,
        patternMatch
      );
      if (resolved) return resolved;
    }
    return undefined;
  }
  if (typeof value === "object") {
    for (const [condition, target] of Object.entries(
      value as Record<string, unknown>
    )) {
      if (condition === "default" || conditions.has(condition)) {
        const resolved = resolveConditionalExportTarget(
          target,
          conditions,
          patternMatch
        );
        if (resolved) return resolved;
      }
    }
  }
  return undefined;
}

function resolvePackageExportsTarget(
  packageDirectory: string,
  exportsField: unknown,
  subpath: string
): string | undefined {
  const conditions = new Set(["node", "import", "default"]);
  let matchedValue: unknown;
  let patternMatch: string | undefined;
  if (typeof exportsField === "string" || Array.isArray(exportsField)) {
    if (subpath !== ".") return undefined;
    matchedValue = exportsField;
  } else if (exportsField && typeof exportsField === "object") {
    const record = exportsField as Record<string, unknown>;
    const keys = Object.keys(record);
    const isSubpathMap = keys.some((key) => key.startsWith("."));
    if (!isSubpathMap) {
      if (subpath !== ".") return undefined;
      matchedValue = record;
    } else if (Object.prototype.hasOwnProperty.call(record, subpath)) {
      matchedValue = record[subpath];
    } else {
      let best: { key: string; prefixLength: number; match: string } | undefined;
      for (const key of keys) {
        const star = key.indexOf("*");
        if (star < 0) continue;
        const prefix = key.slice(0, star);
        const suffix = key.slice(star + 1);
        if (
          subpath.startsWith(prefix) &&
          subpath.endsWith(suffix) &&
          subpath.length >= prefix.length + suffix.length &&
          (!best || prefix.length > best.prefixLength)
        ) {
          best = {
            key,
            prefixLength: prefix.length,
            match: subpath.slice(prefix.length, subpath.length - suffix.length),
          };
        }
      }
      if (best) {
        matchedValue = record[best.key];
        patternMatch = best.match;
      }
    }
  }
  if (matchedValue === undefined) return undefined;
  const relativeTarget = resolveConditionalExportTarget(
    matchedValue,
    conditions,
    patternMatch
  );
  if (!relativeTarget) return undefined;
  const resolvedTarget = resolve(packageDirectory, relativeTarget);
  if (!isPathInside(packageDirectory, resolvedTarget)) return undefined;
  return resolvedTarget;
}

async function resolveOriginalEsmSpecifier(
  specifier: string,
  originalFile: string,
  cache: SnapshotResolutionCache
): Promise<string | undefined> {
  const parsed = parseBareSpecifier(specifier);
  if (!parsed) return undefined;
  const packageDirectory = await findPackageDirectoryFor(
    parsed.name,
    dirname(originalFile)
  );
  if (!packageDirectory) return undefined;
  const packageJson = await readPackageJsonForSnapshot(
    packageDirectory,
    cache
  );
  if (!packageJson) return undefined;
  if (packageJson.exports !== undefined) {
    const target = resolvePackageExportsTarget(
      packageDirectory,
      packageJson.exports,
      parsed.subpath
    );
    if (!target) return undefined;
    try {
      const info = await stat(target);
      if (info.isFile()) return target;
    } catch {
      return undefined;
    }
    return undefined;
  }
  try {
    return createRequire(originalFile).resolve(specifier);
  } catch {
    return undefined;
  }
}

async function rewriteSnapshotSpecifier(
  specifier: string,
  kind: "esm" | "cjs",
  originalFile: string,
  sourceRoot: string,
  cache: SnapshotResolutionCache
): Promise<string | undefined> {
  if (isUnrewritableSpecifier(specifier)) return undefined;
  const key = `${originalFile}\u0000${specifier}`;
  const cached = kind === "esm" ? cache.esm.get(key) : cache.cjs.get(key);
  if (cached !== undefined) return cached || undefined;
  let resolved: string | undefined;
  if (specifier.startsWith(".")) {
    const candidate = resolve(dirname(originalFile), specifier);
    if (isPathInside(sourceRoot, candidate)) {
      (kind === "esm" ? cache.esm : cache.cjs).set(key, "");
      return undefined;
    }
    try {
      resolved = createRequire(originalFile).resolve(specifier);
    } catch {
      resolved = candidate;
    }
  } else if (kind === "cjs") {
    try {
      resolved = createRequire(originalFile).resolve(specifier);
    } catch {
      resolved = undefined;
    }
  } else {
    resolved = await resolveOriginalEsmSpecifier(
      specifier,
      originalFile,
      cache
    );
    if (!resolved) {
      try {
        resolved = createRequire(originalFile).resolve(specifier);
      } catch {
        resolved = undefined;
      }
    }
  }
  const rewritten = resolved
    ? kind === "esm"
      ? pathToFileURL(resolved).href
      : resolved
    : undefined;
  (kind === "esm" ? cache.esm : cache.cjs).set(key, rewritten ?? "");
  return rewritten;
}

async function collectSnapshotImportReplacements(
  source: string,
  originalFile: string,
  sourceRoot: string,
  cache: SnapshotResolutionCache
): Promise<SnapshotImportReplacement[]> {
  const tokens = tokenizeJs(source);
  const replacements: SnapshotImportReplacement[] = [];
  const seenStarts = new Set<number>();
  const addReplacement = async (
    token: JsToken | undefined,
    kind: "esm" | "cjs"
  ): Promise<void> => {
    if (
      !token ||
      token.type !== "string" ||
      !token.value ||
      seenStarts.has(token.start) ||
      token.value.includes("\n") ||
      token.value.includes("\r")
    ) {
      return;
    }
    const rewritten = await rewriteSnapshotSpecifier(
      token.value,
      kind,
      originalFile,
      sourceRoot,
      cache
    );
    if (rewritten && rewritten !== token.value) {
      seenStarts.add(token.start);
      replacements.push({
        start: token.start,
        end: token.end,
        value: JSON.stringify(rewritten),
      });
    }
  };
  const isMemberAccess = (index: number): boolean => {
    const previous = tokens[index - 1];
    return previous?.type === "punct" && previous.value === ".";
  };
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.type !== "ident") continue;
    if (token.value === "import" && !isMemberAccess(index)) {
      const next = tokens[index + 1];
      if (!next) continue;
      if (next.type === "punct" && next.value === "(") {
        await addReplacement(tokens[index + 2], "esm");
        continue;
      }
      if (next.type === "punct" && next.value === ".") continue;
      if (next.type === "string") {
        await addReplacement(next, "esm");
        continue;
      }
      const plausible =
        next.type === "ident" ||
        (next.type === "punct" &&
          (next.value === "{" || next.value === "*"));
      if (!plausible) continue;
      for (let cursor = index + 2; cursor < tokens.length; cursor += 1) {
        const current = tokens[cursor];
        if (current.type === "punct" && current.value === ";") break;
        if (
          current.type === "ident" &&
          (current.value === "import" || current.value === "export")
        ) {
          break;
        }
        if (current.type === "ident" && current.value === "from") {
          await addReplacement(tokens[cursor + 1], "esm");
          break;
        }
      }
      continue;
    }
    if (token.value === "export" && !isMemberAccess(index)) {
      let cursor = index + 1;
      const first = tokens[cursor];
      if (!first) continue;
      if (first.type === "ident" && first.value === "type") {
        const second = tokens[cursor + 1];
        if (
          !(
            second?.type === "punct" &&
            (second.value === "{" || second.value === "*")
          )
        ) {
          continue;
        }
        cursor += 1;
      }
      const form = tokens[cursor];
      if (
        !(
          form?.type === "punct" &&
          (form.value === "*" || form.value === "{")
        )
      ) {
        continue;
      }
      for (; cursor < tokens.length; cursor += 1) {
        const current = tokens[cursor];
        if (current.type === "punct" && current.value === ";") break;
        if (current.type === "ident" && current.value === "export") break;
        if (current.type === "ident" && current.value === "from") {
          await addReplacement(tokens[cursor + 1], "esm");
          break;
        }
      }
      continue;
    }
    if (token.value === "require" && !isMemberAccess(index)) {
      const next = tokens[index + 1];
      if (!next) continue;
      if (next.type === "punct" && next.value === "(") {
        await addReplacement(tokens[index + 2], "cjs");
      } else if (
        next.type === "punct" &&
        next.value === "." &&
        tokens[index + 2]?.type === "ident" &&
        tokens[index + 2]?.value === "resolve" &&
        tokens[index + 3]?.type === "punct" &&
        tokens[index + 3]?.value === "("
      ) {
        await addReplacement(tokens[index + 4], "cjs");
      }
    }
  }
  return replacements.sort((left, right) => right.start - left.start);
}

async function rewriteSnapshotPackageImports(
  packageRoot: string,
  sourceRoot: string
): Promise<void> {
  const cache: SnapshotResolutionCache = {
    esm: new Map(),
    cjs: new Map(),
    packageJson: new Map(),
  };
  const visit = async (directory: string): Promise<void> => {
    const entries = await readdir(directory, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      if (
        entry.name === "node_modules" ||
        entry.name === ".git" ||
        entry.name.startsWith(".staging-") ||
        entry.name.startsWith(".bak-")
      ) {
        continue;
      }
      const fullPath = join(directory, entry.name);
      const info = await lstat(fullPath);
      if (info.isSymbolicLink()) continue;
      if (info.isDirectory()) {
        await visit(fullPath);
        continue;
      }
      if (!info.isFile() || !/\.(?:cjs|mjs|js)$/i.test(entry.name)) continue;
      const originalFile = join(
        sourceRoot,
        relative(packageRoot, fullPath)
      );
      const source = await readFile(fullPath, "utf8");
      const replacements = await collectSnapshotImportReplacements(
        source,
        originalFile,
        sourceRoot,
        cache
      );
      if (replacements.length === 0) continue;
      let rewritten = source;
      for (const replacement of replacements) {
        rewritten =
          rewritten.slice(0, replacement.start) +
          replacement.value +
          rewritten.slice(replacement.end);
      }
      if (rewritten !== source) {
        await writeFile(fullPath, rewritten, { mode: 0o600 });
      }
    }
  };
  await visit(resolve(packageRoot));
}

function uniquePaths(values: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    if (typeof value !== "string" || !value.trim()) continue;
    const resolved = resolve(value);
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    result.push(resolved);
  }
  return result;
}

function normalizePluginNameList(values?: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values ?? []) {
    if (typeof value !== "string") continue;
    const name = value.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    result.push(name);
  }
  return result;
}

function firstDefinedConfigMap(
  primary: Record<string, Record<string, unknown>> | undefined,
  alias: Record<string, Record<string, unknown>> | undefined
): Record<string, Record<string, unknown>> | undefined {
  return primary !== undefined ? primary : alias;
}

function redactRegistryUrl(value: string): string {
  try {
    const url = new URL(value);
    if (url.username || url.password) {
      url.username = "***";
      url.password = "***";
    }
    return url.toString();
  } catch {
    return value.replace(/\/\/[^/@\s]*@/g, "//***@");
  }
}

function redactCredentials(value: string): string {
  return value.replace(/\/\/[^/\s@]+@/g, "//***@");
}

function stripDiagnosticControl(text: string): string {
  let cleaned = "";
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code === 0x1b) {
      const next = text[index + 1];
      if (next === "[") {
        let end = index + 2;
        while (end < text.length) {
          const terminator = text.charCodeAt(end);
          if (terminator >= 0x40 && terminator <= 0x7e) break;
          end += 1;
        }
        index = end;
        continue;
      }
      if (next === "]") {
        let end = index + 2;
        while (end < text.length) {
          if (text.charCodeAt(end) === 0x07) break;
          if (
            text.charCodeAt(end) === 0x1b &&
            text[end + 1] === "\\"
          ) {
            end += 1;
            break;
          }
          end += 1;
        }
        index = end;
        continue;
      }
      index += 1;
      continue;
    }
    if (code === 0x09 || code === 0x0a || code === 0x0d) {
      cleaned += " ";
      continue;
    }
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) continue;
    cleaned += text[index];
  }
  return cleaned;
}

function redactDiagnosticText(text: string): string {
  let current = text;
  for (let pass = 0; pass < 8; pass += 1) {
    let redacted: string;
    try {
      redacted = redactSecrets(current);
    } catch {
      return "";
    }
    if (redacted === current) return current;
    current = stripDiagnosticControl(redacted);
  }
  return current;
}

/**
 * @description Sanitizes free-form diagnostics before logging or status export
 * @summary Redacts secret-shaped values with `redactSecrets`, normalizes tabs
 * and newlines to spaces, strips ANSI CSI escapes and remaining ASCII/Unicode
 * control characters, trims whitespace, and truncates the result to `maxChars`
 * with an ellipsis. Returns `undefined` for nullish, empty, or fully stripped
 * values; failures inside redaction degrade to an empty string.
 * @param {unknown} value - Raw diagnostic text.
 * @param {number} maxChars - Maximum retained character count including ellipsis.
 * @return {string | undefined} Sanitized diagnostic, or `undefined` when empty.
 * @function sanitizeDiagnostic
 * @category Plugins
 */
function sanitizeDiagnostic(
  value: unknown,
  maxChars: number
): string | undefined {
  if (value === undefined || value === null) return undefined;
  let text = stripDiagnosticControl(String(value));
  text = redactDiagnosticText(text).trim();
  if (text.length > maxChars) {
    text = `${text.slice(0, maxChars - 1)}\u2026`;
  }
  return text.length ? text : undefined;
}

function sanitizeStatusError(value: unknown): string | undefined {
  return sanitizeDiagnostic(value, MAX_UNWIND_MESSAGE_CHARS);
}

/** The answer to an operator toggle that did not change the plugin; the error class carries the reason. */
function refusal(
  plugin: string,
  why: string,
  Failure: new (msg: string) => HarnessError = PluginToggleRefusedError
): HarnessError {
  return new Failure(`Plugin "${plugin}" was not changed: ${why}`);
}

function validateRegistryUrl(registry: string): string {
  let url: URL;
  try {
    url = new URL(registry);
  } catch {
    throw new PluginLoadError(
      `Plugin registry "${redactRegistryUrl(registry)}" is not a valid URL`
    );
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new PluginLoadError(
      `Plugin registry "${redactRegistryUrl(registry)}" must use http or https`
    );
  }
  if (url.username || url.password) {
    throw new PluginLoadError(
      `Plugin registry "${redactRegistryUrl(registry)}" must not embed credentials`
    );
  }
  return registry;
}

function isStringRecord(value: unknown): value is Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value as Record<string, unknown>).every(
    (entry) => typeof entry === "string"
  );
}

function isBooleanRecord(value: unknown): value is Record<string, boolean> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value as Record<string, unknown>).every(
    (entry) => typeof entry === "boolean"
  );
}

/** Longest title of an onboarding block, in characters. */
const ONBOARDING_TITLE_MAX = 40;
/** Longest description of an onboarding block, in characters. */
const ONBOARDING_DESCRIPTION_MAX = 80;

type OnboardingTextResult =
  | { readonly text: PluginOnboardingText }
  | { readonly problem: string };

/** Reads one language map of the onboarding block: `en` required, `pt` when given, both within the limit. */
function onboardingText(
  raw: unknown,
  limit: number,
  name: string
): OnboardingTextResult | undefined {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { problem: `${name} is not an object` };
  }
  const record = raw as Record<string, unknown>;
  const read = (language: "en" | "pt"): string | undefined | { problem: string } => {
    const value = record[language];
    if (value === undefined) return undefined;
    if (typeof value !== "string") return { problem: `${name}.${language} is not a string` };
    const text = value.trim();
    if (text.length > limit) {
      return { problem: `${name}.${language} is longer than ${limit} characters` };
    }
    return text;
  };
  const en = read("en");
  if (en === undefined) return { problem: `${name}.en is missing` };
  if (typeof en === "object") return en;
  if (!en) return { problem: `${name}.en is empty` };
  const pt = read("pt");
  if (pt && typeof pt === "object") return pt;
  return { text: { en, ...(pt ? { pt } : {}) } };
}

/** Reads `decaf.plugin.onboarding`; an invalid block gives the reason and is ignored. */
function onboardingDeclaration(raw: unknown): {
  readonly declaration?: PluginOnboardingDeclaration;
  readonly problem?: string;
} {
  if (raw === undefined) return {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { problem: "it is not an object" };
  }
  const record = raw as Record<string, unknown>;
  const title = onboardingText(record["title"], ONBOARDING_TITLE_MAX, "title");
  if (!title) return { problem: "title is missing" };
  if ("problem" in title) return { problem: title.problem };
  const description = onboardingText(
    record["description"],
    ONBOARDING_DESCRIPTION_MAX,
    "description"
  );
  if (description && "problem" in description) return { problem: description.problem };
  const order = record["order"];
  if (order !== undefined && (typeof order !== "number" || !Number.isFinite(order))) {
    return { problem: "order is not a number" };
  }
  const optional = record["optional"];
  if (optional !== undefined && typeof optional !== "boolean") {
    return { problem: "optional is not a boolean" };
  }
  const selected = record["selected"];
  if (selected !== undefined && typeof selected !== "boolean") {
    return { problem: "selected is not a boolean" };
  }
  return {
    declaration: {
      ...(order !== undefined ? { order: order as number } : {}),
      ...(optional === true ? { optional: true as const } : {}),
      ...(selected === true ? { selected: true as const } : {}),
      title: title.text,
      ...(description ? { description: description.text } : {}),
    },
  };
}

function newLoadedPlugin(plugin: InstalledPlugin): LoadedPlugin {
  return {
    plugin,
    bundles: [],
    contributions: [],
    definitions: [],
    llmProviders: [],
    disposers: [],
    alwaysDisposers: [],
    alwaysRegistered: false,
    trusted: false,
    enabled: false,
    desired: false,
    state: "inactive",
    pendingStops: [],
    configHandlers: [],
  };
}

function packageEntryModule(manifest: Record<string, any>): string | undefined {
  if (typeof manifest.main === "string" && manifest.main.length) {
    return manifest.main;
  }
  const exportsField = manifest.exports;
  if (typeof exportsField === "string") return exportsField;
  if (!exportsField || typeof exportsField !== "object") return undefined;
  const pick = (value: unknown): string | undefined => {
    if (typeof value === "string") return value;
    if (!value || typeof value !== "object") return undefined;
    const record = value as Record<string, unknown>;
    return (
      pick(record.default) ??
      pick(record.import) ??
      pick(record.require) ??
      pick(record.node)
    );
  };
  return pick((exportsField as Record<string, unknown>)["."]);
}

function isCommonJsHost(): boolean {
  return (
    typeof module !== "undefined" &&
    typeof (module as { exports?: unknown }).exports !== "undefined"
  );
}

function resolveCommonJsPluginEntry(
  esmEntry: string,
  require: ReturnType<typeof createRequire>
): string | undefined {
  const match = /^(.*)[\\/]lib[\\/]esm[\\/](.+)\.js$/.exec(esmEntry);
  if (!match) return undefined;
  const candidate = join(match[1], "lib", "cjs", `${match[2]}.cjs`);
  try {
    return require.resolve(candidate);
  } catch {
    return undefined;
  }
}

function requirePluginModule(
  resolved: string,
  require: ReturnType<typeof createRequire>
): Readonly<Record<string, unknown>> {
  delete require.cache[resolved];
  return require(resolved) as Readonly<Record<string, unknown>>;
}

/**
 * @description Discovers and mounts harness plugin packages
 * @summary A harness plugin is an npm package whose `package.json` declares
 * `decaf.plugin.bundles`. The loader discovers installed packages on
 * disk, imports each bundle entrypoint through `ObjectLoader`, and registers
 * the bundles after the built-in profile bundles. Boot activation is
 * allowlist-only with strict disabled-wins precedence: effective boot
 * allowlist is `(enabled ∪ patchEnabled) − disabled − patchDisabled` excluding
 * uninstalled names. `disabled` is the immutable operator kill-switch and can
 * never be lifted at runtime; `patchDisabled` is the persisted patch-overlay
 * kill-switch lifted only by an explicit operator {@link setEnabled} enable
 * that updates and persists the overlay. A discovered plugin that is disabled
 * or not allowlisted stays inactive and its modules are never resolved,
 * imported, or registered until authorized. Enabling a plugin is full
 * process-level trust (see {@link PLUGIN_TRUST_MODEL}). Failures are wrapped in
 * {@link PluginLoadError}. Lifecycle operations (`activate`/`enable`,
 * `disable`, `setEnabled`, `update`, `remove`, and discovery prune) are
 * serialized per plugin; disabling, removing, updating, or pruning unwinds
 * every effect in reverse order, awaiting each sync or async disposer with a
 * per-disposer timeout (`PluginLoaderConfig.effectDisposeTimeoutMs`, default
 * 8000ms; `0`/`Infinity` waits indefinitely) and marking the plugin
 * non-routable through {@link isEnabled} while a disable transition is in
 * flight. Disposer timeouts and failures are logged once and surfaced through
 * {@link PluginStatus.unwindErrors} without skipping the remaining effects;
 * labels, groups, and unwind messages are secret-redacted, control/ANSI
 * stripped, and truncated before reporting, and labelled/grouped active
 * effects are summarized in {@link PluginStatus.effects}.
 * @class PluginLoaderService
 * @category Plugins
 * @example
 * ```typescript
 * const loader = new PluginLoaderService();
 * loader.initialize({ roots: ["./fixtures/plugins"] }, (plugin) =>
 *   createContext(plugin)
 * );
 * await loader.activateAll();
 * await loader.disable("my-plugin");
 * ```
 */
@service("harness-plugins")
export class PluginLoaderService extends Service {
  private config: PluginLoaderConfig = {};
  private readonly loader = new ObjectLoader({ family: "generic" });
  private readonly installed = new Map<string, LoadedPlugin>();
  /** Plugins whose invalid onboarding block was already warned about, once per loader. */
  private readonly warnedOnboarding = new Set<string>();
  private readonly moduleSnapshots = new Map<string, ModuleSnapshot>();
  private readonly reloadDigests = new Map<string, string>();
  private readonly installSources = new Map<string, string>();
  private readonly uninstalledNames = new Set<string>();
  private contributions = new ContributionRegistry();
  private readonly commandHandlers = new CommandRegistry();
  private contextFactory?: BundleContextFactory;
  private initialized = false;
  private resolvedLoadingMode: PluginLoadingMode = "npm";
  private readonly lifecycleLocks = new Map<string, Promise<void>>();
  private registry?: HarnessRegistry;
  private unsubscribeServiceChanges?: () => void;
  private reconciling?: Promise<void>;
  private reconcileRequested = false;
  private readonly replacedServices = new Map<string, string | undefined>();
  private readonly configOverrides = new Map<string, Record<string, unknown>>();
  private restartRequirement?: { requiresRestart: boolean; restartReason?: string };
  private hardDisabled = new Set<string>();
  private locked = new Set<string>();
  private overlayDisabled = new Set<string>();
  private patchEnabled = new Set<string>();

  constructor() {
    super();
  }

  /**
   * @description Serializes lifecycle operations for one plugin
   * @summary Chains `operation` behind any in-flight operation registered for
   * the same plugin name and releases the queue on completion. Nested calls
   * from within the same async context re-enter without deadlocking, so
   * `setEnabled`, `remove`, and `update` can call `enable`/`disable` while
   * holding the lock. All waiters observe the same per-plugin ordering.
   * @template T The operation result type.
   * @param {string} name - Plugin package name whose lifecycle is locked.
   * @param {function(): Promise<T>} operation - Lifecycle work to run under the lock.
   * @param {LifecycleLockHandle} [handle] - existing re-entrant lock handle to reuse; creates one when omitted.
   * @return {Promise<T>} Result of `operation`.
   */
  private async withLifecycleLock<T>(
    name: string,
    operation: (handle: LifecycleLockHandle) => Promise<T>,
    handle?: LifecycleLockHandle
  ): Promise<T> {
    if (handle?.held.has(name)) return operation(handle);
    const previous = this.lifecycleLocks.get(name) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => gate);
    this.lifecycleLocks.set(name, tail);
    await previous;
    const owned = handle ?? { held: new Set<string>() };
    owned.held.add(name);
    try {
      return await operation(owned);
    } finally {
      owned.held.delete(name);
      release();
      if (this.lifecycleLocks.get(name) === tail) {
        this.lifecycleLocks.delete(name);
      }
    }
  }

  private harnessVersion(): string {
    return resolveHarnessVersion(this.config.harnessVersion);
  }

  private validationReason(plugin: InstalledPlugin): string | undefined {
    if (plugin.compatibility && !plugin.compatibility.ok) {
      return plugin.compatibility.reason ?? "incompatible harness version";
    }
    return plugin.validationError;
  }

  private pluginValidationError(
    plugin: InstalledPlugin
  ): PluginLoadError | undefined {
    const reason = this.validationReason(plugin);
    if (!reason) return undefined;
    return new PluginLoadError(`Plugin "${plugin.name}" ${reason}`);
  }

  private async clearUninstalled(
    name: string,
    log: { info: (message: string, meta?: any) => void }
  ): Promise<void> {
    if (!this.uninstalledNames.has(name)) return;
    this.uninstalledNames.delete(name);
    if (this.config.persistUninstalled) {
      try {
        await this.config.persistUninstalled(name, false);
      } catch (error) {
        throw asHarnessError(
          error,
          `Failed to persist reinstall for plugin "${name}"`,
          "PluginManagementError"
        );
      }
    }
    log.info(`Cleared uninstalled state for plugin "${name}"`);
  }

  private isManagedPlugin(plugin: InstalledPlugin): boolean {
    return (
      plugin.loadingMode !== "source" &&
      this.isManagedDirectory(plugin.directory)
    );
  }

  private attachRegistry(registry: HarnessRegistry): void {
    if (this.registry === registry) return;
    this.unsubscribeServiceChanges?.();
    this.registry = registry;
    this.replacedServices.clear();
    if (typeof registry.onServiceChange === "function") {
      this.unsubscribeServiceChanges = registry.onServiceChange(
        (event: ServiceChangeEvent) => {
          if (!this.initialized) return;
          if (event.type === "replaced" || event.type === "restored") {
            this.replacedServices.set(
              normalizeSeamServiceKey(event.key),
              event.owner
            );
          }
          this.requestReconcile().catch(() => undefined);
        }
      );
    }
  }

  private registryHasService(key: string): boolean {
    if (this.registry) {
      if (typeof this.registry.hasService === "function") {
        return this.registry.hasService(key);
      }
      if (typeof this.registry.serviceProviders === "function") {
        if (this.registry.serviceProviders(key).length > 0) return true;
      }
      try {
        this.registry.resolveService(key);
        return true;
      } catch {
        // fall through to injectables
      }
    }
    const injected = Injectables.get(key);
    return injected !== undefined && injected !== null;
  }

  private injectedKeys(manifest: InstalledPlugin["manifest"]): string[] {
    const raw = manifest.inject;
    if (!raw) return [];
    if (Array.isArray(raw)) {
      return raw.filter(
        (key): key is string => typeof key === "string" && key.length > 0
      );
    }
    return Object.entries(raw)
      .filter(([, required]) => required !== false)
      .map(([key]) => key)
      .filter((key) => typeof key === "string" && key.length > 0);
  }

  private providerEntry(depId: string): LoadedPlugin | undefined {
    for (const candidate of this.installed.values()) {
      if (
        candidate.plugin.name === depId ||
        candidate.plugin.manifest.id === depId
      ) {
        return candidate;
      }
    }
    return undefined;
  }

  private assertPluginDependencies(entry: LoadedPlugin): PluginDependencyCheck {
    const missing: string[] = [];
    for (const [depId, range] of Object.entries(
      entry.plugin.manifest.dependsOn ?? {}
    )) {
      if (!validRange(range)) {
        throw new PluginLoadError(
          `Plugin "${entry.plugin.name}" has an invalid dependsOn range "${range}" for "${depId}"`
        );
      }
      const provider = [...this.installed.values()].find(
        (candidate) =>
          candidate.enabled &&
          (candidate.plugin.name === depId ||
            candidate.plugin.manifest.id === depId)
      );
      if (!provider) {
        missing.push(depId);
        continue;
      }
      if (!satisfies(provider.plugin.version, range)) {
        missing.push(
          `${depId}@${range} (installed ${provider.plugin.version})`
        );
      }
    }
    return { missing };
  }

  private assertServiceDependencies(entry: LoadedPlugin): string[] {
    return this.injectedKeys(entry.plugin.manifest).filter(
      (key) => !this.registryHasService(key)
    );
  }

  private assertNoDependencyCycle(entry: LoadedPlugin): void {
    const state = new Map<string, "visiting" | "visited">();
    const stack: string[] = [];
    const visit = (candidate: LoadedPlugin): void => {
      const name = candidate.plugin.name;
      const current = state.get(name);
      if (current === "visited") return;
      if (current === "visiting") {
        const start = stack.indexOf(name);
        const path = [
          ...(start >= 0 ? stack.slice(start) : stack),
          name,
        ];
        const failure = new PluginLoadError(
          `Plugin dependency cycle: ${path.join(" -> ")}`
        );
        (failure as unknown as { cycle?: string[] }).cycle = path;
        throw failure;
      }
      state.set(name, "visiting");
      stack.push(name);
      for (const dep of Object.keys(candidate.plugin.manifest.dependsOn ?? {})) {
        const provider = this.providerEntry(dep);
        if (provider) visit(provider);
      }
      stack.pop();
      state.set(name, "visited");
    };
    visit(entry);
  }

  private orderForActivation(names: string[]): string[] {
    const byKey = new Map<string, LoadedPlugin>();
    for (const name of names) {
      const entry = this.installed.get(name);
      if (!entry) continue;
      byKey.set(entry.plugin.name, entry);
      if (entry.plugin.manifest.id) byKey.set(entry.plugin.manifest.id, entry);
    }
    const states = new Map<string, "visiting" | "visited">();
    const order: string[] = [];
    const visit = (key: string, stack: string[]): void => {
      const entry = byKey.get(key);
      if (!entry) return;
      const canonical = entry.plugin.name;
      const state = states.get(canonical);
      if (state === "visited") return;
      if (state === "visiting") {
        const start = stack.indexOf(canonical);
        const path = [
          ...(start >= 0 ? stack.slice(start) : stack),
          canonical,
        ];
        const failure = new PluginLoadError(
          `Plugin dependency cycle: ${path.join(" -> ")}`
        );
        (failure as unknown as { cycle?: string[] }).cycle = path;
        throw failure;
      }
      states.set(canonical, "visiting");
      for (const dep of Object.keys(entry.plugin.manifest.dependsOn ?? {})) {
        visit(dep, [...stack, canonical]);
      }
      states.set(canonical, "visited");
      order.push(canonical);
    };
    for (const name of names) {
      const entry = this.installed.get(name);
      visit(entry ? entry.plugin.name : name, []);
    }
    return order;
  }

  private dependentStopOrder(target: LoadedPlugin): LoadedPlugin[] {
    const entries = [...this.installed.values()];
    const targetOwners = new Set<string>(
      [target.plugin.name, target.plugin.manifest.id ?? target.plugin.name]
    );
    const reverse = new Map<string, Set<string>>();
    const addEdge = (providerName: string, dependentName: string): void => {
      if (providerName === dependentName) return;
      const set = reverse.get(providerName) ?? new Set<string>();
      set.add(dependentName);
      reverse.set(providerName, set);
    };
    for (const entry of entries) {
      for (const dep of Object.keys(entry.plugin.manifest.dependsOn ?? {})) {
        const provider = this.providerEntry(dep);
        if (provider) addEdge(provider.plugin.name, entry.plugin.name);
      }
      for (const key of this.injectedKeys(entry.plugin.manifest)) {
        if (!this.registry || typeof this.registry.serviceProviders !== "function") {
          continue;
        }
        const records = this.registry.serviceProviders(key);
        if (!records.length) continue;
        const ownedByTarget = records.some((record) =>
          targetOwners.has(record.owner)
        );
        const ownedByOther = records.some(
          (record) => !targetOwners.has(record.owner)
        );
        if (!ownedByTarget || ownedByOther) continue;
        for (const record of records) {
          const provider = entries.find(
            (candidate) =>
              (candidate.plugin.manifest.id ?? candidate.plugin.name) ===
                record.owner || candidate.plugin.name === record.owner
          );
          if (provider) addEdge(provider.plugin.name, entry.plugin.name);
        }
      }
    }
    const result: LoadedPlugin[] = [];
    const visited = new Set<string>();
    const visit = (name: string): void => {
      if (visited.has(name)) return;
      visited.add(name);
      for (const dependent of reverse.get(name) ?? []) visit(dependent);
      const entry = this.installed.get(name);
      if (entry && entry !== target) result.push(entry);
    };
    visit(target.plugin.name);
    return result;
  }

  private hasTransitionInFlight(): boolean {
    for (const entry of this.installed.values()) {
      if (entry.transition) return true;
    }
    return false;
  }

  private requestReconcile(): Promise<void> {
    if (!this.initialized) return Promise.resolve();
    this.reconcileRequested = true;
    if (!this.reconciling && this.hasTransitionInFlight()) {
      return Promise.resolve();
    }
    if (!this.reconciling) {
      this.reconciling = (async () => {
        try {
          while (this.reconcileRequested) {
            this.reconcileRequested = false;
            await this.reconcileOnce();
          }
        } finally {
          this.reconciling = undefined;
        }
      })();
    }
    return this.reconciling;
  }

  private async reconcileOnce(): Promise<void> {
    const { log } = (await this.logCtx([], "reconcileServices", true)).for(
      this.reconcileOnce
    );
    const replacedServices = new Map(this.replacedServices);
    this.replacedServices.clear();
    let order: LoadedPlugin[];
    try {
      const names = [...this.installed.values()]
        .filter((entry) => entry.desired || entry.enabled)
        .map((entry) => entry.plugin.name);
      const ordered = this.orderForActivation(names);
      order = ordered
        .map((name) => this.installed.get(name))
        .filter((entry): entry is LoadedPlugin => !!entry);
    } catch {
      order = [...this.installed.values()].filter(
        (entry) => entry.desired || entry.enabled
      );
    }
    for (const entry of [...order].reverse()) {
      const current = this.installed.get(entry.plugin.name);
      if (!current || !current.enabled) continue;
      const deps = this.assertPluginDependencies(current).missing;
      const services = this.assertServiceDependencies(current);
      const identity = current.plugin.manifest.id ?? current.plugin.name;
      const seamChanged = this.injectedKeys(current.plugin.manifest).some(
        (key) => {
          const canonical = normalizeSeamServiceKey(key);
          if (!replacedServices.has(canonical)) return false;
          const owner = replacedServices.get(canonical);
          return !owner || owner !== identity;
        }
      );
      if (!deps.length && !services.length && !seamChanged) continue;
      await this.stopDependentRuntime(current, log);
      current.missingDependencies = deps.length ? deps : undefined;
      current.missingServices = services.length ? services : undefined;
    }
    const pending = [...this.installed.values()].filter(
      (entry) =>
        entry.desired &&
        !entry.enabled &&
        entry.state === "pending" &&
        !this.isDisabled(entry.plugin.name)
    );
    for (const entry of pending) {
      const deps = this.assertPluginDependencies(entry).missing;
      const services = this.assertServiceDependencies(entry);
      entry.missingDependencies = deps.length ? deps : undefined;
      entry.missingServices = services.length ? services : undefined;
    }
    let activationOrder: string[];
    try {
      activationOrder = this.orderForActivation(
        pending
          .filter((entry) => {
            const deps = this.assertPluginDependencies(entry).missing;
            const services = this.assertServiceDependencies(entry);
            return deps.length === 0 && services.length === 0;
          })
          .map((entry) => entry.plugin.name)
      );
    } catch (error) {
      log.error(
        "Failed to order pending plugin activation",
        asHarnessError(
          error,
          "Failed to order pending plugin activation",
          "PluginLoadError"
        )
      );
      return;
    }
    for (const name of activationOrder) {
      const entry = this.installed.get(name);
      if (
        !entry ||
        !entry.desired ||
        entry.enabled ||
        entry.state !== "pending" ||
        this.isDisabled(name)
      ) {
        continue;
      }
      try {
        await this.activateInternal(name, "boot");
      } catch (error) {
        log.error(
          `Failed to activate pending plugin "${name}"`,
          asHarnessError(
            error,
            `Failed to activate pending plugin "${name}"`,
            "PluginLoadError"
          )
        );
      }
    }
  }

  private isHardDisabled(name: string): boolean {
    return this.hardDisabled.has(name);
  }

  private isOverlayDisabled(name: string): boolean {
    return this.overlayDisabled.has(name);
  }

  private isDisabled(name: string): boolean {
    return this.hardDisabled.has(name) || this.overlayDisabled.has(name);
  }

  /** The names a kill-switch or uninstall list may hold: a locked plugin is never one of them. */
  private withoutLocked(names: readonly string[] | undefined): string[] {
    return normalizePluginNameList([...(names ?? [])]).filter((name) => !this.locked.has(name));
  }

  /** Refuses to turn off or remove a locked plugin. */
  private assertNotLocked(name: string): void {
    if (!this.locked.has(name)) return;
    throw new HarnessError(
      `Plugin "${name}" is part of the application and cannot be turned off or removed`,
      "PluginLockedError",
      409
    );
  }

  private isUninstalled(name: string): boolean {
    return this.uninstalledNames.has(name);
  }

  private allowlistedNames(): Set<string> {
    return new Set([
      ...(this.config.enabled ?? []),
      ...this.patchEnabled,
      ...this.locked,
    ]);
  }

  private effectiveEnabledList(): string[] {
    return normalizePluginNameList([...this.allowlistedNames()]).filter(
      (name) => !this.isDisabled(name) && !this.isUninstalled(name)
    );
  }

  private effectiveDisabledList(): string[] {
    return normalizePluginNameList([
      ...this.hardDisabled,
      ...this.overlayDisabled,
    ]);
  }

  private ensureAllowlisted(name: string): void {
    const current = normalizePluginNameList(this.config.enabled ?? []);
    if (current.includes(name)) return;
    this.config.enabled = [...current, name];
    this.syncConfigLists();
  }

  private removeAllowlisted(name: string): void {
    this.config.enabled = normalizePluginNameList(
      this.config.enabled ?? []
    ).filter((entry) => entry !== name);
    this.syncConfigLists();
  }

  private syncConfigLists(): void {
    this.config.enabled = normalizePluginNameList(this.config.enabled ?? []);
    this.config.disabled = this.effectiveDisabledList();
  }

  private async stopDependentRuntime(
    entry: LoadedPlugin,
    log: {
      error: (message: string, error: unknown) => void;
      info: (message: string, meta?: any) => void;
    },
    handle?: LifecycleLockHandle,
    options: UnwindOptions = {}
  ): Promise<void> {
    await this.withLifecycleLock(
      entry.plugin.name,
      async () => {
      const current = this.installed.get(entry.plugin.name);
      if (!current || !current.enabled) return;
      current.transition = "disabling";
      current.unwindErrors = undefined;
      try {
        await this.unwind(current, log, options);
      } finally {
        current.enabled = false;
        current.trusted = false;
        current.transition = undefined;
        current.state = current.pendingStops.length ? "ending" : "pending";
        current.desired = true;
      }
      },
      handle
    );
  }

  /**
   * @description Server-plane contribution catalog owned by the loader
   * @summary Serves the revisioned client contribution catalog and is shared
   * with plugin contexts so contributed panels/pages/themes/locales register
   * reversibly.
   * @return {ContributionRegistry} the live contribution registry.
   */
  get contributionRegistry(): ContributionRegistry {
    return this.contributions;
  }

  /**
   * @description Synchronous read of one plugin's declared control metadata
   * @summary Looks up the discovered entry by manifest id or package name and
   * returns its `decaf.plugin.control` object. Used by the control plugin to
   * classify the contribution-derived surface while a plugin is being enabled
   * or disabled.
   * @param {string} pluginId - manifest id or package name.
   * @return {Readonly<Record<string, unknown>> | undefined} the control metadata.
   * @function pluginControlMetadata
   */
  pluginControlMetadata(
    pluginId: string
  ): Readonly<Record<string, unknown>> | undefined {
    if (typeof pluginId !== "string" || !pluginId.trim().length) {
      return undefined;
    }
    for (const entry of this.installed.values()) {
      const id = entry.plugin.manifest.id ?? entry.plugin.name;
      if (id === pluginId || entry.plugin.name === pluginId) {
        return entry.plugin.manifest.control;
      }
    }
    return undefined;
  }

  /**
   * @description Synchronous list of currently enabled plugin ids
   * @summary Uses the loader's live enabled flag and returns manifest ids (or
   * package names when no manifest id exists). Used by the control plugin to
   * keep an inferred surface for every enabled plugin while the catalogue is
   * the source of its contributions.
   * @return {string[]} sorted enabled plugin ids.
   * @function enabledPluginIds
   */
  enabledPluginIds(): string[] {
    const ids: string[] = [];
    for (const entry of this.installed.values()) {
      if (!entry.enabled) continue;
      const id = entry.plugin.manifest.id ?? entry.plugin.name;
      if (!ids.includes(id)) ids.push(id);
    }
    return ids.sort();
  }

  /**
   * @description Settings sections of the installed plugins, on or off
   * @summary Only the plugins whose manifest declares `settings` are listed. The registered `@panel`
   * gives the texts and the order of a plugin that is on; the manifest gives those of one that is
   * off, whose code is never loaded for this.
   * @return {PluginSettingsSection[]} the sections, by order and then by plugin id.
   * @method
   */
  settingsSections(): PluginSettingsSection[] {
    return [...this.installed.values()]
      .flatMap(({ plugin }): PluginSettingsSection[] => {
        const declared = plugin.manifest.settings;
        if (!declared || this.isUninstalled(plugin.name)) return [];
        const pluginId = plugin.manifest.id ?? plugin.name;
        const live = this.contributions
          .contributions(pluginId)
          .find(({ kind, id }) => kind === "panel" && id === declared.id) as
          | PanelContribution
          | undefined;
        const { title, description, order } = live ?? declared;
        return [
          {
            pluginId,
            id: declared.id,
            title: title ?? declared.title,
            ...(description !== undefined ? { description } : {}),
            ...(order !== undefined ? { order } : {}),
            enabled: live !== undefined,
          },
        ];
      })
      .sort(
        (left, right) =>
          (left.order ?? Number.MAX_SAFE_INTEGER) -
            (right.order ?? Number.MAX_SAFE_INTEGER) ||
          left.pluginId.localeCompare(right.pluginId)
      );
  }

  /**
   * @description Registry of executable plugin command handlers
   * @summary Shared with the dispatcher and stamped per plugin by
   * {@link createPluginContext}; disabling a plugin unwinds its handlers.
   * @return {CommandRegistry} the live command handler registry.
   */
  get commands(): CommandRegistry {
    return this.commandHandlers;
  }

  /**
   * @description Configure plugin discovery and the bundle context factory
   * @param {PluginLoaderConfig} config - discovery roots, allowlist/kill-switch, and adapter alias.
   * @param {BundleContextFactory} factory - builds the per-plugin context.
   * @param {HarnessRegistry} [registry] - optional harness registry attached for service replacement tracking.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {void}
   * @method
   * @memberOf PluginLoaderService
   */
  initialize(
    config: PluginLoaderConfig,
    factory: BundleContextFactory,
    registry?: HarnessRegistry,
    ...args: MaybeContextualArg<any>
  ): void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    if (registry !== undefined) {
      this.attachRegistry(registry);
    }
    this.config = {
      ...this.config,
      ...config,
      ...(config.enabled ? { enabled: [...config.enabled] } : {}),
      ...(config.disabled ? { disabled: [...config.disabled] } : {}),
      ...(config.patchEnabled
        ? { patchEnabled: [...config.patchEnabled] }
        : {}),
      ...(config.patchDisabled
        ? { patchDisabled: [...config.patchDisabled] }
        : {}),
      ...(config.always ? { always: [...config.always] } : {}),
      ...(config.roots ? { roots: [...config.roots] } : {}),
      ...(config.registries ? { registries: [...config.registries] } : {}),
      ...(config.uninstalled
        ? { uninstalled: [...config.uninstalled] }
        : {}),
    };
    this.locked = new Set(normalizePluginNameList([...(config.locked ?? [])]));
    this.hardDisabled = new Set(this.withoutLocked(config.disabled));
    this.overlayDisabled = new Set(this.withoutLocked(config.patchDisabled));
    this.patchEnabled = new Set(
      normalizePluginNameList(config.patchEnabled ?? [])
    );
    this.uninstalledNames.clear();
    for (const name of this.withoutLocked(config.uninstalled)) {
      this.uninstalledNames.add(name);
    }
    this.syncConfigLists();
    const initialConfig = firstDefinedConfigMap(
      config.config,
      config.pluginConfig
    );
    if (initialConfig !== undefined) {
      this.configOverrides.clear();
      if (!isPlainConfigObject(initialConfig)) {
        throw new PluginLoadError("Plugin loader config must be an object map", {
          code: 400,
        });
      }
      for (const [name, value] of Object.entries(initialConfig)) {
        const key = typeof name === "string" ? name.trim() : "";
        if (!key) continue;
        this.configOverrides.set(key, clonePluginConfig(value, `config.${key}`));
      }
    }
    if (config.contributions) this.contributions = config.contributions;
    this.contextFactory = factory;
    this.resolvedLoadingMode = this.resolveLoadingMode();
    this.initialized = true;
    log.info("Configured harness plugin loader", {
      loadingMode: this.resolvedLoadingMode,
      sourceRoots: this.sourceRoots(),
      npmRoots: this.roots(),
      enabled: this.effectiveEnabledList(),
      disabled: this.effectiveDisabledList(),
      patchEnabled: [...this.patchEnabled],
      patchDisabled: [...this.overlayDisabled],
      uninstalled: [...this.uninstalledNames],
      harnessVersion: this.harnessVersion(),
      trustModel: PLUGIN_TRUST_MODEL,
    });
  }

  /**
   * @description Resolved plugin loading mode
   * @summary `source` when plugins load from compiled package folders in
   * place, `npm` when they load from npm-installed modules. Creator skills and
   * the creator console are independent of the loading mode.
   * @return {PluginLoadingMode} the resolved loading mode.
   * @method
   */
  get loadingMode(): PluginLoadingMode {
    return this.resolvedLoadingMode;
  }

  /**
   * @description Discover installed plugins without activating them
   * @summary Re-scans every configured root and refreshes the cached plugin
   * record only while the plugin is disabled. If an enabled plugin's resolved
   * directory moved, discovery records the failure on the entry and keeps the
   * active instance instead of silently re-pointing it mid-flight. Stale
   * entries whose directory disappeared are pruned under the per-plugin
   * lifecycle lock: an enabled stale plugin is first unwound with awaited,
   * timeout-bounded disposers under a `disabling` transition (making
   * {@link isEnabled} false) before its record is removed.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<InstalledPlugin[]>} the discovered plugins.
   * @method
   * @memberOf PluginLoaderService
   */
  async discover(
    ...args: MaybeContextualArg<any>
  ): Promise<InstalledPlugin[]> {
    const { log } = (await this.logCtx(args, "discover", true)).for(
      this.discover
    );
    const found = new Map<string, InstalledPlugin>();
    const consider = (plugin: InstalledPlugin): void => {
      if (this.uninstalledNames.has(plugin.name)) {
        log.debug(`Skipping uninstalled plugin "${plugin.name}"`);
        return;
      }
      if (found.has(plugin.name)) {
        log.debug(
          `Ignoring duplicate plugin "${plugin.name}" at ${plugin.directory}`
        );
        return;
      }
      found.set(plugin.name, plugin);
    };
    // Compiled-source packages are discovered first so an in-place build wins
    // over an npm-installed copy of the same package. This is what makes the
    // source path first-class and removes any dependency on npm workspaces.
    for (const root of this.sourceRoots()) {
      for (const candidate of await this.scanRoot(root, "source", log)) {
        consider(candidate);
      }
    }
    for (const directory of this.config.pluginDirs ?? []) {
      const plugin = await this.readPackage(resolve(directory), "source", log);
      if (plugin) consider(plugin);
    }
    for (const root of this.roots()) {
      for (const candidate of await this.scanRoot(root, "npm", log)) {
        consider(candidate);
      }
    }
    for (const plugin of found.values()) {
      const entry = this.installed.get(plugin.name);
      if (!entry) continue;
      const sameDirectory = entry.plugin.directory === plugin.directory;
      if (entry.enabled) {
        if (sameDirectory) continue;
        const message =
          `Plugin "${plugin.name}" moved from "${entry.plugin.directory}" to ` +
          `"${plugin.directory}" while enabled; refusing to re-point the active instance`;
        entry.error = sanitizeStatusError(message);
        log.warn(message);
        continue;
      }
      const changed =
        !sameDirectory ||
        entry.plugin.version !== plugin.version ||
        JSON.stringify(entry.plugin.manifest) !== JSON.stringify(plugin.manifest) ||
        JSON.stringify(entry.plugin.compatibility) !==
          JSON.stringify(plugin.compatibility) ||
        entry.plugin.validationError !== plugin.validationError;
      entry.plugin = plugin;
      const validation = this.pluginValidationError(plugin);
      if (validation) {
        entry.error = sanitizeStatusError(validation.message);
        entry.state = "failed";
      }
      if (!changed) continue;
      entry.bundles = [];
      entry.contributions = [];
      entry.definitions = [];
      entry.llmProviders = [];
      entry.missingDependencies = undefined;
      entry.missingServices = undefined;
      entry.state = validation
        ? "failed"
        : entry.desired
          ? "pending"
          : "inactive";
    }
    for (const [name, entry] of [...this.installed]) {
      if (found.has(name)) continue;
      if (await this.pathExists(entry.plugin.directory)) continue;
      await this.withLifecycleLock(name, async () => {
        const current = this.installed.get(name);
        if (!current) return;
        if (await this.pathExists(current.plugin.directory)) return;
        if (current.enabled) {
          current.transition = "disabling";
          try {
            await this.unwind(current, log);
          } finally {
            current.enabled = false;
            current.trusted = false;
            current.transition = undefined;
            current.state = "inactive";
            current.desired = false;
          }
        }
        await this.unwindAlways(current, log);
        this.installed.delete(name);
        await this.removeModuleSnapshots(name, log);
        log.info(`Pruned stale plugin "${name}"`, {
          directory: current.plugin.directory,
        });
      });
    }
    for (const plugin of found.values()) {
      if (!this.installed.has(plugin.name)) {
        this.installed.set(plugin.name, newLoadedPlugin(plugin));
      }
    }
    log.info(`Discovered ${found.size} harness plugin(s)`);
    return [...found.values()];
  }

  /**
   * @description Activate every discovered plugin that is allowlisted and not disabled
   * @summary A plugin activates only when its package name is in `enabled`;
   * `disabled` wins over the allowlist. Non-allowlisted plugins stay installed
   * and inactive until `enable()` is called explicitly.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PluginStatus[]>} the resulting plugin statuses.
   * @method
   * @memberOf PluginLoaderService
   */
  async activateAll(
    ...args: MaybeContextualArg<any>
  ): Promise<PluginStatus[]> {
    const { log } = (await this.logCtx(args, "activateAll", true)).for(
      this.activateAll
    );
    this.assertInitialized();
    const plugins = await this.discover(...args);
    const requested: string[] = [];
    for (const plugin of plugins) {
      if (!this.installed.has(plugin.name)) {
        this.installed.set(plugin.name, newLoadedPlugin(plugin));
      }
      const entry = this.installed.get(plugin.name)!;
      if (this.isDisabled(plugin.name)) {
        entry.desired = false;
        entry.trusted = false;
        log.info(
          `Plugin "${plugin.name}" is disabled by configuration or the patch overlay`
        );
        continue;
      }
      if (!this.isAllowlisted(plugin.name)) {
        log.info(
          `Plugin "${plugin.name}" is not allowlisted; skipping activation`,
          {
            plugin: plugin.name,
            version: plugin.version,
            directory: plugin.directory,
            loadingMode: this.resolvedLoadingMode,
          }
        );
        continue;
      }
      entry.trusted = true;
      entry.desired = true;
      requested.push(plugin.name);
    }
    let order: string[];
    try {
      order = this.orderForActivation(requested);
    } catch (error) {
      const failure = asHarnessError(
        error,
        "Failed to order plugin activation",
        "PluginLoadError"
      );
      const cycle = (error as { cycle?: string[] } | undefined)?.cycle;
      for (const name of cycle ?? []) {
        const entry = this.providerEntry(name);
        if (!entry) continue;
        entry.error = sanitizeStatusError(failure.message);
        entry.state = "failed";
        entry.desired = false;
      }
      throw failure;
    }
    for (const name of order) {
      try {
        await this.activateInternal(name, "boot", ...args);
      } catch (error) {
        const failure = asHarnessError(
          error,
          `Failed to activate plugin "${name}"`,
          "PluginLoadError"
        );
        const entry = this.installed.get(name);
        if (entry) {
          entry.error = sanitizeStatusError(failure.message);
          entry.state = "failed";
          entry.desired = false;
        }
        log.error(`Failed to activate plugin "${name}"`, failure);
      }
    }
    await this.requestReconcile();
    return this.status(...args);
  }

  /**
   * @description Explicitly activates an installed plugin
   * @summary Runs activation under the per-plugin lifecycle lock, negotiates
   * allowlist-independent explicit activation, reconciles dependents, and
   * returns the resulting status.
   * @param {string} name - plugin package name or manifest id.
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @return {Promise<PluginStatus>} the plugin status after activation.
   * @method
   */
  async activate(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<PluginStatus> {
    const resolved = await this.resolveEntry(name, ...args);
    return this.activateWithHandle(resolved.plugin.name, undefined, args);
  }

  private async activateWithHandle(
    name: string,
    handle: LifecycleLockHandle | undefined,
    args: MaybeContextualArg<any>[],
    mode: "explicit" | "boot" | "toggle" = "explicit"
  ): Promise<PluginStatus> {
    const status = await this.activateInternalWithHandle(
      name,
      mode,
      handle,
      args
    );
    await this.requestReconcile();
    this.contributions.touch();
    const current = this.installed.get(name);
    return current ? this.toStatus(current) : status;
  }

  private async activateInternal(
    name: string,
    mode: "explicit" | "boot",
    ...args: MaybeContextualArg<any>
  ): Promise<PluginStatus> {
    return this.activateInternalWithHandle(name, mode, undefined, args);
  }

  private async activateInternalWithHandle(
    name: string,
    mode: "explicit" | "boot" | "toggle",
    handle: LifecycleLockHandle | undefined,
    args: MaybeContextualArg<any>[]
  ): Promise<PluginStatus> {
    const { log } = (await this.logCtx(args, "activate", true)).for(
      this.activate
    );
    this.assertInitialized();
    return this.withLifecycleLock(name, async () => {
      const entry = await this.entry(name, ...args);
      if (entry.enabled) return this.toStatus(entry);
      if (entry.pendingStops.length > 0) {
        const settled = await this.waitForPendingStops(
          entry,
          Date.now() + PLUGIN_SWITCH_ANSWER_MS
        );
        if (!settled) {
          log.warn(
            `Plugin "${name}" is still ending its previous effects; leaving it off`
          );
          return this.toStatus(entry);
        }
      }
      if (!this.isTrustedForActivation(entry, mode)) {
        entry.enabled = false;
        entry.desired = false;
        entry.trusted = false;
        if (entry.state !== "failed") entry.state = "inactive";
        log.warn(
          `Skipping activation of untrusted or disabled plugin "${name}"`
        );
        return this.toStatus(entry);
      }
      entry.trusted = true;
      if (mode !== "boot" && !this.isDisabled(name)) {
        this.ensureAllowlisted(name);
      }
      const factory = this.contextFactory;
      if (!factory) {
        throw new PluginLoadError(
          "The plugin loader has no bundle context factory"
        );
      }
      const incompatibility = this.pluginValidationError(entry.plugin);
      if (incompatibility) {
        entry.error = sanitizeStatusError(incompatibility.message);
        entry.state = "failed";
        entry.desired = false;
        entry.trusted = false;
        throw incompatibility;
      }
      try {
        this.assertNoDependencyCycle(entry);
      } catch (error) {
        const failure = asHarnessError(
          error,
          `Failed to resolve plugin dependencies for "${name}"`,
          "PluginLoadError"
        );
        entry.error = sanitizeStatusError(failure.message);
        entry.state = "failed";
        entry.desired = false;
        entry.trusted = false;
        throw failure;
      }
      let pluginCheck: PluginDependencyCheck;
      try {
        pluginCheck = this.assertPluginDependencies(entry);
      } catch (error) {
        const failure = asHarnessError(
          error,
          `Failed to resolve plugin dependencies for "${name}"`,
          "PluginLoadError"
        );
        entry.error = sanitizeStatusError(failure.message);
        entry.state = "failed";
        entry.desired = false;
        entry.trusted = false;
        throw failure;
      }
      if (pluginCheck.missing.length) {
        const message = `Plugin "${name}" has unmet plugin dependencies: ${pluginCheck.missing.join(", ")}`;
        if (mode === "explicit") {
          entry.error = sanitizeStatusError(message);
          entry.state = "failed";
          entry.desired = false;
          entry.trusted = false;
          entry.missingDependencies = pluginCheck.missing;
          entry.missingServices = this.assertServiceDependencies(entry);
          throw new PluginLoadError(message);
        }
        entry.desired = true;
        entry.state = "pending";
        entry.missingDependencies = pluginCheck.missing;
        entry.missingServices = this.assertServiceDependencies(entry);
        entry.error = undefined;
        log.info(`Plugin "${name}" is pending plugin dependencies`, {
          missingDependencies: pluginCheck.missing,
        });
        return this.toStatus(entry);
      }
      const missingServices = this.assertServiceDependencies(entry);
      if (missingServices.length) {
        entry.desired = true;
        entry.state = "pending";
        entry.missingDependencies = undefined;
        entry.missingServices = missingServices;
        entry.error = undefined;
        log.info(`Plugin "${name}" is pending service dependencies`, {
          missingServices,
        });
        return this.toStatus(entry);
      }
      const effectiveConfig = this.effectiveConfigForEntry(entry);
      try {
        this.assertConfigValid(entry, effectiveConfig);
      } catch (error: unknown) {
        const failure = asHarnessError(
          error,
          `Invalid config for plugin "${name}"`,
          "PluginLoadError"
        );
        entry.error = sanitizeStatusError(failure.message);
        entry.state = "failed";
        entry.desired = false;
        entry.trusted = false;
        throw failure;
      }
      entry.transition = "activating";
      entry.unwindErrors = undefined;
      entry.configHandlers = [];
      let moduleSnapshot:
        | { root: string; previousRoot?: string }
        | undefined;
      try {
        if (
          entry.bundles.length === 0 &&
          entry.contributions.length === 0 &&
          entry.definitions.length === 0 &&
          entry.llmProviders.length === 0
        ) {
          const resolved = await this.resolveModules(entry.plugin, log);
          entry.bundles = resolved.bundles;
          entry.contributions = resolved.contributions;
          entry.definitions = resolved.definitions;
          entry.llmProviders = resolved.llmProviders;
          if (resolved.snapshotRoot) {
            moduleSnapshot = {
              root: resolved.snapshotRoot,
              previousRoot: resolved.previousSnapshotRoot,
            };
          }
        }
        await this.registerAlways(entry, log);
        const pluginId = entry.plugin.manifest.id ?? entry.plugin.name;
        const pending: Array<EffectRecord> = [];
        const collect = (
          disposer: EffectDisposer,
          options?: EffectOptions
        ) => {
          const record: EffectRecord = {
            dispose: disposer,
            ...(options?.label !== undefined
              ? {
                  label: sanitizeDiagnostic(
                    options.label,
                    MAX_EFFECT_LABEL_CHARS
                  ),
                }
              : {}),
            ...(options?.group !== undefined
              ? {
                  group: sanitizeDiagnostic(
                    options.group,
                    MAX_EFFECT_LABEL_CHARS
                  ),
                }
              : {}),
          };
          pending.push(record);
          entry.disposers.push(record);
        };
        const frozenConfig = freezePluginConfig(effectiveConfig);
        const onConfigChange = (
          handler: PluginConfigChangeHandler,
          _options?: EffectOptions
        ): (() => void) => {
          if (typeof handler !== "function") {
            throw new PluginLoadError(
              `Plugin "${name}" onConfigChange requires a handler function`,
              { code: 400 }
            );
          }
          entry.configHandlers.push(handler);
          return () => {
            const index = entry.configHandlers.indexOf(handler);
            if (index >= 0) entry.configHandlers.splice(index, 1);
          };
        };
        const fullContext = createPluginContext(
          {
            ...factory(entry.plugin),
            effect: collect,
            config: frozenConfig,
            onConfigChange,
          },
          this.contributions,
          pluginId,
          this.commandHandlers
        );
        const capabilities = capabilitiesForManifest(entry.plugin.manifest);
        const context = capabilities
          ? restrictBundleContext(fullContext, capabilities)
          : fullContext;
        const allowsPanels = !capabilities || capabilities.has("panels");
        try {
          if (allowsPanels) {
            for (const contribution of entry.contributions) {
              collect(this.contributions.register(contribution, { pluginId }));
            }
          }
          for (const contribution of entry.llmProviders) {
            collect(context.registerLlmProvider!(contribution));
          }
          for (const definition of entry.definitions) {
            const result = await definition.setup(context);
            if (typeof result === "function") collect(result);
          }
          for (const resolved of entry.bundles) {
            await resolved.bundle.register(context);
          }
          pending.length = 0;
          log.info(`Registered plugin "${name}"`, {
            bundles: entry.bundles.map((resolved) => resolved.bundle.name),
            contributions: entry.contributions.length,
            definitions: entry.definitions.length,
            llmProviders: entry.llmProviders.length,
          });
        } catch (error) {
          const detail = describeError(error);
          const failure = asHarnessError(
            error,
            `Failed to register plugin "${name}"`,
            "PluginLoadError"
          );
          const capabilityFailure =
            error instanceof CoreSeamCapabilityError ? error : undefined;
          const wrapped =
            capabilityFailure ??
            (failure instanceof PluginLoadError
              ? failure
              : new PluginLoadError(
                  `Failed to register plugin "${name}": ${detail}`
                ));
          entry.error = sanitizeStatusError(wrapped.message);
          entry.state = "failed";
          entry.desired = false;
          entry.trusted = false;
          entry.missingDependencies = undefined;
          entry.missingServices = undefined;
          await this.unwindPending(entry, pending, log);
          await this.unwind(entry, log);
          throw wrapped;
        }
        entry.enabled = true;
        entry.desired = true;
        entry.state = "active";
        entry.missingDependencies = undefined;
        entry.missingServices = undefined;
        entry.error = undefined;
        if (moduleSnapshot) {
          await this.pruneModuleSnapshots(
            name,
            moduleSnapshot.root,
            moduleSnapshot.previousRoot,
            log
          );
        }
        log.info("Activated harness plugin", {
          plugin: name,
          version: entry.plugin.version,
          directory: entry.plugin.directory,
          bundles: entry.bundles.map((resolved) => resolved.bundle.name),
          trustModel: PLUGIN_TRUST_MODEL,
        });
        return this.toStatus(entry);
      } finally {
        if (entry.transition === "activating") entry.transition = undefined;
      }
    }, handle);
  }

  /**
   * @description Disables an active plugin and unwinds its reversible effects
   * @summary Stops enabled dependents first, clears both the plugin's and its
   * dependents' live trust, enters the non-routable `disabling` transition,
   * unwinds effects in reverse order with bounded timeouts, and returns the
   * resulting status. Internal callers never persist the disable; operator
   * toggles use {@link setEnabled}, which records the patch overlay
   * kill-switch.
   * @param {string} name - plugin package name or manifest id.
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @return {Promise<PluginStatus>} the plugin status after disable.
   * @method
   */
  async disable(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<PluginStatus> {
    const resolved = await this.resolveEntry(name, ...args);
    return this.disableWithHandle(resolved.plugin.name, undefined, args, {
      deadline: Date.now() + PLUGIN_SWITCH_ANSWER_MS,
    });
  }

  private async disableWithHandle(
    name: string,
    handle: LifecycleLockHandle | undefined,
    args: MaybeContextualArg<any>[],
    options: UnwindOptions = {}
  ): Promise<PluginStatus> {
    const { log } = (await this.logCtx(args, "disable", true)).for(
      this.disable
    );
    const result = await this.withLifecycleLock(name, async (lock) => {
      const entry = await this.entry(name, ...args);
      const dependents = this.dependentStopOrder(entry);
      for (const dependent of dependents) {
        if (!dependent.enabled) continue;
        await this.stopDependentRuntime(dependent, log, lock, options);
      }
      entry.unwindErrors = undefined;
      entry.transition = "disabling";
      entry.desired = false;
      try {
        await this.unwind(entry, log, options);
      } finally {
        entry.enabled = false;
        entry.trusted = false;
        entry.transition = undefined;
        entry.state = entry.pendingStops.length ? "ending" : "inactive";
        entry.missingDependencies = undefined;
        entry.missingServices = undefined;
      }
      log.info("Disabled harness plugin", {
        plugin: name,
        version: entry.plugin.version,
        directory: entry.plugin.directory,
        bundles: entry.bundles.length
          ? entry.bundles.map((resolved) => resolved.bundle.name)
          : [...entry.plugin.manifest.bundles],
      });
      return this.toStatus(entry);
    }, handle);
    await this.requestReconcile();
    // A catalogue change already went out while the effects unwound, before
    // `enabled` flipped; announce the committed state so a reader that got the
    // old status reads once more and sees the plugin off.
    this.contributions.touch();
    return result;
  }

  /**
   * @description Unwinds the always-registered effects of every installed plugin
   * @summary Drains each entry's always-registered effects in reverse order and
   * clears `alwaysRegistered` without changing the plugin's enabled state. The
   * server close calls this after disabling plugins so a later boot in the
   * same process mounts those routes again; a plugin disabled while the server
   * runs keeps its always effects until then.
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @return {Promise<PluginUnwindFailure[]>} failures recorded across entries.
   * @method
   */
  async unwindAlwaysEffects(
    ...args: MaybeContextualArg<any>
  ): Promise<PluginUnwindFailure[]> {
    const { log } = (await this.logCtx(args, "unwindAlwaysEffects", true)).for(
      this.unwindAlwaysEffects
    );
    this.assertInitialized();
    const failures: PluginUnwindFailure[] = [];
    for (const name of [...this.installed.keys()]) {
      await this.withLifecycleLock(name, async () => {
        const current = this.installed.get(name);
        if (!current) return;
        failures.push(...(await this.unwindAlways(current, log)));
      });
    }
    return failures;
  }

  /** Whether a plugin owns long-running processes and must stop first. */
  private stopsProcessesFirst(name: string): boolean {
    const entry = this.installed.get(name);
    const id = entry?.plugin.manifest.id?.toLowerCase();
    return (
      PROCESS_OWNER_PLUGINS.has(name.toLowerCase()) ||
      (id !== undefined && PROCESS_OWNER_PLUGINS.has(id))
    );
  }

  /**
   * @description Stops every installed plugin within one shared shutdown budget
   * @summary All enabled plugins unwind concurrently so one hung disposer
   * never keeps another from ending; plugins that own processes start first.
   * Every effect stack shares the same absolute deadline, and always-registered
   * effects drain under that deadline too. A disposer past the deadline is
   * left running in the background and recorded as a timeout failure.
   * @param {number} [budgetMs] - total budget in milliseconds for all plugins.
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @return {Promise<PluginUnwindFailure[]>} always-effect failures recorded.
   * @method
   */
  async stopAllForShutdown(
    budgetMs: number = PLUGIN_STOP_BUDGET_MS,
    ...args: MaybeContextualArg<any>
  ): Promise<PluginUnwindFailure[]> {
    const { log } = (await this.logCtx(args, "stopAllForShutdown", true)).for(
      this.stopAllForShutdown
    );
    this.assertInitialized();
    const deadline = Date.now() + Math.max(0, budgetMs);
    const names = [...this.installed.keys()].sort(
      (left, right) =>
        Number(this.stopsProcessesFirst(right)) -
        Number(this.stopsProcessesFirst(left))
    );
    const failures: PluginUnwindFailure[] = [];
    await Promise.all(
      names.map(async (name) => {
        const entry = this.installed.get(name);
        if (!entry) return;
        try {
          if (entry.enabled) {
            await this.disableWithHandle(name, undefined, args, { deadline });
          }
          await this.withLifecycleLock(name, async () => {
            const current = this.installed.get(name);
            if (!current) return;
            failures.push(
              ...(await this.unwindAlways(current, log, { deadline }))
            );
          });
        } catch (error) {
          try {
            log.error(
              `Failed to stop plugin "${name}" during shutdown`,
              asHarnessError(
                error,
                `Failed to stop plugin "${name}" during shutdown`,
                "PluginUnloadError"
              )
            );
          } catch {
            // Diagnostics must never stop another plugin from ending.
          }
        }
      })
    );
    return failures;
  }

  /**
   * @description Enables an installed plugin (alias for {@link activate})
   * @param {string} name - plugin package name or manifest id.
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @return {Promise<PluginStatus>} the plugin status after enable.
   * @method
   */
  async enable(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<PluginStatus> {
    return this.activate(name, ...args);
  }

  /**
   * @description Whether a plugin name is currently allowlisted
   * @summary True when the name is in the boot/runtime allowlist or the patch
   * overlay enable list, and is not disabled by either the immutable boot
   * kill-switch or the persisted patch kill-switch; uninstalled names are not
   * allowlisted.
   * @param {string} name - the plugin package name.
   * @return {boolean} true when the plugin is allowlisted.
   * @method
   */
  isAllowlisted(name: string): boolean {
    const plugin = name.trim();
    if (!plugin) return false;
    if (this.isDisabled(plugin) || this.isUninstalled(plugin)) return false;
    return this.allowlistedNames().has(plugin);
  }

  /**
   * @description Live activation state of a managed plugin
   * @summary Reads the in-memory loader entry rather than re-scanning disk, so
   * an HTTP gate can decide synchronously whether a plugin's routes should
   * answer. Returns `false` while the entry is in an `activating` or
   * `disabling` transition, keeping a plugin's routes and controllers
   * non-routable throughout disable unwinding rather than only after it
   * completes. Returns `undefined` for names the loader does not manage, such
   * as the built-in harness profile, which callers treat as "not gated".
   * @param {string} name - the plugin package name.
   * @return {boolean | undefined} `true` only when committed enabled with no
   * transition in flight, `false` when installed but disabled or transitioning,
   * `undefined` when unmanaged.
   * @method
   */
  isEnabled(name: string): boolean | undefined {
    const plugin = name.trim();
    if (!plugin) return undefined;
    const entry = this.installed.get(plugin);
    if (!entry) return undefined;
    return entry.enabled === true && entry.transition === undefined;
  }

  /**
   * @description Resolves the installed plugin manifest by package name or manifest id
   * @summary Looks up the installed plugin whose package name or manifest `id`
   * matches `nameOrId` and returns a defensive copy of its manifest so callers
   * cannot mutate the loader's stored manifest.
   * @param {string} nameOrId - plugin package name or manifest id to look up.
   * @return {HarnessPluginManifest | undefined} copied manifest of the matching installed plugin, or `undefined` when none matches.
   * @method manifestFor
   */
  manifestFor(nameOrId: string): HarnessPluginManifest | undefined {
    const key = typeof nameOrId === "string" ? nameOrId.trim() : "";
    if (!key) return undefined;
    for (const entry of this.installed.values()) {
      if (
        entry.plugin.name === key ||
        entry.plugin.manifest.id === key
      ) {
        return {
          ...entry.plugin.manifest,
          bundles: [...entry.plugin.manifest.bundles],
          ...(entry.plugin.manifest.capabilities
            ? { capabilities: [...entry.plugin.manifest.capabilities] }
            : {}),
          ...(entry.plugin.manifest.dependsOn
            ? { dependsOn: { ...entry.plugin.manifest.dependsOn } }
            : {}),
          ...(entry.plugin.manifest.inject !== undefined
            ? {
                inject: Array.isArray(entry.plugin.manifest.inject)
                  ? [...entry.plugin.manifest.inject]
                  : { ...entry.plugin.manifest.inject },
              }
            : {}),
          ...(entry.plugin.manifest.config
            ? {
                config: {
                  ...entry.plugin.manifest.config,
                  ...(entry.plugin.manifest.config.redactExempt
                    ? { redactExempt: [...entry.plugin.manifest.config.redactExempt] }
                    : {}),
                },
              }
            : {}),
        };
      }
    }
    return undefined;
  }

  /**
   * @description Resolve a target's manifest, including local directories and npm specs
   * @summary Checks installed plugins by package name/id, installed owners of a
   * filesystem path, local package directories (read from package.json), and
   * npm spec package names. Used by local-user-only guards without naming any
   * plugin package.
   * @param {string} target - package name, manifest id, local path, or npm spec.
   * @return {Promise<HarnessPluginManifest | undefined>} the resolved manifest, when known.
   * @method manifestForTarget
   */
  async manifestForTarget(target: string): Promise<HarnessPluginManifest | undefined> {
    const key = typeof target === "string" ? target.trim() : "";
    if (!key) return undefined;
    const direct = this.manifestFor(key);
    if (direct) return direct;
    const owner = this.pluginForPath(key);
    if (owner) {
      const manifest = this.manifestFor(owner);
      if (manifest) return manifest;
    }
    if (this.isLocalSpec(key)) {
      try {
        const directory = resolve(key.replace(/^file:/, ""));
        const pkg = JSON.parse(
          await readFile(join(directory, "package.json"), "utf8")
        ) as HarnessPluginPackageManifest;
        const plugin = pkg?.decaf?.plugin as Record<string, unknown> | undefined;
        if (!plugin || typeof plugin !== "object") return undefined;
        return {
          bundles: Array.isArray(plugin["bundles"])
            ? (plugin["bundles"] as string[])
            : [],
          ...(typeof plugin["localUserOnly"] === "boolean"
            ? { localUserOnly: plugin["localUserOnly"] as boolean }
            : {}),
        } as HarnessPluginManifest;
      } catch {
        return undefined;
      }
    }
    try {
      return this.manifestFor(this.packageNameOfSpec(key));
    } catch {
      return undefined;
    }
  }

  /**
   * @description Resolves the installed plugin owning a filesystem path
   * @summary Chooses the plugin with the longest matching install directory.
   * @param {string} target - absolute or relative filesystem path.
   * @return {string | undefined} the owning plugin name, when any.
   * @method
   */
  pluginForPath(target: string): string | undefined {
    if (!target) return undefined;
    const resolved = resolve(target);
    let best: { name: string; directory: string } | undefined;
    for (const entry of this.installed.values()) {
      const directory = resolve(entry.plugin.directory);
      if (!this.isInside(directory, resolved)) continue;
      if (!best || directory.length > best.directory.length) {
        best = { name: entry.plugin.name, directory };
      }
    }
    return best?.name;
  }

  /**
   * @description Resolve the roots the opt-in plugin watcher should watch
   * @summary Combines configured compiled-source roots, in-place plugin
   * directories, and the install root, drops any root under `node_modules` or
   * `upstream` (plus loader cache/backup trees), and removes roots nested
   * inside another watched root so events are not delivered twice.
   * @return {string[]} absolute watched root paths.
   * @method
   */
  watchRoots(): string[] {
    const candidates = uniquePaths([
      ...this.sourceRoots(),
      ...(this.config.pluginDirs ?? []),
      this.installRoot(),
    ]).filter((root) => !isIgnoredPluginWatchPath(root));
    return candidates.filter(
      (root, index) =>
        !candidates.some(
          (other, otherIndex) =>
            otherIndex !== index &&
            other.length < root.length &&
            this.isInside(other, root)
        )
    );
  }

  /**
   * @description Snapshot the loader's allowlist and discovery configuration
   * @return {Object} detached enabled/disabled/roots/registries lists.
   * @method
   */
  configSnapshot(): {
    enabled: string[];
    disabled: string[];
    always?: string[];
    loadingMode: PluginLoadingMode;
    roots: string[];
    sourceRoots: string[];
    registries: string[];
    uninstalled: string[];
    config: Record<string, Record<string, unknown>>;
    requiresRestart: boolean;
    restartReason?: string;
  } {
    return {
      enabled: this.effectiveEnabledList(),
      disabled: this.effectiveDisabledList(),
      ...(this.config.always ? { always: [...this.config.always] } : {}),
      loadingMode: this.resolvedLoadingMode,
      roots: this.roots(),
      sourceRoots: [
        ...this.sourceRoots(),
        ...uniquePaths(this.config.pluginDirs ?? []),
      ],
      registries: [...(this.config.registries ?? [])],
      uninstalled: [...this.uninstalledNames],
      config: Object.fromEntries(
        [...this.configOverrides.entries()].map(([key, value]) => [
          key,
          clonePluginConfig(value),
        ])
      ),
      requiresRestart: this.restartRequirement?.requiresRestart === true,
      ...(this.restartRequirement?.restartReason
        ? { restartReason: this.restartRequirement.restartReason }
        : {}),
    };
  }

  /**
   * @description Tests whether a plugin is installed by package name or manifest id
   * @summary Returns `false` when the key is unknown or names a manifest id
   * shared by more than one installed package, instead of throwing the
   * ambiguity error.
   * @param {string} nameOrId - plugin package name or manifest id.
   * @return {boolean} true when the plugin is discovered and unambiguously identified.
   * @method
   */
  hasPlugin(nameOrId: string): boolean {
    try {
      return this.findEntry(nameOrId) !== undefined;
    } catch (error) {
      if ((error as { code?: number })?.code === 409) return false;
      throw error;
    }
  }

  /**
   * @description Returns the stored configuration override for a plugin
   * @param {string} nameOrId - plugin package name or manifest id.
   * @return {Record<string, unknown> | undefined} cloned override, when present.
   * @method
   */
  configOverride(nameOrId: string): Record<string, unknown> | undefined {
    const entry = this.findEntry(nameOrId);
    if (!entry) return undefined;
    const override = this.overrideForEntry(entry);
    return clonePluginConfig(override);
  }

  /**
   * @description Returns the effective merged configuration for a plugin
   * @param {string} nameOrId - plugin package name or manifest id.
   * @return {Record<string, unknown> | undefined} effective config, when installed.
   * @method
   */
  currentConfig(nameOrId: string): Record<string, unknown> | undefined {
    const entry = this.findEntry(nameOrId);
    if (!entry) return undefined;
    return this.effectiveConfigForEntry(entry);
  }

  /**
   * @description Reports whether a harness config change requires a restart
   * @return {Object} restart state (`{ requiresRestart, restartReason }`).
   * @method
   */
  restartStatus(): { requiresRestart: boolean; restartReason?: string } {
    return {
      requiresRestart: this.restartRequirement?.requiresRestart === true,
      ...(this.restartRequirement?.restartReason
        ? { restartReason: this.restartRequirement.restartReason }
        : {}),
    };
  }

  /**
   * @description Marks plugins as requiring a restart with a sanitized reason
   * @param {string} reason - human-readable reason for the restart requirement.
   * @return {void}
   * @method
   */
  markRestartRequired(reason: string): void {
    const sanitized =
      sanitizeDiagnostic(reason, MAX_UNWIND_MESSAGE_CHARS) ??
      "A harness config change requires a restart";
    this.restartRequirement = {
      requiresRestart: true,
      restartReason: sanitized,
    };
    for (const entry of this.installed.values()) {
      entry.requiresRestart = true;
      entry.restartReason = sanitized;
    }
  }

  /**
   * @description Clears the restart requirement from the loader and all plugins
   * @return {void}
   * @method
   */
  clearRestartRequired(): void {
    this.restartRequirement = undefined;
    for (const entry of this.installed.values()) {
      entry.requiresRestart = undefined;
      entry.restartReason = undefined;
    }
  }

  private findEntry(nameOrId: string): LoadedPlugin | undefined {
    const key = typeof nameOrId === "string" ? nameOrId.trim() : "";
    if (!key) return undefined;
    const direct = this.installed.get(key);
    const matches = [...this.installed.values()].filter(
      (entry) => entry.plugin.manifest.id === key
    );
    const candidates = new Map<string, LoadedPlugin>();
    if (direct) candidates.set(direct.plugin.name, direct);
    for (const entry of matches) {
      candidates.set(entry.plugin.name, entry);
    }
    if (candidates.size > 1) {
      const packages = [...candidates.keys()].sort();
      throw new PluginLoadError(
        `Plugin key "${key}" matches more than one installed package (${packages.join(", ")}); use a package name`,
        { code: 409, details: { id: key, packages } }
      );
    }
    return direct ?? matches[0];
  }

  private overrideKeyForEntry(entry: LoadedPlugin): string | undefined {
    const name = entry.plugin.name;
    const id = entry.plugin.manifest.id;
    if (this.configOverrides.has(name)) return name;
    if (id && this.configOverrides.has(id)) return id;
    return undefined;
  }

  private overrideForEntry(entry: LoadedPlugin): Record<string, unknown> {
    const key = this.overrideKeyForEntry(entry);
    if (!key) return {};
    return clonePluginConfig(this.configOverrides.get(key) ?? {});
  }

  private setOverrideForEntry(
    entry: LoadedPlugin,
    config: Record<string, unknown>
  ): void {
    const existingKey = this.overrideKeyForEntry(entry);
    const name = entry.plugin.name;
    const id = entry.plugin.manifest.id;
    if (existingKey && existingKey !== name) {
      this.configOverrides.delete(existingKey);
    }
    if (id && id !== name && this.configOverrides.has(id)) {
      this.configOverrides.delete(id);
    }
    this.configOverrides.set(name, clonePluginConfig(config));
  }

  private effectiveConfigForEntry(entry: LoadedPlugin): Record<string, unknown> {
    const defaults = entry.plugin.manifest.config?.defaults
      ? clonePluginConfig(entry.plugin.manifest.config.defaults)
      : {};
    const override = this.overrideForEntry(entry);
    return mergePluginConfig(defaults, override);
  }

  private assertConfigValid(
    entry: LoadedPlugin,
    config: Record<string, unknown>
  ): void {
    const schema = entry.plugin.manifest.config?.schema;
    const issues = validatePluginConfig(schema, config, "config");
    if (issues.length) {
      const message = `Invalid config for plugin "${entry.plugin.name}": ${issues.join("; ")}`;
      throw new PluginLoadError(message, {
        code: 400,
        details: {
          plugin: entry.plugin.name,
          issues,
        },
      });
    }
  }

  private async resolveEntry(
    nameOrId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<LoadedPlugin> {
    const key = typeof nameOrId === "string" ? nameOrId.trim() : "";
    if (!key) {
      throw new PluginLoadError("A plugin name is required", { code: 400 });
    }
    let entry = this.findEntry(key);
    if (!entry) {
      await this.discover(...args);
      entry = this.findEntry(key);
    }
    if (!entry) {
      throw new PluginLoadError(
        `No installed harness plugin named "${key}"`,
        { code: 404, details: { plugin: key } }
      );
    }
    return entry;
  }

  /**
   * @description Set an operator-controlled enable state and persist it
   * @summary Runs under the per-plugin lifecycle lock; nested {@link enable} /
   * {@link disable} calls re-enter the lock without deadlocking. Updates the
   * in-memory runtime allowlist and persisted overlay kill-switch, activates or
   * unwinds the plugin (awaited, timeout-bounded effect disposal), then calls
   * the configured `persistEnabled` hook so the next boot honours the choice.
   * The boot kill-switch (`disabled`) is immutable: enabling a boot-disabled
   * name is refused and never persists an override. Enabling lifts a patch
   * overlay disable only for non-boot-disabled names (the hook moves the name
   * from `plugins.disable` to `plugins.enable`); disabling removes the name
   * from the allowlist and adds it to the overlay kill-switch. Activation,
   * disable, or persistence failures restore the previous allowlist/overlay
   * state before rethrowing. Internal shutdown, remove, and update paths keep
   * using {@link disable} directly and therefore never persist.
   * A locked plugin cannot be turned off (409), by package name or manifest id.
   * The package name or the manifest id is resolved through {@link findEntry}
   * and every list, lock and persistence hook uses the resolved package name;
   * an unknown plugin throws 404 and an id shared by two packages throws 409.
   * @param {string} name - the plugin package name or manifest id.
   * @param {boolean} enabled - the desired state.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PluginStatus>} the updated status, always with the asked `enabled`.
   * @throws {PluginDisabledByConfigError | PluginNotTrustedError | PluginNotInstalledError | PluginMissingDependencyError | PluginToggleRefusedError}
   * (409) when the plugin would not end as asked: turned off by the configuration of the
   * server, not trusted, not installed, or waiting for a dependency. Nothing is kept then:
   * the entry returns to the state it held before the request.
   * @throws {PluginLoadError} when the plugin cannot be resolved (400/404/409) or its activation fails (500).
   * @method
   */
  async setEnabled(
    name: string,
    enabled: boolean,
    ...args: MaybeContextualArg<any>
  ): Promise<PluginStatus> {
    const requested = typeof name === "string" ? name.trim() : "";
    if (!requested) {
      throw new PluginLoadError("A plugin name is required", { code: 400 });
    }
    const resolved = await this.resolveEntry(requested, ...args);
    const plugin = resolved.plugin.name;
    if (!enabled) this.assertNotLocked(plugin);
    return this.withLifecycleLock(plugin, async (lock) => {
      if (enabled && this.isHardDisabled(plugin)) {
        throw refusal(plugin, "it is turned off by the configuration of the server", PluginDisabledByConfigError);
      }
      const held = this.installed.get(plugin);
      const heldState = held && {
        desired: held.desired,
        state: held.state,
        error: held.error,
        missingDependencies: held.missingDependencies ? [...held.missingDependencies] : undefined,
        missingServices: held.missingServices ? [...held.missingServices] : undefined,
        trusted: held.trusted,
      };
      const beforeEnabled = normalizePluginNameList(
        this.config.enabled ?? []
      );
      const beforeDisabled = [...(this.config.disabled ?? [])];
      const beforeOverlayDisabled = new Set(this.overlayDisabled);
      const beforePatchEnabled = new Set(this.patchEnabled);
      const restore = (): void => {
        this.config.enabled = [...beforeEnabled];
        this.config.disabled = [...beforeDisabled];
        this.overlayDisabled = new Set(beforeOverlayDisabled);
        this.patchEnabled = new Set(beforePatchEnabled);
        this.syncConfigLists();
      };
      if (enabled) {
        this.overlayDisabled.delete(plugin);
        this.config.enabled = normalizePluginNameList([
          ...beforeEnabled.filter((entry) => entry !== plugin),
          plugin,
        ]);
      } else {
        this.config.enabled = beforeEnabled.filter(
          (entry) => entry !== plugin
        );
        this.patchEnabled.delete(plugin);
        this.overlayDisabled.add(plugin);
      }
      this.syncConfigLists();
      let status: PluginStatus;
      try {
        status = enabled
          ? await this.activateWithHandle(plugin, lock, args, "toggle")
          : await this.disableWithHandle(plugin, lock, args, {
              deadline: Date.now() + PLUGIN_SWITCH_ANSWER_MS,
            });
        if (status.enabled !== enabled) {
          // A pending activation must not happen later, behind a refused request.
          const entry = this.installed.get(plugin);
          if (entry && heldState) Object.assign(entry, heldState);
          const waits = [...(status.missingDependencies ?? []), ...(status.missingServices ?? [])];
          if (!enabled) throw refusal(plugin, "it is still on");
          if (status.state === "ending" || (entry?.pendingStops.length ?? 0) > 0) {
            throw refusal(plugin, "it is still ending its previous stop");
          }
          if (this.isUninstalled(plugin)) {
            throw refusal(plugin, "it is not installed", PluginNotInstalledError);
          }
          throw waits.length
            ? refusal(plugin, `it waits for: ${waits.join(", ")}`, PluginMissingDependencyError)
            : refusal(plugin, "the server does not trust it", PluginNotTrustedError);
        }
      } catch (error) {
        restore();
        throw error;
      }
      if (this.config.persistEnabled) {
        try {
          await this.config.persistEnabled(plugin, enabled);
        } catch (error) {
          restore();
          throw asHarnessError(
            error,
            `Failed to persist the enabled state for plugin "${plugin}"`,
            "PluginManagementError"
          );
        }
      }
      return status;
    });
  }

  /**
   * @description Apply the patch overlay's persisted plugin lists
   * @summary Synchronizes the overlay kill-switch (`plugins.disable`) and
   * allowlist extension (`plugins.enable`) without writing the overlay back.
   * `disable` wins over `enable`, uninstalled names are ignored, and the
   * immutable boot kill-switch always wins. Disabled names are unwound and
   * have trust cleared without resolving modules; enabled names are activated
   * only when they are currently authorized. Names removed from the overlay
   * disable list but not explicitly listed in `enable` re-activate only when
   * the boot/runtime allowlist already covers them.
   * @param {Object} overlay - normalized overlay lists.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PluginStatus[]>} current plugin statuses.
   * @method
   */
  async applyPatchOverlay(
    overlay: {
      enable?: string[];
      disable?: string[];
      uninstalled?: string[];
    },
    ...args: MaybeContextualArg<any>[]
  ): Promise<PluginStatus[]> {
    this.assertInitialized();
    const { log } = (await this.logCtx(args, "applyPatchOverlay", true)).for(
      this.applyPatchOverlay
    );
    const uninstalled = new Set([
      ...this.uninstalledNames,
      ...this.withoutLocked(overlay.uninstalled),
    ]);
    const disable = this.withoutLocked(overlay.disable).filter(
      (name) => !uninstalled.has(name)
    );
    const disableSet = new Set(disable);
    const enable = normalizePluginNameList(overlay.enable ?? []).filter(
      (name) => !uninstalled.has(name) && !disableSet.has(name)
    );
    const enableSet = new Set(enable);
    const previousOverlay = new Set(this.overlayDisabled);
    this.overlayDisabled = new Set(disable);
    this.patchEnabled = new Set(enable);
    this.syncConfigLists();
    for (const name of disable) {
      if (!this.installed.has(name)) continue;
      await this.disableWithHandle(name, undefined, args);
    }
    const candidates = normalizePluginNameList([
      ...enable,
      ...[...previousOverlay].filter(
        (name) => !enableSet.has(name) && !disableSet.has(name)
      ),
    ]);
    for (const name of candidates) {
      if (this.isDisabled(name) || this.isUninstalled(name)) {
        const blocked = this.installed.get(name);
        if (blocked) {
          blocked.trusted = false;
          blocked.desired = false;
          if (!blocked.enabled && blocked.state !== "failed") {
            blocked.state = "inactive";
          }
        }
        continue;
      }
      if (!enableSet.has(name) && !this.installed.has(name)) continue;
      if (enableSet.has(name) && !this.installed.has(name)) {
        await this.discover(...args);
      }
      if (!this.installed.has(name)) {
        log.warn(`Skipping patch overlay enable for unknown plugin "${name}"`);
        continue;
      }
      if (!this.isAllowlisted(name)) continue;
      await this.activateWithHandle(name, undefined, args);
    }
    return this.status(...args);
  }

  /**
   * @description Updates a plugin's runtime configuration override
   * @summary Clones and validates the patch against the manifest schema, merges
   * or replaces the override, persists it, and notifies config-change handlers.
   * @param {string} name - plugin package name or manifest id.
   * @param {Record<string, unknown>} patchOrConfig - configuration values to apply.
   * @param {PluginConfigUpdateOptions} [options] - merge/replace/persist controls.
   * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
   * @return {Promise<PluginStatus>} the plugin status after the update.
   * @method
   */
  async updateConfig(
    name: string,
    patchOrConfig: Record<string, unknown>,
    options: PluginConfigUpdateOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<PluginStatus> {
    const { log } = (await this.logCtx(args, "updateConfig", true)).for(
      this.updateConfig
    );
    this.assertInitialized();
    const key = typeof name === "string" ? name.trim() : "";
    if (!key) {
      throw new PluginLoadError("A plugin name is required", { code: 400 });
    }
    const resolved = await this.resolveEntry(key, ...args);
    const canonical = resolved.plugin.name;
    return this.withLifecycleLock(canonical, async (lock) => {
      const entry = this.installed.get(canonical) ?? resolved;
      const patch = clonePluginConfig(patchOrConfig, `config for plugin "${canonical}"`);
      const defaults = entry.plugin.manifest.config?.defaults
        ? clonePluginConfig(entry.plugin.manifest.config.defaults)
        : {};
      const previousOverride = this.overrideForEntry(entry);
      const previousEffective = mergePluginConfig(defaults, previousOverride);
      const replace = options.merge === false || options.replace === true;
      const nextOverride = replace
        ? patch
        : mergePluginConfig(previousOverride, patch);
      const nextEffective = mergePluginConfig(defaults, nextOverride);
      this.assertConfigValid(entry, nextEffective);
      const changedKeys = changedConfigKeys(previousEffective, nextEffective);
      const overrideChanged = !jsonEqual(previousOverride, nextOverride);
      if (!changedKeys.length && !overrideChanged) {
        return this.toStatus(entry);
      }
      const wasEnabled = entry.enabled;
      const volatileKeys = new Set(
        entry.plugin.manifest.config?.volatile ?? []
      );
      const handlers = [...entry.configHandlers];
      const useVolatile =
        wasEnabled &&
        changedKeys.length > 0 &&
        changedKeys.every((changed) => volatileKeys.has(changed)) &&
        handlers.length > 0;

      this.setOverrideForEntry(entry, nextOverride);
      let persistAttempted = false;
      let persistSucceeded = false;
      let runtimeAttempted = false;
      try {
        if (
          options.persist !== false &&
          typeof this.config.persistConfig === "function" &&
          overrideChanged
        ) {
          persistAttempted = true;
          await this.config.persistConfig(
            canonical,
            clonePluginConfig(nextOverride)
          );
          persistSucceeded = true;
        }
        if (wasEnabled && changedKeys.length > 0) {
          runtimeAttempted = true;
          if (useVolatile) {
            const view = freezePluginConfig(nextEffective);
            for (const handler of handlers) {
              await handler(view, changedKeys);
            }
          } else {
            await this.disableWithHandle(canonical, lock, args);
            await this.activateInternalWithHandle(
              canonical,
              "explicit",
              lock,
              args
            );
          }
        }
        entry.error = undefined;
        if (this.restartRequirement?.requiresRestart) {
          entry.requiresRestart = true;
          entry.restartReason = this.restartRequirement.restartReason;
        } else {
          entry.requiresRestart = undefined;
          entry.restartReason = undefined;
        }
        await this.requestReconcile();
        log.info("Updated plugin config", {
          plugin: canonical,
          changedKeys,
          volatile: useVolatile,
          persisted: persistSucceeded,
          config: redactHarnessConfig(nextEffective),
        });
        return this.toStatus(entry);
      } catch (error: unknown) {
        let restoreError: unknown;
        this.setOverrideForEntry(entry, previousOverride);
        if (persistAttempted && typeof this.config.persistConfig === "function") {
          try {
            await this.config.persistConfig(
              canonical,
              clonePluginConfig(previousOverride)
            );
          } catch (rollbackError: unknown) {
            restoreError = rollbackError;
          }
        }
        if (wasEnabled && runtimeAttempted) {
          try {
            if (useVolatile) {
              const view = freezePluginConfig(previousEffective);
              for (const handler of [...entry.configHandlers]) {
                try {
                  await handler(view, changedKeys);
                } catch (handlerError: unknown) {
                  restoreError = restoreError ?? handlerError;
                }
              }
            } else {
              const current = this.installed.get(canonical);
              if (current?.enabled) {
                await this.disableWithHandle(canonical, lock, args);
              }
              await this.activateInternalWithHandle(
                canonical,
                "explicit",
                lock,
                args
              );
            }
          } catch (rollbackError: unknown) {
            restoreError = restoreError ?? rollbackError;
          }
        }
        const base = `Failed to update config for plugin "${canonical}": ${redactSecrets(
          describeError(error)
        )}`;
        const message = restoreError
          ? `${base}; rollback also failed: ${redactSecrets(
              describeError(restoreError)
            )}`
          : `${base}; previous config restored`;
        const failure = new PluginLoadError(message, {
          code: 500,
          details: {
            plugin: canonical,
            changedKeys,
            rollbackFailed: restoreError !== undefined,
          },
          originalError: error,
          restoreError,
        });
        if (restoreError !== undefined) {
          const current = this.installed.get(canonical);
          if (current) {
            current.error = sanitizeStatusError(message);
            current.state = "failed";
          }
        }
        log.error(message, failure);
        throw failure;
      }
    });
  }

  /**
   * @description Install a plugin package without activating it
   * @summary Accepts an npm spec (`name`, `name@version`, scoped names) or an
   * absolute/relative directory. Remote specs are fetched with `npm install`
   * into a staging directory; local directories are copied. Both paths stage
   * under the install root, validate `decaf.plugin` after placement, and
   * atomically rename into the final `node_modules`-shaped location. A failed
   * install removes the staging tree and restores any replaced directory.
   * Installation never activates the plugin: the allowlist and explicit
   * {@link enable} remain the only activation paths. Installing a plugin grants
   * it process-level trust once it is enabled, exactly like any discovered
   * package (see {@link PLUGIN_TRUST_MODEL}).
   * @param {string} spec - npm spec or local directory to install.
   * @param {PluginInstallOptions} [options] - registry and root overrides.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PluginStatus>} the installed plugin status (disabled).
   * @throws {PluginLoadError} when the spec is invalid, the package cannot be
   * fetched or validated, or a plugin is already installed at the target.
   * @method
   * @memberOf PluginLoaderService
   */
  async install(
    spec: string,
    options: PluginInstallOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<PluginStatus> {
    const { log } = (await this.logCtx(args, "install", true)).for(
      this.install
    );
    if (options.inPlace) {
      return this.installInPlace(spec, args, log);
    }
    const root = resolve(options.root ?? this.installRoot());
    const plugin = await this.installPackage(spec, root, false, options, log);
    this.installSources.set(plugin.name, spec);
    await this.clearUninstalled(plugin.name, log);
    await this.discover(...args);
    if (!this.installed.has(plugin.name)) {
      this.installed.set(plugin.name, newLoadedPlugin(plugin));
    }
    log.info(`Installed harness plugin "${plugin.name}"`, {
      version: plugin.version,
      directory: plugin.directory,
      trustModel: PLUGIN_TRUST_MODEL,
    });
    return this.toStatus(this.installed.get(plugin.name)!);
  }

  /**
   * @description Register a compiled-source plugin directory in place
   * @summary The first-class "compiled source" install path: the local package
   * folder is validated and added to the loader's source directories without
   * copying it into a `node_modules`-shaped staging tree. This is what lets the
   * harness load plugins from the folders they are built in and removes the
   * npm-workspaces requirement. Installation never activates the plugin.
   * @param {string} spec - local `file:`/path directory to register.
   * @param {MaybeContextualArg[]} args - optional decaf context arguments.
   * @param {object} log - scoped logger.
   * @return {Promise<PluginStatus>} the registered plugin status (disabled).
   */
  private async installInPlace(
    spec: string,
    args: MaybeContextualArg<any>[],
    log: {
      info: (message: string, meta?: any) => void;
      debug: (message: string, meta?: any) => void;
    }
  ): Promise<PluginStatus> {
    if (!this.isLocalSpec(spec)) {
      throw new PluginLoadError(
        `In-place installs require a local plugin directory; "${spec}" is an npm spec`
      );
    }
    const directory = resolve(spec.replace(/^file:/, ""));
    const plugin = await this.readPackage(directory, "source", log);
    if (!plugin) {
      throw new PluginLoadError(
        `Local plugin source "${directory}" has no ${MANIFEST_FIELD} manifest`
      );
    }
    const incompatibility = this.pluginValidationError(plugin);
    if (incompatibility) throw incompatibility;
    const existing = this.installed.get(plugin.name);
    if (existing && resolve(existing.plugin.directory) !== directory) {
      throw new PluginLoadError(
        `Plugin "${plugin.name}" is already registered from "${existing.plugin.directory}"; remove it before registering "${directory}"`
      );
    }
    this.config.pluginDirs = uniquePaths([
      ...(this.config.pluginDirs ?? []),
      directory,
    ]);
    if (!this.config.loadingMode || this.config.loadingMode === "auto") {
      this.resolvedLoadingMode = this.resolveLoadingMode();
    }
    this.installSources.set(plugin.name, directory);
    await this.clearUninstalled(plugin.name, log);
    await this.discover(...args);
    if (!this.installed.has(plugin.name)) {
      this.installed.set(plugin.name, newLoadedPlugin(plugin));
    }
    log.info(`Registered in-place source plugin "${plugin.name}"`, {
      version: plugin.version,
      directory: plugin.directory,
      loadingMode: "source",
    });
    return this.toStatus(this.installed.get(plugin.name)!);
  }

  /**
   * @description Remove an installed plugin after unwinding its effects
   * @summary Runs under the per-plugin lifecycle lock; the nested
   * {@link disable} call re-enters the lock and awaits timeout-bounded disposal
   * of every registered effect before the package directory is deleted. Unwind
   * failures are sanitized and recorded on the status rather than skipping
   * remaining disposers. The package must live under a configured discovery
   * root or the install root; built-in packages such as the harness itself
   * cannot be removed. Removing a plugin removes its process-level trust
   * boundary with it.
   * @param {string} name - the plugin package name.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PluginStatus>} the status of the removed plugin.
   * @throws {PluginLoadError} when the plugin is unknown or lives outside the
   * managed roots.
   * @method
   * @memberOf PluginLoaderService
   */
  async remove(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<PluginStatus> {
    const { log } = (await this.logCtx(args, "remove", true)).for(this.remove);
    name = (await this.resolveEntry(name, ...args)).plugin.name;
    this.assertNotLocked(name);
    return this.withLifecycleLock(name, async (lock) => {
      const entry = await this.entry(name, ...args);
      const directory = resolve(entry.plugin.directory);
      const managed = this.isManagedPlugin(entry.plugin);
      if (entry.enabled) await this.disableWithHandle(name, lock, args);
      await this.unwindAlways(entry, log);
      if (!managed) {
        const status = this.toStatus(entry);
        this.installed.delete(name);
        this.installSources.delete(name);
        this.uninstalledNames.add(name);
        await this.removeModuleSnapshots(name, log);
        if (this.config.persistUninstalled) {
          try {
            await this.config.persistUninstalled(name, true);
          } catch (error) {
            throw asHarnessError(
              error,
              `Failed to persist uninstall for plugin "${name}"`,
              "PluginManagementError"
            );
          }
        }
        log.info(`Logically uninstalled source plugin "${name}"`, {
          directory,
        });
        return {
          ...status,
          enabled: false,
          state: "inactive",
          bundles: [],
          uninstalled: true,
          managed: false,
        };
      }
      const status = this.toStatus(entry);
      try {
        await rm(directory, { recursive: true, force: true });
      } catch (error: unknown) {
        throw asHarnessError(
          error,
          `Failed to remove plugin "${name}" from "${directory}"`,
          "PluginManagementError"
        );
      }
      this.installed.delete(name);
      this.installSources.delete(name);
      await this.removeModuleSnapshots(name, log);
      log.info(`Removed harness plugin "${name}"`, { directory });
      return {
        ...status,
        enabled: false,
        state: "inactive",
        bundles: [],
        managed: true,
      };
    });
  }

  /**
   * @description Reinstall a plugin transactionally while preserving its enable state
   * @summary Runs under the per-plugin lifecycle lock; nested {@link disable}
   * and {@link activate} calls re-enter the lock. Before touching the installed
   * package the loader copies the current tree into a persistent snapshot under
   * the install root (`.backups/<plugin>/<version>-<ts>-<uuid>`). It then
   * disables a running plugin, stages and places the replacement package,
   * discovers it, and re-enables it when it was enabled before. Activation is
   * followed by a bounded smoke verification. Disabled (boot or patch
   * kill-switch) and non-allowlisted plugins never resolve, import, or execute
   * module registration during update; stale trust is not carried into the
   * replacement, so inactive smoke verification skips them. Any failure during
   * placement, discovery, activation, or verification restores the previous
   * package tree atomically, re-discovers it, and restores its prior
   * enabled/desired state; the snapshot is removed only after the update
   * commits. Failures throw {@link PluginManagementError} carrying both the
   * original failure and any rollback failure.
   * @param {string} name - the plugin package name.
   * @param {PluginInstallOptions} [options] - registry and root overrides.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PluginStatus>} the updated status.
   * @throws {PluginManagementError} when the update or its rollback fails.
   * @method
   * @memberOf PluginLoaderService
   */
  async update(
    name: string,
    options: PluginInstallOptions = {},
    ...args: MaybeContextualArg<any>[]
  ): Promise<PluginStatus> {
    const { log } = (await this.logCtx(args, "update", true)).for(this.update);
    name = (await this.resolveEntry(name, ...args)).plugin.name;
    return this.withLifecycleLock(name, async (lock) => {
      const entry = await this.entry(name, ...args);
      let snapshot: UpdateSnapshot;
      try {
        snapshot = await this.snapshotInstalled(entry, log);
      } catch (error: unknown) {
        const failure = new PluginManagementError(
          `Failed to snapshot plugin "${name}" before update: ${describeError(error)}`,
          error
        );
        log.error(
          `Failed to snapshot plugin "${name}" before update`,
          failure
        );
        throw failure;
      }
      const spec = snapshot.sourceSpec ?? `${name}@${snapshot.version}`;
      const root =
        options.root ?? this.rootFor(snapshot.directory) ?? this.installRoot();
      if (snapshot.wasEnabled) {
        await this.disableWithHandle(name, lock, args);
      }
      try {
        const plugin = await this.installPackage(spec, root, true, options, log);
        this.installSources.set(plugin.name, spec);
        await this.unwindAlways(entry, log);
        const updatedEntry = newLoadedPlugin(plugin);
        updatedEntry.trusted =
          snapshot.wasTrusted &&
          !this.isDisabled(plugin.name) &&
          this.isAllowlisted(plugin.name);
        this.installed.set(plugin.name, updatedEntry);
        await this.discover(...args);
        if (snapshot.wasEnabled) {
          await this.activateWithHandle(name, lock, args);
        } else {
          await this.smokeVerifyInactive(name, log, ...args);
          if (snapshot.wasDesired && !this.isDisabled(plugin.name)) {
            const updatedEntry = this.installed.get(plugin.name);
            if (updatedEntry) {
              updatedEntry.desired = true;
              updatedEntry.state = "pending";
            }
            await this.requestReconcile();
          }
        }
        await this.verifyActivated(name, snapshot.wasEnabled, log);
        await this.discardSnapshot(snapshot, log);
        log.info(`Updated harness plugin "${name}"`, {
          version: plugin.version,
          enabled: snapshot.wasEnabled,
        });
        const updated = this.installed.get(plugin.name);
        return updated
          ? this.toStatus(updated)
          : {
              name: plugin.name,
              id: plugin.manifest.id ?? plugin.name,
              version: plugin.version,
              directory: plugin.directory,
              bundles: [...plugin.manifest.bundles],
              enabled: snapshot.wasEnabled,
              trustModel: PLUGIN_TRUST_MODEL,
            };
      } catch (error: unknown) {
        const { restoreError } = await this.rollbackUpdate(
          snapshot,
          log,
          lock,
          ...args
        );
        const base = `Failed to update plugin "${name}": ${describeError(error)}`;
        const message = restoreError
          ? `${base}; rollback also failed: ${describeError(restoreError)}`
          : `${base}; restored previous version ${snapshot.version}`;
        const failure = new PluginManagementError(
          message,
          error,
          restoreError
        );
        if (restoreError) {
          const current = this.installed.get(name);
          if (current) {
            current.error = sanitizeStatusError(message);
            current.state = "failed";
            current.enabled = false;
            current.trusted = false;
          }
        }
        log.error(`Failed to update plugin "${name}"`, failure);
        throw failure;
      }
    });
  }

  /**
   * @description Live-reloads one plugin from its current on-disk source
   * @summary For a disabled plugin the cached resolved modules are dropped so
   * the next `enable()` resolves a fresh versioned snapshot without activating
   * anything. For an enabled plugin the loader unwinds the current runtime,
   * re-discovers package metadata, re-resolves the module graph from a fresh
   * content-digest snapshot, re-activates it, and smoke-verifies the result.
   * When any step fails the previously active modules and module snapshot are
   * restored and re-activated so the old runtime keeps working, while the
   * returned status records `error`, `requiresRestart: true`, and
   * `restartReason` instead of throwing. Runs under the per-plugin lifecycle
   * lock so watcher reloads serialize with enable/disable/update.
   * @param {string} name - the plugin package name.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PluginStatus>} the reloaded (or restored) plugin status.
   * @method
   */
  async reload(
    name: string,
    ...args: MaybeContextualArg<any>[]
  ): Promise<PluginStatus> {
    const { log } = (await this.logCtx(args, "reload", true)).for(this.reload);
    this.assertInitialized();
    name = (await this.resolveEntry(name, ...args)).plugin.name;
    return this.withLifecycleLock(name, async (lock) => {
      const entry = await this.entry(name, ...args);
      if (!entry.enabled) {
        const discovered = await this.discover(...args);
        const latest = discovered.find((candidate) => candidate.name === name);
        if (
          latest &&
          resolve(latest.directory) === resolve(entry.plugin.directory)
        ) {
          entry.plugin = latest;
        }
        entry.bundles = [];
        entry.contributions = [];
        entry.definitions = [];
        entry.llmProviders = [];
        await this.unwindAlways(entry, log);
        if (entry.desired) entry.state = "pending";
        else if (entry.state !== "failed") entry.state = "inactive";
        log.info(`Refreshed disabled plugin "${name}" after source change`, {
          version: entry.plugin.version,
          directory: entry.plugin.directory,
        });
        return this.toStatus(entry);
      }
      let sourceDigest: string | undefined;
      try {
        sourceDigest = await this.digestPackageTree(entry.plugin.directory);
      } catch {
        sourceDigest = undefined;
      }
      if (sourceDigest && this.reloadDigests.get(name) === sourceDigest) {
        return this.toStatus(entry);
      }
      const previousPlugin = entry.plugin;
      const previousModules: CachedPluginModules = {
        bundles: entry.bundles,
        contributions: entry.contributions,
        definitions: entry.definitions,
        llmProviders: entry.llmProviders,
      };
      const previousSnapshot = this.moduleSnapshots.get(name);
      const previousDesired = entry.desired;
      await this.disableWithHandle(name, lock, args);
      await this.unwindAlways(entry, log);
      entry.bundles = [];
      entry.contributions = [];
      entry.definitions = [];
      entry.llmProviders = [];
      let failure: unknown;
      try {
        const discovered = await this.discover(...args);
        const latest = discovered.find((candidate) => candidate.name === name);
        if (
          latest &&
          resolve(latest.directory) === resolve(entry.plugin.directory)
        ) {
          entry.plugin = latest;
        }
        await this.activateInternalWithHandle(
          name,
          "explicit",
          lock,
          args
        );
        await this.verifyActivated(name, true, log);
        await this.requestReconcile();
        entry.error = undefined;
        entry.requiresRestart = undefined;
        entry.restartReason = undefined;
        log.info(`Reloaded harness plugin "${name}"`, {
          version: entry.plugin.version,
          directory: entry.plugin.directory,
          bundles: entry.bundles.map((resolved) => resolved.bundle.name),
        });
        return this.toStatus(entry);
      } catch (error: unknown) {
        failure = error;
      }
      const detail = describeError(failure);
      const safeDetail =
        sanitizeDiagnostic(detail, MAX_UNWIND_MESSAGE_CHARS) ??
        "Unknown reload failure";
      log.warn(`Reload of plugin "${name}" failed; restoring previous runtime`, {
        reason: safeDetail,
      });
      const restoreError = await this.restoreReloadedPlugin(
        name,
        entry,
        previousPlugin,
        previousModules,
        previousSnapshot,
        previousDesired,
        log,
        lock,
        ...args
      );
      const safeRestoreDetail = restoreError
        ? sanitizeDiagnostic(
            describeError(restoreError),
            MAX_UNWIND_MESSAGE_CHARS
          ) ?? "Unknown restore failure"
        : undefined;
      const base = `Failed to reload plugin "${name}": ${safeDetail}`;
      const combined = safeRestoreDetail
        ? `${base}; previous runtime restore failed: ${safeRestoreDetail}`
        : `${base}; restored previous runtime`;
      const message =
        sanitizeDiagnostic(combined, MAX_UNWIND_MESSAGE_CHARS) ?? combined;
      entry.error = sanitizeStatusError(message);
      entry.requiresRestart = true;
      entry.restartReason = message;
      if (restoreError) {
        entry.state = "failed";
        entry.enabled = false;
        entry.trusted = false;
      }
      log.error(
        `Failed to reload plugin "${name}"`,
        new PluginManagementError(
          message,
          new Error(safeDetail),
          safeRestoreDetail ? new Error(safeRestoreDetail) : undefined
        )
      );
      return this.toStatus(entry);
    });
  }

  /**
   * @description Records a watcher-side reload failure on a plugin status
   * @summary Used by the opt-in watcher when a reload or watcher callback
   * fails outside the loader's handled rollback path. The message is
   * secret-redacted, control/ANSI-stripped, and truncated before being stored
   * on the entry and logged; the plugin is marked `requiresRestart` with the
   * same reason so `harness_inspect` surfaces it.
   * @param {string} name - the plugin package name.
   * @param {unknown} error - the thrown watcher/reload failure.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<void>} resolves after the status and log are updated.
   * @method
   */
  async recordWatcherError(
    name: string,
    error: unknown,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    const detail = describeError(error);
    const fallback = `Plugin watcher reload failed for "${name}": ${detail}`;
    const message =
      sanitizeDiagnostic(fallback, MAX_UNWIND_MESSAGE_CHARS) ?? fallback;
    const entry = this.installed.get(name);
    if (entry) {
      entry.error = sanitizeStatusError(message);
      entry.requiresRestart = true;
      entry.restartReason = message;
    }
    const { log } = (
      await this.logCtx(args, "recordWatcherError", true)
    ).for(this.recordWatcherError);
    log.error(message, error);
  }

  private async restoreReloadedPlugin(
    name: string,
    entry: LoadedPlugin,
    previousPlugin: InstalledPlugin,
    previousModules: CachedPluginModules,
    previousSnapshot: ModuleSnapshot | undefined,
    previousDesired: boolean,
    log: {
      debug: (message: string, meta?: any) => void;
      info: (message: string, meta?: any) => void;
      warn: (message: string, meta?: any) => void;
      error: (message: string, error?: unknown) => void;
    },
    handle: LifecycleLockHandle | undefined,
    ...args: MaybeContextualArg<any>[]
  ): Promise<unknown | undefined> {
    const previousSourceDigest = previousSnapshot?.sourceDigest;
    try {
      const failedSnapshot = this.moduleSnapshots.get(name);
      if (
        failedSnapshot &&
        (!previousSnapshot ||
          resolve(failedSnapshot.root) !== resolve(previousSnapshot.root))
      ) {
        clearRequireCacheUnder(failedSnapshot.root);
        if (!(await isUsedByOtherProcess(failedSnapshot.root))) {
          await rm(failedSnapshot.root, { recursive: true, force: true }).catch(
            () => undefined
          );
        }
      }
      if (previousSnapshot) this.moduleSnapshots.set(name, previousSnapshot);
      else this.moduleSnapshots.delete(name);
      entry.plugin = previousPlugin;
      entry.bundles = previousModules.bundles;
      entry.contributions = previousModules.contributions;
      entry.definitions = previousModules.definitions;
      entry.llmProviders = previousModules.llmProviders;
      entry.enabled = false;
      entry.trusted = false;
      entry.desired = previousDesired;
      entry.state = "inactive";
      entry.error = undefined;
      entry.missingDependencies = undefined;
      entry.missingServices = undefined;
      entry.requiresRestart = undefined;
      entry.restartReason = undefined;
      if (entry.disposers.length) {
        await this.unwind(entry, log);
      }
      if (entry.alwaysDisposers.length) {
        await this.unwindAlways(entry, log);
      }
      await this.activateInternalWithHandle(name, "explicit", handle, args);
      await this.requestReconcile();
      log.info(`Restored previous runtime for plugin "${name}"`, {
        version: previousPlugin.version,
        directory: previousPlugin.directory,
      });
      return undefined;
    } catch (error: unknown) {
      return error;
    } finally {
      if (previousSourceDigest) {
        this.reloadDigests.set(name, previousSourceDigest);
      } else {
        this.reloadDigests.delete(name);
      }
    }
  }

  private async snapshotInstalled(
    entry: LoadedPlugin,
    log: { debug: (message: string, meta?: any) => void }
  ): Promise<UpdateSnapshot> {
    const name = entry.plugin.name;
    const directory = resolve(entry.plugin.directory);
    const backupRoot = join(this.installRoot(), BACKUP_DIR, safeToken(name));
    await mkdir(backupRoot, { recursive: true, mode: 0o700 });
    const backupDirectory = join(
      backupRoot,
      `${safeToken(entry.plugin.version)}-${Date.now()}-${randomUUID()}`
    );
    await this.copyPackageTree(directory, backupDirectory, {
      includeNodeModules: true,
    });
    log.debug(`Created update snapshot for plugin "${name}"`, {
      backupDirectory,
      version: entry.plugin.version,
    });
    return {
      name,
      version: entry.plugin.version,
      directory,
      backupDirectory,
      wasEnabled: entry.enabled,
      wasDesired: entry.desired,
      wasTrusted: entry.trusted,
      sourceSpec: this.installSources.get(name),
    };
  }

  private async discardSnapshot(
    snapshot: UpdateSnapshot,
    log: { debug: (message: string, meta?: any) => void; warn?: (message: string, meta?: any) => void }
  ): Promise<void> {
    try {
      await rm(snapshot.backupDirectory, { recursive: true, force: true });
      await rmdir(dirname(snapshot.backupDirectory)).catch(() => undefined);
      log.debug(`Discarded update snapshot`, {
        plugin: snapshot.name,
        backupDirectory: snapshot.backupDirectory,
      });
    } catch (error: unknown) {
      log.warn?.(
        `Failed to discard update snapshot for plugin "${snapshot.name}"`,
        { reason: describeError(error) }
      );
    }
  }

  private async smokeVerifyInactive(
    name: string,
    log: {
      info: (message: string, meta?: any) => void;
      debug: (message: string, meta?: any) => void;
      error: (message: string, error?: unknown) => void;
    },
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    const entry = await this.entry(name, ...args);
    if (!this.isTrustedForModuleExecution(entry)) {
      log.debug(
        `Skipping inactive smoke verification for untrusted plugin "${name}"`
      );
      return;
    }
    const factory = this.contextFactory;
    if (!factory) {
      throw new PluginLoadError(
        "The plugin loader has no bundle context factory"
      );
    }
    const pending: Array<EffectRecord> = [];
    let resolvedRoots:
      | { root: string; previousRoot?: string }
      | undefined;
    try {
      if (
        entry.bundles.length === 0 &&
        entry.contributions.length === 0 &&
        entry.definitions.length === 0 &&
        entry.llmProviders.length === 0
      ) {
        const resolved = await this.resolveModules(entry.plugin, log);
        entry.bundles = resolved.bundles;
        entry.contributions = resolved.contributions;
        entry.definitions = resolved.definitions;
        entry.llmProviders = resolved.llmProviders;
        if (resolved.snapshotRoot) {
          resolvedRoots = {
            root: resolved.snapshotRoot,
            previousRoot: resolved.previousSnapshotRoot,
          };
        }
      }
      const pluginId = entry.plugin.manifest.id ?? entry.plugin.name;
      const collect = (
        disposer: EffectDisposer,
        options?: EffectOptions
      ) => {
        const record: EffectRecord = {
          dispose: disposer,
          ...(options?.label !== undefined
            ? {
                label: sanitizeDiagnostic(
                  options.label,
                  MAX_EFFECT_LABEL_CHARS
                ),
              }
            : {}),
          ...(options?.group !== undefined
            ? {
                group: sanitizeDiagnostic(
                  options.group,
                  MAX_EFFECT_LABEL_CHARS
                ),
              }
            : {}),
        };
        pending.push(record);
        entry.disposers.push(record);
      };
      const frozenConfig = freezePluginConfig(
        this.effectiveConfigForEntry(entry)
      );
      const fullContext = createPluginContext(
        {
          ...factory(entry.plugin),
          effect: collect,
          config: frozenConfig,
          onConfigChange: () => () => undefined,
        },
        this.contributions,
        pluginId,
        this.commandHandlers
      );
      const capabilities = capabilitiesForManifest(entry.plugin.manifest);
      const context = capabilities
        ? restrictBundleContext(fullContext, capabilities)
        : fullContext;
      const allowsPanels = !capabilities || capabilities.has("panels");
      if (allowsPanels) {
        for (const contribution of entry.contributions) {
          collect(this.contributions.register(contribution, { pluginId }));
        }
      }
      for (const contribution of entry.llmProviders) {
        collect(context.registerLlmProvider!(contribution));
      }
      for (const definition of entry.definitions) {
        const result = await definition.setup(context);
        if (typeof result === "function") collect(result);
      }
      for (const resolved of entry.bundles) {
        await resolved.bundle.register(context);
      }
      pending.length = 0;
      const failures = await this.unwind(entry, log);
      if (failures.length) {
        throw new PluginLoadError(
          `Plugin "${name}" failed smoke cleanup after update: ${failures
            .map((failure) => failure.message)
            .join("; ")}`
        );
      }
      if (resolvedRoots) {
        await this.pruneModuleSnapshots(
          name,
          resolvedRoots.root,
          resolvedRoots.previousRoot,
          log
        );
      }
      log.debug(`Smoke-verified disabled plugin "${name}" after update`, {
        bundles: entry.bundles.map((resolved) => resolved.bundle.name),
        contributions: entry.contributions.length,
        definitions: entry.definitions.length,
        llmProviders: entry.llmProviders.length,
      });
    } catch (error: unknown) {
      const detail = describeError(error);
      const failure = asHarnessError(
        error,
        `Failed to register plugin "${name}"`,
        "PluginLoadError"
      );
      const wrapped =
        failure instanceof PluginLoadError
          ? failure
          : new PluginLoadError(
              `Failed to register plugin "${name}": ${detail}`
            );
      entry.error = sanitizeStatusError(wrapped.message);
      entry.state = "failed";
      entry.desired = false;
      entry.missingDependencies = undefined;
      entry.missingServices = undefined;
      await this.unwindPending(entry, pending, log);
      await this.unwind(entry, log);
      throw wrapped;
    }
  }

  private async verifyActivated(
    name: string,
    expectedEnabled: boolean,
    log: { debug: (message: string, meta?: any) => void }
  ): Promise<void> {
    const entry = this.installed.get(name);
    if (!entry) {
      throw new PluginLoadError(
        `Plugin "${name}" is missing from the loader after update placement`
      );
    }
    if (entry.error) {
      throw new PluginLoadError(
        `Plugin "${name}" reported an error after update: ${entry.error}`
      );
    }
    if (expectedEnabled) {
      if (!entry.enabled || entry.state !== "active") {
        throw new PluginLoadError(
          `Plugin "${name}" failed smoke verification after update ` +
            `(state=${entry.state ?? "unknown"}, enabled=${entry.enabled})`
        );
      }
      const declaredEntries = this.entryModules(entry.plugin).length;
      const resolvedSurfaces =
        entry.bundles.length +
        entry.contributions.length +
        entry.definitions.length +
        entry.llmProviders.length;
      if (declaredEntries > 0 && resolvedSurfaces === 0) {
        throw new PluginLoadError(
          `Plugin "${name}" declared ${declaredEntries} entry module(s) but resolved no surfaces`
        );
      }
    } else if (entry.enabled || entry.state === "active") {
      throw new PluginLoadError(
        `Plugin "${name}" was disabled before update but is enabled afterwards`
      );
    }
    log.debug(`Verified plugin "${name}" after update`, {
      expectedEnabled,
      state: entry.state,
    });
  }

  private async rollbackUpdate(
    snapshot: UpdateSnapshot,
    log: {
      debug: (message: string, meta?: any) => void;
      warn: (message: string, meta?: any) => void;
      error: (message: string, error?: unknown) => void;
    },
    handle: LifecycleLockHandle | undefined,
    ...args: MaybeContextualArg<any>[]
  ): Promise<{ restoreError?: unknown }> {
    const name = snapshot.name;
    let restoreError: unknown;
    try {
      const current = this.installed.get(name);
      if (current?.enabled) {
        try {
          await this.disableWithHandle(name, handle, args);
        } catch (error: unknown) {
          log.warn(
            `Failed to disable failed replacement of plugin "${name}" during rollback`,
            { reason: describeError(error) }
          );
        }
      }
      const targets = new Set<string>([resolve(snapshot.directory)]);
      if (current?.plugin.directory) {
        targets.add(resolve(current.plugin.directory));
      }
      for (const target of targets) {
        await rm(target, { recursive: true, force: true }).catch(
          () => undefined
        );
      }
      const failedSnapshot = this.moduleSnapshots.get(name);
      if (failedSnapshot) {
        clearRequireCacheUnder(failedSnapshot.root);
        this.moduleSnapshots.delete(name);
        if (!(await isUsedByOtherProcess(failedSnapshot.root))) {
          await rm(failedSnapshot.root, { recursive: true, force: true }).catch(
            () => undefined
          );
        }
      }
      await this.moveIntoPlace(snapshot.backupDirectory, snapshot.directory);
      await rmdir(dirname(snapshot.backupDirectory)).catch(() => undefined);
      this.installed.delete(name);
      const plugins = await this.discover(...args);
      const restoredPlugin =
        plugins.find((candidate) => candidate.name === name) ??
        (await this.readPackage(
          snapshot.directory,
          current?.plugin.loadingMode ?? "npm",
          log
        ));
      if (!restoredPlugin) {
        throw new PluginLoadError(
          `Restored package for plugin "${name}" could not be rediscovered at "${snapshot.directory}"`
        );
      }
      const restoredEntry = newLoadedPlugin(restoredPlugin);
      restoredEntry.trusted =
        snapshot.wasTrusted &&
        !this.isDisabled(name) &&
        this.isAllowlisted(name);
      this.installed.set(name, restoredEntry);
      if (snapshot.wasEnabled) {
        await this.activateWithHandle(name, handle, args);
      } else if (snapshot.wasDesired && !this.isDisabled(name)) {
        const restoredEntry = this.installed.get(name);
        if (restoredEntry) {
          restoredEntry.desired = true;
          restoredEntry.state = "pending";
        }
        await this.requestReconcile();
      }
      log.warn(`Restored previous version of plugin "${name}"`, {
        version: snapshot.version,
        directory: snapshot.directory,
      });
    } catch (error: unknown) {
      restoreError = error;
      const current = this.installed.get(name);
      if (current) {
        current.error = sanitizeStatusError(
          `Rollback failed: ${describeError(error)}`
        );
        current.state = "failed";
        current.enabled = false;
        current.trusted = false;
      }
      log.error(
        `Failed to restore previous version of plugin "${name}"`,
        error
      );
    }
    return { restoreError };
  }

  private async moveIntoPlace(source: string, target: string): Promise<void> {
    await mkdir(dirname(target), { recursive: true, mode: 0o700 });
    try {
      await rename(source, target);
      return;
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException)?.code !== "EXDEV") throw error;
    }
    await cp(source, target, { recursive: true });
    await rm(source, { recursive: true, force: true });
  }

  private async copyPackageTree(
    sourceRoot: string,
    targetRoot: string,
    options: { includeNodeModules?: boolean; rejectSymlinks?: boolean } = {}
  ): Promise<void> {
    let root = resolve(sourceRoot);
    const destination = resolve(targetRoot);
    let rootInfo = await lstat(root);
    if (rootInfo.isSymbolicLink()) {
      if (options.rejectSymlinks) {
        throw new PluginLoadError(
          `Local plugin source "${root}" is a symbolic link and is rejected`
        );
      }
      root = await realpath(root);
      rootInfo = await lstat(root);
    }
    if (!rootInfo.isDirectory()) {
      throw new PluginLoadError(
        `Local plugin source "${root}" is not a directory`
      );
    }
    await mkdir(destination, { recursive: true, mode: 0o700 });
    const visit = async (source: string, target: string): Promise<void> => {
      const entries = await readdir(source, { withFileTypes: true });
      entries.sort((left, right) => left.name.localeCompare(right.name));
      for (const entry of entries) {
        const src = join(source, entry.name);
        const dst = join(target, entry.name);
        const info = await lstat(src);
        if (info.isSymbolicLink()) {
          if (options.rejectSymlinks) {
            throw new PluginLoadError(
              `Local plugin source "${root}" contains a symbolic link at "${src}" and is rejected`
            );
          }
          continue;
        }
        if (entry.name === ".git") continue;
        if (entry.name.startsWith(".staging-") || entry.name.startsWith(".bak-")) {
          continue;
        }
        if (entry.name === "node_modules" && !options.includeNodeModules) {
          continue;
        }
        if (info.isDirectory()) {
          await mkdir(dst, { recursive: true, mode: 0o700 });
          await visit(src, dst);
          continue;
        }
        if (!info.isFile()) continue;
        let handle;
        try {
          handle = await open(
            src,
            fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW
          );
        } catch (error: unknown) {
          if ((error as NodeJS.ErrnoException)?.code === "ELOOP") {
            if (options.rejectSymlinks) {
              throw new PluginLoadError(
                `Local plugin source "${root}" contains an unreadable symlink at "${src}" and is rejected`
              );
            }
            continue;
          }
          throw error;
        }
        try {
          await writeFile(dst, await handle.readFile(), { mode: 0o600 });
        } finally {
          await handle.close();
        }
      }
    };
    await visit(root, destination);
  }

  /**
   * @description List every discovered plugin and its state
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PluginStatus[]>} the plugin statuses.
   * @method
   * @memberOf PluginLoaderService
   */
  async status(
    ...args: MaybeContextualArg<any>
  ): Promise<PluginStatus[]> {
    const { log } = (await this.logCtx(args, "status", true)).for(
      this.status
    );
    if (!this.initialized) return [];
    if (this.reconciling) await this.reconciling.catch(() => undefined);
    const plugins = await this.discover(...args);
    for (const plugin of plugins) {
      if (!this.installed.has(plugin.name)) {
        this.installed.set(plugin.name, newLoadedPlugin(plugin));
      }
    }
    const statuses = [...this.installed.values()]
      .map((entry) => this.toStatus(entry))
      .sort((left, right) => left.name.localeCompare(right.name));
    log.debug(`Reporting ${statuses.length} plugin status(es)`);
    return statuses;
  }

  /**
   * @description npm-module roots scanned for installed plugin packages
   * @summary Defaults to `process.cwd()/node_modules` plus the install root.
   * These are ordinary npm module trees, not harness workspaces and not npm
   * workspace definitions.
   * @return {string[]} the npm-module roots.
   */
  private roots(): string[] {
    const roots = [...(this.config.roots ?? [])];
    if (roots.length === 0) {
      roots.push(join(process.cwd(), "node_modules"));
    }
    const installRoot = this.installRoot();
    if (!roots.some((root) => resolve(root) === resolve(installRoot))) {
      roots.push(installRoot);
    }
    return roots;
  }

  /**
   * @description Compiled-source package roots scanned in place
   * @summary These are plugin package folders (for example the harness
   * `plugins/*` build outputs). They do not depend on npm workspaces and are
   * never copied into a `node_modules`-shaped staging directory.
   * @return {string[]} the compiled-source roots.
   */
  private sourceRoots(): string[] {
    return uniquePaths(this.config.sourceRoots ?? []);
  }

  private resolveLoadingMode(): PluginLoadingMode {
    const configured = this.config.loadingMode;
    if (configured === "source" || configured === "npm") return configured;
    if ((this.config.sourceRoots?.length ?? 0) > 0) return "source";
    if ((this.config.pluginDirs?.length ?? 0) > 0) return "source";
    return "npm";
  }

  private installRoot(): string {
    if (this.config.installRoot) return resolve(this.config.installRoot);
    const first = this.config.roots?.[0];
    if (first) return resolve(first);
    return harnessHomePath("plugins");
  }

  private rootFor(directory: string): string | undefined {
    const target = resolve(directory);
    return this.roots()
      .map((root) => resolve(root))
      .filter((root) => this.isInside(root, target))
      .sort((left, right) => right.length - left.length)[0];
  }

  private isManagedDirectory(directory: string): boolean {
    const target = resolve(directory);
    return this.roots().some((root) => {
      const resolved = resolve(root);
      return resolved !== target && this.isInside(resolved, target);
    });
  }

  private isInside(root: string, target: string): boolean {
    return isPathInside(root, target);
  }

  private isLocalSpec(spec: string): boolean {
    return (
      spec.startsWith("file:") ||
      spec.startsWith(".") ||
      spec.startsWith("/") ||
      /^[a-zA-Z]:[\\/]/.test(spec)
    );
  }

  private packageNameOfSpec(spec: string): string {
    const cleaned = spec.startsWith("file:") ? spec.slice(5) : spec;
    if (this.isLocalSpec(spec)) {
      throw new PluginLoadError(
        `"${cleaned}" is a local path; its package name is read from package.json`
      );
    }
    const separator = cleaned.indexOf("@", 1);
    const name = separator > 0 ? cleaned.slice(0, separator) : cleaned;
    validatePluginPackageName(name);
    const version = separator > 0 ? cleaned.slice(separator + 1) : undefined;
    const versionHasControl = (value: string): boolean =>
      [...value].some((character) => character.charCodeAt(0) < 0x20);
    if (
      version !== undefined &&
      (!version ||
        version.startsWith("-") ||
        /\s/.test(version) ||
        versionHasControl(version))
    ) {
      throw new PluginLoadError(
        `Plugin spec "${cleaned}" has an invalid version or dist-tag`
      );
    }
    return name;
  }

  /**
   * @description Stage, validate, and atomically place one plugin package
   * @summary The package name and target path are validated before any copy or
   * fetch happens: local sources are read and name-checked first, remote specs
   * have their package name parsed and validated, and the resolved target must
   * stay inside the install root. The staged package's declared name must match
   * the validated install name before it replaces the target.
   * @param {string} spec - npm spec or local directory.
   * @param {string} root - the install root.
   * @param {boolean} replace - whether an existing target may be replaced.
   * @param {PluginInstallOptions} options - registry and root overrides.
   * @param {object} log - scoped logger.
   * @return {Promise<InstalledPlugin>} the validated installed plugin.
   * @throws {PluginLoadError} on an invalid name, target, or manifest.
   */
  private async installPackage(
    spec: string,
    root: string,
    replace: boolean,
    options: PluginInstallOptions,
    log: {
      info: (message: string, meta?: any) => void;
      debug: (message: string, meta?: any) => void;
    }
  ): Promise<InstalledPlugin> {
    if (!spec || typeof spec !== "string") {
      throw new PluginLoadError("A plugin install spec is required");
    }
    if (spec.startsWith("-")) {
      throw new PluginLoadError(
        `Plugin spec "${spec}" is not allowed: option-like specs are rejected`
      );
    }
    await mkdir(root, { recursive: true });
    const staging = await mkdtemp(join(root, ".staging-"));
    let staged: string | undefined;
    try {
      let name: string;
      let localSource: string | undefined;
      if (this.isLocalSpec(spec)) {
        localSource = resolve(spec.replace(/^file:/, ""));
        const candidate = await this.readPackage(localSource, "source", log);
        if (!candidate) {
          throw new PluginLoadError(
            `Local plugin source "${localSource}" has no ${MANIFEST_FIELD} manifest`
          );
        }
        const candidateFailure = this.pluginValidationError(candidate);
        if (candidateFailure) throw candidateFailure;
        name = validatePluginPackageName(candidate.name);
        staged = join(staging, "package");
      } else {
        name = validatePluginPackageName(this.packageNameOfSpec(spec));
        staged = join(staging, "node_modules", ...name.split("/"));
      }
      const target = join(root, ...name.split("/"));
      if (!isPathInside(root, target)) {
        throw new PluginLoadError(
          `Plugin "${name}" resolves outside the install root "${root}"`
        );
      }
      await mkdir(dirname(target), { recursive: true });
      const targetExists = await this.exists(target);
      if (targetExists && !replace) {
        throw new PluginLoadError(
          `Plugin "${name}" is already installed at "${target}"; use update(...) instead`
        );
      }
      if (localSource) {
        await this.copyPackageTree(localSource, staged, {
          rejectSymlinks: true,
        });
      } else {
        await this.runNpmInstall(spec, staging, options, log);
      }
      const stagedPlugin = await this.readPackage(staged, "npm", log);
      if (!stagedPlugin) {
        throw new PluginLoadError(
          `Package "${spec}" does not declare a valid ${MANIFEST_FIELD} manifest`
        );
      }
      const stagedFailure = this.pluginValidationError(stagedPlugin);
      if (stagedFailure) throw stagedFailure;
      const installedName = validatePluginPackageName(stagedPlugin.name);
      if (installedName !== name) {
        throw new PluginLoadError(
          `Package name "${installedName}" does not match the validated install name "${name}"`
        );
      }
      const backup = targetExists
        ? `${target}.bak-${randomUUID()}`
        : undefined;
      let moved = false;
      try {
        if (backup) await rename(target, backup);
        await rename(staged, target);
        moved = true;
        const installed = await this.readPackage(target, "npm", log);
        if (!installed) {
          throw new PluginLoadError(
            `Installed package "${stagedPlugin.name}" failed manifest re-validation`
          );
        }
        if (backup) await rm(backup, { recursive: true, force: true });
        log.info(`Placed plugin package "${installed.name}"`, {
          directory: installed.directory,
        });
        return installed;
      } catch (error: unknown) {
        if (moved) {
          await rm(target, { recursive: true, force: true }).catch(
            () => undefined
          );
        }
        if (backup) {
          await rename(backup, target).catch(() => undefined);
        }
        throw error;
      }
    } finally {
      await rm(staging, { recursive: true, force: true }).catch(
        () => undefined
      );
    }
  }

  private async runNpmInstall(
    spec: string,
    staging: string,
    options: PluginInstallOptions,
    log: {
      debug: (message: string, meta?: any) => void;
    }
  ): Promise<void> {
    const registries = [
      ...(options.registry ? [options.registry] : []),
      ...(this.config.registries ?? []),
    ]
      .filter(Boolean)
      .map((registry) => validateRegistryUrl(registry));
    const attempts = registries.length ? registries : [undefined];
    let lastError: unknown;
    for (const registry of attempts) {
      const args = [
        "install",
        "--prefix",
        staging,
        "--no-save",
        "--no-audit",
        "--no-fund",
        "--ignore-scripts",
        ...(registry ? ["--registry", registry] : []),
        spec,
      ];
      log.debug(`Installing plugin spec "${spec}"`, {
        registry: registry ? redactRegistryUrl(registry) : "default",
      });
      try {
        await execFileAsync("npm", args, {
          cwd: staging,
          timeout: DEFAULT_PLUGIN_INSTALL_TIMEOUT_MS,
          maxBuffer: 4 * 1024 * 1024,
          env: {
            ...process.env,
            npm_config_yes: "true",
          },
        });
        return;
      } catch (error: unknown) {
        lastError = error;
      }
    }
    const detail = redactCredentials(describeError(lastError));
    throw new PluginLoadError(
      `Failed to install plugin "${spec}": ${detail}`
    );
  }

  private async exists(path: string): Promise<boolean> {
    try {
      await stat(path);
      return true;
    } catch {
      return false;
    }
  }

  private assertInitialized(): void {
    if (!this.initialized) {
      throw new PluginLoadError(
        "PluginLoaderService.initialize(...) must run before plugin activation"
      );
    }
  }

  /**
   * @description Loads one installed plugin by its package name
   * @summary Used inside lifecycle locks after a public entry point has already
   * resolved a manifest id to its package name. Looks the entry up by package
   * name only; an id match is never a fallback here. Answers `404` when no
   * installed package has that name.
   * @param {string} name - plugin package name.
   * @param {...MaybeContextualArg<any>} args - optional decaf context arguments.
   * @return {Promise<LoadedPlugin>} the loaded plugin entry.
   * @throws {PluginLoadError} `404` when the package is not installed.
   */
  private async entry(
    name: string,
    ...args: MaybeContextualArg<any>
  ): Promise<LoadedPlugin> {
    if (!this.installed.has(name)) {
      await this.discover(...args);
    }
    const entry = this.installed.get(name);
    if (!entry) {
      throw new PluginLoadError(`No installed harness plugin named "${name}"`, {
        code: 404,
        details: { plugin: name },
      });
    }
    return entry;
  }

  private async ensureResolved(
    entry: LoadedPlugin,
    log: {
      info: (message: string, meta?: any) => void;
      debug: (message: string, meta?: any) => void;
    }
  ): Promise<void> {
    if (
      entry.bundles.length === 0 &&
      entry.contributions.length === 0 &&
      entry.definitions.length === 0 &&
      entry.llmProviders.length === 0
    ) {
      const resolved = await this.resolveModules(entry.plugin, log);
      entry.bundles = resolved.bundles;
      entry.contributions = resolved.contributions;
      entry.definitions = resolved.definitions;
      entry.llmProviders = resolved.llmProviders;
    }
  }

  private isTrustedForActivation(
    entry: LoadedPlugin,
    mode: "explicit" | "boot" | "toggle"
  ): boolean {
    const name = entry.plugin.name;
    if (this.isDisabled(name) || this.isUninstalled(name)) return false;
    if (mode !== "boot") return true;
    return entry.trusted || this.isAllowlisted(name);
  }

  private isTrustedForModuleExecution(entry: LoadedPlugin): boolean {
    const name = entry.plugin.name;
    if (this.isDisabled(name) || this.isUninstalled(name)) return false;
    return entry.trusted === true && this.isAllowlisted(name);
  }

  private isTrustedForAlwaysRegistration(entry: LoadedPlugin): boolean {
    if (!this.isTrustedForModuleExecution(entry)) return false;
    const always = this.config.always;
    if (always !== undefined && !always.includes(entry.plugin.name)) {
      return false;
    }
    return true;
  }

  private async registerAlways(
    entry: LoadedPlugin,
    log: {
      info: (message: string, meta?: any) => void;
      debug: (message: string, meta?: any) => void;
      warn: (message: string, meta?: any) => void;
      error: (message: string, error?: unknown) => void;
    }
  ): Promise<void> {
    if (entry.alwaysRegistered) return;
    if (!this.isTrustedForAlwaysRegistration(entry)) {
      log.warn(
        `Skipping always registration for untrusted or disabled plugin "${entry.plugin.name}"`
      );
      return;
    }
    await this.ensureResolved(entry, log);
    const factory = this.contextFactory;
    if (!factory) {
      throw new PluginLoadError(
        "The plugin loader has no bundle context factory"
      );
    }
    const pending: Array<EffectRecord> = [];
    const collect = (
      disposer: EffectDisposer,
      options?: EffectOptions
    ) => {
      const record: EffectRecord = {
        dispose: disposer,
        ...(options?.label !== undefined
          ? { label: sanitizeDiagnostic(options.label, MAX_EFFECT_LABEL_CHARS) }
          : {}),
        ...(options?.group !== undefined
          ? { group: sanitizeDiagnostic(options.group, MAX_EFFECT_LABEL_CHARS) }
          : {}),
      };
      pending.push(record);
      entry.alwaysDisposers.push(record);
    };
    const frozenConfig = freezePluginConfig(
      this.effectiveConfigForEntry(entry)
    );
    const pluginId = entry.plugin.manifest.id ?? entry.plugin.name;
    const fullContext = createPluginContext(
      {
        ...factory(entry.plugin),
        effect: collect,
        config: frozenConfig,
        onConfigChange: () => () => undefined,
      },
      this.contributions,
      pluginId,
      this.commandHandlers
    );
    const capabilities = capabilitiesForManifest(entry.plugin.manifest);
    const context = capabilities
      ? restrictBundleContext(fullContext, capabilities)
      : fullContext;
    try {
      for (const resolved of entry.bundles) {
        const bundle = resolved.bundle as HarnessBundle & {
          registerAlways?: (ctx: BundleContext) => void | Promise<void>;
        };
        if (typeof bundle.registerAlways === "function") {
          await bundle.registerAlways(context);
        }
      }
      entry.alwaysRegistered = true;
    } catch (error: unknown) {
      await this.runEffectStack(pending, entry, log, "registered", {
        detach: (record) => {
          const index = entry.alwaysDisposers.lastIndexOf(record);
          if (index >= 0) entry.alwaysDisposers.splice(index, 1);
        },
      });
      const detail = describeError(error);
      const failure = asHarnessError(
        error,
        `Failed to register always effects for plugin "${entry.plugin.name}"`,
        "PluginLoadError"
      );
      throw failure instanceof PluginLoadError
        ? failure
        : new PluginLoadError(
            `Failed to register always effects for plugin "${entry.plugin.name}": ${detail}`
          );
    }
  }

  private async registerAlwaysBestEffort(
    entry: LoadedPlugin,
    log: {
      info: (message: string, meta?: any) => void;
      debug: (message: string, meta?: any) => void;
      warn: (message: string, meta?: any) => void;
      error: (message: string, error?: unknown) => void;
    }
  ): Promise<void> {
    try {
      await this.registerAlways(entry, log);
    } catch (error: unknown) {
      log.warn(
        `Skipping always registration for disabled plugin "${entry.plugin.name}": ${describeError(error)}`
      );
    }
  }

  private async unwindAlways(
    entry: LoadedPlugin,
    log: { error: (message: string, error?: unknown) => void },
    options: UnwindOptions = {}
  ): Promise<PluginUnwindFailure[]> {
    const failures = await this.runEffectStack(
      entry.alwaysDisposers,
      entry,
      log,
      "registered",
      options
    );
    entry.alwaysRegistered = false;
    return failures;
  }

  /**
   * @description Unwinds effects collected during a failed activation
   * @summary Drains the in-flight records in reverse order through
   * {@link runEffectStack}, awaiting each disposer within the configured
   * per-disposer timeout, and detaches every record from the plugin's
   * registered effect list by object identity so a failed activation leaks no
   * effects. Throw, rejection, and timeout failures are sanitized and
   * accumulated on the entry without stopping the remaining disposers.
   * @param {LoadedPlugin} entry - Plugin entry whose diagnostics are updated.
   * @param {Array<EffectRecord>} pending - In-flight effect records to unwind.
   * @param {Object} log - Logger used to report disposer failures.
   * @return {Promise<PluginUnwindFailure[]>} Failures recorded during unwind.
   */
  private async unwindPending(
    entry: LoadedPlugin,
    pending: Array<EffectRecord>,
    log: { error: (message: string, error: unknown) => void }
  ): Promise<PluginUnwindFailure[]> {
    const stack = pending;
    const failures = await this.runEffectStack(stack, entry, log, "in-flight", {
      detach: (record) => {
        const index = entry.disposers.lastIndexOf(record);
        if (index >= 0) entry.disposers.splice(index, 1);
      },
    });
    return failures;
  }

  /**
   * @description Unwinds every registered effect of a plugin
   * @summary Drains the plugin's registered effect list in reverse order through
   * {@link runEffectStack}, awaiting each disposer within the configured
   * per-disposer timeout and recording sanitized throw, rejection, and timeout
   * failures on the entry without blocking the remaining effects.
   * @param {LoadedPlugin} entry - Plugin entry whose effects are unwound.
   * @param {Object} log - Logger used to report disposer failures.
   * @return {Promise<PluginUnwindFailure[]>} Failures recorded during unwind.
   */
  private async unwind(
    entry: LoadedPlugin,
    log: { error: (message: string, error: unknown) => void },
    options: UnwindOptions = {}
  ): Promise<PluginUnwindFailure[]> {
    const failures = await this.runEffectStack(
      entry.disposers,
      entry,
      log,
      "registered",
      options
    );
    entry.configHandlers = [];
    return failures;
  }

  /**
   * @description Resolves the per-disposer effect timeout
   * @summary Returns the configured `PluginLoaderConfig.effectDisposeTimeoutMs`
   * when provided, otherwise the 8000ms default (`PLUGIN_STOP_BUDGET_MS`). Non-finite values and values
   * at or below zero signal the caller to await disposers indefinitely.
   * @return {number} Timeout in milliseconds, or a non-positive/non-finite value for no bound.
   */
  private effectDisposeTimeoutMs(): number {
    const configured = this.config.effectDisposeTimeoutMs;
    return configured === undefined
      ? DEFAULT_EFFECT_DISPOSE_TIMEOUT_MS
      : configured;
  }

  /**
   * @description Awaits one effect disposer with the configured timeout bound
   * @summary Races the disposer against an unref'd timer of
   * {@link effectDisposeTimeoutMs} milliseconds and clears the timer once the
   * disposer settles. A non-positive or non-finite timeout awaits the disposer
   * indefinitely. A timeout rejects with an `Error` that {@link runEffectStack}
   * records as a {@link PluginUnwindFailure}; `onTimeout` receives the still
   * running disposal promise so the caller can track and log its settlement.
   * @param {EffectRecord} record - Effect record whose `dispose` callback is awaited.
   * @param {number} [timeoutOverride] - Explicit timeout in milliseconds.
   * @param {function(Promise<void>): void} [onTimeout] - Called with the detached disposal promise when the timeout wins.
   * @return {Promise<void>} Resolves when the disposer settles; rejects on disposer error or timeout.
   */
  private async disposeWithTimeout(
    record: EffectRecord,
    timeoutOverride?: number,
    onTimeout?: (pending: Promise<void>) => void
  ): Promise<void> {
    const configured =
      timeoutOverride === undefined
        ? this.effectDisposeTimeoutMs()
        : timeoutOverride;
    if (!Number.isFinite(configured) || configured <= 0) {
      await record.dispose();
      return;
    }
    const disposal = Promise.resolve().then(() => record.dispose());
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        disposal,
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            try {
              if (onTimeout) onTimeout(disposal);
              else void disposal.catch(() => undefined);
            } catch {
              void disposal.catch(() => undefined);
            }
            reject(new Error(`Disposer timed out after ${configured}ms`));
          }, configured);
          (timer as { unref?: () => void }).unref?.();
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async waitForPendingStops(
    entry: LoadedPlugin,
    deadline: number
  ): Promise<boolean> {
    while (entry.pendingStops.length > 0) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) return false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const waiting = Promise.all(
        entry.pendingStops.map((stop) => stop.promise)
      ).then(() => true);
      const timedOut = new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), remaining);
        (timer as { unref?: () => void }).unref?.();
      });
      const settled = await Promise.race([waiting, timedOut]);
      if (timer) clearTimeout(timer);
      if (!settled) return entry.pendingStops.length === 0;
    }
    return true;
  }

  private trackDetachedStop(
    record: EffectRecord,
    disposePromise: Promise<void>,
    entry: LoadedPlugin,
    log: { error: (message: string, error: unknown) => void },
    phase: "in-flight" | "registered"
  ): void {
    const label = sanitizeDiagnostic(record.label, MAX_EFFECT_LABEL_CHARS);
    const group = sanitizeDiagnostic(record.group, MAX_EFFECT_LABEL_CHARS);
    const pending: PendingStop = {
      ...(label !== undefined ? { label } : {}),
      ...(group !== undefined ? { group } : {}),
      promise: Promise.resolve(),
    };
    pending.promise = disposePromise
      .then(
        () => undefined,
        (error) => {
          try {
            const message =
              sanitizeDiagnostic(
                describeError(error),
                MAX_UNWIND_MESSAGE_CHARS
              ) ?? "Unknown error";
            entry.unwindErrors = [
              ...(entry.unwindErrors ?? []),
              { ...(label !== undefined ? { label } : {}), message },
            ];
            const context = `Failed to unwind ${phase} effect${
              label ? ` "${label}"` : ""
            } of plugin "${entry.plugin.name}" after detach: ${message}`;
            log.error(context, new HarnessError(context, "PluginUnloadError"));
          } catch {
            // Diagnostic failures must never escape a detached disposer.
          }
        }
      )
      .finally(() => {
        const index = entry.pendingStops.indexOf(pending);
        if (index >= 0) entry.pendingStops.splice(index, 1);
        if (
          entry.pendingStops.length === 0 &&
          !entry.enabled &&
          entry.state === "ending"
        ) {
          entry.state = entry.desired ? "pending" : "inactive";
        }
      });
    entry.pendingStops.push(pending);
  }

  /**
   * @description Drains an effect stack in reverse order, awaiting each disposer
   * @summary Pops records until the stack is empty, optionally detaching each
   * record before disposal, and awaits every sync or async disposer through
   * {@link disposeWithTimeout}. A throwing, rejecting, or timed-out disposer is
   * logged once with the phase and sanitized effect label, then recorded as a
   * {@link PluginUnwindFailure} whose label and message are secret-redacted,
   * control/ANSI-stripped, and truncated (128 and 500 characters respectively).
   * Disposal continues with the remaining records, and diagnostic/logging
   * failures are swallowed so they cannot abort the stack. When any failure
   * occurs the new failures are appended to the entry so they appear in
   * {@link PluginStatus.unwindErrors}.
   * @param {Array<EffectRecord>} stack - Effect records to drain in reverse order.
   * @param {LoadedPlugin} entry - Plugin entry whose unwind errors are updated.
   * @param {Object} log - Logger used to report disposer failures.
   * @param {"in-flight" | "registered"} phase - Phase name included in log messages.
   * @param {Object} [options] - Optional hooks for stack handling.
   * @param {function(EffectRecord): void} [options.detach] - Callback invoked for each popped record before disposal.
   * @return {Promise<PluginUnwindFailure[]>} Failures recorded during the drain.
   */
  private async runEffectStack(
    stack: Array<EffectRecord>,
    entry: LoadedPlugin,
    log: { error: (message: string, error: unknown) => void },
    phase: "in-flight" | "registered",
    options: { detach?: (record: EffectRecord) => void; deadline?: number } = {}
  ): Promise<PluginUnwindFailure[]> {
    const failures: PluginUnwindFailure[] = [];
    const configuredTimeout = this.effectDisposeTimeoutMs();
    while (stack.length) {
      const record = stack.pop()!;
      options.detach?.(record);
      let timeoutMs: number | undefined;
      if (options.deadline !== undefined) {
        const remaining = options.deadline - Date.now();
        if (remaining <= 0) {
          // Out of the shared stop budget: let the disposer run detached
          // so a process still begins ending, but stop waiting for it.
          const disposal = Promise.resolve().then(() => record.dispose());
          try {
            this.trackDetachedStop(record, disposal, entry, log, phase);
          } catch {
            void disposal.catch(() => undefined);
          }
          try {
            const label = sanitizeDiagnostic(
              record.label,
              MAX_EFFECT_LABEL_CHARS
            );
            failures.push({
              label,
              message: "Disposer timed out: plugin stop budget exhausted",
            });
          } catch {
            // Diagnostics must never stop remaining disposers.
          }
          continue;
        }
        timeoutMs =
          Number.isFinite(configuredTimeout) && configuredTimeout > 0
            ? Math.min(configuredTimeout, remaining)
            : remaining;
      }
      try {
        await this.disposeWithTimeout(record, timeoutMs, (pending) => {
          this.trackDetachedStop(record, pending, entry, log, phase);
        });
      } catch (error) {
        try {
          const message =
            sanitizeDiagnostic(describeError(error), MAX_UNWIND_MESSAGE_CHARS) ??
            "Unknown error";
          const label = sanitizeDiagnostic(
            record.label,
            MAX_EFFECT_LABEL_CHARS
          );
          failures.push({ label, message });
          const context = `Failed to unwind ${phase} effect${
            label ? ` "${label}"` : ""
          } of plugin "${entry.plugin.name}"`;
          log.error(
            context,
            new HarnessError(`${context}: ${message}`, "PluginUnloadError")
          );
        } catch {
          // Diagnostic failures must never abort the remaining disposers.
        }
      }
    }
    if (failures.length) {
      entry.unwindErrors = [...(entry.unwindErrors ?? []), ...failures];
    }
    return failures;
  }

  /**
   * @description Groups the plugin's active effects for status diagnostics
   * @summary Aggregates active {@link EffectRecord} entries by their optional
   * `group` and `label` pair after secret redaction, control/ANSI stripping,
   * and truncation to 128 characters, while preserving first-seen order. The
   * returned counts describe only effects still registered on the entry.
   * @param {LoadedPlugin} entry - Plugin entry whose active effects are summarized.
   * @return {PluginEffectSummary[]} Grouped, sanitized effect counts for {@link PluginStatus.effects}.
   */
  private effectSummary(entry: LoadedPlugin): PluginEffectSummary[] {
    const groups = new Map<string, PluginEffectSummary>();
    for (const record of entry.disposers) {
      const label = sanitizeDiagnostic(record.label, MAX_EFFECT_LABEL_CHARS);
      const group = sanitizeDiagnostic(record.group, MAX_EFFECT_LABEL_CHARS);
      const key = `${group ?? ""}\u0000${label ?? ""}`;
      const existing = groups.get(key);
      if (existing) {
        existing.count += 1;
        continue;
      }
      groups.set(key, {
        ...(label !== undefined ? { label } : {}),
        ...(group !== undefined ? { group } : {}),
        count: 1,
      });
    }
    return [...groups.values()];
  }

  /**
   * @description Builds the public status projection for one plugin entry
   * @summary Includes the grouped, sanitized active effect tree and any
   * sanitized recorded unwind failures only when non-empty, so cleanly disabled
   * plugins omit both diagnostics fields. Effect labels/groups and unwind
   * messages are redacted, control/ANSI stripped, and bounded before export.
   * `bundles` is empty while the plugin is not enabled: `entry.bundles` is a
   * module cache that outlives a disable, not the list of registered bundles.
   * @param {LoadedPlugin} entry - Plugin entry to project.
   * @return {PluginStatus} Public status snapshot.
   */
  private toStatus(entry: LoadedPlugin): PluginStatus {
    const effects = this.effectSummary(entry);
    const compatibility = entry.plugin.compatibility ?? {
      ok: true,
      harnessVersion: this.harnessVersion(),
    };
    const validationError = this.pluginValidationError(entry.plugin)?.message;
    const error = sanitizeStatusError(entry.error ?? validationError);
    const manifestConfig = entry.plugin.manifest.config;
    const override = this.overrideForEntry(entry);
    const hasConfig =
      manifestConfig !== undefined || Object.keys(override).length > 0;
    const redactExempt = new Set(manifestConfig?.redactExempt ?? []);
    const configStatus: PluginConfigStatus | undefined = hasConfig
      ? {
          ...(manifestConfig?.schema
            ? { schema: { ...manifestConfig.schema } }
            : {}),
          ...(manifestConfig?.defaults
            ? {
                defaults: redactHarnessConfig(
                  manifestConfig.defaults,
                  redactExempt
                ) as Record<string, unknown>,
              }
            : {}),
          current: redactHarnessConfig(
            this.effectiveConfigForEntry(entry),
            redactExempt
          ) as Record<string, unknown>,
          ...(manifestConfig?.volatile
            ? { volatile: [...manifestConfig.volatile] }
            : {}),
        }
      : undefined;
    return {
      name: entry.plugin.name,
      id: entry.plugin.manifest.id ?? entry.plugin.name,
      version: entry.plugin.version,
      directory: entry.plugin.directory,
      bundles: !entry.enabled
        ? []
        : entry.bundles.length
          ? entry.bundles.map((resolved) => resolved.bundle.name)
          : [...entry.plugin.manifest.bundles],
      enabled: entry.enabled,
      ...(this.locked.has(entry.plugin.name) ? { locked: true } : {}),
      state: entry.state,
      ...(entry.plugin.manifest.capabilities
        ? { capabilities: [...entry.plugin.manifest.capabilities] }
        : {}),
      ...(entry.plugin.manifest.dependsOn
        ? { dependsOn: { ...entry.plugin.manifest.dependsOn } }
        : {}),
      ...(entry.plugin.manifest.inject !== undefined
        ? {
            inject: Array.isArray(entry.plugin.manifest.inject)
              ? [...entry.plugin.manifest.inject]
              : { ...entry.plugin.manifest.inject },
          }
        : {}),
      ...(configStatus ? { config: configStatus } : {}),
      ...(entry.plugin.manifest.onboarding
        ? { onboarding: entry.plugin.manifest.onboarding }
        : {}),
      ...(entry.plugin.manifest.control
        ? { control: entry.plugin.manifest.control }
        : {}),
      trustModel: PLUGIN_TRUST_MODEL,
      compatibility,
      harnessVersion: compatibility.harnessVersion,
      ...(compatibility.required
        ? { required: compatibility.required }
        : {}),
      managed: this.isManagedPlugin(entry.plugin),
      ...(entry.plugin.loadingMode
        ? { loadingMode: entry.plugin.loadingMode }
        : {}),
      ...(error ? { error } : {}),
      ...((entry.requiresRestart || this.restartRequirement?.requiresRestart) &&
      (entry.restartReason ?? this.restartRequirement?.restartReason)
        ? {
            requiresRestart: true,
            restartReason: sanitizeStatusError(
              entry.restartReason ?? this.restartRequirement?.restartReason
            ),
          }
        : entry.requiresRestart || this.restartRequirement?.requiresRestart
          ? { requiresRestart: true }
          : {}),
      ...(entry.missingDependencies?.length
        ? { missingDependencies: [...entry.missingDependencies] }
        : {}),
      ...(entry.missingServices?.length
        ? { missingServices: [...entry.missingServices] }
        : {}),
      ...(effects.length ? { effects } : {}),
      ...(entry.unwindErrors?.length
        ? { unwindErrors: [...entry.unwindErrors] }
        : {}),
    };
  }

  private async scanRoot(
    rawRoot: string,
    loadingMode: PluginLoadingMode,
    log: { debug: (message: string) => void; warn: (message: string) => void }
  ): Promise<InstalledPlugin[]> {
    const root = resolve(rawRoot);
    const directories: string[] = [];
    let entries;
    try {
      entries = await readdir(root, { withFileTypes: true });
    } catch {
      log.debug(`Plugin root "${root}" does not exist; skipping`);
      return [];
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      if (entry.name === "node_modules") continue;
      if (entry.name.startsWith("@")) {
        const scoped = join(root, entry.name);
        if (!(await this.isDirectory(scoped, entry))) continue;
        let children;
        try {
          children = await readdir(scoped, { withFileTypes: true });
        } catch {
          continue;
        }
        for (const child of children) {
          const childPath = join(scoped, child.name);
          if (await this.isDirectory(childPath, child)) {
            directories.push(childPath);
          }
        }
        continue;
      }
      const candidate = join(root, entry.name);
      if (await this.isDirectory(candidate, entry)) {
        directories.push(candidate);
      }
    }
    const plugins: InstalledPlugin[] = [];
    for (const directory of [...new Set(directories)]) {
      const plugin = await this.readPackage(directory, loadingMode, log);
      if (plugin && !plugin.manifest.reference) plugins.push(plugin);
    }
    return plugins;
  }

  private async isDirectory(
    path: string,
    entry: { isDirectory(): boolean; isSymbolicLink(): boolean }
  ): Promise<boolean> {
    if (entry.isDirectory()) return true;
    if (!entry.isSymbolicLink()) return false;
    try {
      return (await stat(path)).isDirectory();
    } catch {
      return false;
    }
  }

  private async pathExists(path: string): Promise<boolean> {
    try {
      await stat(path);
      return true;
    } catch {
      return false;
    }
  }

  private async readPackage(
    directory: string,
    loadingMode: PluginLoadingMode,
    log: { debug: (message: string, meta?: any) => void; warn?: (message: string, meta?: any) => void }
  ): Promise<InstalledPlugin | undefined> {
    let manifest: HarnessPluginPackageManifest;
    try {
      manifest = JSON.parse(
        await readFile(join(directory, "package.json"), "utf8")
      ) as HarnessPluginPackageManifest;
    } catch {
      return undefined;
    }
    const plugin = manifest?.decaf?.plugin;
    if (!plugin) return undefined;
    const raw = manifest as Record<string, any>;
    const pluginRecord = plugin as Record<string, any>;
    const name = typeof raw.name === "string" ? raw.name : directory;
    const compatibility = checkManifestCompatibility(
      raw as unknown as ManifestCompatibilityPackage,
      this.harnessVersion()
    );
    let validationError: string | undefined = compatibility.ok
      ? undefined
      : compatibility.reason ?? "is incompatible with this harness";
    const declaredBundles = pluginRecord.bundles;
    const bundles =
      Array.isArray(declaredBundles) &&
      declaredBundles.every((entry) => typeof entry === "string")
        ? [...declaredBundles]
        : [];
    const apiVersion =
      typeof pluginRecord.apiVersion === "number" &&
      Number.isInteger(pluginRecord.apiVersion)
        ? pluginRecord.apiVersion
        : undefined;
    const id =
      typeof pluginRecord.id === "string" && pluginRecord.id.trim().length
        ? pluginRecord.id.trim()
        : undefined;
    const rawCapabilities = pluginRecord.capabilities;
    const capabilities = Array.isArray(rawCapabilities)
      ? (rawCapabilities as unknown[]).filter(
          (entry): entry is string => typeof entry === "string"
        )
      : undefined;
    if (apiVersion === 2) {
      if (rawCapabilities !== undefined && !Array.isArray(rawCapabilities)) {
        validationError =
          validationError ?? "declares a malformed capabilities list";
      } else {
        const unknown = unknownPluginCapabilities(rawCapabilities);
        if (unknown.length) {
          validationError =
            validationError ??
            `declares unknown v2 capability(s): ${unknown.join(", ")}`;
        }
      }
    }
    const dependsOn = isStringRecord(pluginRecord.dependsOn)
      ? { ...(pluginRecord.dependsOn as Record<string, string>) }
      : undefined;
    const rawInject = pluginRecord.inject;
    const inject = Array.isArray(rawInject)
      ? rawInject.filter(
          (entry): entry is string =>
            typeof entry === "string" && entry.length > 0
        )
      : isBooleanRecord(rawInject)
        ? { ...(rawInject as Record<string, boolean>) }
        : undefined;
    const localUserOnly =
      typeof pluginRecord.localUserOnly === "boolean"
        ? pluginRecord.localUserOnly
        : undefined;
    const rawSettings = pluginRecord.settings;
    const settings =
      typeof rawSettings?.id === "string" &&
      rawSettings.id.trim().length &&
      typeof rawSettings.title === "string" &&
      rawSettings.title.trim().length
        ? {
            id: rawSettings.id.trim(),
            title: rawSettings.title.trim(),
            ...(typeof rawSettings.description === "string"
              ? { description: rawSettings.description }
              : {}),
            ...(Number.isFinite(rawSettings.order)
              ? { order: rawSettings.order as number }
              : {}),
          }
        : undefined;
    let controlDeclaration: Readonly<Record<string, unknown>> | undefined;
    if (pluginRecord.control !== undefined) {
      try {
        if (
          pluginRecord.control === null ||
          typeof pluginRecord.control !== "object" ||
          Array.isArray(pluginRecord.control)
        ) {
          throw new PluginLoadError("control metadata must be a JSON object");
        }
        controlDeclaration = clonePluginConfig(
          pluginRecord.control as Record<string, unknown>,
          "control"
        );
      } catch (error) {
        validationError =
          validationError ??
          `declares an invalid control metadata block: ${describeError(error)}`;
      }
    }
    const onboarding = onboardingDeclaration(pluginRecord.onboarding);
    if (onboarding.problem && !this.warnedOnboarding.has(name)) {
      this.warnedOnboarding.add(name);
      log.warn?.(
        `Plugin "${name}" ignores its decaf.plugin.onboarding block: ${onboarding.problem}`
      );
    }
    const rawConfig =
      pluginRecord.config &&
      typeof pluginRecord.config === "object" &&
      !Array.isArray(pluginRecord.config)
        ? (pluginRecord.config as Record<string, unknown>)
        : undefined;
    const configSchema =
      rawConfig?.schema &&
      typeof rawConfig.schema === "object" &&
      !Array.isArray(rawConfig.schema)
        ? { ...(rawConfig.schema as Record<string, unknown>) }
        : undefined;
    const configDefaults =
      rawConfig?.defaults &&
      typeof rawConfig.defaults === "object" &&
      !Array.isArray(rawConfig.defaults)
        ? { ...(rawConfig.defaults as Record<string, unknown>) }
        : undefined;
    const configVolatile = Array.isArray(rawConfig?.volatile)
      ? (rawConfig.volatile as unknown[]).filter(
          (entry): entry is string => typeof entry === "string"
        )
      : undefined;
    const configRedactExempt = Array.isArray(rawConfig?.redactExempt)
      ? (rawConfig.redactExempt as unknown[]).filter(
          (entry): entry is string => typeof entry === "string"
        )
      : undefined;
    const config =
      configSchema || configDefaults || configVolatile || configRedactExempt
        ? {
            ...(configSchema ? { schema: configSchema } : {}),
            ...(configDefaults ? { defaults: configDefaults } : {}),
            ...(configVolatile ? { volatile: configVolatile } : {}),
            ...(configRedactExempt ? { redactExempt: configRedactExempt } : {}),
          }
        : undefined;
    let entry =
      typeof pluginRecord.entry === "string" &&
      pluginRecord.entry.trim().length
        ? pluginRecord.entry.trim()
        : undefined;
    if (!bundles.length) {
      if (apiVersion === 2) {
        if (!id) {
          validationError =
            validationError ?? "is missing a v2 manifest id";
        }
        entry = entry ?? packageEntryModule(raw);
        if (!entry) {
          validationError =
            validationError ?? "is missing a v2 entry module";
        }
      } else if (apiVersion === undefined && id) {
        entry = entry ?? packageEntryModule(raw);
        if (!entry) {
          validationError =
            validationError ?? "is missing an entry module";
        }
      } else if (apiVersion === 1 || apiVersion === undefined) {
        validationError =
          validationError ??
          "declares neither bundles nor a scannable entry module";
      }
    }
    const specs = bundles.length ? bundles : entry ? [entry] : [];
    if (specs.length) {
      try {
        const requireFromPackage = createRequire(
          join(directory, "package.json")
        );
        for (const spec of specs) {
          try {
            requireFromPackage.resolve(spec);
          } catch (error) {
            validationError =
              validationError ??
              `entry "${spec}" cannot be resolved: ${describeError(error)}`;
            break;
          }
        }
      } catch (error) {
        validationError =
          validationError ??
          `entry resolution failed: ${describeError(error)}`;
      }
    }
    const rawCompatibility =
      pluginRecord.compatibility &&
      typeof pluginRecord.compatibility === "object" &&
      !Array.isArray(pluginRecord.compatibility) &&
      typeof pluginRecord.compatibility.harness === "string"
        ? { harness: pluginRecord.compatibility.harness }
        : undefined;
    log.debug(`Discovered harness plugin "${name}"`, { loadingMode });
    return {
      name,
      version: typeof raw.version === "string" ? raw.version : "0.0.0",
      directory,
      loadingMode,
      compatibility,
      ...(validationError ? { validationError } : {}),
      manifest: {
        bundles,
        ...(apiVersion !== undefined ? { apiVersion } : {}),
        ...(id ? { id } : {}),
        ...(capabilities ? { capabilities } : {}),
        ...(dependsOn ? { dependsOn } : {}),
        ...(inject !== undefined ? { inject } : {}),
        ...(entry ? { entry } : {}),
        ...(localUserOnly !== undefined ? { localUserOnly } : {}),
        ...(pluginRecord.reference === true ? { reference: true } : {}),
        ...(rawCompatibility ? { compatibility: rawCompatibility } : {}),
        ...(settings ? { settings } : {}),
        ...(controlDeclaration ? { control: controlDeclaration } : {}),
        ...(onboarding.declaration ? { onboarding: onboarding.declaration } : {}),
        ...(config ? { config } : {}),
      },
    };
  }

  private entryModules(plugin: InstalledPlugin): string[] {
    if (plugin.manifest.bundles.length) return [...plugin.manifest.bundles];
    return plugin.manifest.entry ? [plugin.manifest.entry] : [];
  }

  private async digestPackageTree(sourceRoot: string): Promise<string> {
    const records: string[] = [];
    const visit = async (directory: string, prefix: string): Promise<void> => {
      const entries = await readdir(directory, { withFileTypes: true });
      entries.sort((left, right) => left.name.localeCompare(right.name));
      for (const entry of entries) {
        if (entry.name === ".git") continue;
        if (entry.name === "node_modules") continue;
        if (
          entry.name.startsWith(".staging-") ||
          entry.name.startsWith(".bak-")
        ) {
          continue;
        }
        const path = join(directory, entry.name);
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
        const info = await lstat(path);
        if (info.isSymbolicLink()) continue;
        if (info.isDirectory()) {
          await visit(path, rel);
          continue;
        }
        if (!info.isFile()) continue;
        let handle;
        try {
          handle = await open(
            path,
            fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW
          );
        } catch (error: unknown) {
          if ((error as NodeJS.ErrnoException)?.code === "ELOOP") continue;
          throw error;
        }
        let content: Buffer;
        try {
          content = await handle.readFile();
        } finally {
          await handle.close();
        }
        const sha256 = createHash("sha256").update(content).digest("hex");
        records.push(`${rel}\u0000${info.size}\u0000${sha256}`);
      }
    };
    await visit(resolve(sourceRoot), "");
    return createHash("sha256").update(records.join("\n")).digest("hex");
  }

  private snapshotPackageRoot(snapshotRoot: string, sourceRoot: string): string {
    const sourceRelative = relative(parse(sourceRoot).root, sourceRoot);
    return join(snapshotRoot, "fs", sourceRelative);
  }

  private async snapshotPackageForImport(
    plugin: InstalledPlugin,
    log: { debug: (message: string, meta?: any) => void }
  ): Promise<ModuleSnapshot> {
    const sourceRoot = resolve(plugin.directory);
    const sourceDigest = await this.digestPackageTree(sourceRoot);
    const modeKey = snapshotResolutionModeKey();
    const digestSeed = modeKey
      ? `snapshot-v${MODULE_SNAPSHOT_FORMAT_VERSION}\n${modeKey}\n${sourceDigest}`
      : `snapshot-v${MODULE_SNAPSHOT_FORMAT_VERSION}\n${sourceDigest}`;
    const digest = createHash("sha256").update(digestSeed).digest("hex");
    const cacheRootBase = join(this.installRoot(), MODULE_CACHE_DIR);
    const cacheRoot = join(cacheRootBase, safeToken(plugin.name));
    const snapshotRoot = join(cacheRoot, digest);
    if (!isPathInside(cacheRootBase, snapshotRoot)) {
      throw new PluginLoadError(
        `Module snapshot for plugin "${plugin.name}" escapes the module cache root`
      );
    }
    const packageRoot = this.snapshotPackageRoot(snapshotRoot, sourceRoot);
    if (!isPathInside(snapshotRoot, packageRoot)) {
      throw new PluginLoadError(
        `Module snapshot for plugin "${plugin.name}" escapes its cache directory`
      );
    }
    const stamp = join(snapshotRoot, ".ready");
    // Marks before checking, so a prune in another process sees the user.
    const reuse = async (): Promise<boolean> => {
      try {
        await markSnapshotUser(snapshotRoot);
        return (
          (await readFile(stamp, "utf8")).trim() === digest &&
          (await this.pathExists(packageRoot))
        );
      } catch {
        return false;
      }
    };
    if (await reuse()) {
      log.debug(`Reusing versioned module snapshot for "${plugin.name}"`, {
        digest,
        snapshotRoot,
      });
      registerSnapshotResolutionRoot(packageRoot, sourceRoot);
      return { root: snapshotRoot, digest, sourceDigest, cacheRoot, packageRoot };
    }
    await mkdir(cacheRoot, { recursive: true, mode: 0o700 });
    const staging = join(
      cacheRoot,
      `.staging-${process.pid}-${digest}-${randomUUID()}`
    );
    try {
      const stagingPackageRoot = this.snapshotPackageRoot(
        staging,
        sourceRoot
      );
      await this.copyPackageTree(sourceRoot, stagingPackageRoot);
      await rewriteSnapshotPackageImports(stagingPackageRoot, sourceRoot);
      const nodeModules = join(sourceRoot, "node_modules");
      try {
        const info = await lstat(nodeModules);
        if (info.isDirectory() || info.isSymbolicLink()) {
          const real = await realpath(nodeModules);
          if ((await stat(real)).isDirectory()) {
            await symlink(
              nodeModules,
              join(stagingPackageRoot, "node_modules"),
              "dir"
            );
          }
        }
      } catch (error: unknown) {
        if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") {
          log.debug(
            `Could not link package-local node_modules for snapshot of "${plugin.name}"`,
            { reason: describeError(error) }
          );
        }
      }
      await writeFile(join(staging, ".ready"), digest, { mode: 0o600 });
      await markSnapshotUser(staging);
      try {
        await rename(staging, snapshotRoot);
      } catch {
        // Another process published it first: use theirs. Otherwise the target
        // is a broken leftover: replace it.
        if (await reuse()) {
          await rm(staging, { recursive: true, force: true }).catch(
            () => undefined
          );
          log.debug(`Reusing versioned module snapshot for "${plugin.name}"`, {
            digest,
            snapshotRoot,
          });
          registerSnapshotResolutionRoot(packageRoot, sourceRoot);
          return { root: snapshotRoot, digest, sourceDigest, cacheRoot, packageRoot };
        }
        await rm(snapshotRoot, { recursive: true, force: true });
        await rename(staging, snapshotRoot);
      }
      log.debug(`Prepared versioned module snapshot for "${plugin.name}"`, {
        digest,
        snapshotRoot,
      });
      registerSnapshotResolutionRoot(packageRoot, sourceRoot);
      return { root: snapshotRoot, digest, sourceDigest, cacheRoot, packageRoot };
    } catch (error: unknown) {
      await rm(staging, { recursive: true, force: true }).catch(
        () => undefined
      );
      throw new PluginLoadError(
        `Failed to prepare versioned module snapshot for "${plugin.name}": ${describeError(
          error
        )}`
      );
    }
  }

  private async pruneModuleSnapshots(
    name: string,
    activeRoot: string,
    previousRoot: string | undefined,
    log: {
      debug?: (message: string, meta?: any) => void;
      warn?: (message: string, meta?: any) => void;
    }
  ): Promise<void> {
    const cacheRoot = dirname(activeRoot);
    const keep = new Set<string>([basename(activeRoot)]);
    if (previousRoot && resolve(dirname(previousRoot)) === resolve(cacheRoot)) {
      keep.add(basename(previousRoot));
    }
    let entries;
    try {
      entries = await readdir(cacheRoot, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (keep.has(entry.name)) continue;
      if (!(await isAbandonedSnapshot(join(cacheRoot, entry.name), entry.name)))
        continue;
      await rm(join(cacheRoot, entry.name), {
        recursive: true,
        force: true,
      })
        .then(() => {
          unregisterSnapshotResolutionRoot(join(cacheRoot, entry.name));
        })
        .catch((error: unknown) => {
          log.warn?.(
            `Failed to remove stale module snapshot for plugin "${name}"`,
            { reason: describeError(error) }
          );
        });
    }
    log.debug?.(`Retained module snapshots for plugin "${name}"`, {
      snapshots: [...keep],
    });
  }

  private async removeModuleSnapshots(
    name: string,
    log: {
      debug?: (message: string, meta?: any) => void;
      warn?: (message: string, meta?: any) => void;
    }
  ): Promise<void> {
    this.moduleSnapshots.delete(name);
    this.reloadDigests.delete(name);
    const cacheRootBase = join(this.installRoot(), MODULE_CACHE_DIR);
    const cacheRoot = join(cacheRootBase, safeToken(name));
    if (!isPathInside(cacheRootBase, cacheRoot)) return;
    await rm(cacheRoot, { recursive: true, force: true })
      .then(() => {
        unregisterSnapshotResolutionRoot(cacheRoot);
      })
      .catch((error: unknown) => {
        log.warn?.(
          `Failed to remove module snapshots for plugin "${name}"`,
          { reason: describeError(error) }
        );
      });
  }

  private async resolveModules(
    plugin: InstalledPlugin,
    log: {
      info: (message: string) => void;
      debug: (message: string, meta?: any) => void;
    }
  ): Promise<ResolvedModules> {
    const snapshot = await this.snapshotPackageForImport(plugin, log);
    const cacheSnapshotRoot = snapshot.root;
    const snapshotRoot = snapshot.packageRoot;
    const previousSnapshot = this.moduleSnapshots.get(plugin.name);
    const previousRoot =
      previousSnapshot &&
      resolve(previousSnapshot.root) !== resolve(cacheSnapshotRoot)
        ? previousSnapshot.root
        : undefined;
    if (previousRoot) clearRequireCacheUnder(previousRoot);
    const require = createRequire(join(snapshotRoot, "package.json"));
    const bundles: ResolvedBundle[] = [];
    const contributions: PluginContribution[] = [];
    const definitions: PluginDefinition[] = [];
    const llmProviders: LlmProviderContribution[] = [];
    const sourceRoot = resolve(plugin.directory);
    const modules = this.entryModules(plugin).map((entry) => {
      if (isAbsolute(entry) && isPathInside(sourceRoot, entry)) {
        return resolve(snapshotRoot, relative(sourceRoot, entry));
      }
      if (entry.startsWith(".")) {
        return resolve(snapshotRoot, entry);
      }
      return entry;
    });
    if (modules.length === 0) {
      throw new PluginLoadError(
        `Plugin "${plugin.name}" declares neither a bundle entrypoint nor a scannable entry module`
      );
    }
    const commonJsHost = isCommonJsHost();
    for (const entry of modules) {
      let resolved: string;
      try {
        resolved = require.resolve(entry);
      } catch (error) {
        throw new PluginLoadError(
          `Plugin "${plugin.name}" entry "${entry}" cannot be resolved: ${
            describeError(error)
          }`
        );
      }
      if (
        (entry.startsWith(".") || isAbsolute(entry)) &&
        !isPathInside(snapshotRoot, resolved)
      ) {
        throw new PluginLoadError(
          `Plugin "${plugin.name}" entry "${entry}" resolves outside its package snapshot`
        );
      }
      const cjsEntry = commonJsHost
        ? resolveCommonJsPluginEntry(resolved, require)
        : undefined;
      let namespace: Readonly<Record<string, unknown>>;
      try {
        namespace = cjsEntry
          ? requirePluginModule(cjsEntry, require)
          : await this.loader.loadModule(pathToFileURL(resolved).href);
      } catch (error) {
        throw new PluginLoadError(
          `Plugin "${plugin.name}" entry "${entry}" failed to import: ${
            describeError(error)
          }`
        );
      }
      for (const bundle of collectPluginBundles(namespace)) {
        bundles.push({ plugin, bundle });
        log.info(
          `Resolved bundle "${bundle.name}" from plugin "${plugin.name}"`
        );
      }
      contributions.push(...collectModuleContributions(namespace));
      definitions.push(...collectPluginDefinitions(namespace));
      llmProviders.push(...collectModuleLlmProviders(namespace));
    }
    const uniqueContributions = new Map<string, PluginContribution>();
    for (const contribution of contributions) {
      uniqueContributions.set(
        `${contribution.kind}:${contribution.id}`,
        contribution
      );
    }
    const uniqueLlmProviders = new Map<string, LlmProviderContribution>();
    for (const contribution of llmProviders) {
      uniqueLlmProviders.set(contribution.id, contribution);
    }
    const result: ResolvedModules = {
      bundles,
      contributions: [...uniqueContributions.values()],
      definitions,
      llmProviders: [...uniqueLlmProviders.values()],
      snapshotRoot: cacheSnapshotRoot,
      snapshotDigest: snapshot.digest,
      previousSnapshotRoot: previousRoot,
    };
    if (
      result.bundles.length === 0 &&
      result.contributions.length === 0 &&
      result.definitions.length === 0 &&
      result.llmProviders.length === 0
    ) {
      throw new PluginLoadError(
        `Plugin "${plugin.name}" does not export a HarnessBundle, a plugin definition, or decorated contributions`
      );
    }
    this.moduleSnapshots.set(plugin.name, {
      root: cacheSnapshotRoot,
      digest: snapshot.digest,
      sourceDigest: snapshot.sourceDigest,
      cacheRoot: snapshot.cacheRoot,
      packageRoot: snapshotRoot,
    });
    this.reloadDigests.set(plugin.name, snapshot.sourceDigest);
    return result;
  }

}

/**
 * @description Collect bundle exports from an imported module namespace
 * @param {Readonly<Record<string, unknown>>} namespace - the module namespace.
 * @return {HarnessBundle[]} the bundle candidates.
 * @function collectBundles
 * @category Plugins
 */
export function collectBundles(
  namespace: Readonly<Record<string, unknown>>
): HarnessBundle[] {
  const fromList = (
    value: unknown
  ): HarnessBundle[] =>
    Array.isArray(value) ? value.filter(isHarnessBundle) : [];
  const explicit = fromList(namespace.bundles);
  if (explicit.length) return explicit;
  const fromDefault = fromList(namespace.default);
  if (fromDefault.length) return fromDefault;
  const defaultRecord =
    namespace.default && typeof namespace.default === "object"
      ? (namespace.default as Record<string, unknown>)
      : undefined;
  const cjsRecord =
    namespace["module.exports"] && typeof namespace["module.exports"] === "object"
      ? (namespace["module.exports"] as Record<string, unknown>)
      : undefined;
  const fromDefaultList = fromList(defaultRecord?.bundles);
  if (fromDefaultList.length) return fromDefaultList;
  const fromCjsList = fromList(cjsRecord?.bundles);
  if (fromCjsList.length) return fromCjsList;
  if (isHarnessBundle(namespace.default)) return [namespace.default];
  const named = Object.entries(namespace)
    .filter(
      ([key]) =>
        key !== "default" &&
        key !== "__esModule" &&
        key !== "module.exports"
    )
    .map(([, value]) => value)
    .filter(isHarnessBundle);
  return named;
}

/**
 * @description Ensure a model is registered with the active adapter
 * @summary Used by the default bundle context so plugin models participate in
 * the generated REST surface. Model flavour registration is process-wide, so
 * the returned disposer only logs its unavailability rather than pretending the
 * route can be withdrawn from a running Nest application.
 * @param {string} adapterAlias - the active adapter alias.
 * @param {ModelConstructor} model - the model to register.
 * @return {function(): void} a disposer that logs rather than withdrawing the
 * registration.
 * @function registerAdapterModel
 * @category Plugins
 */
export function registerAdapterModel<M extends Model<boolean>>(
  adapterAlias: string | undefined,
  model: ModelConstructor<M>
): () => void {
  Repository.forModel<M, Repo<M>>(model, adapterAlias);
  return () =>
    Logging.for("HarnessPluginLoader").debug(
      `Adapter model ${model.name} cannot be withdrawn from a running application`
    );
}
