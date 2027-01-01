/**
 * @module harness-memory/shared/models/MemorySettings
 * @description The one model of the memory settings: what is stored and what the settings screen draws.
 */
import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { hidden, uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { DEFAULT_MEMORY_SNAPSHOT_MAX_CHARACTERS, DEFAULT_MEMORY_VIEW_BUDGET } from "../constants";
import { MEMORY_SETTINGS_TABLE } from "../constants";

/** Id of the `@panel` of the settings section. */
export const MEMORY_SETTINGS_PANEL_ID = "memory.settings";

/** Values of the settings, as stored and as the routes answer them. */
export interface MemorySettingsData {
  id: string;
  workingEnabled: boolean;
  projectEnabled: boolean;
  crossSessionEnabled: boolean;
  viewEnabled: boolean;
  snapshotEnabled: boolean;
  viewRoute: boolean;
  viewAction: boolean;
  skillsEnabled: boolean;
  skillsEvolution: boolean;
  skillsCustomRoot: string;
  maxProjectionCharacters: number;
  maxSnapshotCharacters: number;
}

/** Primary key of the settings singleton row. */
export const MEMORY_SETTINGS_ID = "memory";

/** What the form shows before the server answers. */
export const DEFAULT_MEMORY_SETTINGS: MemorySettingsData = {
  id: MEMORY_SETTINGS_ID,
  workingEnabled: true,
  projectEnabled: true,
  crossSessionEnabled: true,
  viewEnabled: true,
  snapshotEnabled: true,
  viewRoute: true,
  viewAction: true,
  skillsEnabled: true,
  skillsEvolution: true,
  skillsCustomRoot: "",
  maxProjectionCharacters: DEFAULT_MEMORY_VIEW_BUDGET.maxProjectionCharacters,
  maxSnapshotCharacters: DEFAULT_MEMORY_SNAPSHOT_MAX_CHARACTERS,
};

/**
 * @description Persisted memory settings (one singleton row)
 * @summary The environment is in force until a row is saved.
 * @param {ModelArg<MemorySettings>} [data] - optional initial values.
 * @class MemorySettings
 * @extends Model
 * @category Plugins
 */
// The `@panel` feeds the catalogue of the server, where the settings page reads the title and the order of the section.
// `decaf.plugin.settings` of package.json repeats them for when the plugin is off.
@table(MEMORY_SETTINGS_TABLE)
@panel({ id: MEMORY_SETTINGS_PANEL_ID, pluginId: "memory", slot: "sidebar.settings", title: "Memory", description: "Configure layered memory providers and strategy.", order: 60 })
@uimodel("ngx-decaf-crud-form", { class: "dcf-memory-settings-model" })
@model()
export class MemorySettings extends Model {
  static readonly description = "Persisted memory plugin settings.";

  constructor(data?: ModelArg<MemorySettings>) {
    super(data);
    // `Model` ignores what `super` gets: after this constructor, `@model()` writes the given `data`
    // over the defaults and skips what is `undefined`.
    Object.assign(this, DEFAULT_MEMORY_SETTINGS);
  }

  /** Fixed singleton id; always {@link MEMORY_SETTINGS_ID}. */
  @pk()
  @hidden()
  @uielement("ngx-decaf-harness-settings-item", { label: "settings.memory.id.label" })
  id!: string;

  /** The switch of the plugin in the settings page; never stored. */
  @uielement("ngx-decaf-harness-settings-item", { label: "settings.memory.enabled.label", switcher: true })
  @prop()
  enabled?: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.memory.workingEnabled.label",
    helperText: "settings.memory.workingEnabled.description",
    switcher: true,
  })
  workingEnabled!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.memory.projectEnabled.label",
    helperText: "settings.memory.projectEnabled.description",
    switcher: true,
  })
  projectEnabled!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.memory.crossSessionEnabled.label",
    helperText: "settings.memory.crossSessionEnabled.description",
    switcher: true,
  })
  crossSessionEnabled!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.memory.viewEnabled.label",
    helperText: "settings.memory.viewEnabled.description",
    switcher: true,
  })
  viewEnabled!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.memory.snapshotEnabled.label",
    helperText: "settings.memory.snapshotEnabled.description",
    switcher: true,
  })
  snapshotEnabled!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.memory.viewRoute.label",
    helperText: "settings.memory.viewRoute.description",
    switcher: true,
  })
  viewRoute!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.memory.viewAction.label",
    helperText: "settings.memory.viewAction.description",
    switcher: true,
  })
  viewAction!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.memory.skillsEnabled.label",
    helperText: "settings.memory.skillsEnabled.description",
    switcher: true,
  })
  skillsEnabled!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.memory.skillsEvolution.label",
    helperText: "settings.memory.skillsEvolution.description",
    switcher: true,
  })
  skillsEvolution!: boolean;

  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.memory.skillsCustomRoot.label",
    helperText: "settings.memory.skillsCustomRoot.description",
    type: "text",
    kind: "folder",
  })
  skillsCustomRoot!: string;

  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.memory.maxProjectionCharacters.label",
    type: "number",
  })
  maxProjectionCharacters!: number;

  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "settings.memory.maxSnapshotCharacters.label",
    type: "number",
  })
  maxSnapshotCharacters!: number;
}
