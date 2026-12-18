import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { MODLENS_SETTINGS_TABLE } from "../constants";
import {
  Model,
  type ModelArg,
  list,
  model,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { ModlensEnvironment } from "../config";

/**
 * @description Identifier of the modlens settings client contribution
 * @const MODLENS_SETTINGS_PANEL_ID
 * @type {string}
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export const MODLENS_SETTINGS_PANEL_ID = "modlens.settings";

/**
 * @description Primary key of the modlens settings singleton row
 * @const MODLENS_SETTINGS_ID
 * @type {string}
 * @category Plugins
 */
export const MODLENS_SETTINGS_ID = "modlens";

/**
 * @description Read-only projection of the active modlens configuration
 * @summary A config-backed settings model registered under the `harness_modlens_settings` table. Its values mirror
 * {@link ModlensEnvironment.modlens} so the shared decaf model renderer can
 * show the active providers, defaults, gates and tool through the plugin's
 * `modlens.settings` panel. Provider API keys are deliberately absent: secrets
 * are never projected, logged or rendered. Editing happens through
 * `MODLENS__...` environment variables; the model carries no write path.
 * @param {ModelArg<ModlensSettings>} [data] - optional initial field values.
 * @class ModlensSettings
 * @extends Model
 * @category Plugins
 * @memberOf module:harness-modlens
 * @example
 * ```typescript
 * import { ModlensSettings } from "@decaf-ts/harness-modlens";
 *
 * const settings = new ModlensSettings();
 * console.log(settings.enabled, settings.providerOrder);
 * ```
 */
@table(MODLENS_SETTINGS_TABLE)
@panel({
  id: MODLENS_SETTINGS_PANEL_ID,
  slot: "sidebar",
  title: "Modlens",
  description: "Configure image understanding providers and failover.",
  order: 55,
  weight: 1,
  width: "md",
  collapsible: true,
  props: { modelId: "modlens" },
})
@uimodel("ngx-decaf-crud-form", { class: "dcfh-modlens-settings-model" })
@model()
export class ModlensSettings extends Model {
  constructor(data?: ModelArg<ModlensSettings>) {
    super(data);
  }

  /** Fixed singleton id; always {@link MODLENS_SETTINGS_ID}. */
  @pk()
  @uielement("ngx-decaf-crud-field", {
    label: "Id",
    hidden: ["create", "update", "read", "delete"],
  })
  id: string = MODLENS_SETTINGS_ID;

  /** Master switch for the plugin. */
  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "Master switch",
    switcher: true,
  })
  enabled: boolean = ModlensEnvironment.modlens.enabled;

  /** Whether guarded downloads from `http(s)` URLs are permitted. */
  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "Remote images",
    switcher: true,
  })
  allowRemoteImages: boolean = ModlensEnvironment.modlens.allowRemoteImages;

  /** Preferred provider; empty means use the configured order. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Preferred provider",
    type: "text",
  })
  provider: string = ModlensEnvironment.modlens.defaults.provider;

  /** Preferred model; empty means each provider's default. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Preferred model",
    type: "text",
  })
  model: string = ModlensEnvironment.modlens.defaults.model;

  /** Per-analysis timeout in milliseconds. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Timeout (ms)",
    type: "number",
  })
  timeoutMs: number = ModlensEnvironment.modlens.defaults.timeoutMs;

  /** Maximum accepted image size in bytes. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Max image bytes",
    type: "number",
  })
  maxImageBytes: number = ModlensEnvironment.modlens.defaults.maxImageBytes;

  /** Provider failover order. */
  @prop()
  @list([String])
  @uielement("ngx-decaf-crud-field", {
    label: "Provider order",
  })
  // `Environment` exposes accumulated arrays through its lazy proxy, whose
  // array-like surface has no `Symbol.iterator`; `Array.from` copies by length
  // and index (and also copies a plain array in the Node backend).
  providerOrder: string[] = Array.from(
    ModlensEnvironment.modlens.providers.order ?? []
  );

  /** Whether the Gemini API provider is enabled. */
  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "Gemini API provider",
    switcher: true,
  })
  geminiApiEnabled: boolean =
    ModlensEnvironment.modlens.providers.geminiApi.enabled;

  /** Whether the OpenAI-compatible provider is enabled. */
  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "OpenAI provider",
    switcher: true,
  })
  openaiEnabled: boolean = ModlensEnvironment.modlens.providers.openai.enabled;

  /** Whether the Anthropic API provider is enabled. */
  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "Anthropic provider",
    switcher: true,
  })
  anthropicEnabled: boolean =
    ModlensEnvironment.modlens.providers.anthropic.enabled;

  /** Whether the Antigravity CLI provider is enabled. */
  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "Antigravity CLI provider",
    switcher: true,
  })
  antigravityEnabled: boolean =
    ModlensEnvironment.modlens.providers.antigravity.enabled;

  /** Whether the Claude Code CLI provider is enabled. */
  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "Claude CLI provider",
    switcher: true,
  })
  claudeCliEnabled: boolean =
    ModlensEnvironment.modlens.providers.claudeCli.enabled;

  /** Registered image tool name. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Tool name",
    type: "text",
  })
  toolName: string = ModlensEnvironment.modlens.tool.name;

  /** Whether the image tool requires approval. */
  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "Tool requires approval",
    switcher: true,
  })
  requiresApproval: boolean = ModlensEnvironment.modlens.tool.requiresApproval;

  /** Whether the vision-bridge prompt section is registered. */
  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "Vision prompt section",
    switcher: true,
  })
  promptsEnabled: boolean = ModlensEnvironment.modlens.prompts.enabled;

  /** Whether the bundled modlens skill provider is registered. */
  @prop()
  @uielement("ngx-decaf-checkbox", {
    label: "Modlens skill",
    switcher: true,
  })
  skillsEnabled: boolean = ModlensEnvironment.modlens.skills.enabled;
}
