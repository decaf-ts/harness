/**
 * @module shared/settings/workspace-preferences
 * @description Workspace preference rules shared by the server and the client.
 * @summary Pure validation and normalisation of the `workspace` settings group:
 * the collapsed sidebar mode, the sidebar actions display mode, the work
 * folder, the chat turn rail threshold and the default editor application id.
 * The server validates `PUT /settings` with these functions and the client
 * reads the same defaults, so both sides agree on the stored shape.
 */
import { HarnessError } from "../errors";
import { THEME_PALETTES } from "./theme-palettes";

/** Collapsed sidebar presentation modes. */
export const SIDEBAR_COLLAPSE_MODES = ["icons", "hidden"] as const;
/** Collapsed sidebar presentation mode. */
export type SidebarCollapseMode = (typeof SIDEBAR_COLLAPSE_MODES)[number];

/** Sidebar header action display modes. */
export const SIDEBAR_ACTIONS_MODES = ["icons", "list"] as const;
/** Sidebar header action display mode. */
export type SidebarActionsMode = (typeof SIDEBAR_ACTIONS_MODES)[number];

/** Stored workspace preferences group. */
export interface WorkspacePreferences {
  /** How the sidebar renders while collapsed. */
  sidebarCollapse: SidebarCollapseMode;
  /** How the sidebar header actions render. */
  sidebarActions: SidebarActionsMode;
  /** Repository-relative folder that holds project documents, skills and specs. */
  workFolder: string;
  /** The chat turn rail shows once a session has more turns than this; `0` always shows it. */
  turnRailThreshold: number;
  /** Server-discovered application id opened by the Workspace "Open with" button, or `null`. */
  defaultEditor: string | null;
  /** Colours of the terminals: {@link TERMINAL_THEME_APP} or the id of one of the palettes. */
  terminalTheme: string;
}

/** Default work folder when the setting is absent or empty. */
export const DEFAULT_WORK_FOLDER = "workdocs/ai";

/** Default turn count the chat turn rail waits for. */
export const DEFAULT_TURN_RAIL_THRESHOLD = 5;

/** Terminal theme that follows the application theme. */
export const TERMINAL_THEME_APP = "app";

/** Pattern a server-discovered application id must match. */
export const APP_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,127}$/;

/** Default workspace preferences read when the group is absent. */
export const DEFAULT_WORKSPACE_PREFERENCES: Readonly<WorkspacePreferences> = {
  sidebarCollapse: "icons",
  sidebarActions: "icons",
  workFolder: DEFAULT_WORK_FOLDER,
  turnRailThreshold: DEFAULT_TURN_RAIL_THRESHOLD,
  defaultEditor: null,
  terminalTheme: TERMINAL_THEME_APP,
};

function validationError(message: string): HarnessError {
  return new HarnessError(message, "ValidationError", 400);
}

/**
 * @description Normalise a work folder setting value
 * @summary Accepts repository-relative POSIX paths, converting backslashes to
 * forward slashes. An empty or missing value falls back to
 * {@link DEFAULT_WORK_FOLDER}. Absolute paths, drive prefixes, empty segments,
 * `.` and `..` segments are rejected with a `ValidationError` (400).
 * @param {unknown} value - raw work folder value.
 * @return {string} the normalised relative path.
 * @throws {HarnessError} `ValidationError` (400) when the value is not a
 * relative path inside the repository.
 * @function normalizeWorkFolder
 */
export function normalizeWorkFolder(value: unknown): string {
  if (value === undefined || value === null) return DEFAULT_WORK_FOLDER;
  if (typeof value !== "string") {
    throw validationError("Work folder must be a string");
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) return DEFAULT_WORK_FOLDER;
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
    return DEFAULT_TURN_RAIL_THRESHOLD;
  }
  // The number input of the settings form may submit its value as text.
  const count = typeof value === "string" ? Number(value) : value;
  if (typeof count === "number" && Number.isInteger(count) && count >= 0) {
    return count;
  }
  throw validationError("Turn rail threshold must be a whole number, 0 or higher");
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

function normalizeTerminalTheme(value: unknown): string {
  if (value === undefined || value === null || value === "") {
    return TERMINAL_THEME_APP;
  }
  if (
    value === TERMINAL_THEME_APP ||
    THEME_PALETTES.some((preset) => preset.id === value)
  ) {
    return value as string;
  }
  throw validationError("terminalTheme must be app or the id of a palette");
}

function normalizeMode<T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string,
  fallback: T
): T {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "string" && (allowed as readonly string[]).includes(value)) {
    return value as T;
  }
  throw validationError(
    `${field} must be one of ${allowed.join(", ")}`
  );
}

/**
 * @description Normalise and validate a workspace preferences group
 * @summary Absent groups and omitted fields read as their defaults; invalid
 * modes, work folders, default editor ids or terminal themes reject with a `ValidationError`
 * (400).
 * @param {unknown} input - raw stored or submitted workspace group.
 * @return {WorkspacePreferences} the complete normalised group.
 * @throws {HarnessError} `ValidationError` (400) on an invalid field.
 * @function normalizeWorkspacePreferences
 */
export function normalizeWorkspacePreferences(
  input: unknown
): WorkspacePreferences {
  if (input === undefined || input === null) {
    return { ...DEFAULT_WORKSPACE_PREFERENCES };
  }
  if (typeof input !== "object" || Array.isArray(input)) {
    throw validationError("Workspace preferences must be an object");
  }
  const record = input as Record<string, unknown>;
  return {
    sidebarCollapse: normalizeMode(
      record["sidebarCollapse"],
      SIDEBAR_COLLAPSE_MODES,
      "sidebarCollapse",
      DEFAULT_WORKSPACE_PREFERENCES.sidebarCollapse
    ),
    sidebarActions: normalizeMode(
      record["sidebarActions"],
      SIDEBAR_ACTIONS_MODES,
      "sidebarActions",
      DEFAULT_WORKSPACE_PREFERENCES.sidebarActions
    ),
    workFolder: normalizeWorkFolder(record["workFolder"]),
    turnRailThreshold: normalizeTurnRailThreshold(record["turnRailThreshold"]),
    defaultEditor: normalizeDefaultEditor(record["defaultEditor"]),
    terminalTheme: normalizeTerminalTheme(record["terminalTheme"]),
  };
}
