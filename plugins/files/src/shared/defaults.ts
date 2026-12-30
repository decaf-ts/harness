import type {
  AtFileSettings,
  FileIgnoreRule,
  FileIgnoreRuleInput,
  WorkspaceIgnoreFiles,
} from "./contracts";
import { FilesValidationError } from "./errors";
import { DEFAULT_EXCLUDED_PATTERNS } from "./excluded-patterns";

/**
 * @description Maximum accepted regex source length
 * @summary Regex file filters longer than this are rejected before
 * compilation as part of the SAA-2008 audit hardening (F-2).
 * @const MAX_REGEX_PATTERN_LENGTH
 * @type {number}
 * @memberOf module:harness-files
 */
export const MAX_REGEX_PATTERN_LENGTH = 256;

function hasNestedQuantifier(pattern: string): boolean {
  const groups: Array<{ quantified: boolean }> = [{ quantified: false }];
  let inClass = false;
  let index = 0;
  while (index < pattern.length) {
    const char = pattern[index] as string;
    if (char === "\\") {
      index += 2;
      continue;
    }
    if (inClass) {
      if (char === "]") inClass = false;
      index += 1;
      continue;
    }
    if (char === "[") {
      inClass = true;
      index += 1;
      continue;
    }
    if (char === "(") {
      groups.push({ quantified: false });
      index += 1;
      continue;
    }
    if (char === ")") {
      if (groups.length === 1) {
        (groups[0] as { quantified: boolean }).quantified = true;
        index += 1;
        continue;
      }
      const group = groups.pop() as { quantified: boolean };
      const parent = groups[groups.length - 1] as { quantified: boolean };
      const next = pattern[index + 1] ?? "";
      const groupIsQuantified =
        next === "*" || next === "+" || next === "{";
      if (groupIsQuantified && group.quantified) return true;
      if (group.quantified || groupIsQuantified) parent.quantified = true;
      index += 1;
      continue;
    }
    if (char === "*" || char === "+" || char === "{") {
      (groups[groups.length - 1] as { quantified: boolean }).quantified = true;
    }
    index += 1;
  }
  return false;
}

/**
 * @description Directory basenames skipped by the workspace walk
 * @summary Covers VCS metadata, editor caches, dependency and build output,
 * and common tool caches across ecosystems. Overridden by
 * `files.search.ignoreDirs`.
 * @const DEFAULT_IGNORE_DIRS
 * @type {string[]}
 * @memberOf module:harness-files
 */
export const DEFAULT_IGNORE_DIRS = [
  ".git",
  ".hg",
  ".svn",
  ".idea",
  ".vs",
  ".vscode",
  ".fleet",
  ".harness",
  ".history",
  ".metadata",
  ".settings",
  "node_modules",
  "bower_components",
  "vendor",
  "Pods",
  ".gradle",
  ".kotlin",
  ".cxx",
  ".externalNativeBuild",
  ".dart_tool",
  ".swiftpm",
  ".build",
  ".cache",
  ".parcel-cache",
  ".turbo",
  ".nx",
  "__pycache__",
  ".pytest_cache",
  ".mypy_cache",
  ".ruff_cache",
  ".tox",
  ".venv",
  "venv",
  ".next",
  ".nuxt",
  ".output",
  ".svelte-kit",
  ".angular",
  "build",
  "bin",
  "dist",
  "out",
  "target",
  "obj",
  "coverage",
  "DerivedData",
  "xcuserdata",
  "CMakeFiles",
  "cmake-build-debug",
  "cmake-build-release",
  "cmake-build-relwithdebinfo",
  "cmake-build-minsizerel",
  "_deps",
  ".godot",
  "Library",
  "Temp",
  "Logs",
  "Binaries",
  "Intermediate",
  "Saved",
  "DerivedDataCache",
] as const;

/**
 * @description File basenames ignored by default
 * @summary OS and editor junk files; used when the global ignore list was
 * never explicitly configured.
 * @const DEFAULT_IGNORE_FILES
 * @type {string[]}
 * @memberOf module:harness-files
 */
export const DEFAULT_IGNORE_FILES = [
  "desktop.ini",
  "Thumbs.db",
  ".DS_Store",
] as const;

/**
 * @description Build the default settings for the files plugin
 * @summary Mentions are enabled, the built-in ignore files are used without
 * being marked as explicitly configured, no workspace rules exist, and pasted
 * mentions are ignored.
 * @returns {AtFileSettings} a fresh settings object safe to mutate or persist.
 * @function defaultAtFileSettings
 * @memberOf module:harness-files
 * @example
 * ```typescript
 * import { defaultAtFileSettings } from "@decaf-ts/harness-files";
 *
 * const settings = defaultAtFileSettings();
 * console.log(settings.enabled, settings.ignoreFilesConfigured); // true false
 * ```
 */
export function defaultAtFileSettings(): AtFileSettings {
  return {
    enabled: true,
    ignoreFiles: [...DEFAULT_IGNORE_FILES],
    ignoreFilesConfigured: false,
    workspaceIgnoreFiles: [],
    ignorePastedMentions: true,
    excludedPatterns: [...DEFAULT_EXCLUDED_PATTERNS],
    compactFolders: false,
    gitGutter: true,
    pinnedApps: [],
    openInPlace: false,
    splitView: true,
    askUnsaved: false,
  };
}

/**
 * @description Resolve the effective global ignore rules
 * @summary An empty list that was never explicitly configured falls back to
 * {@link DEFAULT_IGNORE_FILES}; an explicitly saved empty list stays empty.
 * @param {AtFileSettings} settings - the resolved settings.
 * @returns {FileIgnoreRuleInput[]} the global rules to apply.
 * @function resolvedGlobalIgnoreFiles
 * @memberOf module:harness-files
 */
export function resolvedGlobalIgnoreFiles(
  settings: AtFileSettings
): readonly FileIgnoreRuleInput[] {
  return settings.ignoreFiles.length === 0 &&
    settings.ignoreFilesConfigured !== true
    ? DEFAULT_IGNORE_FILES
    : settings.ignoreFiles;
}

/**
 * @description Normalize and deduplicate ignore rules
 * @summary Trims patterns, drops empty rules, and removes duplicates using
 * {@link ignoreRuleKey}. Plain lowercase exact rules are kept as their short
 * string form; all other rules are returned in object form.
 * @param {FileIgnoreRuleInput[]} values - rules to normalize.
 * @returns {FileIgnoreRuleInput[]} deduplicated rules in first-seen order.
 * @function normalizeIgnoreFiles
 * @memberOf module:harness-files
 * @example
 * ```typescript
 * import { normalizeIgnoreFiles } from "@decaf-ts/harness-files";
 *
 * console.log(normalizeIgnoreFiles([" Thumbs.db ", "thumbs.db"]));
 * // ["Thumbs.db"]
 * ```
 */
export function normalizeIgnoreFiles(
  values: readonly FileIgnoreRuleInput[]
): FileIgnoreRuleInput[] {
  const seen = new Set<string>();
  const normalized: FileIgnoreRuleInput[] = [];
  for (const value of values) {
    const rule = normalizeIgnoreRule(value);
    if (rule === undefined) continue;
    const key = ignoreRuleKey(rule);
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(
      typeof value === "string" && rule.kind === "exact" && !rule.caseSensitive
        ? rule.pattern
        : rule
    );
  }
  return normalized;
}

/**
 * @description Normalize one ignore rule
 * @summary Trims the pattern and returns `undefined` for an empty rule. Strings
 * become case-insensitive `exact` rules. Regex rules are length-capped, checked
 * for nested quantifiers, and compiled once to reject invalid syntax.
 * @param {FileIgnoreRuleInput} value - the rule to normalize.
 * @returns {FileIgnoreRule | undefined} the normalized rule, or `undefined` for an empty pattern.
 * @throws {FilesValidationError} when a regex rule is too long, contains a nested quantifier, or does not compile.
 * @function normalizeIgnoreRule
 * @memberOf module:harness-files
 * @example
 * ```typescript
 * import { normalizeIgnoreRule } from "@decaf-ts/harness-files";
 *
 * console.log(normalizeIgnoreRule("Thumbs.db"));
 * // { kind: "exact", pattern: "Thumbs.db", caseSensitive: false }
 * ```
 */
export function normalizeIgnoreRule(
  value: FileIgnoreRuleInput
): FileIgnoreRule | undefined {
  if (typeof value === "string") {
    const pattern = value.trim();
    return pattern === ""
      ? undefined
      : { kind: "exact", pattern, caseSensitive: false };
  }
  const pattern = value.pattern.trim();
  if (pattern === "") return undefined;
  const rule: FileIgnoreRule = {
    kind: value.kind,
    pattern,
    caseSensitive: value.caseSensitive,
  };
  if (rule.kind === "regex") {
    if (rule.pattern.length > MAX_REGEX_PATTERN_LENGTH) {
      throw new FilesValidationError(
        `Regular expression exceeds ${MAX_REGEX_PATTERN_LENGTH} characters`
      );
    }
    if (hasNestedQuantifier(rule.pattern)) {
      throw new FilesValidationError(
        `Regular expression contains a nested quantifier: "${rule.pattern}"`
      );
    }
    try {
      new RegExp(rule.pattern, rule.caseSensitive ? "" : "i");
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      throw new FilesValidationError(
        `Invalid regular expression "${rule.pattern}": ${message}`
      );
    }
  }
  return rule;
}

/**
 * @description Build a stable identity key for an ignore rule
 * @summary Lowercases the pattern of case-insensitive exact rules so
 * `README` and `readme` deduplicate, then serializes kind, pattern, and case
 * sensitivity.
 * @param {FileIgnoreRuleInput} value - the rule to key.
 * @returns {string} a stable key, or an empty string for an empty rule.
 * @function ignoreRuleKey
 * @memberOf module:harness-files
 */
export function ignoreRuleKey(value: FileIgnoreRuleInput): string {
  const rule = normalizeIgnoreRule(value);
  if (rule === undefined) return "";
  const pattern =
    rule.kind === "exact" && !rule.caseSensitive
      ? rule.pattern.toLowerCase()
      : rule.pattern;
  return JSON.stringify([rule.kind, pattern, rule.caseSensitive]);
}

/**
 * @description Compile settings-form rules into concrete rules
 * @summary Normalizes and deduplicates the list first, then returns every rule
 * in object form so callers can match without re-parsing strings.
 * @param {FileIgnoreRuleInput[]} values - rules to compile.
 * @returns {FileIgnoreRule[]} compiled rules in first-seen order.
 * @function compileIgnoreRules
 * @memberOf module:harness-files
 */
export function compileIgnoreRules(
  values: readonly FileIgnoreRuleInput[]
): readonly FileIgnoreRule[] {
  return normalizeIgnoreFiles(values).map(
    (value) => normalizeIgnoreRule(value) as FileIgnoreRule
  );
}

/**
 * @description Canonical key for a workspace path
 * @summary Converts backslashes to `/`, drops trailing separators except for a
 * drive or filesystem root, and lowercases Windows drive and UNC paths so the
 * same workspace matches regardless of casing.
 * @param {string} value - the workspace path to normalize.
 * @returns {string} the canonical comparison key.
 * @function workspacePathKey
 * @memberOf module:harness-files
 */
export function workspacePathKey(value: string): string {
  const slashed = value.replace(/\\/gu, "/");
  const withoutTrailing =
    slashed === "/" || /^[a-z]:\/$/iu.test(slashed)
      ? slashed
      : slashed.replace(/\/+$/u, "");
  return /^[a-z]:\//iu.test(withoutTrailing) ||
    withoutTrailing.startsWith("//")
    ? withoutTrailing.toLowerCase()
    : withoutTrailing;
}

/**
 * @description Normalize per-workspace ignore settings
 * @summary Merges entries that resolve to the same {@link workspacePathKey},
 * normalizes each rule list, and preserves first-seen workspace order.
 * @param {WorkspaceIgnoreFiles[]} entries - workspace rule sets.
 * @returns {WorkspaceIgnoreFiles[]} deduplicated workspace rule sets.
 * @function normalizeWorkspaceIgnoreFiles
 * @memberOf module:harness-files
 */
export function normalizeWorkspaceIgnoreFiles(
  entries: readonly WorkspaceIgnoreFiles[]
): WorkspaceIgnoreFiles[] {
  const order: string[] = [];
  const byWorkspace = new Map<string, WorkspaceIgnoreFiles>();
  for (const entry of entries) {
    const key = workspacePathKey(entry.workspace);
    if (key === "") continue;
    const current = byWorkspace.get(key);
    if (current === undefined) order.push(key);
    byWorkspace.set(key, {
      workspace: current?.workspace ?? entry.workspace,
      ignoreFiles: normalizeIgnoreFiles([
        ...(current?.ignoreFiles ?? []),
        ...entry.ignoreFiles,
      ]),
    });
  }
  return order.map((key) => byWorkspace.get(key) as WorkspaceIgnoreFiles);
}

/**
 * @description Read the ignore rules configured for one workspace
 * @param {WorkspaceIgnoreFiles[]} entries - workspace rule sets.
 * @param {string} workspace - the workspace root to look up.
 * @returns {FileIgnoreRuleInput[]} the matching rules, or an empty list.
 * @function workspaceIgnoreFilesFor
 * @memberOf module:harness-files
 */
export function workspaceIgnoreFilesFor(
  entries: readonly WorkspaceIgnoreFiles[],
  workspace: string
): FileIgnoreRuleInput[] {
  const key = workspacePathKey(workspace);
  const entry = normalizeWorkspaceIgnoreFiles(entries).find(
    (candidate) => workspacePathKey(candidate.workspace) === key
  );
  return entry?.ignoreFiles ?? [];
}

/**
 * @description Combine global and workspace ignore rules for a walk
 * @summary Resolves the effective global list and appends the rules scoped to
 * `workspace`, then normalizes the combined result.
 * @param {AtFileSettings} settings - the resolved settings.
 * @param {string} workspace - the workspace root being indexed.
 * @returns {FileIgnoreRuleInput[]} the deduplicated rules to apply.
 * @function effectiveIgnoreFiles
 * @memberOf module:harness-files
 * @example
 * ```typescript
 * import {
 *   defaultAtFileSettings,
 *   effectiveIgnoreFiles,
 * } from "@decaf-ts/harness-files";
 *
 * const rules = effectiveIgnoreFiles(defaultAtFileSettings(), "/work/repo");
 * console.log(rules); // ["desktop.ini", "Thumbs.db", ".DS_Store"]
 * ```
 */
export function effectiveIgnoreFiles(
  settings: AtFileSettings,
  workspace: string
): FileIgnoreRuleInput[] {
  return normalizeIgnoreFiles([
    ...resolvedGlobalIgnoreFiles(settings),
    ...workspaceIgnoreFilesFor(settings.workspaceIgnoreFiles ?? [], workspace),
  ]);
}

/**
 * @description Build a cache key that captures every ignore setting
 * @summary Normalizes the global and per-workspace rules, sorts them, and
 * serializes the result so an unchanged configuration keeps the same key.
 * Useful for invalidating a cached workspace index.
 * @param {AtFileSettings} settings - the resolved settings.
 * @returns {string} a stable JSON key for the ignore configuration.
 * @function ignoreFilesSettingsKey
 * @memberOf module:harness-files
 */
export function ignoreFilesSettingsKey(settings: AtFileSettings): string {
  const global = normalizeIgnoreFiles(resolvedGlobalIgnoreFiles(settings))
    .map(ignoreRuleKey)
    .sort();
  const workspaces = normalizeWorkspaceIgnoreFiles(
    settings.workspaceIgnoreFiles ?? []
  )
    .map((entry) => ({
      workspace: workspacePathKey(entry.workspace),
      ignoreFiles: entry.ignoreFiles.map(ignoreRuleKey).sort(),
    }))
    .sort((left, right) => left.workspace.localeCompare(right.workspace));
  return JSON.stringify({ global, workspaces });
}
