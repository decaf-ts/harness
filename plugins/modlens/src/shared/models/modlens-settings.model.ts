import "reflect-metadata";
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
 * @description Read-only projection of the active modlens configuration
 * @summary A non-persisted, config-backed settings model. Its values mirror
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
@uimodel("ngx-decaf-crud-form", { class: "dsw-modlens-settings-model" })
@model()
export class ModlensSettings extends Model {
  constructor(data?: ModelArg<ModlensSettings>) {
    super(data);
  }

  /** Master switch for the plugin. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Master switch",
    type: "boolean",
  })
  enabled: boolean = ModlensEnvironment.modlens.enabled;

  /** Whether guarded downloads from `http(s)` URLs are permitted. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Remote images",
    type: "boolean",
  })
  allowRemoteImages: boolean =
    ModlensEnvironment.modlens.allowRemoteImages;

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
  @uielement("ngx-decaf-crud-field", {
    label: "Gemini API provider",
    type: "boolean",
  })
  geminiApiEnabled: boolean =
    ModlensEnvironment.modlens.providers.geminiApi.enabled;

  /** Whether the OpenAI-compatible provider is enabled. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "OpenAI provider",
    type: "boolean",
  })
  openaiEnabled: boolean = ModlensEnvironment.modlens.providers.openai.enabled;

  /** Whether the Anthropic API provider is enabled. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Anthropic provider",
    type: "boolean",
  })
  anthropicEnabled: boolean =
    ModlensEnvironment.modlens.providers.anthropic.enabled;

  /** Whether the Antigravity CLI provider is enabled. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Antigravity CLI provider",
    type: "boolean",
  })
  antigravityEnabled: boolean =
    ModlensEnvironment.modlens.providers.antigravity.enabled;

  /** Whether the Claude Code CLI provider is enabled. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Claude CLI provider",
    type: "boolean",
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
  @uielement("ngx-decaf-crud-field", {
    label: "Tool requires approval",
    type: "boolean",
  })
  requiresApproval: boolean =
    ModlensEnvironment.modlens.tool.requiresApproval;

  /** Whether the vision-bridge prompt section is registered. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Vision prompt section",
    type: "boolean",
  })
  promptsEnabled: boolean = ModlensEnvironment.modlens.prompts.enabled;

  /** Whether the bundled modlens skill provider is registered. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Modlens skill",
    type: "boolean",
  })
  skillsEnabled: boolean = ModlensEnvironment.modlens.skills.enabled;
}
