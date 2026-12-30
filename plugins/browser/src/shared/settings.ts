/**
 * @module harness-browser/shared/settings
 * @description Browser settings values, defaults and patch validator.
 */
import {
  BROWSER_APPROVAL_MODES,
  DEFAULT_BROWSER_BASE_DIR,
  type BrowserApprovalMode,
} from "./constants.js";
import type { Model } from "@decaf-ts/decorator-validation";
import type { BrowserSettings } from "./models/BrowserSettings.js";

/** The settings as plain values: the fields of the {@link BrowserSettings} model, without its row id. */
export type IBrowserSettings = Omit<BrowserSettings, keyof Model | "id">;

/** Result of validating a settings patch. */
export type BrowserSettingsPatchResult =
  | { ok: true; valid: Partial<IBrowserSettings> }
  | { ok: false; field: string; error: string };

/** Options for {@link validateBrowserSettingsPatch}. */
export interface IBrowserSettingsValidationOptions {
  /** Browser plugin data directory used for `outputDir` containment. */
  baseDir?: string;
}

/** Default browser settings, with the fixed id of the only row. */
export const DEFAULT_BROWSER_SETTINGS: Readonly<IBrowserSettings & Pick<BrowserSettings, "id">> = {
  id: "browser",
  enabled: true,
  headless: true,
  noSandbox: false,
  approvalMode: "mutating",
  viewportWidth: 1280,
  viewportHeight: 900,
  toolTimeoutMs: 120_000,
  maxWaitSeconds: 300,
  scriptMaxLines: 100,
  scriptMaxBytes: 8 * 1024,
  maxContextDeltas: 8,
};

/** Whether the value is a positive integer. */
function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

/** Whether the path is absolute (POSIX or Windows drive). */
export function isAbsoluteBrowserPath(value: string): boolean {
  return value.startsWith("/") || /^[A-Za-z]:[\\/]/.test(value);
}

/** Normalize an absolute POSIX or Windows drive path, resolving `.` and `..`. */
export function normalizeBrowserPath(value: string): string {
  const windows = /^[A-Za-z]:[\\/]/.test(value);
  const prefix = windows ? `${value.slice(0, 2)}\\` : "/";
  const rest = windows ? value.slice(2) : value;
  const parts: string[] = [];
  for (const part of rest.split(/[\\/]+/)) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      parts.pop();
      continue;
    }
    parts.push(part);
  }
  return `${prefix}${parts.join(windows ? "\\" : "/")}`;
}

/** Whether `target` is `base` or inside it. */
export function isBrowserPathInside(base: string, target: string): boolean {
  const normalizedBase = normalizeBrowserPath(base);
  const normalizedTarget = normalizeBrowserPath(target);
  if (normalizedBase === normalizedTarget) return true;
  const separator = normalizedBase.endsWith("\\") || normalizedBase === "/" ? "" : normalizedBase.includes("\\") ? "\\" : "/";
  return normalizedTarget.startsWith(`${normalizedBase}${separator}`);
}

/**
 * @description Validate a settings patch against the settings rules.
 * @param {unknown} incoming - candidate patch object.
 * @param {IBrowserSettingsValidationOptions} [options] - validation options.
 * @returns {BrowserSettingsPatchResult} valid patch or the failing field and error.
 * @function validateBrowserSettingsPatch
 */
export function validateBrowserSettingsPatch(
  incoming: unknown,
  options: IBrowserSettingsValidationOptions = {}
): BrowserSettingsPatchResult {
  if (incoming === null || typeof incoming !== "object") {
    return { ok: false, field: "settings", error: "Settings payload must be an object" };
  }
  const patch = incoming as Record<string, unknown>;
  const valid: Partial<IBrowserSettings> = {};

  if (patch["enabled"] !== undefined) {
    if (typeof patch["enabled"] !== "boolean") {
      return { ok: false, field: "enabled", error: "enabled must be a boolean" };
    }
    valid.enabled = patch["enabled"];
  }

  if (patch["chromePath"] !== undefined) {
    if (typeof patch["chromePath"] !== "string") {
      return { ok: false, field: "chromePath", error: "chromePath must be a string" };
    }
    const trimmed = patch["chromePath"].trim();
    if (trimmed !== "" && !isAbsoluteBrowserPath(trimmed)) {
      return { ok: false, field: "chromePath", error: "chromePath must be an absolute path" };
    }
    // An empty field clears the path, so the browser is looked for again.
    valid.chromePath = trimmed || undefined;
  }

  if (patch["headless"] !== undefined) {
    if (typeof patch["headless"] !== "boolean") {
      return { ok: false, field: "headless", error: "headless must be a boolean" };
    }
    valid.headless = patch["headless"];
  }

  if (patch["noSandbox"] !== undefined) {
    if (typeof patch["noSandbox"] !== "boolean") {
      return { ok: false, field: "noSandbox", error: "noSandbox must be a boolean" };
    }
    valid.noSandbox = patch["noSandbox"];
  }

  if (patch["approvalMode"] !== undefined) {
    if (!BROWSER_APPROVAL_MODES.includes(patch["approvalMode"] as BrowserApprovalMode)) {
      return { ok: false, field: "approvalMode", error: "approvalMode must be off, mutating, or always" };
    }
    valid.approvalMode = patch["approvalMode"] as BrowserApprovalMode;
  }

  const positiveIntFields: Array<keyof IBrowserSettings> = [
    "viewportWidth",
    "viewportHeight",
    "toolTimeoutMs",
    "maxWaitSeconds",
    "scriptMaxLines",
    "scriptMaxBytes",
    "maxContextDeltas",
  ];
  for (const field of positiveIntFields) {
    if (patch[field] !== undefined) {
      const value = patch[field];
      if (!isPositiveInteger(value)) {
        return { ok: false, field, error: `${field} must be a positive integer` };
      }
      (valid as Record<string, unknown>)[field] = value;
    }
  }

  if (patch["outputDir"] !== undefined) {
    if (typeof patch["outputDir"] !== "string") {
      return { ok: false, field: "outputDir", error: "outputDir must be a string" };
    }
    const trimmed = patch["outputDir"].trim();
    if (trimmed === "") {
      // An empty field goes back to the folder of the plugin.
      valid.outputDir = undefined;
    } else {
      if (!isAbsoluteBrowserPath(trimmed)) {
        return { ok: false, field: "outputDir", error: "outputDir must be an absolute path" };
      }
      const baseDir = options.baseDir ?? DEFAULT_BROWSER_BASE_DIR;
      const resolved = normalizeBrowserPath(trimmed);
      if (!isBrowserPathInside(baseDir, resolved)) {
        return { ok: false, field: "outputDir", error: "outputDir must resolve inside the browser plugin data dir" };
      }
      valid.outputDir = resolved;
    }
  }

  return { ok: true, valid };
}

/**
 * @description Merge a valid settings patch over current settings.
 * @param {IBrowserSettings} current - current settings.
 * @param {Partial<IBrowserSettings>} patch - validated patch.
 * @returns {IBrowserSettings} merged settings.
 * @function mergeBrowserSettings
 */
export function mergeBrowserSettings(
  current: Readonly<IBrowserSettings>,
  patch: Partial<IBrowserSettings>
): IBrowserSettings {
  return { ...current, ...patch };
}
