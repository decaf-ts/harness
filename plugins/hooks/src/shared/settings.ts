/**
 * @module harness-hooks/shared/settings
 * @description Hooks settings defaults, path expansion and validation.
 * @summary Pure helpers shared by the backend and the Hooks settings section:
 * the default configuration, the door 5 environment allowlist and denylist,
 * placeholder expansion and the single validator that disables `Save` in the UI
 * and matches the manifest JSON schema on the server.
 */
import type {
  HookSourceConfig,
  HookSourceScope,
  HookDialect,
  HooksSettings,
} from "./contracts.js";

/** Environment variable names a hook process inherits (door 5). */
export const HOOK_ENV_ALLOWLIST: readonly string[] = [
  "PATH",
  "HOME",
  "USER",
  "LANG",
  "LC_ALL",
  "TERM",
  "TMPDIR",
  "SHELL",
];

/** Environment variable names always provided to a hook process (door 5). */
export const HOOK_ENV_PROVIDED: readonly string[] = [
  "CLAUDE_PROJECT_DIR",
  "CLAUDE_PLUGIN_ROOT",
  "HARNESS_SESSION_ID",
];

/** Pattern every passthrough variable name must match. */
export const ENV_PASSTHROUGH_PATTERN = /^[A-Z_][A-Z0-9_]*$/;

/** Default hook sources: user and project Claude Code settings files. */
export const DEFAULT_HOOK_SOURCES: readonly HookSourceConfig[] = [
  {
    id: "user-claude-code",
    scope: "user",
    dialect: "claude-code",
    path: "~/.claude/settings.json",
  },
  {
    id: "project-claude-code",
    scope: "project",
    dialect: "claude-code",
    path: "<workspace>/.claude/settings.json",
  },
];

/** Default hooks plugin configuration (matches the manifest defaults). */
export const DEFAULT_HOOKS_SETTINGS: HooksSettings = {
  enabled: false,
  defaultTimeoutSec: 600,
  stderrSummaryMaxChars: 500,
  maxStopContinuations: 3,
  envPassthrough: [],
  projectDir: "",
  pluginRoot: "",
  sources: DEFAULT_HOOK_SOURCES.map((source) => ({ ...source })),
};

/** Validation error codes returned by {@link validateHooksSettings}. */
export type HooksValidationErrorCode =
  | "invalid-boolean"
  | "invalid-timeout"
  | "invalid-stderr-cap"
  | "invalid-continuations"
  | "invalid-passthrough"
  | "invalid-path"
  | "invalid-source"
  | "invalid-sources";

/** Per-field validation result. */
export interface HooksValidationResult {
  readonly valid: boolean;
  /** Error code keyed by the settings field path that failed. */
  readonly errors: Record<string, HooksValidationErrorCode>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/**
 * @description Whether a passthrough variable name is refused by door 5
 * @summary `HARNESS__*`, `*_KEY`, `*_TOKEN`, `*_SECRET` and `*PASSWORD*` are
 * refused even when listed by the user.
 * @param {string} name - candidate environment variable name.
 * @return {boolean} true when the name is denied.
 * @function isDeniedPassthroughName
 * @category Hooks
 */
export function isDeniedPassthroughName(name: string): boolean {
  const upper = String(name ?? "").toUpperCase();
  return (
    upper.startsWith("HARNESS__") ||
    /_(KEY|TOKEN|SECRET)$/.test(upper) ||
    upper.includes("PASSWORD")
  );
}

/**
 * @description Whether a passthrough variable name may be forwarded
 * @param {unknown} name - candidate environment variable name.
 * @return {boolean} true when the name matches the pattern and is not denied.
 * @function isValidPassthroughName
 * @category Hooks
 */
export function isValidPassthroughName(name: unknown): boolean {
  return (
    typeof name === "string" &&
    ENV_PASSTHROUGH_PATTERN.test(name) &&
    !isDeniedPassthroughName(name)
  );
}

/**
 * @description The environment variable names passed through to a hook process
 * @summary Door 5: the fixed allowlist, plus valid user passthrough names; a
 * denied or malformed name is dropped even when listed.
 * @param {ReadonlyArray<string>} [passthrough] - user-configured names.
 * @return {string[]} the accepted passthrough names without duplicates.
 * @function acceptedPassthroughNames
 * @category Hooks
 */
export function acceptedPassthroughNames(
  passthrough: ReadonlyArray<string> | undefined
): string[] {
  const out: string[] = [];
  for (const name of passthrough ?? []) {
    if (isValidPassthroughName(name) && !out.includes(name)) out.push(name);
  }
  return out;
}

/** Expansion inputs for {@link expandHookPath}. */
export interface PathExpansion {
  /** Absolute workspace directory for `<workspace>`. */
  workspace?: string;
  /** Home directory for a leading `~`. */
  home?: string;
}

/**
 * @description Expand `~` and `<workspace>` placeholders in a hook path
 * @summary Replaces a leading `~` or `~/` with the home directory and a
 * leading `<workspace>` with the workspace directory. Other occurrences stay
 * verbatim; no filesystem call is made.
 * @param {string} path - the configured path.
 * @param {PathExpansion} [expansion] - workspace and home values.
 * @return {string} the expanded path.
 * @function expandHookPath
 * @category Hooks
 */
export function expandHookPath(
  path: string,
  expansion: PathExpansion = {}
): string {
  let out = String(path ?? "");
  if (expansion.workspace !== undefined && out.startsWith("<workspace>")) {
    out = `${expansion.workspace}${out.slice("<workspace>".length)}`;
  }
  if (expansion.home !== undefined) {
    if (out === "~") out = expansion.home;
    else if (out.startsWith("~/")) out = `${expansion.home}${out.slice(1)}`;
  }
  return out;
}

function isAbsoluteLike(path: string): boolean {
  return path.startsWith("/") || /^[A-Za-z]:[\\/]/.test(path);
}

/**
 * @description Whether a configured hook path is valid
 * @summary A path is valid when it is non-empty, contains no NUL byte and is
 * absolute after `~` and `<workspace>` expansion.
 * @param {unknown} value - configured path value.
 * @return {boolean} true when the path is valid.
 * @function isValidHookPath
 * @category Hooks
 */
export function isValidHookPath(value: unknown): boolean {
  if (typeof value !== "string" || value.length === 0) return false;
  if (value.includes("\0")) return false;
  const expanded = expandHookPath(value, {
    workspace: "/workspace",
    home: "/home/user",
  });
  return isAbsoluteLike(expanded);
}

/**
 * @description Merge a stored configuration over the defaults
 * @summary Fills omitted keys from {@link DEFAULT_HOOKS_SETTINGS} and clones
 * the array fields so callers cannot mutate the defaults.
 * @param {unknown} [raw] - stored or partial configuration.
 * @return {HooksSettings} the normalized settings document.
 * @function normalizeHooksSettings
 * @category Hooks
 */
export function normalizeHooksSettings(raw: unknown): HooksSettings {
  const record = isPlainObject(raw) ? raw : {};
  const sources = Array.isArray(record['sources'])
    ? (record['sources'] as HookSourceConfig[])
    : DEFAULT_HOOKS_SETTINGS.sources;
  return {
    enabled:
      typeof record['enabled'] === "boolean"
        ? record['enabled']
        : DEFAULT_HOOKS_SETTINGS.enabled,
    defaultTimeoutSec:
      typeof record['defaultTimeoutSec'] === "number"
        ? record['defaultTimeoutSec']
        : DEFAULT_HOOKS_SETTINGS.defaultTimeoutSec,
    stderrSummaryMaxChars:
      typeof record['stderrSummaryMaxChars'] === "number"
        ? record['stderrSummaryMaxChars']
        : DEFAULT_HOOKS_SETTINGS.stderrSummaryMaxChars,
    maxStopContinuations:
      typeof record['maxStopContinuations'] === "number"
        ? record['maxStopContinuations']
        : DEFAULT_HOOKS_SETTINGS.maxStopContinuations,
    envPassthrough: Array.isArray(record['envPassthrough'])
      ? [...(record['envPassthrough'] as string[])]
      : [...DEFAULT_HOOKS_SETTINGS.envPassthrough],
    projectDir:
      typeof record['projectDir'] === "string"
        ? record['projectDir']
        : DEFAULT_HOOKS_SETTINGS.projectDir,
    pluginRoot:
      typeof record['pluginRoot'] === "string"
        ? record['pluginRoot']
        : DEFAULT_HOOKS_SETTINGS.pluginRoot,
    sources: sources.map((source) => ({ ...source })),
  };
}

const SOURCE_SCOPES: readonly HookSourceScope[] = ["user", "project"];
const SOURCE_DIALECTS: readonly HookDialect[] = ["claude-code", "codex"];
const SOURCE_ID_PATTERN = /^[A-Za-z0-9._-]+$/;

function validateSources(
  value: unknown,
  errors: Record<string, HooksValidationErrorCode>
): void {
  if (!Array.isArray(value)) {
    errors["sources"] = "invalid-sources";
    return;
  }
  const seen = new Set<string>();
  value.forEach((raw, index) => {
    if (!isPlainObject(raw)) {
      errors[`sources.${index}`] = "invalid-source";
      return;
    }
    const id = raw['id'];
    if (typeof id !== "string" || !SOURCE_ID_PATTERN.test(id)) {
      errors[`sources.${index}.id`] = "invalid-source";
    } else if (seen.has(id)) {
      errors[`sources.${index}.id`] = "invalid-sources";
    } else {
      seen.add(id);
    }
    if (!SOURCE_SCOPES.includes(raw['scope'] as HookSourceScope)) {
      errors[`sources.${index}.scope`] = "invalid-source";
    }
    if (!SOURCE_DIALECTS.includes(raw['dialect'] as HookDialect)) {
      errors[`sources.${index}.dialect`] = "invalid-source";
    }
    if (!isValidHookPath(raw['path'])) {
      errors[`sources.${index}.path`] = "invalid-path";
    }
  });
}

/**
 * @description Validate a hooks settings document
 * @summary The single validation table shared by the settings section (which
 * disables `Save`) and the server-side manifest schema:
 * - timeout: integer 1-600
 * - stderr cap: integer 100-10 000
 * - continuations: integer 0-10
 * - passthrough: each name matches `^[A-Z_][A-Z0-9_]*$` and is not denied
 * - project/plugin root and source paths: absolute after expansion, no NUL
 * @param {unknown} value - candidate settings document.
 * @return {HooksValidationResult} validity and per-field error codes.
 * @function validateHooksSettings
 * @category Hooks
 */
export function validateHooksSettings(value: unknown): HooksValidationResult {
  const errors: Record<string, HooksValidationErrorCode> = {};
  if (!isPlainObject(value)) {
    return { valid: false, errors: { settings: "invalid-source" } };
  }
  const settings = normalizeHooksSettings(value);
  if (typeof value['enabled'] !== "boolean") {
    errors["enabled"] = "invalid-boolean";
  }
  if (
    !Number.isInteger(settings.defaultTimeoutSec) ||
    settings.defaultTimeoutSec < 1 ||
    settings.defaultTimeoutSec > 600
  ) {
    errors["defaultTimeoutSec"] = "invalid-timeout";
  }
  if (
    !Number.isInteger(settings.stderrSummaryMaxChars) ||
    settings.stderrSummaryMaxChars < 100 ||
    settings.stderrSummaryMaxChars > 10000
  ) {
    errors["stderrSummaryMaxChars"] = "invalid-stderr-cap";
  }
  if (
    !Number.isInteger(settings.maxStopContinuations) ||
    settings.maxStopContinuations < 0 ||
    settings.maxStopContinuations > 10
  ) {
    errors["maxStopContinuations"] = "invalid-continuations";
  }
  if (
    !Array.isArray(value['envPassthrough']) ||
    !value['envPassthrough'].every((name) => isValidPassthroughName(name))
  ) {
    errors["envPassthrough"] = "invalid-passthrough";
  }
  if (
    settings.projectDir.length > 0 &&
    !isValidHookPath(settings.projectDir)
  ) {
    errors["projectDir"] = "invalid-path";
  }
  if (settings.pluginRoot.length > 0 && !isValidHookPath(settings.pluginRoot)) {
    errors["pluginRoot"] = "invalid-path";
  }
  validateSources(value['sources'], errors);
  return { valid: Object.keys(errors).length === 0, errors };
}

/**
 * @description The first validation error code of a result, if any
 * @param {HooksValidationResult} result - validation result.
 * @return {HooksValidationErrorCode | undefined} first error code.
 * @function firstHooksValidationError
 * @category Hooks
 */
export function firstHooksValidationError(
  result: HooksValidationResult
): HooksValidationErrorCode | undefined {
  const keys = Object.keys(result.errors);
  return keys.length > 0 ? result.errors[keys[0]] : undefined;
}
