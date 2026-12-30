/**
 * @module harness-workspaces/shared/settings
 * @description Rules of the values of {@link WorkspaceSettings}.
 */
import type { Model } from "@decaf-ts/decorator-validation";
import { oneOf } from "@decaf-ts/harness-plugin-sdk/utils";
import { WorkspaceSettingsValidationError } from "./errors";
import { SIDEBAR_ACTIONS_MODES, SIDEBAR_COLLAPSE_MODES } from "./constants/sidebar";
import type { WorkspaceSettings } from "./models/WorkspaceSettings";

/** Every default of the stored row, with the fixed id of the only one; the service stamps `updatedAt`. */
export const DEFAULT_WORKSPACE_SETTINGS: Readonly<Omit<WorkspaceSettings, keyof Model | "updatedAt">> = {
  id: "workspace",
  defaultModel: "",
  defaultEditor: "",
  sidebarCollapse: "icons",
  sidebarActions: "icons",
  workFolder: "workdocs/ai",
  turnRailThreshold: 5,
  deleteConversations: false,
  autoArchive: false,
  archiveRetention: "14",
  approvalPinHash: "",
  approvalPinEnabled: false,
  approvalPinLength: 4,
};

/** Shortest and longest PIN the user can choose. */
export const APPROVAL_PIN_LENGTHS = [4, 5, 6, 7, 8] as const;

/** Days without activity after which the auto-archive may archive a conversation. Text: a select of the library takes no number. */
export const ARCHIVE_RETENTION_DAYS = ["7", "14", "30", "60", "90"] as const;

/** Values the route answers and the screens read; the id, the default model and the timestamp are not. */
export type WorkspaceSettingsValues = Pick<
  WorkspaceSettings,
  | "sidebarCollapse"
  | "sidebarActions"
  | "workFolder"
  | "turnRailThreshold"
  | "deleteConversations"
  | "autoArchive"
  | "archiveRetention"
  | "approvalPinLength"
> & {
  /** Application id opened by the Workspace "Open with" button, or `null`. */
  defaultEditor: string | null;
};

/** Field of the settings the user edits. */
export type WorkspaceSettingsField = keyof WorkspaceSettingsValues;

/** Pattern a server-discovered application id must match. */
export const APP_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,127}$/;

function validationError(message: string): WorkspaceSettingsValidationError {
  return new WorkspaceSettingsValidationError(message);
}

/**
 * @description Normalise a work folder setting value
 * @summary Accepts repository-relative POSIX paths, converting backslashes to
 * forward slashes. An empty or missing value falls back to the folder of
 * {@link DEFAULT_WORKSPACE_SETTINGS}. Absolute paths, drive prefixes, empty segments,
 * `.` and `..` segments are rejected with a {@link WorkspaceSettingsValidationError} (400).
 * @param {unknown} value - raw work folder value.
 * @return {string} the normalised relative path.
 * @throws {WorkspaceSettingsValidationError} (400) when the value is not a
 * relative path inside the repository.
 * @function normalizeWorkFolder
 */
export function normalizeWorkFolder(value: unknown): string {
  if (value === undefined || value === null) return DEFAULT_WORKSPACE_SETTINGS.workFolder;
  if (typeof value !== "string") {
    throw validationError("Work folder must be a string");
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) return DEFAULT_WORKSPACE_SETTINGS.workFolder;
  const normalized = trimmed.replace(/\\/g, "/");
  if (normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized)) {
    throw validationError(
      "Work folder must be a relative path inside the repository"
    );
  }
  const segments = normalized.split("/");
  if (segments.some((segment) => !segment || segment === "." || segment === "..")) {
    throw validationError(
      "Work folder must be a relative path inside the repository"
    );
  }
  return segments.join("/");
}

function normalizeTurnRailThreshold(value: unknown): number {
  if (value === undefined || value === null || value === "") {
    return DEFAULT_WORKSPACE_SETTINGS.turnRailThreshold;
  }
  // The number input of the settings form may submit its value as text.
  const count = typeof value === "string" ? Number(value) : value;
  if (typeof count === "number" && Number.isInteger(count) && count >= 0) {
    return count;
  }
  throw validationError("Turn rail threshold must be a whole number, 0 or higher");
}

function normalizeApprovalPinLength(value: unknown): number {
  if (value === undefined || value === null || value === "") {
    return DEFAULT_WORKSPACE_SETTINGS.approvalPinLength;
  }
  const length = Number(value);
  if ((APPROVAL_PIN_LENGTHS as readonly number[]).includes(length)) return length;
  throw validationError("approvalPinLength must be a whole number from 4 to 8");
}

function normalizeDefaultEditor(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") {
    throw validationError("defaultEditor must be a string or null");
  }
  if (!APP_ID_PATTERN.test(value)) {
    throw validationError(
      "defaultEditor must be an application id matching /^[a-z0-9][a-z0-9._-]{0,127}$/"
    );
  }
  return value;
}

/** A switch: its default when empty, and nothing but true or false otherwise. */
function normalizeSwitch(field: "deleteConversations" | "autoArchive"): (value: unknown) => boolean {
  return (value) => {
    if (value === undefined || value === null) return DEFAULT_WORKSPACE_SETTINGS[field];
    if (typeof value !== "boolean") throw validationError(`${field} must be true or false`);
    return value;
  };
}

/**
 * Reader of each field: the valid value, the default for an empty one, or a throw whose message
 * starts with the field, which the form uses to find the row.
 */
const READERS: {
  readonly [Field in WorkspaceSettingsField]: (value: unknown) => WorkspaceSettingsValues[Field];
} = {
  sidebarCollapse: (value) => oneOf(value, SIDEBAR_COLLAPSE_MODES, "sidebarCollapse", DEFAULT_WORKSPACE_SETTINGS.sidebarCollapse, validationError),
  sidebarActions: (value) => oneOf(value, SIDEBAR_ACTIONS_MODES, "sidebarActions", DEFAULT_WORKSPACE_SETTINGS.sidebarActions, validationError),
  workFolder: normalizeWorkFolder,
  turnRailThreshold: normalizeTurnRailThreshold,
  deleteConversations: normalizeSwitch("deleteConversations"),
  autoArchive: normalizeSwitch("autoArchive"),
  archiveRetention: (value) => oneOf(value, ARCHIVE_RETENTION_DAYS, "archiveRetention", DEFAULT_WORKSPACE_SETTINGS.archiveRetention, validationError),
  defaultEditor: normalizeDefaultEditor,
  approvalPinLength: normalizeApprovalPinLength,
};

/** Fields of the settings the user edits. */
export const WORKSPACE_SETTINGS_FIELDS = Object.keys(READERS) as readonly WorkspaceSettingsField[];

/**
 * @description Validate the settings fields present in a submitted document
 * @summary Other keys are ignored.
 * @param {unknown} input - submitted document.
 * @return {Partial<WorkspaceSettingsValues>} the valid value of each field it has.
 * @throws {WorkspaceSettingsValidationError} (400) an invalid field; the message starts with it.
 * @function workspaceSettingsPatch
 */
export function workspaceSettingsPatch(input: unknown): Partial<WorkspaceSettingsValues> {
  if (input === undefined || input === null) return {};
  if (typeof input !== "object" || Array.isArray(input)) {
    throw validationError("Workspace settings must be an object");
  }
  const record = input as Record<string, unknown>;
  return Object.fromEntries(
    WORKSPACE_SETTINGS_FIELDS.filter((field) => Object.hasOwn(record, field)).map((field) => [
      field,
      READERS[field](record[field]),
    ])
  );
}

/**
 * @description The complete settings of a row or a partial document
 * @param {unknown} [input] - stored row or partial document; nothing gives the defaults.
 * @return {WorkspaceSettingsValues} every field, with its default when absent.
 * @throws {WorkspaceSettingsValidationError} (400) an invalid field.
 * @function workspaceSettingsValues
 */
export function workspaceSettingsValues(input?: unknown): WorkspaceSettingsValues {
  return workspaceSettingsPatch({
    ...Object.fromEntries(WORKSPACE_SETTINGS_FIELDS.map((field) => [field, undefined])),
    ...(input as Record<string, unknown> | undefined),
  }) as WorkspaceSettingsValues;
}
