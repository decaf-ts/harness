/**
 * @module harness-git/shared/settings
 * @description Defaults and validation of the git plugin settings.
 * @summary Pure helpers shared by the manifest defaults, the backend settings
 * service and the settings screen.
 */

import { isPlainObject, valueOrDefault } from "@decaf-ts/harness-plugin-sdk/utils";
import type { Model } from "@decaf-ts/decorator-validation";
import { DEFAULT_GIT_VIEW_OPTIONS, type GitViewOptions } from "./contracts.js";
import type { GitSettings } from "./models/GitSettings.js";

/** Default folder of managed worktrees, relative to the repository root. */
export const DEFAULT_WORKTREES_PATH = ".harness/worktrees";

/** `commitModel` value that stands for the default model of the harness. */
export const GIT_COMMIT_MODEL_DEFAULT = "default";

/** Resolved settings of the git plugin: the fields of {@link GitSettings} the configuration holds. */
export type GitSettingsValues = Omit<
  GitSettings,
  keyof Model | "id" | "enabled" | "redactDiff" | "updatedAt" | keyof GitViewOptions
>;

/** Default value of every field of the {@link GitSettings} row, with the fixed id of the only one. */
export const DEFAULT_GIT_SETTINGS: Readonly<Omit<GitSettings, keyof Model | "updatedAt">> = {
  id: "git",
  enabled: true,
  autoIsolate: false,
  autoBaseline: "current",
  worktreesPath: DEFAULT_WORKTREES_PATH,
  agentTool: false,
  commitAiEnabled: true,
  commitModel: GIT_COMMIT_MODEL_DEFAULT,
  redactDiff: true,
  ...DEFAULT_GIT_VIEW_OPTIONS,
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
 * the wrong type; an invalid `worktreesPath` or a blank
 * `commitModel` (older rows and configurations) falls back to the default.
 * @param {unknown} raw - stored or partial configuration.
 * @return {GitSettingsValues} the normalized settings.
 * @function normalizeGitSettings
 */
export function normalizeGitSettings(raw: unknown): GitSettingsValues {
  const record = isPlainObject(raw) ? raw : {};
  const baseline = record["autoBaseline"];
  const worktreesPath = record["worktreesPath"];
  return {
    autoIsolate: valueOrDefault(record["autoIsolate"], DEFAULT_GIT_SETTINGS.autoIsolate),
    autoBaseline:
      baseline === "current" || baseline === "default"
        ? baseline
        : DEFAULT_GIT_SETTINGS.autoBaseline,
    worktreesPath: isValidWorktreesPath(worktreesPath)
      ? (worktreesPath as string).trim()
      : DEFAULT_GIT_SETTINGS.worktreesPath,
    agentTool: valueOrDefault(record["agentTool"], DEFAULT_GIT_SETTINGS.agentTool),
    commitAiEnabled: valueOrDefault(record["commitAiEnabled"], DEFAULT_GIT_SETTINGS.commitAiEnabled),
    commitModel:
      valueOrDefault(record["commitModel"], "").trim() || DEFAULT_GIT_SETTINGS.commitModel,
  };
}

/**
 * @description Merge stored view options over their defaults
 * @summary Tolerant: an absent or wrongly typed field falls back to its default; an unknown
 * position falls back to `left`. Never returns an unknown key.
 * @param {unknown} raw - stored row, configuration or partial view options.
 * @return {GitViewOptions} the normalized view options.
 * @function normalizeGitViewOptions
 */
export function normalizeGitViewOptions(raw: unknown): GitViewOptions {
  const record = isPlainObject(raw) ? raw : {};
  const position = record["fileListPosition"];
  return {
    diffSideBySide: valueOrDefault(record["diffSideBySide"], DEFAULT_GIT_VIEW_OPTIONS.diffSideBySide),
    diffWrap: valueOrDefault(record["diffWrap"], DEFAULT_GIT_VIEW_OPTIONS.diffWrap),
    diffHideWhitespace: valueOrDefault(record["diffHideWhitespace"], DEFAULT_GIT_VIEW_OPTIONS.diffHideWhitespace),
    fileListOpen: valueOrDefault(record["fileListOpen"], DEFAULT_GIT_VIEW_OPTIONS.fileListOpen),
    fileListPosition:
      position === "auto" || position === "left" || position === "right"
        ? position
        : DEFAULT_GIT_VIEW_OPTIONS.fileListPosition,
    fileTree: valueOrDefault(record["fileTree"], DEFAULT_GIT_VIEW_OPTIONS.fileTree),
  };
}
