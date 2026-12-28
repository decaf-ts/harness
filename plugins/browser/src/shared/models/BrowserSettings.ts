/**
 * @module harness-browser/shared/models/BrowserSettings
 * @description The one model of the browser settings: what is stored and what the settings screen draws.
 */
import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { hidden, uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { parseSelectOptions } from "@decaf-ts/harness-plugin-sdk/utils";
import {
  BROWSER_APPROVAL_MODES,
  BROWSER_SETTINGS_TABLE,
  type BrowserApprovalMode,
} from "../constants.js";
import { DEFAULT_BROWSER_SETTINGS } from "../settings.js";

/**
 * @description Persisted browser plugin settings (one singleton row).
 * @param {ModelArg<BrowserSettings>} [data] - optional initial values.
 * @class BrowserSettings
 * @extends Model
 * @category Plugins
 */
// The `@panel` feeds the catalogue of the server, where the settings page reads the title and the order of the section.
// `decaf.plugin.settings` of package.json repeats them for when the plugin is off.
@table(BROWSER_SETTINGS_TABLE)
@panel({ id: "browser.settings", pluginId: "browser", slot: "sidebar.settings", title: "Browser", description: "Browser launch, viewport, approval, time and output limits.", order: 10 })
@uimodel("ngx-decaf-crud-form", { class: "dcf-browser-settings-model" })
@model()
export class BrowserSettings extends Model {
  /** Text the plugin catalogue shows for the model. */
  static readonly description =
    "Persisted browser plugin settings: launch, viewport, approval, time and output limits.";

  constructor(data?: ModelArg<BrowserSettings>) {
    super(data);
    // `Model` ignores what `super` gets: after this constructor, `@model()` writes the given `data`
    // over the defaults and skips what is `undefined`.
    Object.assign(this, DEFAULT_BROWSER_SETTINGS);
  }

  /** Fixed singleton id; always the one of {@link DEFAULT_BROWSER_SETTINGS}. */
  @pk()
  @hidden()
  @uielement("ngx-decaf-harness-settings-item", { label: "browser.settings.id" })
  id!: string;

  /** Master switch for the browser capability. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "browser.settings.enabled", switcher: true })
  enabled!: boolean;

  /** Optional absolute path of the Chrome executable. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "browser.settings.chromePath", type: "text" })
  chromePath?: string;

  /** Whether Chromium runs headless. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "browser.settings.headless", switcher: true })
  headless!: boolean;

  /** Whether Chromium launches with `--no-sandbox`. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "browser.settings.noSandbox", switcher: true })
  noSandbox!: boolean;

  /** Approval mode for mutating tools. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "browser.settings.approvalMode",
    type: "select",
    startEmpty: false,
    options: parseSelectOptions(BROWSER_APPROVAL_MODES, { label: "browser.settings.approvalModes" }),
  })
  approvalMode!: BrowserApprovalMode;

  /** Default viewport width in CSS pixels. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "browser.settings.viewportWidth", type: "number" })
  viewportWidth!: number;

  /** Default viewport height in CSS pixels. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "browser.settings.viewportHeight", type: "number" })
  viewportHeight!: number;

  /** Tool timeout in milliseconds. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "browser.settings.toolTimeoutMs", type: "number" })
  toolTimeoutMs!: number;

  /** Maximum wait in seconds for `browser_wait`. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "browser.settings.maxWaitSeconds", type: "number" })
  maxWaitSeconds!: number;

  /** Maximum script output lines before persisting to a file. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "browser.settings.scriptMaxLines", type: "number" })
  scriptMaxLines!: number;

  /** Maximum script output bytes before persisting to a file. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "browser.settings.scriptMaxBytes", type: "number" })
  scriptMaxBytes!: number;

  /** Optional absolute output directory inside the plugin data dir. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "browser.settings.outputDir", type: "text" })
  outputDir?: string;

  /** Maximum context observation deltas kept in the session surface. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", { label: "browser.settings.maxContextDeltas", type: "number" })
  maxContextDeltas!: number;
}
