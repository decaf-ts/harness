/**
 * @module harness-browser/shared/models/BrowserSettings
 * @description Persisted browser settings model.
 */
import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { BROWSER_SETTINGS_ID, BROWSER_SETTINGS_TABLE, type BrowserApprovalMode } from "../constants.js";
import { DEFAULT_BROWSER_SETTINGS } from "../settings.js";

/**
 * @description Persisted browser plugin settings (one singleton row).
 * @param {ModelArg<BrowserSettings>} [data] - optional initial values.
 * @class BrowserSettings
 * @extends Model
 * @category Plugins
 */
@table(BROWSER_SETTINGS_TABLE)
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
  id: string = BROWSER_SETTINGS_ID;

  /** Master switch for the browser capability. */
  @prop()
  enabled: boolean = DEFAULT_BROWSER_SETTINGS.enabled;

  /** Optional absolute path of the Chrome executable. */
  @prop()
  chromePath?: string;

  /** Whether Chromium runs headless. */
  @prop()
  headless: boolean = DEFAULT_BROWSER_SETTINGS.headless;

  /** Whether Chromium launches with `--no-sandbox`. */
  @prop()
  noSandbox: boolean = DEFAULT_BROWSER_SETTINGS.noSandbox;

  /** Approval mode for mutating tools. */
  @prop()
  approvalMode: BrowserApprovalMode = DEFAULT_BROWSER_SETTINGS.approvalMode;

  /** Default viewport width in CSS pixels. */
  @prop()
  viewportWidth: number = DEFAULT_BROWSER_SETTINGS.viewportWidth;

  /** Default viewport height in CSS pixels. */
  @prop()
  viewportHeight: number = DEFAULT_BROWSER_SETTINGS.viewportHeight;

  /** Tool timeout in milliseconds. */
  @prop()
  toolTimeoutMs: number = DEFAULT_BROWSER_SETTINGS.toolTimeoutMs;

  /** Maximum wait in seconds for `browser_wait`. */
  @prop()
  maxWaitSeconds: number = DEFAULT_BROWSER_SETTINGS.maxWaitSeconds;

  /** Maximum script output lines before persisting to a file. */
  @prop()
  scriptMaxLines: number = DEFAULT_BROWSER_SETTINGS.scriptMaxLines;

  /** Maximum script output bytes before persisting to a file. */
  @prop()
  scriptMaxBytes: number = DEFAULT_BROWSER_SETTINGS.scriptMaxBytes;

  /** Optional absolute output directory inside the plugin data dir. */
  @prop()
  outputDir?: string;

  /** Maximum context observation deltas kept in the session surface. */
  @prop()
  maxContextDeltas: number = DEFAULT_BROWSER_SETTINGS.maxContextDeltas;
}
