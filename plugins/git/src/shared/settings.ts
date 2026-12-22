/**
 * @module harness-git/shared/settings
 * @description Defaults and validation of the git plugin settings.
 * @summary Pure helpers shared by the manifest defaults, the backend settings
 * service and the settings screen.
 */

/** Default folder of managed worktrees, relative to the repository root. */
export const DEFAULT_WORKTREES_PATH = ".harness/worktrees";

/** Resolved settings of the git plugin. */
export interface GitSettingsValues {
  /** Auto-isolate every new session of a git workspace into a fresh worktree. */
  autoIsolate: boolean;
  /** Baseline for auto-created worktrees: the current HEAD or the remote default branch. */
  autoBaseline: "current" | "default";
  /** Folder of managed worktrees: relative to the repository root, or absolute. */
  worktreesPath: string;
  /** Register the model-facing `git_worktree` tool. */
  agentTool: boolean;
  /** Show Generate in the Git commit box. */
  commitAiEnabled: boolean;
  /** `provider/model` used for commit messages; empty means the server default. */
  commitModel: string;
}

/** Default values of every git plugin setting. */
export const DEFAULT_GIT_SETTINGS: GitSettingsValues = {
  autoIsolate: false,
  autoBaseline: "current",
  worktreesPath: DEFAULT_WORKTREES_PATH,
  agentTool: false,
  commitAiEnabled: true,
  commitModel: "",
};

/**
 * @description Tell whether a configured worktrees path is usable
 * @summary Rejects a blank value, a relative path with a `..` segment, and
 * anything that is not a string. Absolute paths are accepted (the managed
 * folder is then keyed by repository).
 * @param {unknown} value - the configured value.
 * @return {boolean} true when accepted.
 * @function isValidWorktreesPath
 */
export function isValidWorktreesPath(value: unknown): boolean {
  if (typeof value !== "string") return false;
  if (value.trim() === "") return false;
  const absolute =
    value.startsWith("/") ||
    value.startsWith("\\") ||
    /^[A-Za-z]:[\\/]/.test(value);
  if (absolute) return true;
  return !value.split(/[\\/]/).some((segment) => segment === "..");
}

/**
 * @description Merge a stored configuration over the defaults
 * @summary Tolerant: every field falls back to its default when absent or of
 * the wrong type; an invalid `worktreesPath` falls back to the default.
 * @param {unknown} raw - stored or partial configuration.
 * @return {GitSettingsValues} the normalized settings.
 * @function normalizeGitSettings
 */
export function normalizeGitSettings(raw: unknown): GitSettingsValues {
  const record =
    raw !== null && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const baseline = record["autoBaseline"];
  const worktreesPath = record["worktreesPath"];
  return {
    autoIsolate:
      typeof record["autoIsolate"] === "boolean"
        ? record["autoIsolate"]
        : DEFAULT_GIT_SETTINGS.autoIsolate,
    autoBaseline:
      baseline === "current" || baseline === "default"
        ? baseline
        : DEFAULT_GIT_SETTINGS.autoBaseline,
    worktreesPath: isValidWorktreesPath(worktreesPath)
      ? (worktreesPath as string).trim()
      : DEFAULT_GIT_SETTINGS.worktreesPath,
    agentTool:
      typeof record["agentTool"] === "boolean"
        ? record["agentTool"]
        : DEFAULT_GIT_SETTINGS.agentTool,
    commitAiEnabled:
      typeof record["commitAiEnabled"] === "boolean"
        ? record["commitAiEnabled"]
        : DEFAULT_GIT_SETTINGS.commitAiEnabled,
    commitModel:
      typeof record["commitModel"] === "string"
        ? record["commitModel"].trim()
        : DEFAULT_GIT_SETTINGS.commitModel,
  };
}
