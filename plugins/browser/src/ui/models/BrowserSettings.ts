/**
 * @module harness-browser/ui/models/BrowserSettings
 * @description Decorated settings form model of the browser plugin.
 */
import "reflect-metadata";
import { prop } from "@decaf-ts/decoration";
import { type ModelArg, model } from "@decaf-ts/decorator-validation";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { BROWSER_SETTINGS_ID } from "../../shared/constants.js";
import { BrowserSettings as SharedBrowserSettings } from "../../shared/models/BrowserSettings.js";
import { DEFAULT_BROWSER_SETTINGS } from "../../shared/settings.js";

/**
 * @description Decorated browser settings form model rendered by the settings screen.
 * @param {ModelArg<BrowserSettings>} [data] - optional initial values.
 * @class BrowserSettings
 * @extends SharedBrowserSettings
 * @category Plugins
 */
@uimodel("ngx-decaf-crud-form", { class: "dcfh-browser-settings-model" })
@model()
export class BrowserSettings extends SharedBrowserSettings {
  constructor(data?: ModelArg<BrowserSettings>) {
    super(data);
  }

  /** Fixed singleton id. */
  @prop()
  @uielement("ngx-decaf-crud-field", { label: "browser.settings.id", hidden: ["create", "update", "read", "delete"] })
  override id: string = BROWSER_SETTINGS_ID;

  /** Master switch for the browser capability. */
  @prop()
  @uielement("ngx-decaf-checkbox", { label: "browser.settings.enabled", switcher: true })
  override enabled: boolean = DEFAULT_BROWSER_SETTINGS.enabled;

  /** Optional absolute path of the Chrome executable. */
  @prop()
  @uielement("ngx-decaf-crud-field", { label: "browser.settings.chromePath", type: "text" })
  override chromePath: string = "";

  /** Whether Chromium runs headless. */
  @prop()
  @uielement("ngx-decaf-checkbox", { label: "browser.settings.headless", switcher: true })
  override headless: boolean = DEFAULT_BROWSER_SETTINGS.headless;

  /** Whether Chromium launches with `--no-sandbox`. */
  @prop()
  @uielement("ngx-decaf-checkbox", { label: "browser.settings.noSandbox", switcher: true })
  override noSandbox: boolean = DEFAULT_BROWSER_SETTINGS.noSandbox;

  /** Approval mode for mutating tools. */
  @prop()
  @uielement("ngx-decaf-crud-field", { label: "browser.settings.approvalMode", type: "text" })
  override approvalMode: "off" | "mutating" | "always" = DEFAULT_BROWSER_SETTINGS.approvalMode;

  /** Default viewport width. */
  @prop()
  @uielement("ngx-decaf-crud-field", { label: "browser.settings.viewportWidth", type: "number" })
  override viewportWidth: number = DEFAULT_BROWSER_SETTINGS.viewportWidth;

  /** Default viewport height. */
  @prop()
  @uielement("ngx-decaf-crud-field", { label: "browser.settings.viewportHeight", type: "number" })
  override viewportHeight: number = DEFAULT_BROWSER_SETTINGS.viewportHeight;

  /** Tool timeout in milliseconds. */
  @prop()
  @uielement("ngx-decaf-crud-field", { label: "browser.settings.toolTimeoutMs", type: "number" })
  override toolTimeoutMs: number = DEFAULT_BROWSER_SETTINGS.toolTimeoutMs;

  /** Maximum wait in seconds. */
  @prop()
  @uielement("ngx-decaf-crud-field", { label: "browser.settings.maxWaitSeconds", type: "number" })
  override maxWaitSeconds: number = DEFAULT_BROWSER_SETTINGS.maxWaitSeconds;

  /** Maximum script output lines. */
  @prop()
  @uielement("ngx-decaf-crud-field", { label: "browser.settings.scriptMaxLines", type: "number" })
  override scriptMaxLines: number = DEFAULT_BROWSER_SETTINGS.scriptMaxLines;

  /** Maximum script output bytes. */
  @prop()
  @uielement("ngx-decaf-crud-field", { label: "browser.settings.scriptMaxBytes", type: "number" })
  override scriptMaxBytes: number = DEFAULT_BROWSER_SETTINGS.scriptMaxBytes;

  /** Optional output directory inside the plugin data dir. */
  @prop()
  @uielement("ngx-decaf-crud-field", { label: "browser.settings.outputDir", type: "text" })
  override outputDir: string = "";

  /** Maximum context observation deltas. */
  @prop()
  @uielement("ngx-decaf-crud-field", { label: "browser.settings.maxContextDeltas", type: "number" })
  override maxContextDeltas: number = DEFAULT_BROWSER_SETTINGS.maxContextDeltas;
}
