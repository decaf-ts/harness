/**
 * @module harness-core/shared/models/GeneralSettings
 * @description The settings model of the plugin: the stored row and the form of the settings page.
 * @summary One row with a fixed id, stored by `harness-general-settings`. The two tabs of the page
 * draw different fields of this same model.
 */
import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  list,
  max,
  maxlength,
  min,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { hidden, uielement, uimodel } from "@decaf-ts/ui-decorators";
import {
  CONNECTION_TYPES,
  type ConnectionType,
  parseSelectOptions,
} from "@decaf-ts/harness-plugin-sdk/utils";
import {
  BROWSER_LANGUAGE,
  BUSY_SEND_BEHAVIOURS,
  type BusySendBehaviour,
  HERO_HEADLINE_MAX_LENGTH,
  INTERFACE_LANGUAGES,
  type InterfaceLanguage,
  MAX_CONVERSATION_FONT_SIZE,
  MIN_CONVERSATION_FONT_SIZE,
  SERVER_SESSION_PERMISSION,
  SESSION_PERMISSION_MODES,
  type SessionPermissionMode,
  SIDE_MENU_MODES,
  type SideMenuMode,
  WORK_DETAILS,
  type WorkDetail,
} from "../constants/general.js";
import { GENERAL_SETTINGS_TABLE } from "../constants/tables.js";
import { DEFAULT_GENERAL_SETTINGS } from "../settings.js";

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
    // `Model` ignores what `super` gets: after this constructor, `@model()` writes the given `data`
    // over the defaults and skips what is `undefined`.
    Object.assign(this, DEFAULT_GENERAL_SETTINGS);
  }

  /** Fixed id of the only row; always the one of {@link DEFAULT_GENERAL_SETTINGS}. */
  @pk()
  @hidden()
  @uielement("ngx-decaf-harness-settings-item", { label: "settings.menu.general" })
  id!: string;

  /** Approval mode of new sessions. `server` is the empty value of the route. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.preferences.sessionPermission.label",
    helperText: "settings.preferences.sessionPermission.description",
    type: "select",
    startEmpty: false,
    options: [
      {
        value: SERVER_SESSION_PERMISSION,
        text: `settings.preferences.sessionPermission.options.${SERVER_SESSION_PERMISSION}`,
      },
      ...SESSION_PERMISSION_MODES.filter(Boolean).map((mode) => ({
        value: mode,
        text: `harness.workspace.approval.mode.${mode}`,
      })),
    ],
  })
  sessionPermission!: Exclude<SessionPermissionMode, ""> | typeof SERVER_SESSION_PERMISSION;

  /** Language of the interface. `default` is the empty value of the route: the one of the browser. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.preferences.language.label",
    type: "select",
    startEmpty: false,
    options: parseSelectOptions([BROWSER_LANGUAGE, ...INTERFACE_LANGUAGES.filter(Boolean)], {
      label: "settings.preferences.language.options",
    }),
  })
  language!: Exclude<InterfaceLanguage, ""> | typeof BROWSER_LANGUAGE;

  /** How much of the tool calls the conversation shows. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.preferences.workDetail.label",
    helperText: "settings.preferences.workDetail.description",
    type: "select",
    startEmpty: false,
    options: parseSelectOptions(WORK_DETAILS, { label: "settings.preferences.workDetail.options" }),
  })
  workDetail!: WorkDetail;

  /** What Enter and the Send button do while the agent is running. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.preferences.busySend.label",
    helperText: "settings.preferences.busySend.description",
    type: "select",
    startEmpty: false,
    options: parseSelectOptions(BUSY_SEND_BEHAVIOURS, { label: "settings.preferences.busySend.options" }),
  })
  busySend!: BusySendBehaviour;

  /** How the side menu of every page opens. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.preferences.sideMenu.label",
    helperText: "settings.preferences.sideMenu.description",
    type: "select",
    startEmpty: false,
    options: parseSelectOptions(SIDE_MENU_MODES, { label: "settings.preferences.sideMenu.options" }),
  })
  sideMenu!: SideMenuMode;

  /** What carries the updates of a page, for the plugins that declare no type; read when the page loads. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.preferences.connection.label",
    helperText: "settings.preferences.connection.description",
    type: "select",
    startEmpty: false,
    options: parseSelectOptions(CONNECTION_TYPES, { label: "settings.preferences.connection.options" }),
  })
  connection!: ConnectionType;

  /** Pieces of environment variable names hidden from commands; empty hides none. */
  @prop()
  @list([String])
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.preferences.commandEnvFilter.label",
    helperText: "settings.preferences.commandEnvFilter.description",
    type: "textarea",
    rows: 2,
  })
  commandEnvFilter!: string[];

  /** Text size of the application in windows narrower than 2400px, in pixels. */
  @required()
  @min(MIN_CONVERSATION_FONT_SIZE)
  @max(MAX_CONVERSATION_FONT_SIZE)
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.preferences.fontSize.label",
    helperText: "settings.preferences.fontSize.description",
    type: "number",
  })
  fontSize!: number;

  /** Text size of the application in windows of 2400px or more, in pixels. */
  @required()
  @min(MIN_CONVERSATION_FONT_SIZE)
  @max(MAX_CONVERSATION_FONT_SIZE)
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.preferences.wideFontSize.label",
    helperText: "settings.preferences.wideFontSize.description",
    type: "number",
  })
  wideFontSize!: number;

  /** Headline shown on the empty workspace chat. */
  @maxlength(HERO_HEADLINE_MAX_LENGTH)
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.branding.heroHeadline.label",
    placeholder: "harness.workspace.greeting.title",
    type: "text",
    helperText: "settings.branding.heroHeadline.description",
  })
  heroHeadline!: string;

  /** Badge shown beside the greeting headline. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.branding.heroBadge.label",
    type: "text",
    helperText: "settings.branding.heroBadge.description",
  })
  heroBadge!: string;

  /** Product name shown as the shell logo title and alternative text. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.branding.harnessName.label",
    type: "text",
    helperText: "settings.branding.harnessName.description",
  })
  harnessName!: string;

  /** Browser tab title. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.branding.appTitle.label",
    type: "text",
    helperText: "settings.branding.appTitle.description",
  })
  appTitle!: string;

  /** Row that uploads the logo; the image itself is a branding asset of the server. */
  @prop()
  @uielement("ngx-decaf-harness-branding-asset-row", {
    target: "logo",
    label: "settings.branding.logo.label",
    helperText: "settings.branding.logo.description",
  })
  logo!: string;

  /** Row that uploads the favicon; the image itself is a branding asset of the server. */
  @prop()
  @uielement("ngx-decaf-harness-branding-asset-row", {
    target: "favicon",
    label: "settings.branding.favicon.label",
    helperText: "settings.branding.favicon.description",
  })
  favicon!: string;

  /**
   * Progress of the first-run onboarding: empty never opened, `done` finished, else the id of the
   * panel of the step to continue at. The General settings page draws the row that reopens the window.
   */
  @prop()
  @uielement("ngx-decaf-harness-onboarding-row", {
    label: "onboarding.settings.label",
    helperText: "onboarding.settings.description",
  })
  onboarding!: string;

  /** Whether closing the main window keeps the desktop app in the tray with the agents working. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.desktop.closeToTray.label",
    helperText: "settings.desktop.closeToTray.description",
    switcher: true,
  })
  closeToTray!: boolean;

  /** Whether the desktop app starts hidden in the tray when the person logs in. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.desktop.startWithComputer.label",
    helperText: "settings.desktop.startWithComputer.description",
    switcher: true,
  })
  startWithComputer!: boolean;

  /** Whether the desktop app keeps WebKit's GL compositing on (the DMABUF renderer stays off either way); off by default. */
  @prop()
  @uielement("ngx-decaf-harness-settings-video-acceleration", {
    label: "settings.desktop.videoAcceleration.label",
    helperText: "settings.desktop.videoAcceleration.description",
  })
  videoAcceleration!: boolean;

  /** Days a login lasts: empty uses the installation default, 0 no limit. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.preferences.sessionDays.label",
    helperText: "settings.preferences.sessionDays.description",
    type: "text",
  })
  sessionDays!: string;

  /** Millisecond timestamp of the last save. */
  @required()
  @prop()
  updatedAt!: number;
}
