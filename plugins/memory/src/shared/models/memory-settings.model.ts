import "reflect-metadata";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { MemoryEnvironment } from "../config";

/**
 * @description Identifier of the memory settings client contribution
 * @const MEMORY_SETTINGS_PANEL_ID
 * @type {string}
 * @category Plugins
 * @memberOf module:harness-memory
 */
export const MEMORY_SETTINGS_PANEL_ID = "memory.settings";

/**
 * @description Read-only project of the active memory configuration
 * @summary A non-persisted, config-backed settings model. Its values mirror
 * {@link MemoryEnvironment} so the shared decaf model renderer can show the
 * active layer, View, snapshot, tool and skill gates through the plugin's
 * `memory.settings` panel. Editing happens through `MEMORY__...` environment
 * variables; the model carries no write path.
 * @param {ModelArg<MemorySettings>} [data] - optional initial field values.
 * @class MemorySettings
 * @extends Model
 * @category Plugins
 * @memberOf module:harness-memory
 * @example
 * ```typescript
 * import { MemorySettings } from "@decaf-ts/harness-memory";
 *
 * const settings = new MemorySettings();
 * console.log(settings.enabled, settings.workingEnabled);
 * ```
 */
@panel({
  id: MEMORY_SETTINGS_PANEL_ID,
  slot: "sidebar",
  title: "Memory",
  description: "Configure layered memory providers and strategy.",
  order: 45,
  weight: 1,
  width: "md",
  collapsible: true,
  props: { modelId: "memory" },
})
@uimodel("ngx-decaf-crud-form", { class: "dsw-memory-settings-model" })
@model()
export class MemorySettings extends Model {
  constructor(data?: ModelArg<MemorySettings>) {
    super(data);
  }

  /** Master switch for the plugin. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Master switch",
    type: "boolean",
  })
  enabled: boolean = MemoryEnvironment.memory.enabled;

  /** Whether the in-process working layer is active. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Working layer",
    type: "boolean",
  })
  workingEnabled: boolean = MemoryEnvironment.memory.working.enabled;

  /** Whether the persisted project layer is active. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Project layer",
    type: "boolean",
  })
  projectEnabled: boolean = MemoryEnvironment.memory.project.enabled;

  /** Whether the persisted cross-session layer is active. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Cross-session layer",
    type: "boolean",
  })
  crossSessionEnabled: boolean = MemoryEnvironment.memory.crossSession.enabled;

  /** Whether per-turn View composition is active. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "View composition",
    type: "boolean",
  })
  viewEnabled: boolean = MemoryEnvironment.memory.view.enabled;

  /** Whether the runtime snapshot is rendered into the prompt. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Snapshot rendering",
    type: "boolean",
  })
  snapshotEnabled: boolean = MemoryEnvironment.memory.snapshot.enabled;

  /** Whether `mnemon_view_route` is registered. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "View route tool",
    type: "boolean",
  })
  viewRoute: boolean = MemoryEnvironment.memory.tools.viewRoute;

  /** Whether the approval-gated `mnemon_view_action` is registered. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "View action tool",
    type: "boolean",
  })
  viewAction: boolean = MemoryEnvironment.memory.tools.viewAction;

  /** Whether the memory-backed skill provider is registered. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Memory skills",
    type: "boolean",
  })
  skillsEnabled: boolean = MemoryEnvironment.memory.skills.enabled;

  /** Whether the memory-backed skill evolution surface (rename/merge) is enabled. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Skill evolution",
    type: "boolean",
  })
  skillsEvolution: boolean = MemoryEnvironment.memory.skills.evolution;

  /** Optional filesystem root exposed as the custom skill layer. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Custom skill root",
    type: "text",
  })
  skillsCustomRoot: string = MemoryEnvironment.memory.skills.customRoot ?? "";

  /** Maximum characters of eagerly projected memory. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Max projection characters",
    type: "number",
  })
  maxProjectionCharacters: number =
    MemoryEnvironment.memory.view.maxProjectionCharacters;

  /** Maximum characters rendered into the runtime snapshot. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "Max snapshot characters",
    type: "number",
  })
  maxSnapshotCharacters: number =
    MemoryEnvironment.memory.snapshot.maxCharacters;
}
