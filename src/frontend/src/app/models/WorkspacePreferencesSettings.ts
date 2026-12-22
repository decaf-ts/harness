/**
 * @module app/models/WorkspacePreferencesSettings
 * @description Form model of the Workspace settings page.
 * @summary Decorated form rendered by the settings page: the default provider
 * and model selector, the default editor select, the terminal theme, the collapsed sidebar mode,
 * the sidebar actions display mode and the work folder. The provider/model and
 * discovered-editor options come from module-level catalogues filled by the
 * registry load step before the model is constructed.
 */
import "reflect-metadata";
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import type {
  SidebarActionsMode,
  SidebarCollapseMode,
  WorkspacePreferences,
} from "@decaf-ts/harness/shared";
import { THEME_PALETTES, TERMINAL_THEME_APP } from "@decaf-ts/harness/shared";

/** One provider/model select option. */
export interface ProviderModelOption {
  value: string;
  text: string;
}

let providerModelOptions: ProviderModelOption[] = [];
let editorOptions: ProviderModelOption[] = [];

/** Minimal discovered application row used to build the editor select options. */
export interface OpenWithAppRow {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
}

/**
 * @description Replace the Default editor select options
 * @param {ProviderModelOption[]} options - options built from discovered editors.
 * @return {void}
 * @function setEditorOptions
 */
export function setEditorOptions(options: ProviderModelOption[]): void {
  editorOptions = [...options];
}

/**
 * @description Read the Default editor select options
 * @return {ProviderModelOption[]} the cached options.
 * @function getEditorOptions
 */
export function getEditorOptions(): ProviderModelOption[] {
  return editorOptions;
}

/**
 * @description Build the Default editor options from discovered applications
 * @summary Keeps only applications of kind `editor` (never the file manager or
 * terminals), in discovery order, using each app's own name as the option
 * text and its id as the option value.
 * @param {readonly OpenWithAppRow[]} apps - discovered application rows.
 * @return {ProviderModelOption[]} the editor select options.
 * @function editorOptionsFromApps
 */
export function editorOptionsFromApps(
  apps: readonly OpenWithAppRow[]
): ProviderModelOption[] {
  return apps
    .filter((app) => app.kind === "editor")
    .map((app) => ({ value: app.id, text: app.name }));
}

/**
 * @description Replace the Default editor options from a discovery response
 * @param {readonly OpenWithAppRow[]} apps - discovered application rows.
 * @return {void}
 * @function setEditorOptionsFromApps
 */
export function setEditorOptionsFromApps(
  apps: readonly OpenWithAppRow[]
): void {
  setEditorOptions(editorOptionsFromApps(apps));
}

/**
 * @description Build the workspace preferences payload from submitted form values
 * @summary Normalises the empty Default editor selection (`""`, `null` or an
 * absent value) to `null` and keeps the remaining workspace fields as the
 * submitted values.
 * @param {Record<string, unknown>} values - submitted settings form values.
 * @return {WorkspacePreferences} the `PUT /settings` workspace group.
 * @function workspacePreferencesFromValues
 */
export function workspacePreferencesFromValues(
  values: Record<string, unknown>
): WorkspacePreferences {
  const editor = values["defaultEditor"];
  return {
    sidebarCollapse: values["sidebarCollapse"] as WorkspacePreferences["sidebarCollapse"],
    sidebarActions: values["sidebarActions"] as WorkspacePreferences["sidebarActions"],
    workFolder: String(values["workFolder"] ?? ""),
    turnRailThreshold: values["turnRailThreshold"] as number,
    defaultEditor:
      typeof editor === "string" && editor.trim().length > 0
        ? editor
        : null,
    terminalTheme: String(values["terminalTheme"] || TERMINAL_THEME_APP),
  };
}

/**
 * @description Replace the provider/model select options
 * @param {ProviderModelOption[]} options - options built from `/ai/providers`.
 * @return {void}
 * @function setProviderModelOptions
 */
export function setProviderModelOptions(
  options: ProviderModelOption[]
): void {
  providerModelOptions = [...options];
}

/**
 * @description Read the provider/model select options
 * @return {ProviderModelOption[]} the cached options.
 * @function getProviderModelOptions
 */
export function getProviderModelOptions(): ProviderModelOption[] {
  return providerModelOptions;
}

/**
 * @description Encode a provider/model pair as a select option value
 * @param {string} provider - provider id.
 * @param {string} model - model id.
 * @return {string} the encoded option value.
 * @function encodeProviderModel
 */
export function encodeProviderModel(provider: string, model: string): string {
  return JSON.stringify([provider, model]);
}

/**
 * @description Decode a select option value into a provider/model pair
 * @param {unknown} value - encoded option value.
 * @return {{ provider: string; model: string } | null} the decoded pair, or `null`.
 * @function decodeProviderModel
 */
export function decodeProviderModel(
  value: unknown
): { provider: string; model: string } | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = JSON.parse(value) as unknown;
    if (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      typeof parsed[0] === "string" &&
      typeof parsed[1] === "string" &&
      parsed[0].trim() &&
      parsed[1].trim()
    ) {
      return { provider: parsed[0], model: parsed[1] };
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * @description Decorated Workspace preferences form model
 * @class WorkspacePreferencesSettings
 * @memberOf module:app/models/WorkspacePreferencesSettings
 */
@uimodel("ngx-decaf-crud-form", {
  class: "dcfh-workspace-preferences-model",
})
@model()
export class WorkspacePreferencesSettings extends Model {
  constructor(data?: ModelArg<WorkspacePreferencesSettings>) {
    super(data);
  }

  /** Selected default provider/model pair encoded as an option value. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.workspace.defaultModel.label",
    type: "select",
    helperText: "settings.workspace.defaultModel.description",
    translatable: false,
    options: () => getProviderModelOptions(),
  })
  defaultModel: string = "";

  /** Server-discovered application id opened by the Workspace "Open with" button. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.workspace.defaultEditor.label",
    type: "select",
    helperText: "settings.workspace.defaultEditor.description",
    translatable: false,
    options: () => getEditorOptions(),
  })
  defaultEditor: string = "";

  /** Colours of the terminals: the application theme or one of the palettes. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.workspace.terminalTheme.label",
    type: "select",
    helperText: "settings.workspace.terminalTheme.description",
    required: true,
    startEmpty: false,
    options: [
      {
        value: TERMINAL_THEME_APP,
        text: "settings.workspace.terminalTheme.options.app",
      },
      // The renderer translates every option, so the palette names are in the catalogues too.
      ...THEME_PALETTES.map(({ id }) => ({
        value: id,
        text: `settings.workspace.terminalTheme.options.${id}`,
      })),
    ],
  })
  terminalTheme: string = TERMINAL_THEME_APP;

  /** How the sidebar renders while collapsed. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.workspace.sidebarCollapse.label",
    type: "select",
    helperText: "settings.workspace.sidebarCollapse.description",
    required: true,
    startEmpty: false,
    options: [
      {
        value: "icons",
        text: "settings.workspace.sidebarCollapse.options.icons",
      },
      {
        value: "hidden",
        text: "settings.workspace.sidebarCollapse.options.hidden",
      },
    ],
  })
  sidebarCollapse: SidebarCollapseMode = "icons";

  /** How the sidebar header actions render. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.workspace.sidebarActions.label",
    type: "select",
    helperText: "settings.workspace.sidebarActions.description",
    required: true,
    startEmpty: false,
    options: [
      {
        value: "icons",
        text: "settings.workspace.sidebarActions.options.icons",
      },
      {
        value: "list",
        text: "settings.workspace.sidebarActions.options.list",
      },
    ],
  })
  sidebarActions: SidebarActionsMode = "icons";

  /** Repository-relative folder that holds project documents, skills and specs. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.workspace.workFolder.label",
    type: "text",
    helperText: "settings.workspace.workFolder.description",
  })
  workFolder: string = "workdocs/ai";

  /** Turns a session must exceed before the chat turn rail shows. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.workspace.turnRailThreshold.label",
    type: "number",
    helperText: "settings.workspace.turnRailThreshold.description",
    min: 0,
  })
  turnRailThreshold: number = 5;
}
