/**
 * @module harness-settings/shared/settings
 * @description Rules of the values of {@link GeneralSettings}.
 */
import { GeneralSettingsValidationError } from "./errors.js";
import {
  BROWSER_LANGUAGE,
  BUSY_SEND_BEHAVIOURS,
  DEFAULT_CONVERSATION_FONT_SIZE,
  type GeneralSettings,
  HERO_HEADLINE_MAX_LENGTH,
  INTERFACE_LANGUAGES,
  type InterfaceLanguage,
  MAX_CONVERSATION_FONT_SIZE,
  MIN_CONVERSATION_FONT_SIZE,
  SERVER_SESSION_PERMISSION,
  SESSION_PERMISSION_MODES,
  type SessionPermissionMode,
  WORK_DETAILS,
} from "./models/GeneralSettings.js";

/** Field of the settings the user edits; the id, the upload rows and the timestamp are not. */
export type GeneralSettingsField =
  | "sessionPermission"
  | "language"
  | "workDetail"
  | "busySend"
  | "fontSize"
  | "heroHeadline"
  | "heroBadge"
  | "harnessName"
  | "appTitle";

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
      : oneOf(value, SESSION_PERMISSION_MODES, "sessionPermission", ""),
  language: (value) =>
    value === BROWSER_LANGUAGE ? "" : oneOf(value, INTERFACE_LANGUAGES, "language", ""),
  workDetail: (value) => oneOf(value, WORK_DETAILS, "workDetail", "standard"),
  busySend: (value) => oneOf(value, BUSY_SEND_BEHAVIOURS, "busySend", "queue"),
  fontSize,
  heroHeadline,
  heroBadge: (value) => text(value, "Hero badge"),
  harnessName: (value) => text(value, "Harness name").trim(),
  appTitle: (value) => text(value, "Application title").trim(),
};

/** Fields of the settings the user edits. */
export const GENERAL_SETTINGS_FIELDS = Object.keys(READERS) as readonly GeneralSettingsField[];

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string,
  fallback: T
): T {
  if (value === undefined || value === null || value === "") return fallback;
  if ((allowed as readonly unknown[]).includes(value)) return value as T;
  throw new GeneralSettingsValidationError(
    `${field} must be one of ${allowed.filter(Boolean).join(", ")}`
  );
}

function fontSize(value: unknown): number {
  const size =
    value === undefined || value === null || value === ""
      ? DEFAULT_CONVERSATION_FONT_SIZE
      : Number(value);
  if (
    !Number.isInteger(size) ||
    size < MIN_CONVERSATION_FONT_SIZE ||
    size > MAX_CONVERSATION_FONT_SIZE
  ) {
    throw new GeneralSettingsValidationError(
      `fontSize must be a whole number between ${MIN_CONVERSATION_FONT_SIZE} and ${MAX_CONVERSATION_FONT_SIZE}`
    );
  }
  return size;
}

function text(value: unknown, label: string): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") {
    throw new GeneralSettingsValidationError(`${label} must be a string`);
  }
  return value;
}

function heroHeadline(value: unknown): string {
  const headline = text(value, "Hero headline");
  if (headline.length > HERO_HEADLINE_MAX_LENGTH) {
    throw new GeneralSettingsValidationError(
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
    throw new GeneralSettingsValidationError("Settings must be an object");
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
