/**
 * @module shared/settings/GeneralPreferences
 * @description General preferences of the application: model of the form, defaults and validation.
 * @summary Stored by the server as the `preferences` group of the harness settings row. The server
 * validates `PUT /settings` with {@link normalizeGeneralPreferences} and the client reads the same
 * defaults.
 */
import "reflect-metadata";
import {
  Model,
  type ModelArg,
  max,
  min,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { HarnessError } from "../errors";

/** Approval mode a new session starts in; empty keeps the one of the server. */
export const SESSION_PERMISSION_MODES = ["", "agent", "edits", "auto", "full"] as const;
/** Languages of the interface; empty keeps the one the browser has. */
export const INTERFACE_LANGUAGES = ["", "en", "pt"] as const;
/** How much of the tool calls the conversation shows. */
export const WORK_DETAILS = ["standard", "detailed", "verbose"] as const;
/** What sending does while the agent is running. */
export const BUSY_SEND_BEHAVIOURS = ["queue", "interrupt"] as const;

export type SessionPermissionMode = (typeof SESSION_PERMISSION_MODES)[number];
export type InterfaceLanguage = (typeof INTERFACE_LANGUAGES)[number];
export type WorkDetail = (typeof WORK_DETAILS)[number];
export type BusySendBehaviour = (typeof BUSY_SEND_BEHAVIOURS)[number];

/** Text size of the conversation, in pixels. */
export const DEFAULT_CONVERSATION_FONT_SIZE = 14;
export const MIN_CONVERSATION_FONT_SIZE = 10;
export const MAX_CONVERSATION_FONT_SIZE = 24;

/** Stored `preferences` group. */
export interface GeneralPreferencesValues {
  sessionPermission: SessionPermissionMode;
  language: InterfaceLanguage;
  fontSize: number;
  workDetail: WorkDetail;
  busySend: BusySendBehaviour;
}

/** Preferences read when the group or a field is absent. */
export const DEFAULT_GENERAL_PREFERENCES: Readonly<GeneralPreferencesValues> = {
  sessionPermission: "",
  language: "",
  fontSize: DEFAULT_CONVERSATION_FONT_SIZE,
  workDetail: "standard",
  busySend: "queue",
};

const option = (group: string, value: string) => ({
  value,
  text: `settings.preferences.${group}.options.${value}`,
});

/**
 * @description Decorated form model of the general preferences
 * @class GeneralPreferences
 * @extends Model
 */
@uimodel("ngx-decaf-crud-form", { class: "dcf-general-preferences-model" })
@model()
export class GeneralPreferences extends Model {
  constructor(data?: ModelArg<GeneralPreferences>) {
    super(data);
  }

  /** Approval mode of new sessions. `server` in the form is the empty stored value. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.preferences.sessionPermission.label",
    helperText: "settings.preferences.sessionPermission.description",
    type: "select",
    startEmpty: false,
    options: [
      option("sessionPermission", "server"),
      ...SESSION_PERMISSION_MODES.filter(Boolean).map((mode) => ({
        value: mode,
        text: `harness.workspace.approval.mode.${mode}`,
      })),
    ],
  })
  sessionPermission: string = "server";

  /** Language of the interface. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.preferences.language.label",
    type: "select",
    startEmpty: false,
    options: [option("language", "en"), option("language", "pt")],
  })
  language: string = "en";

  /** Text size of the conversation, in pixels; the form of the Theme tab draws it. */
  @required()
  @min(MIN_CONVERSATION_FONT_SIZE)
  @max(MAX_CONVERSATION_FONT_SIZE)
  @prop()
  fontSize: number = DEFAULT_CONVERSATION_FONT_SIZE;

  /** How much of the tool calls the conversation shows. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.preferences.workDetail.label",
    helperText: "settings.preferences.workDetail.description",
    type: "select",
    startEmpty: false,
    options: WORK_DETAILS.map((value) => option("workDetail", value)),
  })
  workDetail: string = DEFAULT_GENERAL_PREFERENCES.workDetail;

  /** What Enter and the Send button do while the agent is running. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.preferences.busySend.label",
    helperText: "settings.preferences.busySend.description",
    type: "select",
    startEmpty: false,
    options: BUSY_SEND_BEHAVIOURS.map((value) => option("busySend", value)),
  })
  busySend: string = DEFAULT_GENERAL_PREFERENCES.busySend;
}

function validationError(message: string): HarnessError {
  return new HarnessError(message, "ValidationError", 400);
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], field: string, fallback: T): T {
  if (value === undefined || value === null || value === "") return fallback;
  if ((allowed as readonly unknown[]).includes(value)) return value as T;
  throw validationError(`${field} must be one of ${allowed.filter(Boolean).join(", ")}`);
}

/**
 * @description Normalise and validate the `preferences` group
 * @param {unknown} input - raw stored or submitted group.
 * @return {GeneralPreferencesValues} the complete group.
 * @throws {HarnessError} `ValidationError` (400) whose message starts with the field name.
 * @function normalizeGeneralPreferences
 */
export function normalizeGeneralPreferences(input: unknown): GeneralPreferencesValues {
  if (input === undefined || input === null) return { ...DEFAULT_GENERAL_PREFERENCES };
  if (typeof input !== "object" || Array.isArray(input)) {
    throw validationError("Preferences must be an object");
  }
  const record = input as Record<string, unknown>;
  const size =
    record["fontSize"] === undefined || record["fontSize"] === null || record["fontSize"] === ""
      ? DEFAULT_CONVERSATION_FONT_SIZE
      : Number(record["fontSize"]);
  if (
    !Number.isInteger(size) ||
    size < MIN_CONVERSATION_FONT_SIZE ||
    size > MAX_CONVERSATION_FONT_SIZE
  ) {
    throw validationError(
      `fontSize must be a whole number between ${MIN_CONVERSATION_FONT_SIZE} and ${MAX_CONVERSATION_FONT_SIZE}`
    );
  }
  return {
    sessionPermission: oneOf(record["sessionPermission"], SESSION_PERMISSION_MODES, "sessionPermission", ""),
    language: oneOf(record["language"], INTERFACE_LANGUAGES, "language", ""),
    fontSize: size,
    workDetail: oneOf(record["workDetail"], WORK_DETAILS, "workDetail", "standard"),
    busySend: oneOf(record["busySend"], BUSY_SEND_BEHAVIOURS, "busySend", "queue"),
  };
}

/**
 * @description Preferences of the submitted form values
 * @param {Record<string, unknown>} values - values of {@link GeneralPreferences}.
 * @return {GeneralPreferencesValues} the group to store.
 * @function generalPreferencesFromValues
 */
export function generalPreferencesFromValues(
  values: Record<string, unknown>
): GeneralPreferencesValues {
  return normalizeGeneralPreferences({
    ...values,
    sessionPermission: values["sessionPermission"] === "server" ? "" : values["sessionPermission"],
  });
}
