/**
 * @module harness-core/shared/settings
 * @description Rules of the values of {@link GeneralSettings}.
 */
import type { Model } from "@decaf-ts/decorator-validation";
import { CONNECTION_TYPE, CONNECTION_TYPES, oneOf } from "@decaf-ts/harness-plugin-sdk/utils";
import { GeneralSettingsValidationError } from "./errors.js";
import {
  BROWSER_LANGUAGE,
  BUSY_SEND_BEHAVIOURS,
  HERO_HEADLINE_MAX_LENGTH,
  INTERFACE_LANGUAGES,
  ONBOARDING_DONE,
  ONBOARDING_PROGRESS_PATTERN,
  type InterfaceLanguage,
  MAX_CONVERSATION_FONT_SIZE,
  MIN_CONVERSATION_FONT_SIZE,
  SERVER_SESSION_PERMISSION,
  SESSION_PERMISSION_MODES,
  type SessionPermissionMode,
  SIDE_MENU_MODES,
  WORK_DETAILS,
} from "./constants/general.js";
import type { GeneralSettings } from "./models/GeneralSettings.js";

/** Every default of the stored row, with the fixed id of the only one; the service stamps `updatedAt`. */
export const DEFAULT_GENERAL_SETTINGS: Readonly<Omit<GeneralSettings, keyof Model | "updatedAt">> = {
  id: "general",
  sessionPermission: SERVER_SESSION_PERMISSION,
  language: BROWSER_LANGUAGE,
  workDetail: "standard",
  busySend: "queue",
  sideMenu: "button",
  connection: CONNECTION_TYPE.SSE,
  commandEnvFilter: ["KEY", "PASSWORD", "SECRET", "TOKEN"],
  fontSize: 14,
  wideFontSize: 16,
  onboarding: "",
  heroHeadline: "",
  heroBadge: "",
  harnessName: "",
  appTitle: "",
  logo: "",
  favicon: "",
  closeToTray: true,
  startWithComputer: false,
  videoAcceleration: false,
  sessionDays: "",
};

/** Field of the settings the user edits; the id, the upload rows and the timestamp are not. */
export type GeneralSettingsField =
  | "sessionPermission"
  | "language"
  | "workDetail"
  | "busySend"
  | "sideMenu"
  | "connection"
  | "commandEnvFilter"
  | "fontSize"
  | "wideFontSize"
  | "onboarding"
  | "heroHeadline"
  | "heroBadge"
  | "harnessName"
  | "appTitle"
  | "closeToTray"
  | "startWithComputer"
  | "videoAcceleration"
  | "sessionDays";

/** Values the route answers and the screens read. */
export type GeneralSettingsValues = Omit<
  Pick<GeneralSettings, GeneralSettingsField>,
  "sessionPermission" | "language"
> & {
  /** Approval mode of new sessions; empty keeps the one of the server (`server` in the row). */
  sessionPermission: SessionPermissionMode;
  /** Language of the interface; empty follows the browser (`default` in the row). */
  language: InterfaceLanguage;
};

/**
 * Reader of each field: the valid value, the default for an empty one, or a throw whose message
 * starts with the field, which the form uses to find the row.
 */
const READERS: {
  readonly [Field in GeneralSettingsField]: (value: unknown) => GeneralSettingsValues[Field];
} = {
  sessionPermission: (value) =>
    value === SERVER_SESSION_PERMISSION
      ? ""
      : oneOf(value, SESSION_PERMISSION_MODES, "sessionPermission", "", refusal),
  language: (value) =>
    value === BROWSER_LANGUAGE ? "" : oneOf(value, INTERFACE_LANGUAGES, "language", "", refusal),
  workDetail: (value) => oneOf(value, WORK_DETAILS, "workDetail", DEFAULT_GENERAL_SETTINGS.workDetail, refusal),
  busySend: (value) => oneOf(value, BUSY_SEND_BEHAVIOURS, "busySend", DEFAULT_GENERAL_SETTINGS.busySend, refusal),
  sideMenu: (value) => oneOf(value, SIDE_MENU_MODES, "sideMenu", DEFAULT_GENERAL_SETTINGS.sideMenu, refusal),
  connection: (value) =>
    oneOf(value, CONNECTION_TYPES, "connection", DEFAULT_GENERAL_SETTINGS.connection, refusal),
  commandEnvFilter,
  fontSize: (value) => pixels(value, "fontSize"),
  wideFontSize: (value) => pixels(value, "wideFontSize"),
  onboarding,
  heroHeadline,
  heroBadge: (value) => text(value, "Hero badge"),
  harnessName: (value) => text(value, "Harness name").trim(),
  appTitle: (value) => text(value, "Application title").trim(),
  closeToTray: (value) => flag(value, "closeToTray", DEFAULT_GENERAL_SETTINGS.closeToTray),
  startWithComputer: (value) =>
    flag(value, "startWithComputer", DEFAULT_GENERAL_SETTINGS.startWithComputer),
  videoAcceleration: (value) =>
    flag(value, "videoAcceleration", DEFAULT_GENERAL_SETTINGS.videoAcceleration),
  sessionDays: (value) => sessionDaysLimit(value),
};

/** Longest accepted session limit, in days. */
export const MAX_SESSION_DAYS = 3650;
const SESSION_DAYS_PATTERN = /^\d+$/;

function sessionDaysLimit(value: unknown): string {
  if (value === undefined || value === null) return DEFAULT_GENERAL_SETTINGS.sessionDays;
  if (typeof value !== "string") {
    throw refusal("sessionDays must be empty or a whole number from 0 to 3650");
  }
  const text = value.trim();
  if (text === "") return "";
  if (!SESSION_DAYS_PATTERN.test(text)) {
    throw refusal("sessionDays must be empty or a whole number from 0 to 3650");
  }
  const days = Number(text);
  if (!Number.isInteger(days) || days < 0 || days > MAX_SESSION_DAYS) {
    throw refusal("sessionDays must be empty or a whole number from 0 to 3650");
  }
  return String(days);
}

function flag(value: unknown, field: string, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== "boolean") {
    throw refusal(`${field} must be true or false`);
  }
  return value;
}

/** Fields of the settings the user edits. */
export const GENERAL_SETTINGS_FIELDS = Object.keys(READERS) as readonly GeneralSettingsField[];

function refusal(message: string): GeneralSettingsValidationError {
  return new GeneralSettingsValidationError(message);
}

function pixels(value: unknown, field: "fontSize" | "wideFontSize"): number {
  const size =
    value === undefined || value === null || value === ""
      ? DEFAULT_GENERAL_SETTINGS[field]
      : Number(value);
  if (
    !Number.isInteger(size) ||
    size < MIN_CONVERSATION_FONT_SIZE ||
    size > MAX_CONVERSATION_FONT_SIZE
  ) {
    throw refusal(
      `${field} must be a whole number between ${MIN_CONVERSATION_FONT_SIZE} and ${MAX_CONVERSATION_FONT_SIZE}`
    );
  }
  return size;
}

/** Longest accepted command environment filter text or list. */
export const COMMAND_ENV_FILTER_MAX_LENGTH = 1024;
/** Longest accepted piece of a command environment filter. */
export const COMMAND_ENV_FILTER_MAX_PIECE_LENGTH = 64;
/** Characters a piece of the command environment filter may contain. */
export const COMMAND_ENV_FILTER_PIECE_PATTERN = /^[A-Za-z0-9_]+$/;

function commandEnvFilter(value: unknown): string[] {
  if (value === undefined || value === null) return [...DEFAULT_GENERAL_SETTINGS.commandEnvFilter];
  if (typeof value === "string") {
    if (value.length > COMMAND_ENV_FILTER_MAX_LENGTH) {
      throw refusal(`commandEnvFilter must be at most ${COMMAND_ENV_FILTER_MAX_LENGTH} characters`);
    }
    return normalizedFilterPieces(value.split(/[,\s;]+/));
  }
  if (!Array.isArray(value)) throw refusal("commandEnvFilter must be a list of names");
  const entries = value.map((entry) => {
    if (typeof entry !== "string") throw refusal("commandEnvFilter must be a list of names");
    return entry.trim();
  }).filter(Boolean);
  if (entries.join(",").length > COMMAND_ENV_FILTER_MAX_LENGTH) {
    throw refusal(`commandEnvFilter must be at most ${COMMAND_ENV_FILTER_MAX_LENGTH} characters`);
  }
  return normalizedFilterPieces(entries);
}

function normalizedFilterPieces(raw: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const piece of raw) {
    const trimmed = piece.trim();
    if (!trimmed) continue;
    if (trimmed.length > COMMAND_ENV_FILTER_MAX_PIECE_LENGTH) {
      throw refusal(
        `commandEnvFilter pieces must be at most ${COMMAND_ENV_FILTER_MAX_PIECE_LENGTH} characters`
      );
    }
    if (!COMMAND_ENV_FILTER_PIECE_PATTERN.test(trimmed)) {
      throw refusal("commandEnvFilter pieces must contain only letters, digits and _");
    }
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

/**
 * @description Warning when the command environment filter hides PATH or HOME
 * @summary A single letter such as `A` matches PATH and leaves commands unable
 * to find programs. The filter still saves; the user is told what it hides.
 * @param {unknown} filter - stored or submitted filter list.
 * @return {string | undefined} the warning text, or `undefined` when PATH and HOME pass.
 * @function commandEnvFilterWarning
 */
export function commandEnvFilterWarning(filter: unknown): string | undefined {
  if (!Array.isArray(filter)) return undefined;
  const pieces = filter
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  const hidden = ["PATH", "HOME"].filter((name) => {
    const lower = name.toLowerCase();
    return pieces.some((piece) => lower.includes(piece));
  });
  return hidden.length
    ? `commandEnvFilter hides ${hidden.join(" and ")} from commands`
    : undefined;
}

/**
 * @description Text of the command environment filter as the settings form shows it
 * @param {unknown} filter - stored list of names.
 * @return {string} the names separated by commas.
 * @function commandEnvFilterText
 */
export function commandEnvFilterText(filter: unknown): string {
  return Array.isArray(filter)
    ? filter.filter((entry): entry is string => typeof entry === "string").join(", ")
    : "";
}

function onboarding(value: unknown): string {
  if (value === undefined || value === null) return DEFAULT_GENERAL_SETTINGS.onboarding;
  if (
    typeof value !== "string" ||
    (value !== "" && value !== ONBOARDING_DONE && !ONBOARDING_PROGRESS_PATTERN.test(value))
  ) {
    throw refusal('onboarding must be empty, "done" or the id of a step');
  }
  return value;
}

function text(value: unknown, label: string): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") {
    throw refusal(`${label} must be a string`);
  }
  return value;
}

function heroHeadline(value: unknown): string {
  const headline = text(value, "Hero headline");
  if (headline.length > HERO_HEADLINE_MAX_LENGTH) {
    throw refusal(
      `Hero headline must be at most ${HERO_HEADLINE_MAX_LENGTH} characters`
    );
  }
  return headline;
}

/**
 * @description Validate the settings fields present in a submitted document
 * @summary Other keys are ignored.
 * @param {unknown} input - submitted document.
 * @return {Partial<GeneralSettingsValues>} the valid value of each field it has.
 * @throws {GeneralSettingsValidationError} (400) an invalid field; the message starts with it.
 * @function generalSettingsPatch
 */
export function generalSettingsPatch(input: unknown): Partial<GeneralSettingsValues> {
  if (input === undefined || input === null) return {};
  if (typeof input !== "object" || Array.isArray(input)) {
    throw refusal("Settings must be an object");
  }
  const record = input as Record<string, unknown>;
  return Object.fromEntries(
    GENERAL_SETTINGS_FIELDS.filter((field) => Object.hasOwn(record, field)).map((field) => [
      field,
      READERS[field](record[field]),
    ])
  );
}

/**
 * @description The complete settings of a row or a partial document
 * @param {unknown} [input] - stored row or partial document; nothing gives the defaults.
 * @return {GeneralSettingsValues} every field, with its default when absent.
 * @throws {GeneralSettingsValidationError} (400) an invalid field.
 * @function generalSettingsValues
 */
export function generalSettingsValues(input?: unknown): GeneralSettingsValues {
  return generalSettingsPatch({
    ...Object.fromEntries(GENERAL_SETTINGS_FIELDS.map((field) => [field, undefined])),
    ...(input as Record<string, unknown> | undefined),
  }) as GeneralSettingsValues;
}
