import { homedir, tmpdir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { LoggedEnvironment } from "@decaf-ts/logging";

/**
 * @description Configuration for the creator console pipeline.
 * @summary Groups the enable flag, sandbox locations, and the file/snapshot
 * limits that bound hashing, copying, and secret scanning.
 * @interface CreatorConsoleSettings
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorConsoleSettings {
  /** Whether the console mounts; also overridable via `CREATOR__CONSOLE__ENABLED`. */
  enabled: boolean;
  /** Sandbox root directory; an empty string falls back to the OS temp dir. */
  sandboxRoot: string;
  /** Comma-separated (or array) allowlist of local source roots. */
  sourceRoots: string;
  /** Maximum number of files hashed from a tree. */
  maxFiles: number;
  /** Maximum bytes per file before hashing degrades to `unhashed:<size>`. */
  maxFileBytes: number;
  /** Maximum total bytes copied into a snapshot or backup. */
  maxSnapshotBytes: number;
  /** Per-step build/typecheck/test timeout in milliseconds. */
  buildStepTimeoutMs: number;
  /** Total build stage timeout in milliseconds. */
  buildTimeoutMs: number;
  /** Maximum bytes retained per stdout/stderr tail. */
  buildMaxOutputBytes: number;
  /** Whether an operator explicitly approved dependency installation (D4, default false). */
  allowDependencyInstall: boolean;
  /** Maximum sandbox workspaces retained for cleanup. */
  maxWorkspaces: number;
  /** Days after which finished/rolled-back workspaces become eligible for cleanup. */
  retainAppliedDays: number;
}

/**
 * @description Shape of the accumulated creator environment group.
 * @interface CreatorEnvironmentShape
 * @memberOf module:harness-creator
 * @category Plugins
 */
export interface CreatorEnvironmentShape {
  /** Nested `creator` group holding the console settings. */
  creator: {
    /** Console settings resolved from the environment. */
    console: CreatorConsoleSettings;
  };
}

/**
 * @description Accumulated creator environment with console defaults.
 * @summary Reads the nested `CREATOR__CONSOLE__*` variables and applies the
 * documented defaults: enabled, OS-temp sandbox, no extra source roots,
 * 2000-file/2 MB/50 MB limits.
 * @type {CreatorEnvironmentShape}
 * @const CreatorEnvironment
 * @memberOf module:harness-creator
 * @category Plugins
 */
export const CreatorEnvironment =
  LoggedEnvironment.accumulate<CreatorEnvironmentShape>({
    creator: {
      console: {
        enabled: true,
        sandboxRoot: "",
        sourceRoots: "",
        maxFiles: 2000,
        maxFileBytes: 2_000_000,
        maxSnapshotBytes: 50_000_000,
        buildStepTimeoutMs: 120_000,
        buildTimeoutMs: 300_000,
        buildMaxOutputBytes: 16_384,
        allowDependencyInstall: false,
        maxWorkspaces: 20,
        retainAppliedDays: 30,
      },
    },
  });

/**
 * @description Resolves whether the creator console should mount.
 * @summary The `CREATOR__CONSOLE__ENABLED` variable wins when set to any
 * non-empty value (`false` disables, anything else enables); otherwise the
 * accumulated `CreatorEnvironment` flag is used.
 * @param {NodeJS.ProcessEnv} [environment] Environment source, defaults to `process.env`.
 * @return {boolean} `true` when the console is enabled.
 * @function resolveCreatorConsoleEnabled
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function resolveCreatorConsoleEnabled(
  environment: NodeJS.ProcessEnv = process.env
): boolean {
  const raw = environment.CREATOR__CONSOLE__ENABLED;
  if (typeof raw === "string" && raw.trim().length) {
    return raw.trim().toLowerCase() !== "false";
  }
  return CreatorEnvironment.creator.console.enabled !== false;
}

function expandHome(value: string): string {
  if (value === "~") return homedir();
  if (value.startsWith("~/") || value.startsWith("~\\")) {
    return join(homedir(), value.slice(2));
  }
  return value;
}

/**
 * @description Resolves the confined creator sandbox root directory
 * @param {NodeJS.ProcessEnv} [environment] Environment providing overrides.
 * @param {string} [harnessHome] Global harness folder given by the host (`ctx.harnessHome`).
 * @return {string} absolute sandbox root path.
 * @function creatorSandboxRoot
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function creatorSandboxRoot(
  environment: NodeJS.ProcessEnv = process.env,
  harnessHome?: string
): string {
  const override = environment.CREATOR__CONSOLE__SANDBOX_ROOT?.trim();
  if (override) {
    const expanded = expandHome(override);
    return isAbsolute(expanded) ? expanded : resolve(expanded);
  }
  if (typeof harnessHome === "string" && harnessHome.trim()) {
    const expanded = expandHome(harnessHome.trim());
    return join(
      isAbsolute(expanded) ? expanded : resolve(expanded),
      "creator-sandbox"
    );
  }
  return join(tmpdir(), "harness-creator-sandbox");
}

function envBoolean(value: string | undefined, fallback: boolean): boolean {
  if (typeof value !== "string" || !value.trim().length) return fallback;
  const normalized = value.trim().toLowerCase();
  if (normalized === "true" || normalized === "1" || normalized === "yes") {
    return true;
  }
  if (normalized === "false" || normalized === "0" || normalized === "no") {
    return false;
  }
  return fallback;
}

function envNumber(value: string | undefined, fallback: number): number {
  if (typeof value !== "string" || !value.trim().length) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

/**
 * @description Resolves creator console settings from environment and overrides
 * @param {NodeJS.ProcessEnv} [environment] Environment providing `CREATOR__CONSOLE__*` values.
 * @param {Partial<CreatorConsoleSettings>} [overrides] Explicit settings that win over the environment.
 * @return {CreatorConsoleSettings} normalized console settings.
 * @function resolveCreatorConsoleSettings
 * @memberOf module:harness-creator
 * @category Plugins
 */
export function resolveCreatorConsoleSettings(
  environment: NodeJS.ProcessEnv = process.env,
  overrides: Partial<CreatorConsoleSettings> = {},
  harnessHome?: string
): CreatorConsoleSettings {
  const defaults = CreatorEnvironment.creator.console;
  const env = environment ?? {};
  const configuredRoot =
    overrides.sandboxRoot !== undefined
      ? overrides.sandboxRoot
      : env.CREATOR__CONSOLE__SANDBOX_ROOT;
  const sandboxRootValue =
    typeof configuredRoot === "string" && configuredRoot.trim().length
      ? (() => {
          const expanded = expandHome(configuredRoot.trim());
          return isAbsolute(expanded) ? expanded : resolve(expanded);
        })()
      : creatorSandboxRoot(env, harnessHome);
  const configuredSourceRoots =
    overrides.sourceRoots !== undefined
      ? overrides.sourceRoots
      : env.CREATOR__CONSOLE__SOURCE_ROOTS;
  return {
    enabled: resolveCreatorConsoleEnabled(env),
    sandboxRoot: sandboxRootValue,
    sourceRoots: configuredSourceRoots ?? defaults.sourceRoots ?? "",
    maxFiles:
      overrides.maxFiles ??
      envNumber(env.CREATOR__CONSOLE__MAX_FILES, defaults.maxFiles),
    maxFileBytes:
      overrides.maxFileBytes ??
      envNumber(env.CREATOR__CONSOLE__MAX_FILE_BYTES, defaults.maxFileBytes),
    maxSnapshotBytes:
      overrides.maxSnapshotBytes ??
      envNumber(
        env.CREATOR__CONSOLE__MAX_SNAPSHOT_BYTES,
        defaults.maxSnapshotBytes
      ),
    buildStepTimeoutMs:
      overrides.buildStepTimeoutMs ??
      envNumber(
        env.CREATOR__CONSOLE__BUILD_STEP_TIMEOUT_MS,
        defaults.buildStepTimeoutMs
      ),
    buildTimeoutMs:
      overrides.buildTimeoutMs ??
      envNumber(
        env.CREATOR__CONSOLE__BUILD_TIMEOUT_MS,
        defaults.buildTimeoutMs
      ),
    buildMaxOutputBytes:
      overrides.buildMaxOutputBytes ??
      envNumber(
        env.CREATOR__CONSOLE__BUILD_MAX_OUTPUT_BYTES,
        defaults.buildMaxOutputBytes
      ),
    allowDependencyInstall:
      overrides.allowDependencyInstall ??
      envBoolean(
        env.CREATOR__CONSOLE__ALLOW_DEPENDENCY_INSTALL,
        defaults.allowDependencyInstall
      ),
    maxWorkspaces:
      overrides.maxWorkspaces ??
      envNumber(
        env.CREATOR__CONSOLE__MAX_WORKSPACES,
        defaults.maxWorkspaces
      ),
    retainAppliedDays:
      overrides.retainAppliedDays ??
      envNumber(
        env.CREATOR__CONSOLE__RETAIN_APPLIED_DAYS,
        defaults.retainAppliedDays
      ),
  };
}
