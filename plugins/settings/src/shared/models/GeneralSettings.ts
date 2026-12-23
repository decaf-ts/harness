/**
 * @module harness-settings/shared/models/GeneralSettings
 * @description The settings model of the plugin: the stored row and the form of the settings page.
 * @summary One row with a fixed id, stored by `harness-general-settings`. The two tabs of the page
 * draw different fields of this same model.
 */
import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  max,
  maxlength,
  min,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { GENERAL_SETTINGS_TABLE } from "../constants/tables.js";

/** Approval mode a new session starts in; empty keeps the one of the server. */
export const SESSION_PERMISSION_MODES = ["", "agent", "edits", "auto", "full"] as const;
/** Languages of the interface; empty keeps the one the browser has. */
export const INTERFACE_LANGUAGES = ["", "en", "pt"] as const;
/** Stored value of the empty language: the one of the browser. */
export const BROWSER_LANGUAGE = "default";
/** How much of the tool calls the conversation shows. */
export const WORK_DETAILS = ["standard", "detailed", "verbose"] as const;
/** What sending does while the agent is running. */
export const BUSY_SEND_BEHAVIOURS = ["queue", "interrupt"] as const;

export type SessionPermissionMode = (typeof SESSION_PERMISSION_MODES)[number];
/** Stored value of the empty mode: a row always names one. */
export const SERVER_SESSION_PERMISSION = "server";
export type InterfaceLanguage = (typeof INTERFACE_LANGUAGES)[number];
export type WorkDetail = (typeof WORK_DETAILS)[number];
export type BusySendBehaviour = (typeof BUSY_SEND_BEHAVIOURS)[number];

/** Text size of the conversation, in pixels. */
export const DEFAULT_CONVERSATION_FONT_SIZE = 14;
export const MIN_CONVERSATION_FONT_SIZE = 10;
export const MAX_CONVERSATION_FONT_SIZE = 24;

/** Maximum hero headline length, in characters. */
export const HERO_HEADLINE_MAX_LENGTH = 80;

const option = (group: string, value: string) => ({
  value,
  text: `settings.preferences.${group}.options.${value}`,
});

/**
 * @description Decorated general settings model
 * @summary The backend closes the generated routes with `expose("never")`: the service validates
 * and merges every write.
 * @class GeneralSettings
 * @extends Model
 */
@table(GENERAL_SETTINGS_TABLE)
@uimodel("ngx-decaf-crud-form", { class: "dcf-general-settings-model" })
@model()
export class GeneralSettings extends Model {
  /** Shown in the plugin catalogue. */
  static readonly description = "General and theme settings of the harness.";

  constructor(data?: ModelArg<GeneralSettings>) {
    super(data);
  }

  /** Fixed id of the only row. */
  @pk()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.menu.general",
    hidden: ["create", "update", "read", "delete"],
  })
  id!: string;

  /** Approval mode of new sessions. `server` is the empty value of the route. */
  @required()
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.preferences.sessionPermission.label",
    helperText: "settings.preferences.sessionPermission.description",
    type: "select",
    startEmpty: false,
    options: [
      option("sessionPermission", SERVER_SESSION_PERMISSION),
      ...SESSION_PERMISSION_MODES.filter(Boolean).map((mode) => ({
        value: mode,
        text: `harness.workspace.approval.mode.${mode}`,
      })),
    ],
  })
  sessionPermission: Exclude<SessionPermissionMode, ""> | typeof SERVER_SESSION_PERMISSION =
    SERVER_SESSION_PERMISSION;

  /** Language of the interface. `default` is the empty value of the route: the one of the browser. */
  @required()
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.preferences.language.label",
    type: "select",
    startEmpty: false,
    options: [BROWSER_LANGUAGE, ...INTERFACE_LANGUAGES.filter(Boolean)].map((value) =>
      option("language", value)
    ),
  })
  language: Exclude<InterfaceLanguage, ""> | typeof BROWSER_LANGUAGE = BROWSER_LANGUAGE;

  /** How much of the tool calls the conversation shows. */
  @required()
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.preferences.workDetail.label",
    helperText: "settings.preferences.workDetail.description",
    type: "select",
    startEmpty: false,
    options: WORK_DETAILS.map((value) => option("workDetail", value)),
  })
  workDetail: WorkDetail = "standard";

  /** What Enter and the Send button do while the agent is running. */
  @required()
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.preferences.busySend.label",
    helperText: "settings.preferences.busySend.description",
    type: "select",
    startEmpty: false,
    options: BUSY_SEND_BEHAVIOURS.map((value) => option("busySend", value)),
  })
  busySend: BusySendBehaviour = "queue";

  /** Text size of the conversation, in pixels. */
  @required()
  @min(MIN_CONVERSATION_FONT_SIZE)
  @max(MAX_CONVERSATION_FONT_SIZE)
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.preferences.fontSize.label",
    helperText: "settings.preferences.fontSize.description",
    type: "number",
  })
  fontSize: number = DEFAULT_CONVERSATION_FONT_SIZE;

  /** Headline shown on the empty workspace chat. */
  @maxlength(HERO_HEADLINE_MAX_LENGTH)
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.branding.heroHeadline.label",
    type: "text",
    helperText: "settings.branding.heroHeadline.description",
  })
  heroHeadline: string = "";

  /** Badge shown beside the greeting headline. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.branding.heroBadge.label",
    type: "text",
    helperText: "settings.branding.heroBadge.description",
  })
  heroBadge: string = "";

  /** Product name shown as the shell logo title and alternative text. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.branding.harnessName.label",
    type: "text",
    helperText: "settings.branding.harnessName.description",
  })
  harnessName: string = "";

  /** Browser tab title. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.branding.appTitle.label",
    type: "text",
    helperText: "settings.branding.appTitle.description",
  })
  appTitle: string = "";

  /** Row that uploads the logo; the image itself is a branding asset of the server. */
  @prop()
  @uielement("ngx-decaf-harness-branding-asset-row", {
    target: "logo",
    label: "settings.branding.logo.label",
    helperText: "settings.branding.logo.description",
  })
  logo: string = "";

  /** Row that uploads the favicon; the image itself is a branding asset of the server. */
  @prop()
  @uielement("ngx-decaf-harness-branding-asset-row", {
    target: "favicon",
    label: "settings.branding.favicon.label",
    helperText: "settings.branding.favicon.description",
  })
  favicon: string = "";

  /** Millisecond timestamp of the last save. */
  @required()
  @prop()
  updatedAt!: number;
}
