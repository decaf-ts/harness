/**
 * @module harness-browser/shared/models/BrowserSettings
 * @description The one model of the browser settings: what is stored and what the settings screen draws.
 */
import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import {
  BROWSER_APPROVAL_MODES,
  BROWSER_SETTINGS_ID,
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
@table(BROWSER_SETTINGS_TABLE)
@uimodel("ngx-decaf-crud-form", { class: "dcf-browser-settings-model" })
@model()
export class BrowserSettings extends Model {
  /** Text the plugin catalogue shows for the model. */
  static readonly description =
    "Persisted browser plugin settings: launch, viewport, approval, time and output limits.";

  constructor(data?: ModelArg<BrowserSettings>) {
    super(data);
    const defaults = DEFAULT_BROWSER_SETTINGS as unknown as Record<string, unknown>;
    for (const [key, value] of Object.entries(defaults)) {
      if ((this as unknown as Record<string, unknown>)[key] === undefined) {
        (this as unknown as Record<string, unknown>)[key] = value;
      }
    }
    if (this.id === undefined) this.id = BROWSER_SETTINGS_ID;
  }

  /** Fixed singleton id; always {@link BROWSER_SETTINGS_ID}. */
  @pk()
  @uielement("ngx-decaf-crud-field", { label: "browser.settings.id", hidden: ["create", "update", "read", "delete"] })
  id: string = BROWSER_SETTINGS_ID;

  /** Master switch for the browser capability. */
  @prop()
  @uielement("ngx-decaf-checkbox", { label: "browser.settings.enabled", switcher: true })
  enabled: boolean = DEFAULT_BROWSER_SETTINGS.enabled;

  /** Optional absolute path of the Chrome executable. */
  @prop()
  @uielement("ngx-decaf-crud-field", { label: "browser.settings.chromePath", type: "text" })
  chromePath?: string;

  /** Whether Chromium runs headless. */
  @prop()
  @uielement("ngx-decaf-checkbox", { label: "browser.settings.headless", switcher: true })
  headless: boolean = DEFAULT_BROWSER_SETTINGS.headless;

  /** Whether Chromium launches with `--no-sandbox`. */
  @prop()
  @uielement("ngx-decaf-checkbox", { label: "browser.settings.noSandbox", switcher: true })
  noSandbox: boolean = DEFAULT_BROWSER_SETTINGS.noSandbox;

  /** Approval mode for mutating tools. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "browser.settings.approvalMode",
    type: "select",
    required: true,
    startEmpty: false,
    options: BROWSER_APPROVAL_MODES.map((value) => ({ value, text: `browser.settings.approvalModes.${value}` })),
  })
  approvalMode: BrowserApprovalMode = DEFAULT_BROWSER_SETTINGS.approvalMode;

  /** Default viewport width in CSS pixels. */
  @prop()
  @uielement("ngx-decaf-crud-field", { label: "browser.settings.viewportWidth", type: "number" })
  viewportWidth: number = DEFAULT_BROWSER_SETTINGS.viewportWidth;

  /** Default viewport height in CSS pixels. */
  @prop()
  @uielement("ngx-decaf-crud-field", { label: "browser.settings.viewportHeight", type: "number" })
  viewportHeight: number = DEFAULT_BROWSER_SETTINGS.viewportHeight;

  /** Tool timeout in milliseconds. */
  @prop()
  @uielement("ngx-decaf-crud-field", { label: "browser.settings.toolTimeoutMs", type: "number" })
  toolTimeoutMs: number = DEFAULT_BROWSER_SETTINGS.toolTimeoutMs;

  /** Maximum wait in seconds for `browser_wait`. */
  @prop()
  @uielement("ngx-decaf-crud-field", { label: "browser.settings.maxWaitSeconds", type: "number" })
  maxWaitSeconds: number = DEFAULT_BROWSER_SETTINGS.maxWaitSeconds;

  /** Maximum script output lines before persisting to a file. */
  @prop()
  @uielement("ngx-decaf-crud-field", { label: "browser.settings.scriptMaxLines", type: "number" })
  scriptMaxLines: number = DEFAULT_BROWSER_SETTINGS.scriptMaxLines;

  /** Maximum script output bytes before persisting to a file. */
  @prop()
  @uielement("ngx-decaf-crud-field", { label: "browser.settings.scriptMaxBytes", type: "number" })
  scriptMaxBytes: number = DEFAULT_BROWSER_SETTINGS.scriptMaxBytes;

  /** Optional absolute output directory inside the plugin data dir. */
  @prop()
  @uielement("ngx-decaf-crud-field", { label: "browser.settings.outputDir", type: "text" })
  outputDir?: string;

  /** Maximum context observation deltas kept in the session surface. */
  @prop()
  @uielement("ngx-decaf-crud-field", { label: "browser.settings.maxContextDeltas", type: "number" })
  maxContextDeltas: number = DEFAULT_BROWSER_SETTINGS.maxContextDeltas;
}
